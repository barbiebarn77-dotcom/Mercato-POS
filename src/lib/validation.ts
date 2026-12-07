import type {
  BatchStatus,
  EmployeeRole,
  ProductCategory,
  ProductUnit,
  TaxCategory,
  TaxRateType,
} from '../types/pos';

/**
 * Validation constants synchronized with firebase-blueprint.json & firestore.rules.
 */
export const BLUEPRINT_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_\-]+$/,
  MAX_ID_LEN: 64,
  MAX_UID_LEN: 128,
  STORE_NAME_MAX: 80,
  STORE_CODE_MAX: 16,
  STORE_ADDRESS_MAX: 160,
  STORE_TIMEZONE_MAX: 64,
  EMPLOYEE_NAME_MAX: 80,
  EMPLOYEE_EMAIL_MAX: 120,
  BADGE_CODE_MAX: 24,
  SKU_MAX: 32,
  BARCODE_MAX: 32,
  PRODUCT_NAME_MAX: 100,
  LOT_NUMBER_MAX: 40,
  DATE_STR_MAX: 16,
  TAX_RULE_NAME_MAX: 80,
  TAX_RULE_CODE_MAX: 24,
  TAX_CATEGORIES_MAX: 10,
  RECEIPT_NUMBER_MAX: 32,
  TAX_BREAKDOWN_MAX: 10,
} as const;

export const PRODUCT_CATEGORIES: ProductCategory[] = [
  'Produce',
  'Dairy & Eggs',
  'Bakery',
  'Meat & Seafood',
  'Pantry',
  'Beverages',
  'Frozen',
];

export const PRODUCT_UNITS: ProductUnit[] = [
  'each',
  'lb',
  'kg',
  'pack',
  'bottle',
  'box',
];

export const TAX_CATEGORIES: { value: TaxCategory; label: string }[] = [
  { value: 'standard', label: 'Standard Grocery' },
  { value: 'tax_exempt', label: 'Fresh / Tax-Exempt' },
  { value: 'prepared', label: 'Prepared / Deli' },
  { value: 'beverage_levy', label: 'Beverage / Container Levy' },
];

export const EMPLOYEE_ROLES: EmployeeRole[] = ['admin', 'manager', 'cashier'];

export const BATCH_STATUSES: BatchStatus[] = [
  'active',
  'quarantined',
  'depleted',
  'written_off',
];

export const TAX_RATE_TYPES: TaxRateType[] = ['percentage', 'flat_per_unit'];

export function sanitizeId(raw: string, maxLen = BLUEPRINT_LIMITS.MAX_ID_LEN): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_\-]/g, '_');
  const sliced = cleaned.slice(0, maxLen);
  return sliced.length > 0 ? sliced : `id_${Date.now()}`;
}

export function generateSafeId(prefix: string): string {
  const random = Math.random().toString(36).slice(2, 8);
  return sanitizeId(`${prefix}_${Date.now()}_${random}`);
}

export function clampString(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function emailToInviteId(email: string): string {
  const normalized = email.trim().toLowerCase().replace(/[^a-z0-9_\-]/g, '_');
  return `inv_${normalized}`.slice(0, 128);
}

export function isValidIdString(value: string): boolean {
  return value.length >= 1 && value.length <= 128 && BLUEPRINT_LIMITS.ID_PATTERN.test(value);
}
