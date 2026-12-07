import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import { getTodayIsoDate } from './taxEngine';
import type { ProductCategory, ProductUnit, TaxCategory } from '../types/pos';

function offsetIsoDate(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export async function seedStoreData(user: User): Promise<void> {
  const uid = user.uid;
  const today = getTodayIsoDate();

  const stores = [
    {
      id: 'store_downtown',
      name: 'Downtown Flagship',
      code: 'STR-01',
      address: '420 Market Street, Suite 100',
      timezone: 'America/Los_Angeles',
      defaultTaxRate: 8.25,
      isActive: true,
    },
    {
      id: 'store_northside',
      name: 'Northside Market',
      code: 'STR-02',
      address: '1180 Cedar Avenue',
      timezone: 'America/Los_Angeles',
      defaultTaxRate: 7.75,
      isActive: true,
    },
    {
      id: 'store_harbor',
      name: 'Harbor Fresh',
      code: 'STR-03',
      address: '88 Pier Boulevard',
      timezone: 'America/Los_Angeles',
      defaultTaxRate: 8.5,
      isActive: true,
    },
  ];

  const products: {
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
  }[] = [
    {
      id: 'prod_honeycrisp',
      sku: 'PRO-101',
      barcode: '890101001',
      name: 'Organic Honeycrisp Apples',
      category: 'Produce',
      unit: 'lb',
      price: 2.99,
      costPrice: 1.55,
      taxCategory: 'tax_exempt',
      reorderLevel: 25,
    },
    {
      id: 'prod_avocado',
      sku: 'PRO-102',
      barcode: '890101002',
      name: 'Hass Avocados (4-Pack)',
      category: 'Produce',
      unit: 'pack',
      price: 5.49,
      costPrice: 3.1,
      taxCategory: 'tax_exempt',
      reorderLevel: 18,
    },
    {
      id: 'prod_wholemilk',
      sku: 'DRY-201',
      barcode: '890201001',
      name: 'Grass-Fed Whole Milk (1 Gal)',
      category: 'Dairy & Eggs',
      unit: 'bottle',
      price: 6.29,
      costPrice: 3.9,
      taxCategory: 'tax_exempt',
      reorderLevel: 20,
    },
    {
      id: 'prod_eggs',
      sku: 'DRY-202',
      barcode: '890201002',
      name: 'Pasture-Raised Brown Eggs (12ct)',
      category: 'Dairy & Eggs',
      unit: 'box',
      price: 5.99,
      costPrice: 3.4,
      taxCategory: 'tax_exempt',
      reorderLevel: 24,
    },
    {
      id: 'prod_sourdough',
      sku: 'BAK-301',
      barcode: '890301001',
      name: 'Artisan Country Sourdough Loaf',
      category: 'Bakery',
      unit: 'each',
      price: 6.5,
      costPrice: 2.7,
      taxCategory: 'tax_exempt',
      reorderLevel: 12,
    },
    {
      id: 'prod_rotisserie',
      sku: 'DEL-302',
      barcode: '890301002',
      name: 'Herb Roasted Prepared Chicken',
      category: 'Meat & Seafood',
      unit: 'each',
      price: 11.99,
      costPrice: 6.4,
      taxCategory: 'prepared',
      reorderLevel: 10,
    },
    {
      id: 'prod_salmon',
      sku: 'SEA-401',
      barcode: '890401001',
      name: 'Wild Sockeye Salmon Fillet',
      category: 'Meat & Seafood',
      unit: 'lb',
      price: 15.99,
      costPrice: 10.2,
      taxCategory: 'tax_exempt',
      reorderLevel: 14,
    },
    {
      id: 'prod_oliveoil',
      sku: 'PAN-501',
      barcode: '890501001',
      name: 'Cold-Pressed Extra Virgin Olive Oil',
      category: 'Pantry',
      unit: 'bottle',
      price: 14.49,
      costPrice: 8.6,
      taxCategory: 'standard',
      reorderLevel: 15,
    },
    {
      id: 'prod_pasta',
      sku: 'PAN-502',
      barcode: '890501002',
      name: 'Bronze-Die Rigatoni Pasta',
      category: 'Pantry',
      unit: 'box',
      price: 3.49,
      costPrice: 1.45,
      taxCategory: 'standard',
      reorderLevel: 30,
    },
    {
      id: 'prod_kombucha',
      sku: 'BEV-601',
      barcode: '890601001',
      name: 'Ginger Lemon Kombucha (16oz)',
      category: 'Beverages',
      unit: 'bottle',
      price: 4.29,
      costPrice: 2.1,
      taxCategory: 'beverage_levy',
      reorderLevel: 24,
    },
    {
      id: 'prod_sparkling',
      sku: 'BEV-602',
      barcode: '890601002',
      name: 'Mineral Sparkling Water (8-Pack)',
      category: 'Beverages',
      unit: 'pack',
      price: 7.99,
      costPrice: 4.25,
      taxCategory: 'beverage_levy',
      reorderLevel: 16,
    },
    {
      id: 'prod_gelato',
      sku: 'FRZ-701',
      barcode: '890701001',
      name: 'Tahitian Vanilla Bean Gelato',
      category: 'Frozen',
      unit: 'each',
      price: 6.99,
      costPrice: 3.5,
      taxCategory: 'standard',
      reorderLevel: 15,
    },
  ];

  const taxRules = [
    {
      id: 'tax_state_std',
      name: 'State Retail Sales Tax',
      code: 'ST-TAX',
      rateType: 'percentage',
      rate: 6.5,
      appliesToTaxCategories: ['standard', 'prepared', 'beverage_levy'],
      storeId: 'ALL',
      isActive: true,
    },
    {
      id: 'tax_prepared_surtax',
      name: 'Prepared Food Local Surtax',
      code: 'PREP-2',
      rateType: 'percentage',
      rate: 2.0,
      appliesToTaxCategories: ['prepared'],
      storeId: 'ALL',
      isActive: true,
    },
    {
      id: 'tax_bottle_crv',
      name: 'Beverage Container Deposit',
      code: 'CRV-10',
      rateType: 'flat_per_unit',
      rate: 0.1,
      appliesToTaxCategories: ['beverage_levy'],
      storeId: 'ALL',
      isActive: true,
    },
    {
      id: 'tax_fresh_exempt',
      name: 'Fresh Grocery Exemption',
      code: 'EXEMPT',
      rateType: 'percentage',
      rate: 0,
      appliesToTaxCategories: ['tax_exempt'],
      storeId: 'ALL',
      isActive: true,
    },
  ];

  // Phase 1 Batch: Stores, Products, Tax Rules, Admin Profile
  try {
    const batch1 = writeBatch(db);
    for (const s of stores) {
      batch1.set(doc(db, 'stores', s.id), {
        ...s,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const p of products) {
      batch1.set(doc(db, 'products', p.id), {
        ...p,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const r of taxRules) {
      batch1.set(doc(db, 'taxRules', r.id), {
        ...r,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch1.set(
      doc(db, 'employees', uid),
      {
        uid,
        displayName: user.displayName || 'Store Administrator',
        email: user.email || '',
        role: 'admin',
        storeId: 'store_downtown',
        status: 'active',
        badgeCode: 'ADM-001',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    await batch1.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'stores/products/taxRules');
  }

  // Phase 2 Batch: Lot-tracked Batches across all 3 stores (requires parent docs to exist)
  const batches = [
    // Downtown Flagship
    { id: 'bat_dt_apple_1', productId: 'prod_honeycrisp', storeId: 'store_downtown', lotNumber: 'LOT-HC-26A', qtyInitial: 60, qtyRemaining: 42, unitCost: 1.55, receivedDate: offsetIsoDate(-5), expiryDate: offsetIsoDate(12), status: 'active', markdownPct: 0 },
    { id: 'bat_dt_avocado_1', productId: 'prod_avocado', storeId: 'store_downtown', lotNumber: 'LOT-AV-26B', qtyInitial: 30, qtyRemaining: 9, unitCost: 3.1, receivedDate: offsetIsoDate(-6), expiryDate: offsetIsoDate(3), status: 'active', markdownPct: 20 },
    { id: 'bat_dt_milk_exp', productId: 'prod_wholemilk', storeId: 'store_downtown', lotNumber: 'LOT-MK-26X', qtyInitial: 20, qtyRemaining: 4, unitCost: 3.9, receivedDate: offsetIsoDate(-14), expiryDate: offsetIsoDate(-1), status: 'active', markdownPct: 0 },
    { id: 'bat_dt_milk_2', productId: 'prod_wholemilk', storeId: 'store_downtown', lotNumber: 'LOT-MK-26N', qtyInitial: 36, qtyRemaining: 28, unitCost: 3.9, receivedDate: today, expiryDate: offsetIsoDate(11), status: 'active', markdownPct: 0 },
    { id: 'bat_dt_eggs_1', productId: 'prod_eggs', storeId: 'store_downtown', lotNumber: 'LOT-EG-26C', qtyInitial: 48, qtyRemaining: 31, unitCost: 3.4, receivedDate: offsetIsoDate(-3), expiryDate: offsetIsoDate(18), status: 'active', markdownPct: 0 },
    { id: 'bat_dt_bread_1', productId: 'prod_sourdough', storeId: 'store_downtown', lotNumber: 'LOT-SD-26D', qtyInitial: 24, qtyRemaining: 11, unitCost: 2.7, receivedDate: offsetIsoDate(-2), expiryDate: offsetIsoDate(2), status: 'active', markdownPct: 25 },
    { id: 'bat_dt_chicken_1', productId: 'prod_rotisserie', storeId: 'store_downtown', lotNumber: 'LOT-RC-26E', qtyInitial: 18, qtyRemaining: 12, unitCost: 6.4, receivedDate: today, expiryDate: offsetIsoDate(4), status: 'active', markdownPct: 0 },
    { id: 'bat_dt_salmon_1', productId: 'prod_salmon', storeId: 'store_downtown', lotNumber: 'LOT-SM-26F', qtyInitial: 25, qtyRemaining: 16, unitCost: 10.2, receivedDate: offsetIsoDate(-1), expiryDate: offsetIsoDate(5), status: 'active', markdownPct: 0 },
    { id: 'bat_dt_oil_1', productId: 'prod_oliveoil', storeId: 'store_downtown', lotNumber: 'LOT-OO-26G', qtyInitial: 40, qtyRemaining: 33, unitCost: 8.6, receivedDate: offsetIsoDate(-20), expiryDate: offsetIsoDate(240), status: 'active', markdownPct: 0 },
    { id: 'bat_dt_pasta_1', productId: 'prod_pasta', storeId: 'store_downtown', lotNumber: 'LOT-PA-26H', qtyInitial: 75, qtyRemaining: 58, unitCost: 1.45, receivedDate: offsetIsoDate(-15), expiryDate: offsetIsoDate(310), status: 'active', markdownPct: 0 },
    { id: 'bat_dt_kombucha_1', productId: 'prod_kombucha', storeId: 'store_downtown', lotNumber: 'LOT-KB-26J', qtyInitial: 48, qtyRemaining: 35, unitCost: 2.1, receivedDate: offsetIsoDate(-4), expiryDate: offsetIsoDate(45), status: 'active', markdownPct: 0 },
    { id: 'bat_dt_sparkling_1', productId: 'prod_sparkling', storeId: 'store_downtown', lotNumber: 'LOT-SP-26K', qtyInitial: 36, qtyRemaining: 26, unitCost: 4.25, receivedDate: offsetIsoDate(-10), expiryDate: offsetIsoDate(180), status: 'active', markdownPct: 0 },
    { id: 'bat_dt_gelato_1', productId: 'prod_gelato', storeId: 'store_downtown', lotNumber: 'LOT-GL-26L', qtyInitial: 30, qtyRemaining: 22, unitCost: 3.5, receivedDate: offsetIsoDate(-7), expiryDate: offsetIsoDate(120), status: 'active', markdownPct: 0 },

    // Northside Market
    { id: 'bat_ns_apple_1', productId: 'prod_honeycrisp', storeId: 'store_northside', lotNumber: 'LOT-HC-26N', qtyInitial: 45, qtyRemaining: 34, unitCost: 1.55, receivedDate: offsetIsoDate(-3), expiryDate: offsetIsoDate(14), status: 'active', markdownPct: 0 },
    { id: 'bat_ns_milk_1', productId: 'prod_wholemilk', storeId: 'store_northside', lotNumber: 'LOT-MK-26NS', qtyInitial: 32, qtyRemaining: 19, unitCost: 3.9, receivedDate: offsetIsoDate(-2), expiryDate: offsetIsoDate(9), status: 'active', markdownPct: 0 },
    { id: 'bat_ns_eggs_1', productId: 'prod_eggs', storeId: 'store_northside', lotNumber: 'LOT-EG-26NS', qtyInitial: 40, qtyRemaining: 27, unitCost: 3.4, receivedDate: offsetIsoDate(-4), expiryDate: offsetIsoDate(15), status: 'active', markdownPct: 0 },
    { id: 'bat_ns_oil_1', productId: 'prod_oliveoil', storeId: 'store_northside', lotNumber: 'LOT-OO-26NS', qtyInitial: 28, qtyRemaining: 21, unitCost: 8.6, receivedDate: offsetIsoDate(-12), expiryDate: offsetIsoDate(220), status: 'active', markdownPct: 0 },
    { id: 'bat_ns_kombucha_1', productId: 'prod_kombucha', storeId: 'store_northside', lotNumber: 'LOT-KB-26NS', qtyInitial: 36, qtyRemaining: 12, unitCost: 2.1, receivedDate: offsetIsoDate(-5), expiryDate: offsetIsoDate(6), status: 'active', markdownPct: 15 },

    // Harbor Fresh
    { id: 'bat_hb_salmon_1', productId: 'prod_salmon', storeId: 'store_harbor', lotNumber: 'LOT-SM-26HB', qtyInitial: 40, qtyRemaining: 29, unitCost: 10.2, receivedDate: today, expiryDate: offsetIsoDate(6), status: 'active', markdownPct: 0 },
    { id: 'bat_hb_avocado_1', productId: 'prod_avocado', storeId: 'store_harbor', lotNumber: 'LOT-AV-26HB', qtyInitial: 28, qtyRemaining: 18, unitCost: 3.1, receivedDate: offsetIsoDate(-1), expiryDate: offsetIsoDate(8), status: 'active', markdownPct: 0 },
    { id: 'bat_hb_pasta_1', productId: 'prod_pasta', storeId: 'store_harbor', lotNumber: 'LOT-PA-26HB', qtyInitial: 50, qtyRemaining: 44, unitCost: 1.45, receivedDate: offsetIsoDate(-8), expiryDate: offsetIsoDate(290), status: 'active', markdownPct: 0 },
    { id: 'bat_hb_sparkling_1', productId: 'prod_sparkling', storeId: 'store_harbor', lotNumber: 'LOT-SP-26HB', qtyInitial: 30, qtyRemaining: 24, unitCost: 4.25, receivedDate: offsetIsoDate(-5), expiryDate: offsetIsoDate(175), status: 'active', markdownPct: 0 },
  ];

  try {
    const batch2 = writeBatch(db);
    for (const b of batches) {
      batch2.set(doc(db, 'batches', b.id), {
        ...b,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // Seed 2 historical completed sales for immediate reporting & tax export testing
    const sale1Id = 'sale_seed_1001';
    batch2.set(doc(db, 'sales', sale1Id), {
      id: sale1Id,
      receiptNumber: 'RCP-1001',
      storeId: 'store_downtown',
      storeName: 'Downtown Flagship',
      cashierId: uid,
      cashierName: user.displayName || 'Store Administrator',
      paymentMethod: 'card',
      status: 'completed',
      subtotal: 34.45,
      discountTotal: 1.1,
      taxTotal: 1.98,
      grandTotal: 36.43,
      itemCount: 4,
      taxBreakdown: [
        { ruleId: 'tax_state_std', ruleName: 'State Retail Sales Tax', code: 'ST-TAX', rateType: 'percentage', rate: 6.5, amount: 1.64 },
        { ruleId: 'tax_prepared_surtax', ruleName: 'Prepared Food Local Surtax', code: 'PREP-2', rateType: 'percentage', rate: 2.0, amount: 0.24 },
        { ruleId: 'tax_bottle_crv', ruleName: 'Beverage Container Deposit', code: 'CRV-10', rateType: 'flat_per_unit', rate: 0.1, amount: 0.1 },
      ],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch2.set(doc(db, 'sales', sale1Id, 'items', 'item_seed_1'), {
      id: 'item_seed_1',
      saleId: sale1Id,
      productId: 'prod_rotisserie',
      productName: 'Herb Roasted Prepared Chicken',
      sku: 'DEL-302',
      batchId: 'bat_dt_chicken_1',
      lotNumber: 'LOT-RC-26E',
      taxCategory: 'prepared',
      quantity: 1,
      unitPrice: 11.99,
      lineSubtotal: 11.99,
      lineTax: 1.02,
      createdAt: serverTimestamp(),
    });

    batch2.set(doc(db, 'sales', sale1Id, 'items', 'item_seed_2'), {
      id: 'item_seed_2',
      saleId: sale1Id,
      productId: 'prod_oliveoil',
      productName: 'Cold-Pressed Extra Virgin Olive Oil',
      sku: 'PAN-501',
      batchId: 'bat_dt_oil_1',
      lotNumber: 'LOT-OO-26G',
      taxCategory: 'standard',
      quantity: 1,
      unitPrice: 14.49,
      lineSubtotal: 14.49,
      lineTax: 0.94,
      createdAt: serverTimestamp(),
    });

    batch2.set(doc(db, 'sales', sale1Id, 'items', 'item_seed_3'), {
      id: 'item_seed_3',
      saleId: sale1Id,
      productId: 'prod_kombucha',
      productName: 'Ginger Lemon Kombucha (16oz)',
      sku: 'BEV-601',
      batchId: 'bat_dt_kombucha_1',
      lotNumber: 'LOT-KB-26J',
      taxCategory: 'beverage_levy',
      quantity: 1,
      unitPrice: 4.29,
      lineSubtotal: 4.29,
      lineTax: 0.38,
      createdAt: serverTimestamp(),
    });

    batch2.set(doc(db, 'sales', sale1Id, 'items', 'item_seed_4'), {
      id: 'item_seed_4',
      saleId: sale1Id,
      productId: 'prod_avocado',
      productName: 'Hass Avocados (4-Pack)',
      sku: 'PRO-102',
      batchId: 'bat_dt_avocado_1',
      lotNumber: 'LOT-AV-26B',
      taxCategory: 'tax_exempt',
      quantity: 1,
      unitPrice: 4.39,
      lineSubtotal: 4.39,
      lineTax: 0,
      createdAt: serverTimestamp(),
    });

    await batch2.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'batches/sales');
  }
}
