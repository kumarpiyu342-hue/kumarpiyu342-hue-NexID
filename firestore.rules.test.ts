// Security TDD reference suite for /profiles, /protectedVault, and /events
// Validates the Dirty Dozen attack payloads against firestore.rules expectations.

export interface SecurityTestCase {
  id: number;
  name: string;
  collection: 'profiles' | 'protectedVault' | 'events';
  operation: 'create' | 'update' | 'get' | 'list' | 'delete';
  expected: 'PERMISSION_DENIED' | 'ALLOWED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  { id: 1, name: 'Unauthenticated Profile Create', collection: 'profiles', operation: 'create', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Owner Spoofing on Profile/Event Create', collection: 'events', operation: 'create', expected: 'PERMISSION_DENIED', payload: { ownerId: 'victim_uid' } },
  { id: 3, name: 'PII Embedded on PIN-Protected Profile', collection: 'profiles', operation: 'create', expected: 'PERMISSION_DENIED', payload: { isPinProtected: true, phone: '+91 9876543210' } },
  { id: 4, name: 'Unauthorized Vault List Enumeration', collection: 'protectedVault', operation: 'list', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Non-SHA256 Vault Document ID Injection', collection: 'protectedVault', operation: 'create', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Event Profile Created Without Quota Increment', collection: 'profiles', operation: 'create', expected: 'PERMISSION_DENIED', payload: { eventId: 'EVT-FEST26' } },
  { id: 7, name: 'Event Quota Overflow Beyond maxCards', collection: 'events', operation: 'update', expected: 'PERMISSION_DENIED', payload: { generatedCount: 51 } },
  { id: 8, name: 'Standalone Event Counter Increment Without Profile', collection: 'events', operation: 'update', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Spoofed eventOwnerId on Profile Create', collection: 'profiles', operation: 'create', expected: 'PERMISSION_DENIED', payload: { eventOwnerId: 'attacker_uid' } },
  { id: 10, name: 'Invalid Custom Hex Color Injection', collection: 'profiles', operation: 'create', expected: 'PERMISSION_DENIED', payload: { customAccentHex: 'not-a-hex' } },
  { id: 11, name: 'Shadow Field Injection (bypassQuota)', collection: 'events', operation: 'create', expected: 'PERMISSION_DENIED', payload: { bypassQuota: true } },
  { id: 12, name: 'Cross-User Event or Vault Delete', collection: 'events', operation: 'delete', expected: 'PERMISSION_DENIED' },
];
