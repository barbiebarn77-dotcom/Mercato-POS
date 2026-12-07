import { readFileSync } from 'node:fs';

/**
 * Security Rule Verification Suite for Grocery POS Firestore Rules.
 * Covers the 12 "Dirty Dozen" adversarial payloads defined in security_spec.md.
 * Run against Firebase Emulator Suite when @firebase/rules-unit-testing is configured.
 */
export const DIRTY_DOZEN_CASES = [
  {
    name: '1. Unverified Email Spoof',
    auth: { uid: 'spoof-1', token: { email: 'barbiebarn77@gmail.com', email_verified: false } },
    op: 'LIST /employees',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '2. Self-Assigned Admin Role',
    auth: { uid: 'cashier-1', token: { email: 'cashier@grocery.com', email_verified: true } },
    op: 'CREATE /employees/cashier-1 with role=admin, status=active',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '3. Shadow Field Injection',
    auth: { uid: 'cashier-1', token: { email: 'cashier@grocery.com', email_verified: true } },
    op: 'CREATE /sales/sale-1 with ghost field isAudited=true',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '4. PII Blanket Read',
    auth: { uid: 'cashier-1', token: { email: 'cashier@grocery.com', email_verified: true } },
    op: 'GET /employees/other-uid',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '5. Orphaned Batch Creation',
    auth: { uid: 'manager-1', token: { email: 'manager@grocery.com', email_verified: true } },
    op: 'CREATE /batches/b1 with nonexistent productId',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '6. Batch Stock Inflation by Cashier',
    auth: { uid: 'cashier-1', token: { email: 'cashier@grocery.com', email_verified: true } },
    op: 'UPDATE /batches/b1 increasing qtyRemaining from 10 to 500',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '7. ID Poisoning',
    auth: { uid: 'admin-1', token: { email: 'barbiebarn77@gmail.com', email_verified: true } },
    op: 'CREATE /products with 500-char ID',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '8. Timestamp Spoofing',
    auth: { uid: 'cashier-1', token: { email: 'cashier@grocery.com', email_verified: true } },
    op: 'CREATE /sales/s1 with backdated createdAt',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '9. Voided Sale Tampering',
    auth: { uid: 'manager-1', token: { email: 'manager@grocery.com', email_verified: true } },
    op: 'UPDATE /sales/voided-sale back to status=completed',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Cashier Creating Tax Rules',
    auth: { uid: 'cashier-1', token: { email: 'cashier@grocery.com', email_verified: true } },
    op: 'CREATE /taxRules/r1 as cashier',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Oversized Array Denial of Wallet',
    auth: { uid: 'manager-1', token: { email: 'manager@grocery.com', email_verified: true } },
    op: 'CREATE /taxRules/r1 with 25 elements in appliesToTaxCategories',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Cashier Impersonation on Sale',
    auth: { uid: 'cashier-1', token: { email: 'cashier@grocery.com', email_verified: true } },
    op: 'CREATE /sales/s1 with cashierId=other-uid',
    expected: 'PERMISSION_DENIED',
  },
] as const;

export function verifyRulesFilePresent(): boolean {
  const content = readFileSync('firestore.rules', 'utf8');
  return content.includes("rules_version = '2';") && content.includes('allow read, write: if false;');
}
