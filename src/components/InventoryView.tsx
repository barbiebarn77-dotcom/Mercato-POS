import React, { useMemo, useState } from 'react';
import { ArrowRightLeft, Plus, Search, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePosData } from '../context/PosDataContext';
import { getTodayIsoDate } from '../lib/taxEngine';
import {
  PRODUCT_CATEGORIES,
  PRODUCT_UNITS,
  TAX_CATEGORIES,
} from '../lib/validation';
import type { Batch, ProductCategory, ProductUnit, TaxCategory } from '../types/pos';

export function InventoryView() {
  const { isManagerOrAdmin } = useAuth();
  const {
    stores,
    products,
    batches,
    stockTransfers,
    createProduct,
    transferBatchStock,
  } = usePosData();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<ProductCategory | 'All'>('All');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  // Add Product Modal
  const [showAddProduct, setShowAddProduct] = useState(false);
  const [newSku, setNewSku] = useState('');
  const [newBarcode, setNewBarcode] = useState('');
  const [newName, setNewName] = useState('');
  const [newCat, setNewCat] = useState<ProductCategory>('Produce');
  const [newUnit, setNewUnit] = useState<ProductUnit>('each');
  const [newPrice, setNewPrice] = useState('4.99');
  const [newCost, setNewCost] = useState('2.50');
  const [newTaxCat, setNewTaxCat] = useState<TaxCategory>('tax_exempt');
  const [newReorder, setNewReorder] = useState('15');
  const [saving, setSaving] = useState(false);

  // Transfer Modal
  const [transferTarget, setTransferTarget] = useState<{
    productName: string;
    batches: Batch[];
  } | null>(null);
  const [selectedSourceBatchId, setSelectedSourceBatchId] = useState('');
  const [toStoreId, setToStoreId] = useState('');
  const [transferQty, setTransferQty] = useState('5');
  const [transferError, setTransferError] = useState<string | null>(null);

  const today = getTodayIsoDate();

  const inventoryRows = useMemo(() => {
    return products
      .filter((p) => categoryFilter === 'All' || p.category === categoryFilter)
      .filter((p) => {
        if (!search.trim()) return true;
        const q = search.trim().toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q)
        );
      })
      .map((product) => {
        const validBatches = batches.filter(
          (b) =>
            b.productId === product.id &&
            b.status === 'active' &&
            b.qtyRemaining > 0 &&
            b.expiryDate >= today
        );
        const byStore: Record<string, number> = {};
        let totalUnits = 0;
        let hasLowStockStore = false;

        for (const store of stores) {
          const qty = validBatches
            .filter((b) => b.storeId === store.id)
            .reduce((sum, b) => sum + b.qtyRemaining, 0);
          byStore[store.id] = qty;
          totalUnits += qty;
          if (qty <= product.reorderLevel) {
            hasLowStockStore = true;
          }
        }

        return {
          product,
          byStore,
          totalUnits,
          hasLowStockStore,
          validBatches,
        };
      })
      .filter((r) => !lowStockOnly || r.hasLowStockStore);
  }, [products, batches, stores, categoryFilter, search, lowStockOnly, today]);

  const kpis = useMemo(() => {
    const totalSkus = products.filter((p) => p.isActive).length;
    const totalUnits = inventoryRows.reduce((s, r) => s + r.totalUnits, 0);
    const lowStockCount = inventoryRows.filter((r) => r.hasLowStockStore).length;
    const inventoryValuation = batches
      .filter((b) => b.status === 'active' && b.qtyRemaining > 0 && b.expiryDate >= today)
      .reduce((s, b) => s + b.qtyRemaining * b.unitCost, 0);

    return { totalSkus, totalUnits, lowStockCount, inventoryValuation };
  }, [products, inventoryRows, batches, today]);

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await createProduct({
        sku: newSku,
        barcode: newBarcode || newSku,
        name: newName,
        category: newCat,
        unit: newUnit,
        price: Number(newPrice) || 0,
        costPrice: Number(newCost) || 0,
        taxCategory: newTaxCat,
        reorderLevel: Number(newReorder) || 10,
      });
      setShowAddProduct(false);
      setNewSku('');
      setNewBarcode('');
      setNewName('');
    } finally {
      setSaving(false);
    }
  };

  const openTransferModal = (productName: string, validBatches: Batch[]) => {
    if (validBatches.length === 0) return;
    const first = validBatches[0];
    const otherStore = stores.find((s) => s.id !== first.storeId)?.id ?? '';
    setTransferTarget({ productName, batches: validBatches });
    setSelectedSourceBatchId(first.id);
    setToStoreId(otherStore);
    setTransferQty('5');
    setTransferError(null);
  };

  const handleTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferTarget) return;
    const sourceBatch = transferTarget.batches.find((b) => b.id === selectedSourceBatchId);
    if (!sourceBatch) return;
    setSaving(true);
    setTransferError(null);
    try {
      await transferBatchStock({
        sourceBatch,
        productName: transferTarget.productName,
        toStoreId,
        quantity: Number(transferQty),
      });
      setTransferTarget(null);
    } catch (err) {
      setTransferError(err instanceof Error ? err.message : 'Transfer failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Active Catalog SKUs</p>
          <p className="font-mono text-2xl font-semibold text-slate-900">{kpis.totalSkus}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Chain-Wide Valid Units</p>
          <p className="font-mono text-2xl font-semibold text-slate-900">{kpis.totalUnits}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Low-Stock SKU Alerts</p>
          <p className="font-mono text-2xl font-semibold text-amber-700">{kpis.lowStockCount}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Live Stock Cost Value</p>
          <p className="font-mono text-2xl font-semibold text-slate-900">
            ${kpis.inventoryValuation.toFixed(2)}
          </p>
        </div>
      </div>

      {/* Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by SKU, barcode, or product..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as ProductCategory | 'All')}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="All">All Departments</option>
            {PRODUCT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setLowStockOnly((v) => !v)}
            className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
              lowStockOnly
                ? 'border-amber-600 bg-amber-50 text-amber-800'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            Low Stock Alerts Only
          </button>
        </div>

        {isManagerOrAdmin && (
          <button
            type="button"
            onClick={() => setShowAddProduct(true)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white text-xs font-medium rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            New Product SKU
          </button>
        )}
      </div>

      {/* Multi-Store Stock Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="py-3 px-4">Product & SKU</th>
                <th className="py-3 px-4">Department · Tax</th>
                <th className="py-3 px-4 text-right">Price</th>
                {stores.map((s) => (
                  <th key={s.id} className="py-3 px-4 text-right whitespace-nowrap">
                    {s.name} ({s.code})
                  </th>
                ))}
                <th className="py-3 px-4 text-right">Chain Total</th>
                {isManagerOrAdmin && <th className="py-3 px-4 text-right">Transfer</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {inventoryRows.map(({ product, byStore, totalUnits, validBatches }) => (
                <tr key={product.id} className="hover:bg-slate-50 transition-colors">
                  <td className="py-3 px-4">
                    <p className="font-medium text-slate-900">{product.name}</p>
                    <p className="font-mono text-xs text-slate-500">
                      {product.sku} · {product.barcode}
                    </p>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600">
                    {product.category} · {product.taxCategory}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-slate-900">
                    ${product.price.toFixed(2)}/{product.unit}
                  </td>
                  {stores.map((store) => {
                    const qty = byStore[store.id] ?? 0;
                    const isLow = qty <= product.reorderLevel;
                    return (
                      <td
                        key={store.id}
                        className={`py-3 px-4 text-right font-mono ${
                          qty === 0
                            ? 'text-red-700 font-semibold'
                            : isLow
                            ? 'text-amber-700 font-medium'
                            : 'text-slate-900'
                        }`}
                      >
                        {qty}
                      </td>
                    );
                  })}
                  <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900">
                    {totalUnits}
                  </td>
                  {isManagerOrAdmin && (
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        disabled={validBatches.length === 0 || stores.length < 2}
                        onClick={() => openTransferModal(product.name, validBatches)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-md text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5" />
                        Transfer
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Stock Transfers */}
      {stockTransfers.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Recent Inter-Store Stock Transfers
            </h3>
            <span className="text-xs text-slate-500">Live Audit Feed</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-2.5 px-4">Product</th>
                  <th className="py-2.5 px-4">Lot</th>
                  <th className="py-2.5 px-4">Route</th>
                  <th className="py-2.5 px-4 text-right">Qty</th>
                  <th className="py-2.5 px-4">Authorized By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stockTransfers.slice(0, 8).map((tr) => {
                  const fromName = stores.find((s) => s.id === tr.fromStoreId)?.name ?? tr.fromStoreId;
                  const toName = stores.find((s) => s.id === tr.toStoreId)?.name ?? tr.toStoreId;
                  return (
                    <tr key={tr.id}>
                      <td className="py-2.5 px-4 font-medium text-slate-900">{tr.productName}</td>
                      <td className="py-2.5 px-4 font-mono text-slate-600">{tr.lotNumber}</td>
                      <td className="py-2.5 px-4 text-slate-700">
                        {fromName} → {toName}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold text-slate-900">
                        {tr.quantity}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">{tr.performedByName}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Product Modal */}
      {showAddProduct && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Add Master Product SKU
              </h3>
              <button
                type="button"
                onClick={() => setShowAddProduct(false)}
                className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateProduct} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">SKU</label>
                  <input
                    required
                    maxLength={32}
                    value={newSku}
                    onChange={(e) => setNewSku(e.target.value)}
                    placeholder="PRO-108"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Barcode</label>
                  <input
                    required
                    maxLength={32}
                    value={newBarcode}
                    onChange={(e) => setNewBarcode(e.target.value)}
                    placeholder="890101099"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Product Name</label>
                <input
                  required
                  maxLength={100}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Heirloom Cherry Tomatoes (1 Pint)"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                  <select
                    value={newCat}
                    onChange={(e) => setNewCat(e.target.value as ProductCategory)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {PRODUCT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Unit</label>
                  <select
                    value={newUnit}
                    onChange={(e) => setNewUnit(e.target.value as ProductUnit)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {PRODUCT_UNITS.map((u) => (
                      <option key={u} value={u}>{u}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Tax Class</label>
                  <select
                    value={newTaxCat}
                    onChange={(e) => setNewTaxCat(e.target.value as TaxCategory)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {TAX_CATEGORIES.map((t) => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Retail Price ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={newPrice}
                    onChange={(e) => setNewPrice(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Unit Cost ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={newCost}
                    onChange={(e) => setNewCost(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Reorder Threshold</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={newReorder}
                    onChange={(e) => setNewReorder(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddProduct(false)}
                  className="px-4 py-2 border border-slate-200 text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 bg-slate-900 text-white text-xs font-medium rounded-lg hover:bg-slate-800 cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stock Transfer Modal */}
      {transferTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Inter-Store Batch Transfer
              </h3>
              <button
                type="button"
                onClick={() => setTransferTarget(null)}
                className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 mb-4">{transferTarget.productName}</p>
            {transferError && (
              <div className="mb-3 p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                {transferError}
              </div>
            )}
            <form onSubmit={handleTransferSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Source Batch (Store · Lot · Avail)
                </label>
                <select
                  value={selectedSourceBatchId}
                  onChange={(e) => {
                    setSelectedSourceBatchId(e.target.value);
                    const picked = transferTarget.batches.find((b) => b.id === e.target.value);
                    if (picked && picked.storeId === toStoreId) {
                      const alt = stores.find((s) => s.id !== picked.storeId)?.id ?? '';
                      setToStoreId(alt);
                    }
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {transferTarget.batches.map((b) => {
                    const stName = stores.find((s) => s.id === b.storeId)?.name ?? b.storeId;
                    return (
                      <option key={b.id} value={b.id}>
                        {stName} · {b.lotNumber} · {b.qtyRemaining} units (Exp {b.expiryDate})
                      </option>
                    );
                  })}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Destination Store
                </label>
                <select
                  value={toStoreId}
                  onChange={(e) => setToStoreId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {stores
                    .filter(
                      (s) =>
                        s.id !==
                        transferTarget.batches.find((b) => b.id === selectedSourceBatchId)
                          ?.storeId
                    )
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.code})
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Transfer Quantity
                </label>
                <input
                  type="number"
                  min="1"
                  max={
                    transferTarget.batches.find((b) => b.id === selectedSourceBatchId)
                      ?.qtyRemaining ?? 1
                  }
                  required
                  value={transferQty}
                  onChange={(e) => setTransferQty(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setTransferTarget(null)}
                  className="px-4 py-2 border border-slate-200 text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 bg-emerald-700 text-white text-xs font-medium rounded-lg hover:bg-emerald-800 cursor-pointer"
                >
                  {saving ? 'Transferring...' : 'Confirm Transfer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
