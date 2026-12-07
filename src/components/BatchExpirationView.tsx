import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  PackagePlus,
  ShieldAlert,
  Tag,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePosData } from '../context/PosDataContext';
import { daysUntilExpiry, getBatchExpiryHealth } from '../lib/taxEngine';
import type { Batch } from '../types/pos';

type ExpiryFilter = 'all' | 'expired' | 'expiring_soon' | 'healthy' | 'inactive';

export function BatchExpirationView() {
  const { isManagerOrAdmin } = useAuth();
  const {
    stores,
    products,
    batches,
    activeStoreId,
    receiveNewBatch,
    updateBatchControl,
  } = usePosData();

  const [filter, setFilter] = useState<ExpiryFilter>('all');
  const [storeScope, setStoreScope] = useState<string>('ALL');
  const [showReceiveModal, setShowReceiveModal] = useState(false);

  // Receive batch state
  const [productId, setProductId] = useState('');
  const [storeId, setStoreId] = useState(activeStoreId);
  const [lotNumber, setLotNumber] = useState('');
  const [qtyInitial, setQtyInitial] = useState('24');
  const [unitCost, setUnitCost] = useState('3.00');
  const [expiryDate, setExpiryDate] = useState('');
  const [markdownPct, setMarkdownPct] = useState('0');
  const [saving, setSaving] = useState(false);

  const enrichedBatches = useMemo(() => {
    return batches
      .filter((b) => storeScope === 'ALL' || b.storeId === storeScope)
      .map((batch) => {
        const product = products.find((p) => p.id === batch.productId);
        const store = stores.find((s) => s.id === batch.storeId);
        const daysLeft = daysUntilExpiry(batch.expiryDate);
        const health = getBatchExpiryHealth(batch);
        return { batch, product, store, daysLeft, health };
      })
      .filter((entry) => {
        const isActive = entry.batch.status === 'active' && entry.batch.qtyRemaining > 0;
        if (filter === 'inactive') return !isActive;
        if (filter === 'expired') return isActive && entry.health === 'expired';
        if (filter === 'expiring_soon') return isActive && entry.health === 'expiring_soon';
        if (filter === 'healthy') return isActive && entry.health === 'healthy';
        return true;
      });
  }, [batches, products, stores, storeScope, filter]);

  const counts = useMemo(() => {
    const scoped = batches.filter((b) => storeScope === 'ALL' || b.storeId === storeScope);
    let expired = 0;
    let expiringSoon = 0;
    let healthy = 0;
    let unitsAtRisk = 0;

    for (const b of scoped) {
      if (b.status !== 'active' || b.qtyRemaining <= 0) continue;
      const h = getBatchExpiryHealth(b);
      if (h === 'expired') {
        expired += 1;
        unitsAtRisk += b.qtyRemaining;
      } else if (h === 'expiring_soon') {
        expiringSoon += 1;
        unitsAtRisk += b.qtyRemaining;
      } else {
        healthy += 1;
      }
    }
    return { expired, expiringSoon, healthy, unitsAtRisk };
  }, [batches, storeScope]);

  const openReceiveModal = () => {
    const firstProd = products[0];
    const defaultExp = new Date();
    defaultExp.setDate(defaultExp.getDate() + 14);
    setProductId(firstProd?.id ?? '');
    setStoreId(activeStoreId || stores[0]?.id || '');
    setLotNumber(`LOT-${String(Date.now()).slice(-6)}`);
    setQtyInitial('24');
    setUnitCost(firstProd ? firstProd.costPrice.toFixed(2) : '2.50');
    setExpiryDate(defaultExp.toISOString().slice(0, 10));
    setMarkdownPct('0');
    setShowReceiveModal(true);
  };

  const handleReceiveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productId || !storeId) return;
    setSaving(true);
    try {
      await receiveNewBatch({
        productId,
        storeId,
        lotNumber,
        qtyInitial: Number(qtyInitial) || 1,
        unitCost: Number(unitCost) || 0,
        expiryDate,
        markdownPct: Number(markdownPct) || 0,
      });
      setShowReceiveModal(false);
    } finally {
      setSaving(false);
    }
  };

  const applyMarkdown = async (batch: Batch, pct: number) => {
    await updateBatchControl(batch.id, { markdownPct: pct });
  };

  const quarantineOrWriteOff = async (batch: Batch, status: 'quarantined' | 'written_off') => {
    await updateBatchControl(batch.id, { status });
  };

  return (
    <div className="space-y-6">
      {/* Expiration Risk Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Expired Active Batches</p>
          <p className="font-mono text-2xl font-semibold text-red-700">{counts.expired}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Expiring Within 7 Days</p>
          <p className="font-mono text-2xl font-semibold text-amber-700">{counts.expiringSoon}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Healthy Active Batches</p>
          <p className="font-mono text-2xl font-semibold text-emerald-700">{counts.healthy}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 mb-1">Units At-Risk / Expired</p>
          <p className="font-mono text-2xl font-semibold text-slate-900">{counts.unitsAtRisk}</p>
        </div>
      </div>

      {/* Filter & Receive Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'all', label: 'All Batches' },
              { id: 'expired', label: 'Expired' },
              { id: 'expiring_soon', label: 'Expiring ≤ 7d' },
              { id: 'healthy', label: 'Healthy' },
              { id: 'inactive', label: 'Quarantined / Depleted' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                filter === tab.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <select
            value={storeScope}
            onChange={(e) => setStoreScope(e.target.value)}
            className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">All Store Locations</option>
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.code})
              </option>
            ))}
          </select>

          {isManagerOrAdmin && (
            <button
              type="button"
              disabled={products.length === 0 || stores.length === 0}
              onClick={openReceiveModal}
              className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-700 text-white text-xs font-medium rounded-lg hover:bg-emerald-800 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <PackagePlus className="w-4 h-4" />
              Receive Batch
            </button>
          )}
        </div>
      </div>

      {/* Batch Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="py-3 px-4">Lot Number</th>
                <th className="py-3 px-4">Product</th>
                <th className="py-3 px-4">Store</th>
                <th className="py-3 px-4">Expiry Date</th>
                <th className="py-3 px-4 text-right">Stock</th>
                <th className="py-3 px-4 text-right">Markdown</th>
                <th className="py-3 px-4">Condition</th>
                {isManagerOrAdmin && <th className="py-3 px-4 text-right">Controls</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {enrichedBatches.length === 0 ? (
                <tr>
                  <td colSpan={isManagerOrAdmin ? 8 : 7} className="py-10 text-center text-xs text-slate-500">
                    No batches match the selected expiration filter.
                  </td>
                </tr>
              ) : (
                enrichedBatches.map(({ batch, product, store, daysLeft, health }) => {
                  const isActive = batch.status === 'active' && batch.qtyRemaining > 0;
                  return (
                    <tr key={batch.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs font-medium text-slate-900">
                        {batch.lotNumber}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900">
                          {product?.name ?? batch.productId}
                        </p>
                        <p className="font-mono text-xs text-slate-500">
                          {product?.sku ?? ''} · Cost ${batch.unitCost.toFixed(2)}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">
                        {store?.name ?? batch.storeId}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-900">
                        {batch.expiryDate}{' '}
                        <span className="text-slate-500">
                          ({daysLeft < 0 ? `${Math.abs(daysLeft)}d ago` : `${daysLeft}d left`})
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-slate-900">
                        {batch.qtyRemaining} / {batch.qtyInitial}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-slate-700">
                        {batch.markdownPct > 0 ? `-${batch.markdownPct}%` : '—'}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        {!isActive ? (
                          <span className="inline-flex items-center gap-1.5 text-slate-500">
                            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                            {batch.status}
                          </span>
                        ) : health === 'expired' ? (
                          <span className="inline-flex items-center gap-1.5 font-medium text-red-700">
                            <AlertOctagon className="w-3.5 h-3.5 shrink-0" />
                            Expired (Blocked at POS)
                          </span>
                        ) : health === 'expiring_soon' ? (
                          <span className="inline-flex items-center gap-1.5 font-medium text-amber-700">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            Expiring Soon
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            Healthy
                          </span>
                        )}
                      </td>
                      {isManagerOrAdmin && (
                        <td className="py-3 px-4 text-right">
                          {isActive ? (
                            <div className="inline-flex items-center gap-2">
                              {health !== 'expired' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    applyMarkdown(batch, batch.markdownPct >= 30 ? 0 : 30)
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-slate-200 rounded-md text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                                >
                                  <Tag className="w-3 h-3" />
                                  {batch.markdownPct >= 30 ? 'Clear Discount' : '30% Off'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  quarantineOrWriteOff(
                                    batch,
                                    health === 'expired' ? 'written_off' : 'quarantined'
                                  )
                                }
                                className="px-2.5 py-1 text-xs font-medium border border-red-200 text-red-700 rounded-md hover:bg-red-50 cursor-pointer whitespace-nowrap"
                              >
                                {health === 'expired' ? 'Write Off' : 'Quarantine'}
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">Closed</span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Receive Batch Modal */}
      {showReceiveModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Receive New Inventory Batch
              </h3>
              <button
                type="button"
                onClick={() => setShowReceiveModal(false)}
                className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleReceiveSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Product</label>
                <select
                  value={productId}
                  onChange={(e) => {
                    setProductId(e.target.value);
                    const p = products.find((item) => item.id === e.target.value);
                    if (p) setUnitCost(p.costPrice.toFixed(2));
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Store Location</label>
                <select
                  value={storeId}
                  onChange={(e) => setStoreId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {stores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Lot Number</label>
                  <input
                    required
                    maxLength={40}
                    value={lotNumber}
                    onChange={(e) => setLotNumber(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Expiry Date</label>
                  <input
                    type="date"
                    required
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Quantity</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={qtyInitial}
                    onChange={(e) => setQtyInitial(e.target.value)}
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
                    value={unitCost}
                    onChange={(e) => setUnitCost(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Markdown (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="90"
                    required
                    value={markdownPct}
                    onChange={(e) => setMarkdownPct(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowReceiveModal(false)}
                  className="px-4 py-2 border border-slate-200 text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 bg-emerald-700 text-white text-xs font-medium rounded-lg hover:bg-emerald-800 cursor-pointer"
                >
                  {saving ? 'Logging Batch...' : 'Save Batch'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
