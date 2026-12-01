import type { Timestamp } from 'firebase/firestore';

export type CardTheme = 'obsidian' | 'cobalt' | 'emerald' | 'frost' | 'custom';
export type CardCategory = 'developer' | 'gamer' | 'business' | 'creator' | 'custom';
export type EventCategory =
  | 'college_fest'
  | 'sports_match'
  | 'community_drive'
  | 'conference'
  | 'custom';

export type FamilyRelation =
  | 'Head of Family'
  | 'Spouse'
  | 'Father'
  | 'Mother'
  | 'Son'
  | 'Daughter'
  | 'Brother'
  | 'Sister'
  | 'Member';

export interface ProfileFormValues {
  fullName: string;
  role: string;
  cardCategory: CardCategory;
  bio: string;
  phone: string;
  avatarUrl: string;
  email: string;
  website: string;
  github: string;
  linkedin: string;
  twitter: string;
  cardTheme: CardTheme;
  customAccentHex: string;
  customGradientToHex: string;
  isPinProtected: boolean;
  pinCode: string;
  pinSalt?: string;
  eventId?: string;
  eventName?: string;
  eventOwnerId?: string;
  familyId?: string;
  familyName?: string;
  familyRelation?: string;
}

export interface ProfileRecord extends Omit<ProfileFormValues, 'pinCode'> {
  docId: string;
  profileId: string;
  ownerId: string;
  scanCount: number;
  isPinProtected: boolean;
  pinSalt?: string;
  pinCode?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ProtectedVaultPayload {
  profileId: string;
  ownerId: string;
  bio: string;
  phone: string;
  email?: string;
  website?: string;
  github?: string;
  linkedin?: string;
  twitter?: string;
  updatedAt?: Timestamp | null;
}

export interface EventFormValues {
  name: string;
  category: EventCategory;
  description: string;
  venue: string;
  eventDate: string;
  maxCards: number;
  defaultCardTheme: CardTheme;
  defaultCustomAccentHex: string;
  defaultCustomGradientToHex: string;
  isActive: boolean;
}

export interface EventRecord extends EventFormValues {
  docId: string;
  eventId: string;
  ownerId: string;
  generatedCount: number;
  lastIssuedProfileId?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface FamilyFormValues {
  familyName: string;
  headName: string;
  city: string;
}

export interface FamilyRecord extends FamilyFormValues {
  docId: string;
  familyId: string;
  ownerId: string;
  memberProfileIds: string[];
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}
