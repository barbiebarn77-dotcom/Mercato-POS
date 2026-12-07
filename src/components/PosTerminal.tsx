import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  DollarSign,
  Minus,
  PackageOpen,
  Plus,
  Printer,
  Search,
  ShoppingBag,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { usePosData } from '../context/PosDataContext';
import {
  allocateBatchesFEFO,
  calculateTaxesForLines,
  daysUntilExpiry,
  downloadTextFile,
  escapeCsvCell,
} from '../lib/taxEngine';
import { PRODUCT_CATEGORIES, roundCurrency } from '../lib/validation';
import type { CartItem, PaymentMethod, Product, ProductCategory, Sale } from '../types/pos';

export function PosTerminal() {
  const {
    stores,
    products,
    batches,
    taxRules,
    activeStoreId,
    completeCheckout,
  } = usePosData();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<ProductCategory | 'All'>('All');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('card');
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [completedReceipt, setCompletedReceipt] = useState<{
    sale: Sale;
    lines: {
      name: string;
      sku: string;
      lotNumber: string;
      qty: number;
      unitPrice: number;
      lineSubtotal: number;
    }[];
  } | null>(null);

  const activeStore = stores.find((s) => s.id === activeStoreId);

  const productCatalog = useMemo(() => {
    return products
      .filter((p) => p.isActive)
      .filter((p) => selectedCategory === 'All' || p.category === selectedCategory)
      .filter((p) => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.trim().toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q)
        );
      })
      .map((product) => {
        const { allocations, availableQty } = allocateBatchesFEFO(
          product,
          1,
          activeStoreId,
          batches
        );
        const earliestBatch = allocations[0]?.batch ?? null;
        const effectivePrice = allocations[0]?.effectiveUnitPrice ?? product.price;
        const daysLeft = earliestBatch ? daysUntilExpiry(earliestBatch.expiryDate) : null;
        return {
          product,
          availableQty,
          earliestBatch,
          effectivePrice,
          daysLeft,
        };
      });
  }, [products, batches, activeStoreId, selectedCategory, searchQuery]);

  const addToCart = (product: Product) => {
    setCheckoutError(null);
    const existing = cart.find((c) => c.product.id === product.id);
    const desiredQty = (existing?.quantity ?? 0) + 1;
    const { availableQty } = allocateBatchesFEFO(product, desiredQty, activeStoreId, batches);

    if (desiredQty > availableQty) {
      setCheckoutError(
        `Only ${availableQty} non-expired ${product.unit} available for ${product.name} at ${activeStore?.name ?? 'this store'}.`
      );
      return;
    }

    if (existing) {
      setCart((prev) =>
        prev.map((c) =>
          c.product.id === product.id ? { ...c, quantity: desiredQty } : c
        )
      );
    } else {
      setCart((prev) => [...prev, { product, quantity: 1 }]);
    }
  };

  const updateCartQty = (productId: string, delta: number) => {
    setCheckoutError(null);
    const item = cart.find((c) => c.product.id === productId);
    if (!item) return;

    const nextQty = item.quantity + delta;
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((c) => c.product.id !== productId));
      return;
    }

    const { availableQty } = allocateBatchesFEFO(
      item.product,
      nextQty,
      activeStoreId,
      batches
    );
    if (nextQty > availableQty) {
      setCheckoutError(`Max available non-expired stock is ${availableQty}.`);
      return;
    }

    setCart((prev) =>
      prev.map((c) =>
        c.product.id === productId ? { ...c, quantity: nextQty } : c
      )
    );
  };

  const handleBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim().toLowerCase();
    if (!q) return;
    const exactMatch = products.find(
      (p) =>
        p.isActive &&
        (p.barcode.toLowerCase() === q || p.sku.toLowerCase() === q)
    );
    if (exactMatch) {
      addToCart(exactMatch);
      setSearchQuery('');
    } else if (productCatalog.length === 1) {
      addToCart(productCatalog[0].product);
      setSearchQuery('');
    }
  };

  const cartSummary = useMemo(() => {
    const detailedLines: {
      product: Product;
      quantity: number;
      lotSummary: string;
      effectiveUnitPrice: number;
      lineSubtotal: number;
      discountAmount: number;
      allocations: { lotNumber: string; quantity: number; unitPrice: number; lineSubtotal: number }[];
    }[] = [];

    const taxInputs: {
      taxCategory: Product['taxCategory'];
      quantity: number;
      lineSubtotal: number;
    }[] = [];

    for (const item of cart) {
      const { allocations } = allocateBatchesFEFO(
        item.product,
        item.quantity,
        activeStoreId,
        batches
      );
      const lineSubtotal = roundCurrency(
        allocations.reduce((sum, a) => sum + a.effectiveUnitPrice * a.quantity, 0)
      );
      const discountAmount = roundCurrency(
        allocations.reduce((sum, a) => sum + a.markdownDiscountPerUnit * a.quantity, 0)
      );
      const avgUnitPrice =
        item.quantity > 0 ? roundCurrency(lineSubtotal / item.quantity) : item.product.price;

      detailedLines.push({
        product: item.product,
        quantity: item.quantity,
        lotSummary: allocations.map((a) => `${a.batch.lotNumber} (×${a.quantity})`).join(', '),
        effectiveUnitPrice: avgUnitPrice,
        lineSubtotal,
        discountAmount,
        allocations: allocations.map((a) => ({
          lotNumber: a.batch.lotNumber,
          quantity: a.quantity,
          unitPrice: a.effectiveUnitPrice,
          lineSubtotal: roundCurrency(a.effectiveUnitPrice * a.quantity),
        })),
      });

      for (const a of allocations) {
        taxInputs.push({
          taxCategory: item.product.taxCategory,
          quantity: a.quantity,
          lineSubtotal: roundCurrency(a.effectiveUnitPrice * a.quantity),
        });
      }
    }

    const subtotal = roundCurrency(
      detailedLines.reduce((sum, l) => sum + l.lineSubtotal, 0)
    );
    const discountTotal = roundCurrency(
      detailedLines.reduce((sum, l) => sum + l.discountAmount, 0)
    );
    const { taxTotal, taxBreakdown } = calculateTaxesForLines(
      taxInputs,
      activeStoreId,
      taxRules
    );
    const grandTotal = roundCurrency(subtotal + taxTotal);
    const itemCount = cart.reduce((sum, c) => sum + c.quantity, 0);

    return {
      detailedLines,
      subtotal,
      discountTotal,
      taxTotal,
      taxBreakdown,
      grandTotal,
      itemCount,
    };
  }, [cart, activeStoreId, batches, taxRules]);

  const handleCheckout = async () => {
    if (cart.length === 0 || !activeStore) return;
    setSubmitting(true);
    setCheckoutError(null);
    try {
      const receiptLines = cartSummary.detailedLines.flatMap((l) =>
        l.allocations.map((a) => ({
          name: l.product.name,
          sku: l.product.sku,
          lotNumber: a.lotNumber,
          qty: a.quantity,
          unitPrice: a.unitPrice,
          lineSubtotal: a.lineSubtotal,
        }))
      );
      const sale = await completeCheckout(cart, paymentMethod, activeStoreId);
      setCompletedReceipt({ sale, lines: receiptLines });
      setCart([]);
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'Checkout failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const exportReceiptCsv = () => {
    if (!completedReceipt) return;
    const { sale, lines } = completedReceipt;
    const rows = [
      ['Receipt Number', sale.receiptNumber],
      ['Store', sale.storeName],
      ['Cashier', sale.cashierName],
      ['Payment Method', sale.paymentMethod],
      [],
      ['SKU', 'Product', 'Batch Lot', 'Qty', 'Unit Price', 'Line Subtotal'],
      ...lines.map((l) => [
        l.sku,
        l.name,
        l.lotNumber,
        l.qty,
        l.unitPrice.toFixed(2),
        l.lineSubtotal.toFixed(2),
      ]),
      [],
      ['Subtotal', sale.subtotal.toFixed(2)],
      ['Tax Total', sale.taxTotal.toFixed(2)],
      ['Grand Total', sale.grandTotal.toFixed(2)],
    ];
    const csv = rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
    downloadTextFile(`${sale.receiptNumber}.csv`, csv, 'text/csv;charset=utf-8');
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left/Center Catalog & Barcode Register */}
      <div className="xl:col-span-8 space-y-5">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
          <form onSubmit={handleBarcodeSubmit} className="flex items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Scan barcode, enter SKU (e.g. PRO-101), or search item name..."
                className="w-full pl-10 pr-4 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2.5 bg-slate-900 text-white text-xs font-medium rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Add SKU
            </button>
          </form>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategory('All')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                selectedCategory === 'All'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              All Departments
            </button>
            {PRODUCT_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  selectedCategory === cat
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {productCatalog.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
            <PackageOpen className="w-8 h-8 text-slate-400 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-900 mb-1">No matching items</p>
            <p className="text-xs text-slate-500">
              Try clearing your search filter or adding products in Inventory.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {productCatalog.map(({ product, availableQty, earliestBatch, effectivePrice, daysLeft }) => {
              const inStock = availableQty > 0;
              const hasMarkdown = earliestBatch && earliestBatch.markdownPct > 0;
              const expiringSoon = daysLeft !== null && daysLeft <= 7;

              return (
                <button
                  key={product.id}
                  type="button"
                  disabled={!inStock}
                  onClick={() => addToCart(product)}
                  className={`text-left bg-white border rounded-xl p-4 transition-colors flex flex-col justify-between min-h-[144px] ${
                    inStock
                      ? 'border-slate-200 hover:border-emerald-600 cursor-pointer'
                      : 'border-slate-200 bg-slate-50 opacity-60 cursor-not-allowed'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 mb-1.5">
                      <span className="font-mono truncate">{product.sku}</span>
                      <span className="truncate">{product.category}</span>
                    </div>
                    <h3 className="font-display text-sm font-semibold text-slate-900 leading-snug mb-2">
                      {product.name}
                    </h3>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-end justify-between gap-2">
                    <div>
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono text-base font-semibold text-slate-900">
                          ${effectivePrice.toFixed(2)}
                        </span>
                        {hasMarkdown && (
                          <span className="font-mono text-xs text-slate-400 line-through">
                            ${product.price.toFixed(2)}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">per {product.unit}</p>
                    </div>

                    <div className="text-right">
                      {inStock ? (
                        <>
                          <p className="font-mono text-xs font-medium text-slate-800">
                            {availableQty} avail
                          </p>
                          <p
                            className={`text-xs ${
                              expiringSoon ? 'text-amber-700 font-medium' : 'text-slate-500'
                            }`}
                          >
                            {daysLeft !== null ? `Exp ${daysLeft}d` : ''}
                            {hasMarkdown ? ` · -${earliestBatch.markdownPct}%` : ''}
                          </p>
                        </>
                      ) : (
                        <p className="text-xs font-medium text-red-700">Out of stock</p>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Right Checkout Register */}
      <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5 xl:sticky xl:top-20 space-y-5">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Current Basket
            </h2>
            <p className="text-xs text-slate-500">
              {activeStore ? `${activeStore.name} · ${activeStore.code}` : 'Select store'} · FEFO Auto-Pick
            </p>
          </div>
          {cart.length > 0 && (
            <button
              type="button"
              onClick={() => setCart([])}
              className="text-xs text-slate-500 hover:text-red-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              Clear All
            </button>
          )}
        </div>

        {checkoutError && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
            {checkoutError}
          </div>
        )}

        {cartSummary.detailedLines.length === 0 ? (
          <div className="py-10 text-center">
            <ShoppingBag className="w-8 h-8 text-slate-300 mx-auto mb-2.5" />
            <p className="text-sm font-medium text-slate-700">Register Ready</p>
            <p className="text-xs text-slate-500 mt-1">
              Click any item or scan a barcode to start ringing up an order.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 max-h-[340px] overflow-y-auto pr-1">
            {cartSummary.detailedLines.map((line) => (
              <div key={line.product.id} className="py-3 flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-900 truncate">
                    {line.product.name}
                  </p>
                  <p className="text-xs text-slate-500 font-mono truncate mt-0.5">
                    {line.lotSummary}
                  </p>
                  <div className="flex items-center gap-2 mt-2">
                    <button
                      type="button"
                      onClick={() => updateCartQty(line.product.id, -1)}
                      className="w-8 h-8 flex items-center justify-center border border-slate-200 rounded-md hover:bg-slate-100 text-slate-700 cursor-pointer"
                      aria-label="Decrease quantity"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="font-mono text-xs font-semibold w-6 text-center text-slate-900">
                      {line.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateCartQty(line.product.id, 1)}
                      className="w-8 h-8 flex items-center justify-center border border-slate-200 rounded-md hover:bg-slate-100 text-slate-700 cursor-pointer"
                      aria-label="Increase quantity"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => updateCartQty(line.product.id, -line.quantity)}
                      className="ml-1 text-slate-400 hover:text-red-700 p-1 cursor-pointer"
                      aria-label="Remove item"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-mono text-sm font-semibold text-slate-900">
                    ${line.lineSubtotal.toFixed(2)}
                  </p>
                  <p className="font-mono text-xs text-slate-500">
                    @${line.effectiveUnitPrice.toFixed(2)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Totals & Tax Breakdown */}
        <div className="pt-4 border-t border-slate-200 space-y-2 text-sm">
          <div className="flex justify-between text-slate-600">
            <span>Subtotal ({cartSummary.itemCount} units)</span>
            <span className="font-mono">${cartSummary.subtotal.toFixed(2)}</span>
          </div>
          {cartSummary.discountTotal > 0 && (
            <div className="flex justify-between text-emerald-700">
              <span>Batch Markdown Savings</span>
              <span className="font-mono">-${cartSummary.discountTotal.toFixed(2)}</span>
            </div>
          )}
          {cartSummary.taxBreakdown.map((t) => (
            <div key={t.ruleId} className="flex justify-between text-xs text-slate-500">
              <span>
                {t.ruleName} ({t.rateType === 'percentage' ? `${t.rate}%` : `$${t.rate.toFixed(2)}/u`})
              </span>
              <span className="font-mono">${t.amount.toFixed(2)}</span>
            </div>
          ))}
          <div className="flex justify-between text-slate-600">
            <span>Total Tax</span>
            <span className="font-mono">${cartSummary.taxTotal.toFixed(2)}</span>
          </div>
          <div className="flex justify-between pt-2 border-t border-slate-200 text-base font-bold text-slate-900">
            <span>Total Due</span>
            <span className="font-mono">${cartSummary.grandTotal.toFixed(2)}</span>
          </div>
        </div>

        {/* Payment Method Selector */}
        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-700">Tender Method</p>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'card', label: 'Card', icon: CreditCard },
                { id: 'cash', label: 'Cash', icon: DollarSign },
                { id: 'mobile', label: 'Mobile', icon: Smartphone },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setPaymentMethod(id)}
                className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  paymentMethod === id
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                {label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          disabled={cart.length === 0 || submitting}
          onClick={handleCheckout}
          className="w-full py-3 px-4 bg-emerald-700 text-white text-sm font-semibold rounded-lg hover:bg-emerald-800 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
        >
          {submitting
            ? 'Recording Transaction...'
            : `Complete Sale · $${cartSummary.grandTotal.toFixed(2)}`}
        </button>
      </div>

      {/* Receipt Confirmation Modal */}
      {completedReceipt && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    Sale Completed
                  </h3>
                  <p className="font-mono text-xs text-slate-500">
                    {completedReceipt.sale.receiptNumber} · {completedReceipt.sale.storeName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCompletedReceipt(null)}
                className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                aria-label="Close receipt"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="border-y border-slate-200 py-3 space-y-2 max-h-56 overflow-y-auto">
              {completedReceipt.lines.map((line, i) => (
                <div key={i} className="flex justify-between text-xs">
                  <div className="min-w-0 pr-3">
                    <p className="font-medium text-slate-900 truncate">
                      {line.qty}× {line.name}
                    </p>
                    <p className="font-mono text-slate-500">
                      {line.sku} · Lot {line.lotNumber}
                    </p>
                  </div>
                  <span className="font-mono text-slate-900 shrink-0">
                    ${line.lineSubtotal.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>

            <div className="space-y-1 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-mono">${completedReceipt.sale.subtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Tax Collected</span>
                <span className="font-mono">${completedReceipt.sale.taxTotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-slate-900 pt-1">
                <span>Total Paid ({completedReceipt.sale.paymentMethod})</span>
                <span className="font-mono">${completedReceipt.sale.grandTotal.toFixed(2)}</span>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={exportReceiptCsv}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 border border-slate-200 text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                Export Receipt CSV
              </button>
              <button
                type="button"
                onClick={() => setCompletedReceipt(null)}
                className="flex-1 px-4 py-2 bg-slate-900 text-white text-xs font-medium rounded-lg hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                Next Customer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
