import type {
  CardCategory,
  CardTheme,
  EventCategory,
  EventFormValues,
  FamilyFormValues,
  FamilyRelation,
  ProfileFormValues,
} from '../types/profile';

// Synchronized verbatim with firebase-blueprint.json & firestore.rules
export const PROFILE_LIMITS = {
  profileIdPattern: /^UID-[0-9]{4,8}$/,
  fullNameMin: 2,
  fullNameMax: 80,
  roleMin: 2,
  roleMax: 80,
  bioMin: 1,
  bioMax: 400,
  phoneMin: 5,
  phoneMax: 24,
  phonePattern: /^[+0-9()\s-]{5,24}$/,
  avatarUrlMax: 150000,
  emailMax: 120,
  websiteMax: 200,
  githubMax: 100,
  linkedinMax: 120,
  twitterMax: 100,
  hexColorPattern: /^#[0-9A-Fa-f]{6}$/,
  pinPattern: /^[0-9]{4}$/,
} as const;

export const EVENT_LIMITS = {
  eventIdPattern: /^EVT-[A-Z0-9]{4,16}$/,
  nameMin: 2,
  nameMax: 80,
  descriptionMax: 300,
  venueMax: 120,
  eventDateMax: 40,
  maxCardsMin: 1,
  maxCardsMax: 10000,
} as const;

export const FAMILY_LIMITS = {
  familyIdPattern: /^FAM-[A-Z0-9]{4,16}$/,
  familyNameMin: 2,
  familyNameMax: 80,
  headNameMax: 80,
  cityMax: 120,
  relationMax: 40,
  maxMembers: 15,
} as const;

export const FAMILY_RELATIONS: FamilyRelation[] = [
  'Head of Family',
  'Spouse',
  'Father',
  'Mother',
  'Son',
  'Daughter',
  'Brother',
  'Sister',
  'Member',
];

export const VALID_CARD_THEMES: CardTheme[] = [
  'obsidian',
  'cobalt',
  'emerald',
  'frost',
  'custom',
];

export const VALID_CARD_CATEGORIES: CardCategory[] = [
  'developer',
  'gamer',
  'business',
  'creator',
  'custom',
];

export const VALID_EVENT_CATEGORIES: EventCategory[] = [
  'college_fest',
  'sports_match',
  'community_drive',
  'conference',
  'custom',
];

export const CARD_CATEGORY_META: Record<
  CardCategory,
  { label: string; suggestedRole: string }
> = {
  developer: { label: 'Developer', suggestedRole: 'Full-Stack Developer' },
  gamer: { label: 'Gamer', suggestedRole: 'Esports & Streamer' },
  business: { label: 'Business / Shop', suggestedRole: 'Founder & Store Owner' },
  creator: { label: 'Creator', suggestedRole: 'Digital Creator & Designer' },
  custom: { label: 'Custom', suggestedRole: 'Consultant & Specialist' },
};

export const EVENT_CATEGORY_META: Record<
  EventCategory,
  { label: string; sampleTitle: string }
> = {
  college_fest: { label: 'College Fest', sampleTitle: 'Annual Tech & Cultural Fest' },
  sports_match: { label: 'Cricket / Sports Match', sampleTitle: 'Premier Cricket Cup' },
  community_drive: { label: 'Community Drive', sampleTitle: 'Neighborhood Green Drive' },
  conference: { label: 'Conference / Summit', sampleTitle: 'Founders & Builders Meetup' },
  custom: { label: 'Function / Custom Event', sampleTitle: 'Family Function & Gathering' },
};

export const CUSTOM_ACCENT_PRESETS: {
  id: string;
  label: string;
  startHex: string;
  endHex: string;
}[] = [
  { id: 'neon-green', label: 'Neon Green', startHex: '#22C55E', endHex: '#0D9488' },
  { id: 'sunset-orange', label: 'Sunset Orange', startHex: '#F97316', endHex: '#E11D48' },
  { id: 'royal-purple', label: 'Royal Purple', startHex: '#7C3AED', endHex: '#4F46E5' },
  { id: 'electric-cyan', label: 'Electric Cyan', startHex: '#06B6D4', endHex: '#2563EB' },
  { id: 'rose-gold', label: 'Rose Gold', startHex: '#EC4899', endHex: '#F59E0B' },
];

export function generateCandidateProfileId(): string {
  const randomDigits = Math.floor(1000 + Math.random() * 9000);
  return `UID-${randomDigits}`;
}

export function generateCandidateEventId(name?: string): string {
  const prefix = (name || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4);
  const randomNum = Math.floor(1000 + Math.random() * 9000);
  const code = `${prefix}${randomNum}`.slice(0, 12);
  return `EVT-${code.length >= 4 ? code : randomNum}`;
}

export function generateCandidateFamilyId(familyName?: string): string {
  const prefix = (familyName || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4);
  const randomNum = Math.floor(1000 + Math.random() * 9000);
  const code = `${prefix}${randomNum}`.slice(0, 12);
  return `FAM-${code.length >= 4 ? code : randomNum}`;
}

