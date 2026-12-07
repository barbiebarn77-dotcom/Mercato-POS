import type {
  Batch,
  CartAllocation,
  Product,
  Sale,
  SaleItem,
  TaxBreakdownEntry,
  TaxCategory,
  TaxRule,
} from '../types/pos';
import { roundCurrency } from './validation';

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function daysUntilExpiry(expiryDate: string, referenceDate = getTodayIsoDate()): number {
  const exp = new Date(`${expiryDate}T00:00:00Z`).getTime();
  const ref = new Date(`${referenceDate}T00:00:00Z`).getTime();
  if (Number.isNaN(exp) || Number.isNaN(ref)) return 0;
  return Math.round((exp - ref) / (1000 * 60 * 60 * 24));
}

export type ExpiryHealth = 'expired' | 'expiring_soon' | 'healthy';

export function getBatchExpiryHealth(batch: Batch): ExpiryHealth {
  const days = daysUntilExpiry(batch.expiryDate);
  if (days < 0) return 'expired';
  if (days <= 7) return 'expiring_soon';
  return 'healthy';
}

/**
 * FEFO (First Expired, First Out) allocator for POS checkout.
 * Only draws from active, non-expired batches with qtyRemaining > 0 at the active store.
 */
export function allocateBatchesFEFO(
  product: Product,
  requestedQty: number,
  storeId: string,
  allBatches: Batch[]
): { allocations: CartAllocation[]; availableQty: number; shortfall: number } {
  const today = getTodayIsoDate();
  const eligible = allBatches
    .filter(
      (b) =>
        b.storeId === storeId &&
        b.productId === product.id &&
        b.status === 'active' &&
        b.qtyRemaining > 0 &&
        b.expiryDate >= today
    )
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));

  const availableQty = eligible.reduce((sum, b) => sum + b.qtyRemaining, 0);
  let remainingToPick = requestedQty;
  const allocations: CartAllocation[] = [];

  for (const batch of eligible) {
    if (remainingToPick <= 0) break;
    const take = Math.min(batch.qtyRemaining, remainingToPick);
    const discountRate = (batch.markdownPct || 0) / 100;
    const effectiveUnitPrice = roundCurrency(product.price * (1 - discountRate));
    const markdownDiscountPerUnit = roundCurrency(product.price - effectiveUnitPrice);

    allocations.push({
      batch,
      quantity: take,
      effectiveUnitPrice,
      markdownDiscountPerUnit,
    });
    remainingToPick -= take;
  }

  return {
    allocations,
    availableQty,
    shortfall: Math.max(0, remainingToPick),
  };
}

export interface TaxLineInput {
  taxCategory: TaxCategory;
  quantity: number;
  lineSubtotal: number;
}

export function calculateTaxesForLines(
  lines: TaxLineInput[],
  storeId: string,
  taxRules: TaxRule[]
): {
  taxTotal: number;
  taxBreakdown: TaxBreakdownEntry[];
  lineTaxes: number[];
} {
  const applicableRules = taxRules
    .filter((r) => r.isActive && (r.storeId === 'ALL' || r.storeId === storeId))
    .slice(0, 10);

  const ruleTotals = new Map<string, TaxBreakdownEntry>();
  for (const rule of applicableRules) {
    ruleTotals.set(rule.id, {
      ruleId: rule.id,
      ruleName: rule.name,
      code: rule.code,
      rateType: rule.rateType,
      rate: rule.rate,
      amount: 0,
    });
  }

  const lineTaxes = lines.map((line) => {
    let lineTax = 0;
    for (const rule of applicableRules) {
      if (!rule.appliesToTaxCategories.includes(line.taxCategory)) continue;
      let delta = 0;
      if (rule.rateType === 'percentage') {
        delta = roundCurrency(line.lineSubtotal * (rule.rate / 100));
      } else {
        delta = roundCurrency(line.quantity * rule.rate);
      }
      lineTax = roundCurrency(lineTax + delta);
      const entry = ruleTotals.get(rule.id);
      if (entry) {
        entry.amount = roundCurrency(entry.amount + delta);
      }
    }
    return lineTax;
  });

  const taxBreakdown = Array.from(ruleTotals.values()).filter((e) => e.amount > 0 || e.rate === 0);
  const taxTotal = roundCurrency(lineTaxes.reduce((sum, t) => sum + t, 0));

  return {
    taxTotal,
    taxBreakdown: taxBreakdown.slice(0, 10),
    lineTaxes,
  };
}

export interface CustomTaxCalculationRow {
  sale: Sale;
  items: SaleItem[];
  taxableSubtotal: number;
  taxExemptSubtotal: number;
  recalculatedTaxByRule: Record<string, number>;
  recalculatedTaxTotal: number;
  recalculatedGrandTotal: number;
}

export function recalculateSalesWithCustomRules(
  sales: Sale[],
  saleItemsBySaleId: Record<string, SaleItem[]>,
  customRules: TaxRule[]
): CustomTaxCalculationRow[] {
  const activeCustomRules = customRules.filter((r) => r.isActive);

  return sales.map((sale) => {
    const items = saleItemsBySaleId[sale.id] || [];
    const ruleTotals: Record<string, number> = {};
    for (const r of activeCustomRules) {
      ruleTotals[r.id] = 0;
    }

    let taxableSubtotal = 0;
    let taxExemptSubtotal = 0;
    let recalculatedTaxTotal = 0;

    if (items.length > 0) {
      for (const item of items) {
        if (item.taxCategory === 'tax_exempt') {
          taxExemptSubtotal = roundCurrency(taxExemptSubtotal + item.lineSubtotal);
        } else {
          taxableSubtotal = roundCurrency(taxableSubtotal + item.lineSubtotal);
        }

        for (const rule of activeCustomRules) {
          if (rule.storeId !== 'ALL' && rule.storeId !== sale.storeId) continue;
          if (!rule.appliesToTaxCategories.includes(item.taxCategory)) continue;

          const delta =
            rule.rateType === 'percentage'
              ? roundCurrency(item.lineSubtotal * (rule.rate / 100))
              : roundCurrency(item.quantity * rule.rate);

          ruleTotals[rule.id] = roundCurrency((ruleTotals[rule.id] || 0) + delta);
          recalculatedTaxTotal = roundCurrency(recalculatedTaxTotal + delta);
        }
      }
    } else {
      // Fallback if sale items haven't been loaded: apply rules matching 'standard'
      taxableSubtotal = sale.subtotal;
      for (const rule of activeCustomRules) {
        if (rule.storeId !== 'ALL' && rule.storeId !== sale.storeId) continue;
        if (!rule.appliesToTaxCategories.includes('standard')) continue;
        const delta =
          rule.rateType === 'percentage'
            ? roundCurrency(sale.subtotal * (rule.rate / 100))
            : roundCurrency(sale.itemCount * rule.rate);
        ruleTotals[rule.id] = roundCurrency((ruleTotals[rule.id] || 0) + delta);
        recalculatedTaxTotal = roundCurrency(recalculatedTaxTotal + delta);
      }
    }

    return {
      sale,
      items,
      taxableSubtotal,
      taxExemptSubtotal,
      recalculatedTaxByRule: ruleTotals,
      recalculatedTaxTotal,
      recalculatedGrandTotal: roundCurrency(sale.subtotal + recalculatedTaxTotal),
    };
  });
}

export function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
