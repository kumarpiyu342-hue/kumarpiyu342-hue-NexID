import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  where,
} from 'firebase/firestore';
import type { ProtectedVaultPayload } from '../types/profile';
import { db } from './firebase';

export function generatePinSalt(): string {
  const bytes = new Uint8Array(12);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function computePinVerifier(
  profileId: string,
  pinSalt: string,
  pin: string
): Promise<string> {
  const input = `${profileId.trim().toUpperCase()}:${pinSalt.trim()}:${pin.trim()}`;
  const encoded = new TextEncoder().encode(input);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuffer = await crypto.subtle.digest('SHA-256', encoded);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  throw new Error('Secure Web Crypto API is required for PIN verification.');
}

export async function verifyVisitorPinAndUnlock(
  profileId: string,
  pinSalt: string,
  pin: string
): Promise<ProtectedVaultPayload | null> {
  const normalizedId = profileId.trim().toUpperCase();
  const verifierId = await computePinVerifier(normalizedId, pinSalt, pin);
  const vaultSnap = await getDoc(
    doc(db, 'profiles', normalizedId, 'protectedVault', verifierId)
  );
  if (!vaultSnap.exists()) {
    return null;
  }
  return vaultSnap.data() as ProtectedVaultPayload;
}

export async function loadOwnerProfileVault(
  profileId: string,
  ownerId: string
): Promise<{ verifierId: string; payload: ProtectedVaultPayload } | null> {
  const normalizedId = profileId.trim().toUpperCase();
  const q = query(
    collection(db, 'profiles', normalizedId, 'protectedVault'),
    where('ownerId', '==', ownerId),
    limit(1)
  );
  const snap = await getDocs(q);
  if (snap.empty) {
    return null;
  }
  const first = snap.docs[0];
  return {
    verifierId: first.id,
    payload: first.data() as ProtectedVaultPayload,
  };
}

export async function getAllOwnerVaultDocIds(
  profileId: string,
  ownerId: string
): Promise<string[]> {
  const normalizedId = profileId.trim().toUpperCase();
  const q = query(
    collection(db, 'profiles', normalizedId, 'protectedVault'),
    where('ownerId', '==', ownerId)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => d.id);
}