export function isValidProfileId(id: string | null | undefined): id is string {
  return typeof id === 'string' && PROFILE_LIMITS.profileIdPattern.test(id.trim());
}

export function isValidEventId(id: string | null | undefined): id is string {
  return typeof id === 'string' && EVENT_LIMITS.eventIdPattern.test(id.trim().toUpperCase());
}

export function isValidFamilyId(id: string | null | undefined): id is string {
  return typeof id === 'string' && FAMILY_LIMITS.familyIdPattern.test(id.trim().toUpperCase());
}

export function isValidHexColor(hex: string | null | undefined): hex is string {
  return typeof hex === 'string' && PROFILE_LIMITS.hexColorPattern.test(hex.trim());
}

export function isValidPinCode(pin: string | null | undefined): pin is string {
  return typeof pin === 'string' && PROFILE_LIMITS.pinPattern.test(pin.trim());
}

export function validateProfileForm(
  values: ProfileFormValues,
  options?: { hasExistingPin?: boolean }
): Record<string, string> {
  const errors: Record<string, string> = {};
  const fullName = values.fullName.trim();
  const role = values.role.trim();
  const bio = values.bio.trim();
  const phone = values.phone.trim();
  const avatarUrl = values.avatarUrl.trim();

  if (fullName.length < PROFILE_LIMITS.fullNameMin || fullName.length > PROFILE_LIMITS.fullNameMax) {
    errors.fullName = `Full name must be between ${PROFILE_LIMITS.fullNameMin} and ${PROFILE_LIMITS.fullNameMax} characters.`;
  }

  if (role.length < PROFILE_LIMITS.roleMin || role.length > PROFILE_LIMITS.roleMax) {
    errors.role = `Title / Role must be between ${PROFILE_LIMITS.roleMin} and ${PROFILE_LIMITS.roleMax} characters.`;
  }

  if (bio.length < PROFILE_LIMITS.bioMin || bio.length > PROFILE_LIMITS.bioMax) {
    errors.bio = `Bio must be between ${PROFILE_LIMITS.bioMin} and ${PROFILE_LIMITS.bioMax} characters.`;
  }

  if (
    phone.length < PROFILE_LIMITS.phoneMin ||
    phone.length > PROFILE_LIMITS.phoneMax ||
    !PROFILE_LIMITS.phonePattern.test(phone)
  ) {
    errors.phone = 'Enter a valid phone number (5–24 digits, spaces, +, -, or parentheses).';
  }

  if (!avatarUrl) {
    errors.avatarUrl = 'Provide a profile picture URL, upload a photo, or choose a studio preset.';
  } else if (avatarUrl.length > PROFILE_LIMITS.avatarUrlMax) {
    errors.avatarUrl = 'Image payload exceeds 150 KB limit. Please upload a smaller photo or use a shorter image URL.';
  }

  if (values.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) {
    errors.email = 'Enter a valid email address.';
  }

  if (values.cardTheme === 'custom') {
    if (!isValidHexColor(values.customAccentHex) || !isValidHexColor(values.customGradientToHex)) {
      errors.cardTheme = 'Custom theme requires valid 6-digit hex colors (e.g. #22C55E).';
    }
  }

  if (values.isPinProtected) {
    const trimmedPin = values.pinCode.trim();
    if (!options?.hasExistingPin && !isValidPinCode(trimmedPin)) {
      errors.pinCode = 'Enter a valid 4-digit numeric PIN (e.g. 4829).';
    } else if (trimmedPin.length > 0 && !isValidPinCode(trimmedPin)) {
      errors.pinCode = 'PIN must be exactly 4 numeric digits (0–9).';
    }
  }

  return errors;
}

export function sanitizeProfilePayload(values: ProfileFormValues): ProfileFormValues {
  const safeAccent = isValidHexColor(values.customAccentHex)
    ? values.customAccentHex.trim().toUpperCase()
    : '#22C55E';
  const safeEnd = isValidHexColor(values.customGradientToHex)
    ? values.customGradientToHex.trim().toUpperCase()
    : '#0D9488';

  const cleanFamilyId = isValidFamilyId(values.familyId)
    ? values.familyId.trim().toUpperCase()
    : undefined;
  const cleanFamilyName = cleanFamilyId
    ? values.familyName?.trim().slice(0, FAMILY_LIMITS.familyNameMax) || undefined
    : undefined;
  const cleanFamilyRelation = cleanFamilyId
    ? values.familyRelation?.trim().slice(0, FAMILY_LIMITS.relationMax) || 'Member'
    : undefined;

  return {
    fullName: values.fullName.trim().slice(0, PROFILE_LIMITS.fullNameMax),
    role: values.role.trim().slice(0, PROFILE_LIMITS.roleMax),
    cardCategory: VALID_CARD_CATEGORIES.includes(values.cardCategory)
      ? values.cardCategory
      : 'developer',
    bio: values.bio.trim().slice(0, PROFILE_LIMITS.bioMax),
    phone: values.phone.trim().slice(0, PROFILE_LIMITS.phoneMax),
    avatarUrl: values.avatarUrl.trim().slice(0, PROFILE_LIMITS.avatarUrlMax),
    email: values.email.trim().slice(0, PROFILE_LIMITS.emailMax),
    website: values.website.trim().slice(0, PROFILE_LIMITS.websiteMax),
    github: values.github.trim().slice(0, PROFILE_LIMITS.githubMax),
    linkedin: values.linkedin.trim().slice(0, PROFILE_LIMITS.linkedinMax),
    twitter: values.twitter.trim().slice(0, PROFILE_LIMITS.twitterMax),
    cardTheme: VALID_CARD_THEMES.includes(values.cardTheme) ? values.cardTheme : 'obsidian',
    customAccentHex: safeAccent,
    customGradientToHex: safeEnd,
    isPinProtected: Boolean(values.isPinProtected),
    pinCode: values.pinCode.trim(),
    pinSalt: values.pinSalt,
    eventId: values.eventId,
    eventName: values.eventName,
    eventOwnerId: values.eventOwnerId,
    familyId: cleanFamilyId,
    familyName: cleanFamilyName,
    familyRelation: cleanFamilyRelation,
  };
}

