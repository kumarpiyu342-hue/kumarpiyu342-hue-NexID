// Security TDD reference suite for /profiles, /protectedVault, /families, and /events
// Validates the Dirty Dozen attack payloads against firestore.rules expectations.

export interface SecurityTestCase {
  id: number;
  name: string;
  collection: 'profiles' | 'protectedVault' | 'families' | 'events';
  operation: 'create' | 'update' | 'get' | 'list' | 'delete';
  expected: 'PERMISSION_DENIED' | 'ALLOWED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  { id: 1, name: 'Unauthenticated Profile or Family Create', collection: 'families', operation: 'create', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Owner Spoofing on Family Create', collection: 'families', operation: 'create', expected: 'PERMISSION_DENIED', payload: { ownerId: 'victim_uid' } },
  { id: 3, name: 'PII Embedded on PIN-Protected Profile', collection: 'profiles', operation: 'create', expected: 'PERMISSION_DENIED', payload: { isPinProtected: true, phone: '+91 9876543210' } },
  { id: 4, name: 'Unauthorized Vault List Enumeration', collection: 'protectedVault', operation: 'list', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Cross-Owner Family Link Hijack on Profile', collection: 'profiles', operation: 'create', expected: 'PERMISSION_DENIED', payload: { familyId: 'FAM-VICTIM' } },
  { id: 6, name: 'Unbounded Family Array (>15 members) Injection', collection: 'families', operation: 'update', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Unauthorized Family Collection List Scraping', collection: 'families', operation: 'list', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Event Profile Created Without Quota Increment', collection: 'profiles', operation: 'create', expected: 'PERMISSION_DENIED', payload: { eventId: 'EVT-FEST26' } },
  { id: 9, name: 'Event Quota Overflow Beyond maxCards', collection: 'events', operation: 'update', expected: 'PERMISSION_DENIED', payload: { generatedCount: 51 } },
  { id: 10, name: 'Invalid Custom Hex Color Injection', collection: 'profiles', operation: 'create', expected: 'PERMISSION_DENIED', payload: { customAccentHex: 'not-a-hex' } },
  { id: 11, name: 'Shadow Field Injection (bypassQuota)', collection: 'families', operation: 'create', expected: 'PERMISSION_DENIED', payload: { bypassQuota: true } },
  { id: 12, name: 'Cross-User Family or Event Delete', collection: 'families', operation: 'delete', expected: 'PERMISSION_DENIED' },
];
