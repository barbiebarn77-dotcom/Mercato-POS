import React, { useMemo, useState } from 'react';
import { Ban, ChevronDown, ChevronRight, Download, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePosData } from '../context/PosDataContext';
import { downloadTextFile, escapeCsvCell } from '../lib/taxEngine';

export function SalesReportView() {
  const { isManagerOrAdmin } = useAuth();
  const {
    stores,
    sales,
    saleItemsBySaleId,
    loadSaleItems,
    voidSale,
  } = usePosData();

  const [storeFilter, setStoreFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'voided'>('all');
  const [searchReceipt, setSearchReceipt] = useState('');
  const [expandedSaleId, setExpandedSaleId] = useState<string | null>(null);
  const [voidingId, setVoidingId] = useState<string | null>(null);

  const filteredSales = useMemo(() => {
    return sales
      .filter((s) => storeFilter === 'ALL' || s.storeId === storeFilter)
      .filter((s) => statusFilter === 'all' || s.status === statusFilter)
      .filter((s) => {
        if (!searchReceipt.trim()) return true;
        const q = searchReceipt.trim().toLowerCase();
        return (
          s.receiptNumber.toLowerCase().includes(q) ||
          s.cashierName.toLowerCase().includes(q) ||
          s.storeName.toLowerCase().includes(q)
        );
      });
  }, [sales, storeFilter, statusFilter, searchReceipt]);

  const metrics = useMemo(() => {
    const completed = filteredSales.filter((s) => s.status === 'completed');
    const grossRevenue = completed.reduce((sum, s) => sum + s.grandTotal, 0);
    const netSubtotal = completed.reduce((sum, s) => sum + s.subtotal, 0);
    const taxCollected = completed.reduce((sum, s) => sum + s.taxTotal, 0);
    const txCount = completed.length;
    const avgBasket = txCount > 0 ? grossRevenue / txCount : 0;

    const byStore = stores.map((store) => {
      const storeSales = completed.filter((s) => s.storeId === store.id);
      const rev = storeSales.reduce((sum, s) => sum + s.grandTotal, 0);
      return {
        store,
        revenue: rev,
        count: storeSales.length,
      };
    });
    const maxStoreRev = Math.max(1, ...byStore.map((b) => b.revenue));

    return {
      grossRevenue,
      netSubtotal,
      taxCollected,
      txCount,
      avgBasket,
      byStore,
      maxStoreRev,
    };
  }, [filteredSales, stores]);

  const toggleExpandSale = async (saleId: string) => {
    if (expandedSaleId === saleId) {
      setExpandedSaleId(null);
      return;
    }
    setExpandedSaleId(saleId);
    await loadSaleItems([saleId]);
  };

  const handleVoid = async (saleId: string) => {
    setVoidingId(saleId);
    try {
      await voidSale(saleId);
    } finally {
      setVoidingId(null);
    }
  };

  const exportSalesCsv = () => {
    const header = [
      'Receipt Number',
      'Store',
      'Cashier',
      'Payment Method',
      'Status',
      'Items',
      'Subtotal',
      'Discounts',
      'Tax Collected',
      'Grand Total',
      'Timestamp',
    ];
    const rows = filteredSales.map((s) => [
      s.receiptNumber,
      s.storeName,
      s.cashierName,
      s.paymentMethod,
      s.status,
      s.itemCount,
      s.subtotal.toFixed(2),
      s.discountTotal.toFixed(2),
      s.taxTotal.toFixed(2),
      s.grandTotal.toFixed(2),
      s.createdAt?.toDate ? s.createdAt.toDate().toISOString() : '',
    ]);
    const csv = [header, ...rows].map((r) => r.map(escapeCsvCell).join(',')).join('\n');
    downloadTextFile(
      `mercato-sales-report-${new Date().toISOString().slice(0, 10)}.csv`,
      csv,
      'text/csv;charset=utf-8'
    );
  };

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Gross Revenue</p>
          <p className="font-mono text-2xl font-semibold text-slate-900">
            ${metrics.grossRevenue.toFixed(2)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Net Pre-Tax Sales</p>
          <p className="font-mono text-2xl font-semibold text-slate-900">
            ${metrics.netSubtotal.toFixed(2)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Tax Collected</p>
          <p className="font-mono text-2xl font-semibold text-emerald-700">
            ${metrics.taxCollected.toFixed(2)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Completed Orders</p>
          <p className="font-mono text-2xl font-semibold text-slate-900">{metrics.txCount}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Avg Basket Size</p>
          <p className="font-mono text-2xl font-semibold text-slate-900">
            ${metrics.avgBasket.toFixed(2)}
          </p>
        </div>
      </div>

      {/* Store Comparison Breakdown */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h3 className="font-display text-sm font-semibold text-slate-900 mb-4">
          Revenue by Store Location
        </h3>
        <div className="space-y-3">
          {metrics.byStore.map(({ store, revenue, count }) => {
            const pct = Math.round((revenue / metrics.maxStoreRev) * 100);
            return (
              <div key={store.id} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800">
                    {store.name} ({store.code}) · {count} orders
                  </span>
                  <span className="font-mono font-semibold text-slate-900">
                    ${revenue.toFixed(2)}
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-700 rounded-full transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Filters & Export */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchReceipt}
              onChange={(e) => setSearchReceipt(e.target.value)}
              placeholder="Search receipt # or cashier..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <select
            value={storeFilter}
            onChange={(e) => setStoreFilter(e.target.value)}
            className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">All Store Locations</option>
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.code})
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'completed' | 'voided')}
            className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
          >
            <option value="all">All Statuses</option>
            <option value="completed">Completed</option>
            <option value="voided">Voided</option>
          </select>
        </div>

        <button
          type="button"
          onClick={exportSalesCsv}
          className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white text-xs font-medium rounded-lg hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          Export Sales CSV
        </button>
      </div>

      {/* Transactions Ledger */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="py-3 px-4 w-8" />
                <th className="py-3 px-4">Receipt</th>
                <th className="py-3 px-4">Store · Cashier</th>
                <th className="py-3 px-4">Tender</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Subtotal</th>
                <th className="py-3 px-4 text-right">Tax</th>
                <th className="py-3 px-4 text-right">Total</th>
                {isManagerOrAdmin && <th className="py-3 px-4 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredSales.length === 0 ? (
                <tr>
                  <td colSpan={isManagerOrAdmin ? 9 : 8} className="py-10 text-center text-xs text-slate-500">
                    No transactions match the current filter.
                  </td>
                </tr>
              ) : (
                filteredSales.map((sale) => {
                  const isExpanded = expandedSaleId === sale.id;
                  const items = saleItemsBySaleId[sale.id];
                  const dateText = sale.createdAt?.toDate
                    ? sale.createdAt.toDate().toLocaleString()
                    : 'Just now';
                  return (
                    <React.Fragment key={sale.id}>
                      <tr className="hover:bg-slate-50 transition-colors">
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => toggleExpandSale(sale.id)}
                            className="text-slate-500 hover:text-slate-900 p-1 cursor-pointer"
                            aria-label="Toggle receipt items"
                          >
                            {isExpanded ? (
                              <ChevronDown className="w-4 h-4" />
                            ) : (
                              <ChevronRight className="w-4 h-4" />
                            )}
                          </button>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-mono text-xs font-semibold text-slate-900">
                            {sale.receiptNumber}
                          </p>
                          <p className="text-xs text-slate-500">{dateText}</p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="text-xs font-medium text-slate-900">{sale.storeName}</p>
                          <p className="text-xs text-slate-500">{sale.cashierName}</p>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700 capitalize">
                          {sale.paymentMethod} · {sale.itemCount}u
                        </td>
                        <td className="py-3 px-4 text-xs">
                          {sale.status === 'completed' ? (
                            <span className="text-emerald-700 font-medium">Completed</span>
                          ) : (
                            <span className="text-red-700 font-medium">Voided</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-slate-700">
                          ${sale.subtotal.toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-slate-700">
                          ${sale.taxTotal.toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900">
                          ${sale.grandTotal.toFixed(2)}
                        </td>
                        {isManagerOrAdmin && (
                          <td className="py-3 px-4 text-right">
                            {sale.status === 'completed' ? (
                              <button
                                type="button"
                                disabled={voidingId === sale.id}
                                onClick={() => handleVoid(sale.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-red-200 text-red-700 rounded-md hover:bg-red-50 cursor-pointer whitespace-nowrap"
                              >
                                <Ban className="w-3 h-3" />
                                Void
                              </button>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                        )}
                      </tr>
                      {isExpanded && (
                        <tr className="bg-slate-50">
                          <td colSpan={isManagerOrAdmin ? 9 : 8} className="px-8 py-4">
                            {!items ? (
                              <p className="text-xs text-slate-500">Loading itemized batches...</p>
                            ) : items.length === 0 ? (
                              <p className="text-xs text-slate-500">No line items recorded.</p>
                            ) : (
                              <div className="space-y-2">
                                <p className="text-xs font-semibold text-slate-700">
                                  Itemized Batch Deductions
                                </p>
                                <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg bg-white">
                                  {items.map((item) => (
                                    <div
                                      key={item.id}
                                      className="px-4 py-2 flex items-center justify-between text-xs"
                                    >
                                      <div>
                                        <span className="font-medium text-slate-900">
                                          {item.quantity}× {item.productName}
                                        </span>
                                        <span className="text-slate-500 font-mono ml-2">
                                          {item.sku} · Lot {item.lotNumber} · {item.taxCategory}
                                        </span>
                                      </div>
                                      <div className="font-mono text-slate-900">
                                        ${item.lineSubtotal.toFixed(2)} (+${item.lineTax.toFixed(2)} tax)
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