export function validateEventForm(
  values: EventFormValues,
  minQuotaAllowed = 1
): Record<string, string> {
  const errors: Record<string, string> = {};
  const name = values.name.trim();
  if (name.length < EVENT_LIMITS.nameMin || name.length > EVENT_LIMITS.nameMax) {
    errors.name = `Event name must be between ${EVENT_LIMITS.nameMin} and ${EVENT_LIMITS.nameMax} characters.`;
  }
  if (
    !Number.isInteger(values.maxCards) ||
    values.maxCards < Math.max(EVENT_LIMITS.maxCardsMin, minQuotaAllowed) ||
    values.maxCards > EVENT_LIMITS.maxCardsMax
  ) {
    errors.maxCards =
      minQuotaAllowed > 1
        ? `Max card limit must be between ${minQuotaAllowed} (already generated) and ${EVENT_LIMITS.maxCardsMax}.`
        : `Max card limit must be between 1 and ${EVENT_LIMITS.maxCardsMax}.`;
  }
  if (values.description.trim().length > EVENT_LIMITS.descriptionMax) {
    errors.description = `Description must be ${EVENT_LIMITS.descriptionMax} characters or fewer.`;
  }
  if (values.defaultCardTheme === 'custom') {
    if (
      !isValidHexColor(values.defaultCustomAccentHex) ||
      !isValidHexColor(values.defaultCustomGradientToHex)
    ) {
      errors.defaultCardTheme = 'Select valid 6-digit hex colors for the custom gradient.';
    }
  }
  return errors;
}

export function validateFamilyForm(values: FamilyFormValues): Record<string, string> {
  const errors: Record<string, string> = {};
  const familyName = values.familyName.trim();
  if (
    familyName.length < FAMILY_LIMITS.familyNameMin ||
    familyName.length > FAMILY_LIMITS.familyNameMax
  ) {
    errors.familyName = `Family name must be between ${FAMILY_LIMITS.familyNameMin} and ${FAMILY_LIMITS.familyNameMax} characters.`;
  }
  if (values.headName.trim().length > FAMILY_LIMITS.headNameMax) {
    errors.headName = `Head name must be ${FAMILY_LIMITS.headNameMax} characters or fewer.`;
  }
  if (values.city.trim().length > FAMILY_LIMITS.cityMax) {
    errors.city = `City / Address must be ${FAMILY_LIMITS.cityMax} characters or fewer.`;
  }
  return errors;
}

export function normalizeExternalUrl(
  raw: string,
  platform?: 'github' | 'linkedin' | 'twitter' | 'website'
): string {
  const val = raw.trim();
  if (!val) return '';
  if (/^https?:\/\//i.test(val)) return val;

  const cleanHandle = val.replace(/^@/, '');
  switch (platform) {
    case 'github':
      return cleanHandle.includes('github.com') ? `https://${cleanHandle}` : `https://github.com/${cleanHandle}`;
    case 'linkedin':
      return cleanHandle.includes('linkedin.com') ? `https://${cleanHandle}` : `https://linkedin.com/in/${cleanHandle}`;
    case 'twitter':
      return cleanHandle.includes('x.com') || cleanHandle.includes('twitter.com')
        ? `https://${cleanHandle}`
        : `https://x.com/${cleanHandle}`;
    default:
      return `https://${val}`;
  }
}

export function getPublicProfileUrl(profileId: string): string {
  if (typeof window === 'undefined') return `/?id=${profileId}`;
  return `${window.location.origin}/?id=${encodeURIComponent(profileId)}`;
}

export function getEventGeneratorUrl(eventId: string): string {
  if (typeof window === 'undefined') return `/?event=${eventId}`;
  return `${window.location.origin}/?event=${encodeURIComponent(eventId)}`;
}

export function getFamilyUrl(familyId: string): string {
  if (typeof window === 'undefined') return `/?family=${familyId}`;
  return `${window.location.origin}/?family=${encodeURIComponent(familyId)}`;
}
