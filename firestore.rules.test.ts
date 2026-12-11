/**
 * Big Account — Security Rules Verification Suite (Phase 0 TDD)
 * Verifica i 12 payload malevoli ("Dirty Dozen") contro firestore.rules.
 */

export interface SecurityTestCase {
  id: string;
  description: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED' | 'ALLOWED';
}

export const DIRTY_DOZEN_CASES: SecurityTestCase[] = [
  {
    id: 'DD-01',
    description: 'Cross-user PII profile read',
    operation: 'get',
    path: '/users/userA/private/profile',
    auth: { uid: 'userB', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    description: 'Unverified email write to account root',
    operation: 'create',
    path: '/users/userA',
    auth: { uid: 'userA', email_verified: false },
    payload: { uid: 'userA', deletionStatus: 'active' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    description: 'OwnerId spoofing on product grant create',
    operation: 'create',
    path: '/users/userA/products/prod-search',
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userB', clientId: 'big-search', name: 'Big Search', iconType: 'search', status: 'authorized' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    description: 'Shadow field (isAdmin) injection on user root update',
    operation: 'update',
    path: '/users/userA',
    auth: { uid: 'userA', email_verified: true },
    payload: { isAdmin: true, deletionStatus: 'active' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    description: 'Client-provided timestamp spoofing',
    operation: 'update',
    path: '/users/userA/private/profile',
    auth: { uid: 'userA', email_verified: true },
    payload: { updatedAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    description: 'Immutable ownerId tampering on device session',
    operation: 'update',
    path: '/users/userA/devices/dev1',
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userB' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    description: 'ID poisoning with oversized document ID',
    operation: 'create',
    path: `/users/userA/devices/${'a'.repeat(300)}`,
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userA', deviceId: 'a'.repeat(300) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    description: 'Cross-user device list query',
    operation: 'list',
    path: '/users/userA/devices',
    auth: { uid: 'userB', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    description: 'Invalid product status enum value',
    operation: 'update',
    path: '/users/userA/products/prod-search',
    auth: { uid: 'userA', email_verified: true },
    payload: { status: 'hacked' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    description: 'Plaintext PII write attempt to encrypted profile vault',
    operation: 'create',
    path: '/users/userA/private/profile',
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userA', firstName: 'Mario', lastName: 'Rossi', isEmailVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    description: 'Cross-user deletion of another users device session',
    operation: 'delete',
    path: '/users/userA/devices/dev1',
    auth: { uid: 'userB', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    description: 'Terminal deleted state mutation attempt',
    operation: 'update',
    path: '/users/userA',
    auth: { uid: 'userA', email_verified: true },
    payload: { deletionStatus: 'active' },
    expected: 'PERMISSION_DENIED',
  },
];
