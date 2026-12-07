# Firestore Security Specification

## 1. Data Invariants
1. **Verified Identity Gate**: Every read and write requires an authenticated user with `request.auth.token.email_verified == true`.
2. **Role Authority**: Admin privileges come solely from the bootstrapped admin email (`barbiebarn77@gmail.com` with `email_verified == true`) or an existing `/admins/{uid}` marker doc. Employees cannot self-assign `admin`, `manager`, or `active` status unless redeeming a valid admin-created `/employeeInvites/{inviteId}` matching their verified email.
3. **PII Isolation**: `/employees/{employeeId}` contains employee email and is readable (`get`) only by the owner (`request.auth.uid == employeeId`) or an Admin. Listing `/employees` is restricted strictly to Admins.
4. **Relational Integrity**: A `/batches/{batchId}` document cannot be created unless both its referenced `productId` (`/products/{productId}`) and `storeId` (`/stores/{storeId}`) exist.
5. **Batch Deduction Integrity**: Cashiers can only decrement `qtyRemaining` (and set `status` to `'depleted'` when `qtyRemaining == 0`) on an existing batch—never inflate stock or alter `expiryDate` or `lotNumber`.
6. **Sale Immutability & Terminal Locking**: `cashierId` on `/sales/{saleId}` must equal `request.auth.uid` on creation. Only managers/admins may void a `'completed'` sale, and once `'voided'`, no non-admin updates are permitted.
7. **Master Gate on Sale Items**: `/sales/{saleId}/items/{itemId}` checks the parent `/sales/{saleId}` document (`get`/`existsAfter`) to verify ownership or manager/admin status.
8. **Temporal Integrity**: All `createdAt` and `updatedAt` timestamps must equal `request.time`, and `createdAt` is immutable on update.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Email Spoof**: User with `email: "barbiebarn77@gmail.com"` and `email_verified: false` attempts to read `/employees` -> `PERMISSION_DENIED`.
2. **Self-Assigned Admin Role**: New cashier creates `/employees/{uid}` with `role: "admin", status: "active"` -> `PERMISSION_DENIED`.
3. **Shadow Field Injection**: Cashier creates a sale with an injected ghost field `isAudited: true` -> `PERMISSION_DENIED`.
4. **PII Blanket Read**: Cashier attempts `get(/employees/otherUid)` or `list(/employees)` -> `PERMISSION_DENIED`.
5. **Orphaned Batch Creation**: Manager creates `/batches/b1` referencing non-existent `productId: "fake_prod"` -> `PERMISSION_DENIED`.
6. **Batch Stock Inflation by Cashier**: Cashier updates `/batches/b1` increasing `qtyRemaining` from 10 to 500 -> `PERMISSION_DENIED`.
7. **ID Poisoning**: Attacker writes `/products/` with a 500-character ID or invalid characters `../admin` -> `PERMISSION_DENIED`.
8. **Timestamp Spoofing**: Cashier creates `/sales/s1` with backdated `createdAt` not equal to `request.time` -> `PERMISSION_DENIED`.
9. **Voided Sale Tampering**: Manager attempts to update a `'voided'` sale back to `'completed'` -> `PERMISSION_DENIED`.
10. **Cashier Creating Tax Rules**: Cashier attempts to create or modify `/taxRules/r1` to set tax rate to 0% -> `PERMISSION_DENIED`.
11. **Oversized Array Denial of Wallet**: Manager attempts to create `/taxRules/r1` with 25 items in `appliesToTaxCategories` -> `PERMISSION_DENIED`.
12. **Cashier Impersonation on Sale**: Cashier creates `/sales/s1` with `cashierId: "another_uid"` -> `PERMISSION_DENIED`.
