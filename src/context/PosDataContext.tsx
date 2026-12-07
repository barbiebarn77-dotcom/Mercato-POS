import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from './AuthContext';
import {
  allocateBatchesFEFO,
  calculateTaxesForLines,
  getTodayIsoDate,
} from '../lib/taxEngine';
import {
  clampNumber,
  clampString,
  emailToInviteId,
  generateSafeId,
  roundCurrency,
  sanitizeId,
} from '../lib/validation';
import type {
  Batch,
  BatchStatus,
  CartItem,
  Employee,
  EmployeeInvite,
  EmployeeRole,
  EmployeeStatus,
  PaymentMethod,
  Product,
  ProductCategory,
  ProductUnit,
  Sale,
  SaleItem,
  StockTransfer,
  Store,
  TaxCategory,
  TaxRateType,
  TaxRule,
} from '../types/pos';

interface PosDataContextValue {
  stores: Store[];
  products: Product[];
  batches: Batch[];
  taxRules: TaxRule[];
  sales: Sale[];
  stockTransfers: StockTransfer[];
  employees: Employee[];
  employeeInvites: EmployeeInvite[];
  saleItemsBySaleId: Record<string, SaleItem[]>;
  dataLoading: boolean;
  activeStoreId: string;
  setActiveStoreId: (storeId: string) => void;
  lastSyncedAt: Date | null;
  completeCheckout: (
    cart: CartItem[],
    paymentMethod: PaymentMethod,
    storeId: string
  ) => Promise<Sale>;
  loadSaleItems: (saleIds: string[]) => Promise<void>;
  createProduct: (input: {
    sku: string;
    barcode: string;
    name: string;
    category: ProductCategory;
    unit: ProductUnit;
    price: number;
    costPrice: number;
    taxCategory: TaxCategory;
    reorderLevel: number;
  }) => Promise<void>;
  receiveNewBatch: (input: {
    productId: string;
    storeId: string;
    lotNumber: string;
    qtyInitial: number;
    unitCost: number;
    expiryDate: string;
    markdownPct: number;
  }) => Promise<void>;
  updateBatchControl: (
    batchId: string,
    updates: {
      qtyRemaining?: number;
      status?: BatchStatus;
      markdownPct?: number;
      expiryDate?: string;
    }
  ) => Promise<void>;
  transferBatchStock: (input: {
    sourceBatch: Batch;
    productName: string;
    toStoreId: string;
    quantity: number;
  }) => Promise<void>;
  createTaxRule: (input: {
    name: string;
    code: string;
    rateType: TaxRateType;
    rate: number;
    appliesToTaxCategories: TaxCategory[];
    storeId: string;
  }) => Promise<void>;
  toggleTaxRule: (rule: TaxRule) => Promise<void>;
  deleteTaxRule: (ruleId: string) => Promise<void>;
  voidSale: (saleId: string) => Promise<void>;
  createStore: (input: {
    name: string;
    code: string;
    address: string;
    defaultTaxRate: number;
  }) => Promise<void>;
  updateEmployeeRecord: (
    employeeId: string,
    updates: {
      displayName: string;
      role: EmployeeRole;
      storeId: string;
      status: EmployeeStatus;
      badgeCode: string;
    }
  ) => Promise<void>;
  createEmployeeInvite: (input: {
    email: string;
    displayName: string;
    role: EmployeeRole;
    storeId: string;
  }) => Promise<void>;
}

const PosDataContext = createContext<PosDataContextValue | null>(null);

