import { Timestamp } from 'firebase/firestore';

export type EmployeeRole = 'admin' | 'manager' | 'cashier';
export type EmployeeStatus = 'active' | 'pending' | 'suspended';

export type ProductCategory =
  | 'Produce'
  | 'Dairy & Eggs'
  | 'Bakery'
  | 'Meat & Seafood'
  | 'Pantry'
  | 'Beverages'
  | 'Frozen';

export type ProductUnit = 'each' | 'lb' | 'kg' | 'pack' | 'bottle' | 'box';

export type TaxCategory = 'standard' | 'tax_exempt' | 'prepared' | 'beverage_levy';

export type BatchStatus = 'active' | 'quarantined' | 'depleted' | 'written_off';

export type TaxRateType = 'percentage' | 'flat_per_unit';

export type PaymentMethod = 'card' | 'cash' | 'mobile';
export type SaleStatus = 'completed' | 'voided';

export interface Store {
  id: string;
  name: string;
  code: string;
  address: string;
  timezone: string;
  defaultTaxRate: number;
  isActive: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Employee {
  uid: string;
  displayName: string;
  email: string;
  role: EmployeeRole;
  storeId: string;
  status: EmployeeStatus;
  badgeCode: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface EmployeeInvite {
  id: string;
  email: string;
  displayName: string;
  role: EmployeeRole;
  storeId: string;
  status: 'invited' | 'claimed';
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Product {
  id: string;
  sku: string;
  barcode: string;
  name: string;
  category: ProductCategory;
  unit: ProductUnit;
  price: number;
  costPrice: number;
  taxCategory: TaxCategory;
  reorderLevel: number;
  isActive: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Batch {
  id: string;
  productId: string;
  storeId: string;
  lotNumber: string;
  qtyInitial: number;
  qtyRemaining: number;
  unitCost: number;
  receivedDate: string;
  expiryDate: string;
  status: BatchStatus;
  markdownPct: number;
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface TaxRule {
  id: string;
  name: string;
  code: string;
  rateType: TaxRateType;
  rate: number;
  appliesToTaxCategories: TaxCategory[];
  storeId: string;
  isActive: boolean;
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface TaxBreakdownEntry {
  ruleId: string;
  ruleName: string;
  code: string;
  rateType: TaxRateType;
  rate: number;
  amount: number;
}

export interface Sale {
  id: string;
  receiptNumber: string;
  storeId: string;
  storeName: string;
  cashierId: string;
  cashierName: string;
  paymentMethod: PaymentMethod;
  status: SaleStatus;
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  grandTotal: number;
  itemCount: number;
  taxBreakdown: TaxBreakdownEntry[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface SaleItem {
  id: string;
  saleId: string;
  productId: string;
  productName: string;
  sku: string;
  batchId: string;
  lotNumber: string;
  taxCategory: TaxCategory;
  quantity: number;
  unitPrice: number;
  lineSubtotal: number;
  lineTax: number;
  createdAt: Timestamp;
}

export interface StockTransfer {
  id: string;
  productId: string;
  productName: string;
  fromStoreId: string;
  toStoreId: string;
  sourceBatchId: string;
  destBatchId: string;
  lotNumber: string;
  quantity: number;
  performedBy: string;
  performedByName: string;
  status: 'completed';
  createdAt: Timestamp;
}

export interface CartAllocation {
  batch: Batch;
  quantity: number;
  effectiveUnitPrice: number;
  markdownDiscountPerUnit: number;
}

export interface CartItem {
  product: Product;
  quantity: number;
}

export type AppView =
  | 'pos'
  | 'inventory'
  | 'batches'
  | 'reports'
  | 'tax-export'
  | 'employees';
