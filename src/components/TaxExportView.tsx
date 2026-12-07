import React, { useMemo, useState } from 'react';
import { Calculator, Download, FileSpreadsheet, Plus, Trash2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePosData } from '../context/PosDataContext';
import {
  downloadTextFile,
  escapeCsvCell,
  recalculateSalesWithCustomRules,
} from '../lib/taxEngine';
import { roundCurrency, TAX_CATEGORIES } from '../lib/validation';
import type { TaxCategory, TaxRateType, TaxRule } from '../types/pos';

export function TaxExportView() {
  const { isManagerOrAdmin, isAdmin } = useAuth();
  const {
    stores,
    taxRules,
    sales,
    saleItemsBySaleId,
    loadSaleItems,
    createTaxRule,
    toggleTaxRule,
    deleteTaxRule,
  } = usePosData();

  const [storeScope, setStoreScope] = useState<string>('ALL');
  const [scenarioMode, setScenarioMode] = useState<'configured' | 'custom_override'>('configured');
  const [customRatePct, setCustomRatePct] = useState('7.5');
  const [includeExemptInCustom, setIncludeExemptInCustom] = useState(false);
  const [loadingItems, setLoadingItems] = useState(false);

  // Create Rule Modal
  const [showCreateRule, setShowCreateRule] = useState(false);
  const [ruleName, setRuleName] = useState('');
  const [ruleCode, setRuleCode] = useState('');
  const [ruleType, setRuleType] = useState<TaxRateType>('percentage');
  const [ruleRate, setRuleRate] = useState('5.0');
  const [ruleStoreId, setRuleStoreId] = useState('ALL');
  const [selectedCats, setSelectedCats] = useState<TaxCategory[]>(['standard']);
  const [savingRule, setSavingRule] = useState(false);

  const completedSales = useMemo(() => {
    return sales.filter(
      (s) => s.status === 'completed' && (storeScope === 'ALL' || s.storeId === storeScope)
    );
  }, [sales, storeScope]);

  const effectiveRulesForExport: TaxRule[] = useMemo(() => {
    if (scenarioMode === 'configured') {
      return taxRules.filter((r) => r.isActive);
    }
    const cats: TaxCategory[] = includeExemptInCustom
      ? ['standard', 'prepared', 'beverage_levy', 'tax_exempt']
      : ['standard', 'prepared', 'beverage_levy'];

    return [
      {
        id: 'custom_scenario_rule',
        name: `Custom Tax Calculation (${customRatePct}%)`,
        code: 'CUSTOM-CALC',
        rateType: 'percentage',
        rate: Number(customRatePct) || 0,
        appliesToTaxCategories: cats,
        storeId: storeScope,
        isActive: true,
        createdBy: 'custom',
        createdAt: taxRules[0]?.createdAt,
        updatedAt: taxRules[0]?.updatedAt,
      } as TaxRule,
    ];
  }, [scenarioMode, taxRules, customRatePct, includeExemptInCustom, storeScope]);

  const calculatedRows = useMemo(() => {
    return recalculateSalesWithCustomRules(
      completedSales,
      saleItemsBySaleId,
      effectiveRulesForExport
    );
  }, [completedSales, saleItemsBySaleId, effectiveRulesForExport]);

  const summaryTotals = useMemo(() => {
    const preTax = roundCurrency(
      calculatedRows.reduce((s, r) => s + r.sale.subtotal, 0)
    );
    const taxable = roundCurrency(
      calculatedRows.reduce((s, r) => s + r.taxableSubtotal, 0)
    );
    const exempt = roundCurrency(
      calculatedRows.reduce((s, r) => s + r.taxExemptSubtotal, 0)
    );
    const totalTax = roundCurrency(
      calculatedRows.reduce((s, r) => s + r.recalculatedTaxTotal, 0)
    );
    const grandTotal = roundCurrency(
      calculatedRows.reduce((s, r) => s + r.recalculatedGrandTotal, 0)
    );

    const byRule: Record<string, number> = {};
    for (const rule of effectiveRulesForExport) {
      byRule[rule.id] = roundCurrency(
        calculatedRows.reduce((s, r) => s + (r.recalculatedTaxByRule[rule.id] || 0), 0)
      );
    }

    return { preTax, taxable, exempt, totalTax, grandTotal, byRule };
  }, [calculatedRows, effectiveRulesForExport]);

  const unloadedCount = useMemo(() => {
    return completedSales.filter((s) => !saleItemsBySaleId[s.id]).length;
  }, [completedSales, saleItemsBySaleId]);

  const handleLoadAllLineItems = async () => {
    setLoadingItems(true);
    try {
      await loadSaleItems(completedSales.map((s) => s.id));
    } finally {
      setLoadingItems(false);
    }
  };

  const handleToggleCategory = (cat: TaxCategory) => {
    setSelectedCats((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedCats.length === 0) return;
    setSavingRule(true);
    try {
      await createTaxRule({
        name: ruleName,
        code: ruleCode,
        rateType: ruleType,
        rate: Number(ruleRate) || 0,
        appliesToTaxCategories: selectedCats,
        storeId: ruleStoreId,
      });
      setShowCreateRule(false);
      setRuleName('');
      setRuleCode('');
    } finally {
      setSavingRule(false);
    }
  };

  const handleExportDetailedCsv = async () => {
    if (unloadedCount > 0) {
      await handleLoadAllLineItems();
    }
    const headers = [
      'Receipt Number',
      'Date ISO',
      'Store ID',
      'Store Name',
      'Cashier',
      'Payment Method',
      'Pre-Tax Subtotal',
      'Taxable Subtotal',
      'Tax-Exempt Subtotal',
      ...effectiveRulesForExport.map((r) => `${r.code} (${r.name})`),
      'Calculated Total Tax',
      'Calculated Grand Total',
      'Original POS Tax Recorded',
    ];

    const rows = calculatedRows.map((row) => [
      row.sale.receiptNumber,
      row.sale.createdAt?.toDate ? row.sale.createdAt.toDate().toISOString() : '',
      row.sale.storeId,
      row.sale.storeName,
      row.sale.cashierName,
      row.sale.paymentMethod,
      row.sale.subtotal.toFixed(2),
      row.taxableSubtotal.toFixed(2),
      row.taxExemptSubtotal.toFixed(2),
      ...effectiveRulesForExport.map((r) =>
        (row.recalculatedTaxByRule[r.id] || 0).toFixed(2)
      ),
      row.recalculatedTaxTotal.toFixed(2),
      row.recalculatedGrandTotal.toFixed(2),
      row.sale.taxTotal.toFixed(2),
    ]);

    const csv = [headers, ...rows].map((r) => r.map(escapeCsvCell).join(',')).join('\n');
    downloadTextFile(
      `mercato-custom-tax-ledger-${new Date().toISOString().slice(0, 10)}.csv`,
      csv,
      'text/csv;charset=utf-8'
    );
  };

  const handleExportSummaryCsv = () => {
    const rows = [
      ['Mercato POS Tax Filing Summary'],
      ['Generated At', new Date().toISOString()],
      ['Store Scope', storeScope],
      ['Calculation Mode', scenarioMode],
      ['Completed Transactions', calculatedRows.length],
      [],
      ['Metric', 'Amount ($)'],
      ['Total Pre-Tax Sales', summaryTotals.preTax.toFixed(2)],
      ['Taxable Sales Base', summaryTotals.taxable.toFixed(2)],
      ['Tax-Exempt Sales Base', summaryTotals.exempt.toFixed(2)],
      ['Total Calculated Tax', summaryTotals.totalTax.toFixed(2)],
      ['Total Gross Sales', summaryTotals.grandTotal.toFixed(2)],
      [],
      ['Rule Code', 'Rule Name', 'Rate Type', 'Rate', 'Tax Liability ($)'],
      ...effectiveRulesForExport.map((r) => [
        r.code,
        r.name,
        r.rateType,
        r.rate,
        (summaryTotals.byRule[r.id] || 0).toFixed(2),
      ]),
    ];

    const csv = rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
    downloadTextFile(
      `mercato-tax-filing-summary-${new Date().toISOString().slice(0, 10)}.csv`,
      csv,
      'text/csv;charset=utf-8'
    );
  };

  const handleExportJson = () => {
    const payload = {
      generatedAt: new Date().toISOString(),
      storeScope,
      calculationMode: scenarioMode,
      appliedRules: effectiveRulesForExport.map((r) => ({
        id: r.id,
        code: r.code,
        name: r.name,
        rateType: r.rateType,
        rate: r.rate,
        appliesToTaxCategories: r.appliesToTaxCategories,
        liability: summaryTotals.byRule[r.id] || 0,
      })),
      totals: {
        transactions: calculatedRows.length,
        preTaxSubtotal: summaryTotals.preTax,
        taxableSubtotal: summaryTotals.taxable,
        taxExemptSubtotal: summaryTotals.exempt,
        calculatedTaxTotal: summaryTotals.totalTax,
        calculatedGrandTotal: summaryTotals.grandTotal,
      },
      transactions: calculatedRows.map((r) => ({
        receiptNumber: r.sale.receiptNumber,
        storeId: r.sale.storeId,
        storeName: r.sale.storeName,
        subtotal: r.sale.subtotal,
        taxableSubtotal: r.taxableSubtotal,
        taxExemptSubtotal: r.taxExemptSubtotal,
        recalculatedTaxTotal: r.recalculatedTaxTotal,
        recalculatedGrandTotal: r.recalculatedGrandTotal,
        taxByRule: r.recalculatedTaxByRule,
      })),
    };
    downloadTextFile(
      `mercato-tax-export-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8'
    );
  };

  return (
    <div className="space-y-6">
      {/* Configured Tax Rules */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Active Register Tax Rules
            </h2>
            <p className="text-xs text-slate-500">
              Rules automatically applied at POS checkout and available for ledger exports.
            </p>
          </div>
          {isManagerOrAdmin && (
            <button
              type="button"
              onClick={() => setShowCreateRule(true)}
              className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white text-xs font-medium rounded-lg hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add Tax Rule
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-4">Code · Name</th>
                <th className="py-2.5 px-4">Rate</th>
                <th className="py-2.5 px-4">Tax Categories</th>
                <th className="py-2.5 px-4">Store Scope</th>
                <th className="py-2.5 px-4">Status</th>
                {isManagerOrAdmin && <th className="py-2.5 px-4 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {taxRules.map((rule) => (
                <tr key={rule.id}>
                  <td className="py-3 px-4">
                    <span className="font-mono text-xs font-semibold text-slate-900 mr-2">
                      {rule.code}
                    </span>
                    <span className="text-slate-800">{rule.name}</span>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-900">
                    {rule.rateType === 'percentage'
                      ? `${rule.rate.toFixed(2)}%`
                      : `$${rule.rate.toFixed(2)} / unit`}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600">
                    {rule.appliesToTaxCategories.join(', ')}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-700">
                    {rule.storeId === 'ALL'
                      ? 'All Locations'
                      : stores.find((s) => s.id === rule.storeId)?.name ?? rule.storeId}
                  </td>
                  <td className="py-3 px-4 text-xs">
                    <span className={rule.isActive ? 'text-emerald-700 font-medium' : 'text-slate-400'}>
                      {rule.isActive ? 'Active' : 'Disabled'}
                    </span>
                  </td>
                  {isManagerOrAdmin && (
                    <td className="py-3 px-4 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => toggleTaxRule(rule)}
                        className="px-2.5 py-1 text-xs font-medium border border-slate-200 rounded-md text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        {rule.isActive ? 'Disable' : 'Enable'}
                      </button>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => deleteTaxRule(rule.id)}
                          className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer align-middle"
                          aria-label="Delete tax rule"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Custom Tax Calculation & Export Workbench */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <Calculator className="w-5 h-5 text-emerald-700 shrink-0" />
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Custom Tax Calculation & Export Workbench
              </h2>
              <p className="text-xs text-slate-500">
                Recalculate tax liabilities across transactions using configured rules or a custom scenario rate.
              </p>
            </div>
          </div>

          {unloadedCount > 0 && (
            <button
              type="button"
              disabled={loadingItems}
              onClick={handleLoadAllLineItems}
              className="px-3.5 py-2 bg-amber-50 border border-amber-300 text-amber-900 text-xs font-medium rounded-lg hover:bg-amber-100 cursor-pointer whitespace-nowrap"
            >
              {loadingItems
                ? 'Loading Line Items...'
                : `Load Itemized Lines (${unloadedCount} orders)`}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Store Location Scope
            </label>
            <select
              value={storeScope}
              onChange={(e) => setStoreScope(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">All Store Locations</option>
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Calculation Mode
            </label>
            <select
              value={scenarioMode}
              onChange={(e) =>
                setScenarioMode(e.target.value as 'configured' | 'custom_override')
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="configured">Active Register Tax Rules</option>
              <option value="custom_override">Custom Rate Scenario (What-If)</option>
            </select>
          </div>

          {scenarioMode === 'custom_override' && (
            <div className="flex items-end gap-3">
              <div className="flex-1">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Custom Rate (%)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  value={customRatePct}
                  onChange={(e) => setCustomRatePct(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700 pb-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeExemptInCustom}
                  onChange={(e) => setIncludeExemptInCustom(e.target.checked)}
                />
                Include Exempt
              </label>
            </div>
          )}
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
          <div className="border border-slate-200 rounded-lg p-3.5">
            <p className="text-xs text-slate-500">Taxable Base</p>
            <p className="font-mono text-lg font-semibold text-slate-900">
              ${summaryTotals.taxable.toFixed(2)}
            </p>
          </div>
          <div className="border border-slate-200 rounded-lg p-3.5">
            <p className="text-xs text-slate-500">Tax-Exempt Base</p>
            <p className="font-mono text-lg font-semibold text-slate-900">
              ${summaryTotals.exempt.toFixed(2)}
            </p>
          </div>
          <div className="border border-slate-200 rounded-lg p-3.5">
            <p className="text-xs text-slate-500">Calculated Tax Liability</p>
            <p className="font-mono text-lg font-semibold text-emerald-700">
              ${summaryTotals.totalTax.toFixed(2)}
            </p>
          </div>
          <div className="border border-slate-200 rounded-lg p-3.5">
            <p className="text-xs text-slate-500">Recalculated Gross</p>
            <p className="font-mono text-lg font-semibold text-slate-900">
              ${summaryTotals.grandTotal.toFixed(2)}
            </p>
          </div>
        </div>

        {/* Export Action Bar */}
        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="button"
            disabled={calculatedRows.length === 0}
            onClick={handleExportDetailedCsv}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-700 text-white text-xs font-semibold rounded-lg hover:bg-emerald-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Export Detailed Tax Ledger (.CSV)
          </button>
          <button
            type="button"
            disabled={calculatedRows.length === 0}
            onClick={handleExportSummaryCsv}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-slate-900 text-white text-xs font-medium rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Export Tax Filing Summary (.CSV)
          </button>
          <button
            type="button"
            disabled={calculatedRows.length === 0}
            onClick={handleExportJson}
            className="inline-flex items-center gap-2 px-4 py-2.5 border border-slate-300 text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Export Accounting (.JSON)
          </button>
        </div>

        {/* Preview Table */}
        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-2.5 px-3">Receipt</th>
                <th className="py-2.5 px-3">Store</th>
                <th className="py-2.5 px-3 text-right">Pre-Tax</th>
                <th className="py-2.5 px-3 text-right">Taxable</th>
                <th className="py-2.5 px-3 text-right">Exempt</th>
                <th className="py-2.5 px-3 text-right">Calc. Tax</th>
                <th className="py-2.5 px-3 text-right">Calc. Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {calculatedRows.slice(0, 20).map((row) => (
                <tr key={row.sale.id}>
                  <td className="py-2.5 px-3 font-mono font-medium text-slate-900">
                    {row.sale.receiptNumber}
                  </td>
                  <td className="py-2.5 px-3 text-slate-700">{row.sale.storeName}</td>
                  <td className="py-2.5 px-3 text-right font-mono">${row.sale.subtotal.toFixed(2)}</td>
                  <td className="py-2.5 px-3 text-right font-mono">${row.taxableSubtotal.toFixed(2)}</td>
                  <td className="py-2.5 px-3 text-right font-mono">${row.taxExemptSubtotal.toFixed(2)}</td>
                  <td className="py-2.5 px-3 text-right font-mono font-semibold text-emerald-700">
                    ${row.recalculatedTaxTotal.toFixed(2)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-900">
                    ${row.recalculatedGrandTotal.toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Tax Rule Modal */}
      {showCreateRule && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Create Custom Tax Rule
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateRule(false)}
                className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateRule} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Rule Name</label>
                  <input
                    required
                    maxLength={80}
                    value={ruleName}
                    onChange={(e) => setRuleName(e.target.value)}
                    placeholder="City Sustainability Levy"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Ledger Code</label>
                  <input
                    required
                    maxLength={24}
                    value={ruleCode}
                    onChange={(e) => setRuleCode(e.target.value)}
                    placeholder="CITY-LEVY"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Rate Type</label>
                  <select
                    value={ruleType}
                    onChange={(e) => setRuleType(e.target.value as TaxRateType)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="percentage">Percentage (%)</option>
                    <option value="flat_per_unit">Flat Fee ($ / unit)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {ruleType === 'percentage' ? 'Rate (%)' : 'Fee per Unit ($)'}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    required
                    value={ruleRate}
                    onChange={(e) => setRuleRate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Store Scope</label>
                <select
                  value={ruleStoreId}
                  onChange={(e) => setRuleStoreId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">All Store Locations</option>
                  {stores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-2">
                  Applies to Product Tax Categories
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {TAX_CATEGORIES.map((cat) => (
                    <label
                      key={cat.value}
                      className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selectedCats.includes(cat.value)}
                        onChange={() => handleToggleCategory(cat.value)}
                      />
                      {cat.label}
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateRule(false)}
                  className="px-4 py-2 border border-slate-200 text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingRule || selectedCats.length === 0}
                  className="px-4 py-2 bg-emerald-700 text-white text-xs font-medium rounded-lg hover:bg-emerald-800 cursor-pointer"
                >
                  {savingRule ? 'Saving...' : 'Create Tax Rule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