export function PosDataProvider({ children }: { children: React.ReactNode }) {
  const { user, authReady, isActiveEmployee, isAdmin, employee } = useAuth();

  const [stores, setStores] = useState<Store[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [taxRules, setTaxRules] = useState<TaxRule[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [stockTransfers, setStockTransfers] = useState<StockTransfer[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [employeeInvites, setEmployeeInvites] = useState<EmployeeInvite[]>([]);
  const [saleItemsBySaleId, setSaleItemsBySaleId] = useState<Record<string, SaleItem[]>>({});
  const [dataLoading, setDataLoading] = useState(true);
  const [activeStoreId, setActiveStoreId] = useState<string>('store_downtown');
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);

  const uid = user?.uid ?? null;

  // Real-time multi-store Firestore synchronization
  useEffect(() => {
    if (!authReady || !uid || !isActiveEmployee) {
      setStores([]);
      setProducts([]);
      setBatches([]);
      setTaxRules([]);
      setSales([]);
      setStockTransfers([]);
      setDataLoading(false);
      return;
    }

    setDataLoading(true);
    let initialStoresLoaded = false;

    const unsubStores = onSnapshot(
      query(collection(db, 'stores'), where('isActive', 'in', [true, false]), limit(30)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Store);
        list.sort((a, b) => a.code.localeCompare(b.code));
        setStores(list);
        setLastSyncedAt(new Date());
        if (!initialStoresLoaded) {
          initialStoresLoaded = true;
          setDataLoading(false);
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'stores')
    );

    const unsubProducts = onSnapshot(
      query(collection(db, 'products'), where('isActive', 'in', [true, false]), limit(200)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Product);
        list.sort((a, b) => a.name.localeCompare(b.name));
        setProducts(list);
        setLastSyncedAt(new Date());
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'products')
    );

    const unsubBatches = onSnapshot(
      query(
        collection(db, 'batches'),
        where('status', 'in', ['active', 'quarantined', 'depleted', 'written_off']),
        limit(300)
      ),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Batch);
        list.sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
        setBatches(list);
        setLastSyncedAt(new Date());
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'batches')
    );

    const unsubTaxRules = onSnapshot(
      query(collection(db, 'taxRules'), where('isActive', 'in', [true, false]), limit(50)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as TaxRule);
        list.sort((a, b) => a.name.localeCompare(b.name));
        setTaxRules(list);
        setLastSyncedAt(new Date());
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'taxRules')
    );

    const unsubSales = onSnapshot(
      query(
        collection(db, 'sales'),
        where('status', 'in', ['completed', 'voided']),
        limit(100)
      ),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Sale);
        list.sort((a, b) => {
          const ta = a.createdAt?.toMillis ? a.createdAt.toMillis() : Date.now();
          const tb = b.createdAt?.toMillis ? b.createdAt.toMillis() : Date.now();
          return tb - ta;
        });
        setSales(list);
        setLastSyncedAt(new Date());
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'sales')
    );

    const unsubTransfers = onSnapshot(
      query(
        collection(db, 'stockTransfers'),
        where('status', '==', 'completed'),
        limit(50)
      ),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as StockTransfer);
        list.sort((a, b) => {
          const ta = a.createdAt?.toMillis ? a.createdAt.toMillis() : Date.now();
          const tb = b.createdAt?.toMillis ? b.createdAt.toMillis() : Date.now();
          return tb - ta;
        });
        setStockTransfers(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'stockTransfers')
    );

    return () => {
      unsubStores();
      unsubProducts();
      unsubBatches();
      unsubTaxRules();
      unsubSales();
      unsubTransfers();
    };
  }, [authReady, uid, isActiveEmployee]);

  // Keep activeStoreId aligned with available stores
  useEffect(() => {
    if (stores.length === 0) return;
    const existsInList = stores.some((s) => s.id === activeStoreId);
    if (!existsInList) {
      const preferred =
        employee?.storeId && stores.some((s) => s.id === employee.storeId)
          ? employee.storeId
          : stores[0].id;
      setActiveStoreId(preferred);
    }
  }, [stores, activeStoreId, employee?.storeId]);

  // Admin-only listeners for Employees & Invites
  useEffect(() => {
    if (!authReady || !uid || !isAdmin) {
      setEmployees([]);
      setEmployeeInvites([]);
      return;
    }

    const unsubEmps = onSnapshot(
      query(
        collection(db, 'employees'),
        where('role', 'in', ['admin', 'manager', 'cashier']),
        limit(100)
      ),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Employee);
        list.sort((a, b) => a.displayName.localeCompare(b.displayName));
        setEmployees(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'employees')
    );

    const unsubInvites = onSnapshot(
      query(
        collection(db, 'employeeInvites'),
        where('status', 'in', ['invited', 'claimed']),
        limit(100)
      ),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as EmployeeInvite);
        setEmployeeInvites(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'employeeInvites')
    );

    return () => {
      unsubEmps();
      unsubInvites();
    };
  }, [authReady, uid, isAdmin]);

  const completeCheckout = async (
    cart: CartItem[],
    paymentMethod: PaymentMethod,
    storeId: string
  ): Promise<Sale> => {
    if (!user) throw new Error('Must be signed in to complete sale.');
    if (cart.length === 0) throw new Error('Cart is empty.');

    const store = stores.find((s) => s.id === storeId);
    if (!store) throw new Error('Selected store location not found.');

    const saleId = generateSafeId('sale');
    const receiptNumber = `RCP-${String(Date.now()).slice(-6)}`;

    const lineRecords: {
      product: Product;
      batch: Batch;
      quantity: number;
      unitPrice: number;
      lineSubtotal: number;
      discountAmount: number;
    }[] = [];

    const batchNewQuantities = new Map<string, { batch: Batch; newQty: number }>();

    for (const item of cart) {
      const { allocations, shortfall } = allocateBatchesFEFO(
        item.product,
        item.quantity,
        storeId,
        batches
      );
      if (shortfall > 0) {
        throw new Error(
          `Insufficient non-expired batch stock for ${item.product.name} at ${store.name}.`
        );
      }

      for (const alloc of allocations) {
        const existingEntry = batchNewQuantities.get(alloc.batch.id);
        const currentRemaining = existingEntry
          ? existingEntry.newQty
          : alloc.batch.qtyRemaining;
        const nextQty = roundCurrency(currentRemaining - alloc.quantity);
        if (nextQty < 0) {
          throw new Error(`Stock race condition on lot ${alloc.batch.lotNumber}.`);
        }
        batchNewQuantities.set(alloc.batch.id, { batch: alloc.batch, newQty: nextQty });

        lineRecords.push({
          product: item.product,
          batch: alloc.batch,
          quantity: alloc.quantity,
          unitPrice: alloc.effectiveUnitPrice,
          lineSubtotal: roundCurrency(alloc.effectiveUnitPrice * alloc.quantity),
          discountAmount: roundCurrency(alloc.markdownDiscountPerUnit * alloc.quantity),
        });
      }
    }

    const { taxTotal, taxBreakdown, lineTaxes } = calculateTaxesForLines(
      lineRecords.map((lr) => ({
        taxCategory: lr.product.taxCategory,
        quantity: lr.quantity,
        lineSubtotal: lr.lineSubtotal,
      })),
      storeId,
      taxRules
    );

    const subtotal = roundCurrency(
      lineRecords.reduce((sum, lr) => sum + lr.lineSubtotal, 0)
    );
    const discountTotal = roundCurrency(
      lineRecords.reduce((sum, lr) => sum + lr.discountAmount, 0)
    );
    const grandTotal = roundCurrency(subtotal + taxTotal);
    const itemCount = lineRecords.reduce((sum, lr) => sum + lr.quantity, 0);

    const salePayload = {
      id: saleId,
      receiptNumber: clampString(receiptNumber, 32),
      storeId: store.id,
      storeName: clampString(store.name, 80),
      cashierId: user.uid,
      cashierName: clampString(employee?.displayName || user.displayName || 'Cashier', 80),
      paymentMethod,
      status: 'completed' as const,
      subtotal,
      discountTotal,
      taxTotal,
      grandTotal,
      itemCount,
      taxBreakdown: taxBreakdown.slice(0, 10),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      const wb = writeBatch(db);
      wb.set(doc(db, 'sales', saleId), salePayload);

      lineRecords.forEach((lr, idx) => {
        const itemId = generateSafeId(`item_${idx}`);
        wb.set(doc(db, 'sales', saleId, 'items', itemId), {
          id: itemId,
          saleId,
          productId: lr.product.id,
          productName: clampString(lr.product.name, 100),
          sku: clampString(lr.product.sku, 32),
          batchId: lr.batch.id,
          lotNumber: clampString(lr.batch.lotNumber, 40),
          taxCategory: lr.product.taxCategory,
          quantity: lr.quantity,
          unitPrice: lr.unitPrice,
          lineSubtotal: lr.lineSubtotal,
          lineTax: lineTaxes[idx] ?? 0,
          createdAt: serverTimestamp(),
        });
      });

      for (const [batchId, info] of batchNewQuantities.entries()) {
        wb.update(doc(db, 'batches', batchId), {
          qtyRemaining: info.newQty,
          status: info.newQty === 0 ? 'depleted' : 'active',
          updatedAt: serverTimestamp(),
        });
      }

      await wb.commit();
      return salePayload as unknown as Sale;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `sales/${saleId}`);
    }
  };

  const loadSaleItems = async (saleIds: string[]) => {
    const missing = saleIds.filter((id) => !saleItemsBySaleId[id]);
    if (missing.length === 0) return;

    const updates: Record<string, SaleItem[]> = {};
    for (const saleId of missing.slice(0, 30)) {
      const path = `sales/${saleId}/items`;
      try {
        const snap = await getDocs(
          query(collection(db, 'sales', saleId, 'items'), where('saleId', '==', saleId), limit(50))
        );
        updates[saleId] = snap.docs.map((d) => d.data() as SaleItem);
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    }
    setSaleItemsBySaleId((prev) => ({ ...prev, ...updates }));
  };

  const createProduct = async (input: {
    sku: string;
    barcode: string;
    name: string;
    category: ProductCategory;
    unit: ProductUnit;
    price: number;
    costPrice: number;
    taxCategory: TaxCategory;
    reorderLevel: number;
  }) => {
    const id = generateSafeId('prod');
    try {
      await setDoc(doc(db, 'products', id), {
        id,
        sku: clampString(input.sku, 32),
        barcode: clampString(input.barcode, 32),
        name: clampString(input.name, 100),
        category: input.category,
        unit: input.unit,
        price: roundCurrency(clampNumber(input.price, 0, 100000)),
        costPrice: roundCurrency(clampNumber(input.costPrice, 0, 100000)),
        taxCategory: input.taxCategory,
        reorderLevel: clampNumber(input.reorderLevel, 0, 100000),
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `products/${id}`);
    }
  };

  const receiveNewBatch = async (input: {
    productId: string;
    storeId: string;
    lotNumber: string;
    qtyInitial: number;
    unitCost: number;
    expiryDate: string;
    markdownPct: number;
  }) => {
    if (!user) return;
    const id = generateSafeId('bat');
    const qty = clampNumber(input.qtyInitial, 1, 1000000);
    try {
      await setDoc(doc(db, 'batches', id), {
        id,
        productId: sanitizeId(input.productId),
        storeId: sanitizeId(input.storeId),
        lotNumber: clampString(input.lotNumber, 40),
        qtyInitial: qty,
        qtyRemaining: qty,
        unitCost: roundCurrency(clampNumber(input.unitCost, 0, 100000)),
        receivedDate: getTodayIsoDate(),
        expiryDate: clampString(input.expiryDate, 16),
        status: 'active',
        markdownPct: clampNumber(input.markdownPct, 0, 90),
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `batches/${id}`);
    }
  };

  const updateBatchControl = async (
    batchId: string,
    updates: {
      qtyRemaining?: number;
      status?: BatchStatus;
      markdownPct?: number;
      expiryDate?: string;
    }
  ) => {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.qtyRemaining !== undefined) {
      clean.qtyRemaining = clampNumber(updates.qtyRemaining, 0, 1000000);
    }
    if (updates.status !== undefined) {
      clean.status = updates.status;
    }
    if (updates.markdownPct !== undefined) {
      clean.markdownPct = clampNumber(updates.markdownPct, 0, 90);
    }
    if (updates.expiryDate !== undefined) {
      clean.expiryDate = clampString(updates.expiryDate, 16);
    }
    try {
      await updateDoc(doc(db, 'batches', batchId), clean);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `batches/${batchId}`);
    }
  };

  const transferBatchStock = async (input: {
    sourceBatch: Batch;
    productName: string;
    toStoreId: string;
    quantity: number;
  }) => {
    if (!user) return;
    const { sourceBatch, productName, toStoreId, quantity } = input;
    if (sourceBatch.storeId === toStoreId) {
      throw new Error('Destination store must differ from source store.');
    }
    if (quantity <= 0 || quantity > sourceBatch.qtyRemaining) {
      throw new Error('Invalid transfer quantity.');
    }

    const destBatchId = generateSafeId('bat_tr');
    const transferId = generateSafeId('trf');
    const remaining = roundCurrency(sourceBatch.qtyRemaining - quantity);

    try {
      const wb = writeBatch(db);
      wb.update(doc(db, 'batches', sourceBatch.id), {
        qtyRemaining: remaining,
        status: remaining === 0 ? 'depleted' : 'active',
        updatedAt: serverTimestamp(),
      });
      wb.set(doc(db, 'batches', destBatchId), {
        id: destBatchId,
        productId: sourceBatch.productId,
        storeId: sanitizeId(toStoreId),
        lotNumber: clampString(sourceBatch.lotNumber, 40),
        qtyInitial: quantity,
        qtyRemaining: quantity,
        unitCost: sourceBatch.unitCost,
        receivedDate: getTodayIsoDate(),
        expiryDate: sourceBatch.expiryDate,
        status: 'active',
        markdownPct: sourceBatch.markdownPct,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      wb.set(doc(db, 'stockTransfers', transferId), {
        id: transferId,
        productId: sourceBatch.productId,
        productName: clampString(productName, 100),
        fromStoreId: sourceBatch.storeId,
        toStoreId: sanitizeId(toStoreId),
        sourceBatchId: sourceBatch.id,
        destBatchId,
        lotNumber: clampString(sourceBatch.lotNumber, 40),
        quantity,
        performedBy: user.uid,
        performedByName: clampString(employee?.displayName || user.displayName || 'Manager', 80),
        status: 'completed',
        createdAt: serverTimestamp(),
      });
      await wb.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `stockTransfers/${transferId}`);
    }
  };

  const createTaxRule = async (input: {
    name: string;
    code: string;
    rateType: TaxRateType;
    rate: number;
    appliesToTaxCategories: TaxCategory[];
    storeId: string;
  }) => {
    if (!user) return;
    const id = generateSafeId('tax');
    const cats = input.appliesToTaxCategories.length > 0 ? input.appliesToTaxCategories : ['standard'];
    try {
      await setDoc(doc(db, 'taxRules', id), {
        id,
        name: clampString(input.name, 80),
        code: clampString(input.code.toUpperCase(), 24),
        rateType: input.rateType,
        rate: roundCurrency(clampNumber(input.rate, 0, 100)),
        appliesToTaxCategories: cats.slice(0, 10),
        storeId: input.storeId === 'ALL' ? 'ALL' : sanitizeId(input.storeId),
        isActive: true,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `taxRules/${id}`);
    }
  };

  const toggleTaxRule = async (rule: TaxRule) => {
    try {
      await updateDoc(doc(db, 'taxRules', rule.id), {
        isActive: !rule.isActive,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `taxRules/${rule.id}`);
    }
  };

  const deleteTaxRule = async (ruleId: string) => {
    try {
      await deleteDoc(doc(db, 'taxRules', ruleId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `taxRules/${ruleId}`);
    }
  };

  const voidSale = async (saleId: string) => {
    try {
      await updateDoc(doc(db, 'sales', saleId), {
        status: 'voided',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `sales/${saleId}`);
    }
  };

  const createStore = async (input: {
    name: string;
    code: string;
    address: string;
    defaultTaxRate: number;
  }) => {
    const id = generateSafeId('store');
    try {
      await setDoc(doc(db, 'stores', id), {
        id,
        name: clampString(input.name, 80),
        code: clampString(input.code.toUpperCase(), 16),
        address: clampString(input.address, 160),
        timezone: 'America/Los_Angeles',
        defaultTaxRate: roundCurrency(clampNumber(input.defaultTaxRate, 0, 100)),
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `stores/${id}`);
    }
  };

  const updateEmployeeRecord = async (
    employeeId: string,
    updates: {
      displayName: string;
      role: EmployeeRole;
      storeId: string;
      status: EmployeeStatus;
      badgeCode: string;
    }
  ) => {
    try {
      await updateDoc(doc(db, 'employees', employeeId), {
        displayName: clampString(updates.displayName, 80),
        role: updates.role,
        storeId: sanitizeId(updates.storeId),
        status: updates.status,
        badgeCode: clampString(updates.badgeCode, 24),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `employees/${employeeId}`);
    }
  };

  const createEmployeeInvite = async (input: {
    email: string;
    displayName: string;
    role: EmployeeRole;
    storeId: string;
  }) => {
    if (!user) return;
    const normalizedEmail = clampString(input.email.toLowerCase(), 120);
    const id = emailToInviteId(normalizedEmail);
    try {
      await setDoc(doc(db, 'employeeInvites', id), {
        id,
        email: normalizedEmail,
        displayName: clampString(input.displayName, 80),
        role: input.role,
        storeId: sanitizeId(input.storeId),
        status: 'invited',
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `employeeInvites/${id}`);
    }
  };

  return (
    <PosDataContext.Provider
      value={{
        stores,
        products,
        batches,
        taxRules,
        sales,
        stockTransfers,
        employees,
        employeeInvites,
        saleItemsBySaleId,
        dataLoading,
        activeStoreId,
        setActiveStoreId,
        lastSyncedAt,
        completeCheckout,
        loadSaleItems,
        createProduct,
        receiveNewBatch,
        updateBatchControl,
        transferBatchStock,
        createTaxRule,
        toggleTaxRule,
        deleteTaxRule,
        voidSale,
        createStore,
        updateEmployeeRecord,
        createEmployeeInvite,
      }}
    >
      {children}
    </PosDataContext.Provider>
  );
}

export function usePosData(): PosDataContextValue {
  const ctx = useContext(PosDataContext);
  if (!ctx) throw new Error('usePosData must be used inside PosDataProvider');
  return ctx;
}
