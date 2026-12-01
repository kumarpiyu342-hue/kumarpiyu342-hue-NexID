import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  collection,
  deleteField,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { LogIn, LogOut } from 'lucide-react';
import type {
  FamilyRecord,
  ProfileFormValues,
  ProfileRecord,
} from './types/profile';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  testConnection,
} from './lib/firebase';
import {
  computePinVerifier,
  generatePinSalt,
  getAllOwnerVaultDocIds,
  loadOwnerProfileVault,
} from './lib/security';
import {
  CARD_CATEGORY_META,
  FAMILY_LIMITS,
  generateCandidateProfileId,
  isValidPinCode,
  isValidProfileId,
  sanitizeProfilePayload,
  validateProfileForm,
} from './lib/validation';
import { ErrorBoundary } from './components/ErrorBoundary';
import { DigitalIdCard } from './components/DigitalIdCard';
import { ProfileForm, STUDIO_PRESET_AVATARS } from './components/ProfileForm';
import { PublicProfileView } from './components/PublicProfileView';
import { MyCardsView } from './components/MyCardsView';
import { EventManagerView } from './components/EventManagerView';
import { EventGeneratorView } from './components/EventGeneratorView';
import { LookupView } from './components/LookupView';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AuthView } from './components/AuthView';

type AppRoute = 'studio' | 'events' | 'dashboard' | 'lookup' | 'login';

const INITIAL_FORM_VALUES: ProfileFormValues = {
  fullName: '',
  role: '',
  cardCategory: 'developer',
  bio: '',
  phone: '',
  avatarUrl: STUDIO_PRESET_AVATARS[0].url,
  email: '',
  website: '',
  github: '',
  linkedin: '',
  twitter: '',
  cardTheme: 'obsidian',
  customAccentHex: '#22C55E',
  customGradientToHex: '#0D9488',
  isPinProtected: false,
  pinCode: '',
};

function readRouteState(): {
  route: AppRoute;
  eventsTab: 'events' | 'families';
  publicId: string | null;
  publicFamilyId: string | null;
  eventId: string | null;
} {
  if (typeof window === 'undefined') {
    return {
      route: 'studio',
      eventsTab: 'events',
      publicId: null,
      publicFamilyId: null,
      eventId: null,
    };
  }
  const params = new URLSearchParams(window.location.search);
  const rawId = params.get('id');
  if (rawId && rawId.trim()) {
    return {
      route: 'studio',
      eventsTab: 'events',
      publicId: rawId.trim(),
      publicFamilyId: null,
      eventId: null,
    };
  }
  const rawFamily = params.get('family');
  if (rawFamily && rawFamily.trim()) {
    return {
      route: 'studio',
      eventsTab: 'events',
      publicId: null,
      publicFamilyId: rawFamily.trim(),
      eventId: null,
    };
  }
  const rawEvent = params.get('event');
  if (rawEvent && rawEvent.trim()) {
    return {
      route: 'studio',
      eventsTab: 'events',
      publicId: null,
      publicFamilyId: null,
      eventId: rawEvent.trim(),
    };
  }
  const path = window.location.pathname.toLowerCase();
  if (path === '/family') {
    return {
      route: 'events',
      eventsTab: 'families',
      publicId: null,
      publicFamilyId: null,
      eventId: null,
    };
  }
  if (path === '/events') {
    return {
      route: 'events',
      eventsTab: 'events',
      publicId: null,
      publicFamilyId: null,
      eventId: null,
    };
  }
  if (path === '/dashboard') {
    return {
      route: 'dashboard',
      eventsTab: 'events',
      publicId: null,
      publicFamilyId: null,
      eventId: null,
    };
  }
  if (path === '/login') {
    return {
      route: 'login',
      eventsTab: 'events',
      publicId: null,
      publicFamilyId: null,
      eventId: null,
    };
  }
  if (path === '/lookup') {
    return {
      route: 'lookup',
      eventsTab: 'events',
      publicId: null,
      publicFamilyId: null,
      eventId: null,
    };
  }
  return {
    route: 'studio',
    eventsTab: 'events',
    publicId: null,
    publicFamilyId: null,
    eventId: null,
  };
}

function NexIdWorkspace() {
  const initial = readRouteState();
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [activeRoute, setActiveRoute] = useState<AppRoute>(initial.route);
  const [eventsTab, setEventsTab] = useState<'events' | 'families'>(initial.eventsTab);
  const [publicId, setPublicId] = useState<string | null>(initial.publicId);
  const [publicFamilyId, setPublicFamilyId] = useState<string | null>(
    initial.publicFamilyId
  );
  const [activeEventId, setActiveEventId] = useState<string | null>(initial.eventId);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [pendingAuthAction, setPendingAuthAction] = useState<(() => Promise<void>) | null>(null);

  const [userCards, setUserCards] = useState<ProfileRecord[]>([]);
  const [families, setFamilies] = useState<FamilyRecord[]>([]);
  const [familiesLoading, setFamiliesLoading] = useState(false);
  const [formValues, setFormValues] = useState<ProfileFormValues>(INITIAL_FORM_VALUES);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [editingDocId, setEditingDocId] = useState<string | null>(null);
  const [editingHasExistingPin, setEditingHasExistingPin] = useState(false);
  const [editingPinSalt, setEditingPinSalt] = useState<string | undefined>(undefined);
  const [editingPrevFamilyId, setEditingPrevFamilyId] = useState<string | undefined>(
    undefined
  );
  const [savedProfileId, setSavedProfileId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saveBanner, setSaveBanner] = useState<string | null>(null);

  useEffect(() => {
    testConnection();
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  // Subscribe to current user's cards so Studio supports multi-card switching
  useEffect(() => {
    if (!user) {
      setUserCards([]);
      return;
    }

    const q = query(collection(db, 'profiles'), where('ownerId', '==', user.uid));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: ProfileRecord[] = snapshot.docs.map((snap) => {
          const data = snap.data() as Partial<ProfileRecord>;
          return {
            docId: snap.id,
            profileId: data.profileId || snap.id,
            ownerId: data.ownerId || user.uid,
            fullName: data.fullName || '',
            role: data.role || '',
            cardCategory: data.cardCategory || 'developer',
            bio: data.bio || '',
            phone: data.phone || '',
            avatarUrl: data.avatarUrl || '',
            email: data.email || '',
            website: data.website || '',
            github: data.github || '',
            linkedin: data.linkedin || '',
            twitter: data.twitter || '',
            cardTheme: data.cardTheme || 'obsidian',
            customAccentHex: data.customAccentHex || '#22C55E',
            customGradientToHex: data.customGradientToHex || '#0D9488',
            isPinProtected: Boolean(data.isPinProtected),
            pinSalt: data.pinSalt,
            eventId: data.eventId,
            eventName: data.eventName,
            eventOwnerId: data.eventOwnerId,
            familyId: data.familyId,
            familyName: data.familyName,
            familyRelation: data.familyRelation,
            scanCount: typeof data.scanCount === 'number' ? data.scanCount : 0,
            createdAt: data.createdAt ?? null,
            updatedAt: data.updatedAt ?? null,
          };
        });
        list.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setUserCards(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'profiles');
      }
    );

    return () => unsubscribe();
  }, [user]);

  // Subscribe to current user's Family households
  useEffect(() => {
    if (!user) {
      setFamilies([]);
      setFamiliesLoading(false);
      return;
    }

    setFamiliesLoading(true);
    const fq = query(collection(db, 'families'), where('ownerId', '==', user.uid));
    const unsubscribe = onSnapshot(
      fq,
      (snapshot) => {
        const list: FamilyRecord[] = snapshot.docs.map((snap) => {
          const data = snap.data() as Partial<FamilyRecord>;
          return {
            docId: snap.id,
            familyId: data.familyId || snap.id,
            ownerId: data.ownerId || user.uid,
            familyName: data.familyName || '',
            headName: data.headName || '',
            city: data.city || '',
            memberProfileIds: Array.isArray(data.memberProfileIds)
              ? data.memberProfileIds
              : [],
            createdAt: data.createdAt ?? null,
            updatedAt: data.updatedAt ?? null,
          };
        });
        list.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setFamilies(list);
        setFamiliesLoading(false);
      },
      (error) => {
        setFamiliesLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'families');
      }
    );

    return () => unsubscribe();
  }, [user]);

  useEffect(() => {
    const handlePopState = () => {
      const next = readRouteState();
      setActiveRoute(next.route);
      setEventsTab(next.eventsTab);
      setPublicId(next.publicId);
      setPublicFamilyId(next.publicFamilyId);
      setActiveEventId(next.eventId);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigateToPublicProfile = useCallback((profileId: string) => {
    const nextUrl = `/?id=${encodeURIComponent(profileId)}`;
    window.history.pushState({}, '', nextUrl);
    setActiveEventId(null);
    setPublicFamilyId(null);
    setPublicId(profileId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const navigateToPublicFamily = useCallback((familyId: string) => {
    const nextUrl = `/?family=${encodeURIComponent(familyId)}`;
    window.history.pushState({}, '', nextUrl);
    setActiveEventId(null);
    setPublicId(null);
    setPublicFamilyId(familyId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const navigateToEventGenerator = useCallback((eventId: string) => {
    const nextUrl = `/?event=${encodeURIComponent(eventId)}`;
    window.history.pushState({}, '', nextUrl);
    setPublicId(null);
    setPublicFamilyId(null);
    setActiveEventId(eventId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const navigateToRoute = useCallback(
    (route: AppRoute, targetEventsTab: 'events' | 'families' = 'events') => {
      const targetPath =
        route === 'events'
          ? '/events'
          : route === 'dashboard'
            ? '/dashboard'
            : route === 'login'
              ? '/login'
              : route === 'lookup'
                ? '/lookup'
                : '/';
      window.history.pushState({}, '', targetPath);
      setPublicId(null);
      setPublicFamilyId(null);
      setActiveEventId(null);
      if (route === 'events') {
        setEventsTab(targetEventsTab);
      }
      setActiveRoute(route);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  const handleSignOut = async () => {
    await signOut(auth);
    if (activeRoute === 'dashboard' || activeRoute === 'events') {
      navigateToRoute('login');
    }
  };

  const allocateUniqueProfileId = async (): Promise<string> => {
    for (let attempt = 0; attempt < 6; attempt++) {
      const candidate = generateCandidateProfileId();
      const snap = await getDoc(doc(db, 'profiles', candidate));
      if (!snap.exists()) {
        return candidate;
      }
    }
    return `UID-${Date.now().toString().slice(-6)}`;
  };

  const persistProfileToFirestore = async (currentUser: User) => {
    const clean = sanitizeProfilePayload(formValues);
    const isEditing = Boolean(editingDocId && isValidProfileId(editingDocId));
    const targetId = isEditing && editingDocId ? editingDocId : await allocateUniqueProfileId();
    const path = `profiles/${targetId}`;

    const batch = writeBatch(db);
    const profileRef = doc(db, 'profiles', targetId);

    if (isEditing && editingDocId) {
      try {
        const existingVaultIds = await getAllOwnerVaultDocIds(editingDocId, currentUser.uid);

        const updatePayload: Record<string, unknown> = {
          fullName: clean.fullName,
          role: clean.role,
          cardCategory: clean.cardCategory,
          avatarUrl: clean.avatarUrl,
          cardTheme: clean.cardTheme,
          customAccentHex: clean.customAccentHex,
          customGradientToHex: clean.customGradientToHex,
          isPinProtected: clean.isPinProtected,
          updatedAt: serverTimestamp(),
        };

        if (clean.isPinProtected) {
          const updatingPin = isValidPinCode(clean.pinCode);
          const nextSalt =
            updatingPin || !editingPinSalt ? generatePinSalt() : editingPinSalt;

          updatePayload.pinSalt = nextSalt;
          // Scrub PII from public profile document
          updatePayload.bio = deleteField();
          updatePayload.phone = deleteField();
          updatePayload.email = deleteField();
          updatePayload.website = deleteField();
          updatePayload.github = deleteField();
          updatePayload.linkedin = deleteField();
          updatePayload.twitter = deleteField();

          let targetVerifierId = existingVaultIds[0];
          if (updatingPin || !targetVerifierId) {
            if (!updatingPin) {
              throw new Error('Please enter a 4-digit PIN to enable PIN protection.');
            }
            targetVerifierId = await computePinVerifier(
              targetId,
              nextSalt,
              clean.pinCode
            );
            for (const oldId of existingVaultIds) {
              if (oldId !== targetVerifierId) {
                batch.delete(doc(db, 'profiles', targetId, 'protectedVault', oldId));
              }
            }
          }

          const vaultPayload: Record<string, unknown> = {
            profileId: targetId,
            ownerId: currentUser.uid,
            bio: clean.bio,
            phone: clean.phone,
            updatedAt: serverTimestamp(),
          };
          if (clean.email) vaultPayload.email = clean.email;
          if (clean.website) vaultPayload.website = clean.website;
          if (clean.github) vaultPayload.github = clean.github;
          if (clean.linkedin) vaultPayload.linkedin = clean.linkedin;
          if (clean.twitter) vaultPayload.twitter = clean.twitter;

          batch.set(
            doc(db, 'profiles', targetId, 'protectedVault', targetVerifierId),
            vaultPayload
          );
          setEditingPinSalt(nextSalt);
          setEditingHasExistingPin(true);
        } else {
          // PIN protection disabled: restore full details onto public doc and delete vault docs
          updatePayload.pinSalt = deleteField();
          updatePayload.bio = clean.bio;
          updatePayload.phone = clean.phone;
          updatePayload.email = clean.email;
          updatePayload.website = clean.website;
          updatePayload.github = clean.github;
          updatePayload.linkedin = clean.linkedin;
          updatePayload.twitter = clean.twitter;

          for (const oldId of existingVaultIds) {
            batch.delete(doc(db, 'profiles', targetId, 'protectedVault', oldId));
          }
          setEditingPinSalt(undefined);
          setEditingHasExistingPin(false);
        }

        const targetFamily = clean.familyId
          ? families.find((f) => f.familyId === clean.familyId)
          : undefined;

        if (clean.familyId && targetFamily) {
          const alreadyMember = targetFamily.memberProfileIds.includes(targetId);
          if (
            !alreadyMember &&
            targetFamily.memberProfileIds.length >= FAMILY_LIMITS.maxMembers
          ) {
            throw new Error(
              `Family ${targetFamily.familyName} already has the maximum ${FAMILY_LIMITS.maxMembers} members.`
            );
          }
          updatePayload.familyId = targetFamily.familyId;
          updatePayload.familyName = targetFamily.familyName;
          updatePayload.familyRelation = clean.familyRelation || 'Member';

          if (!alreadyMember) {
            batch.update(doc(db, 'families', targetFamily.familyId), {
              memberProfileIds: [...targetFamily.memberProfileIds, targetId],
              updatedAt: serverTimestamp(),
            });
          }
        } else {
          updatePayload.familyId = deleteField();
          updatePayload.familyName = deleteField();
          updatePayload.familyRelation = deleteField();
        }

        if (
          editingPrevFamilyId &&
          editingPrevFamilyId !== (targetFamily?.familyId ?? undefined)
        ) {
          const prevFam = families.find((f) => f.familyId === editingPrevFamilyId);
          if (prevFam) {
            batch.update(doc(db, 'families', prevFam.familyId), {
              memberProfileIds: prevFam.memberProfileIds.filter(
                (id) => id !== targetId
              ),
              updatedAt: serverTimestamp(),
            });
          }
        }

        batch.update(profileRef, updatePayload);
        await batch.commit();

        setEditingPrevFamilyId(targetFamily?.familyId);
        setSavedProfileId(targetId);
        setFormValues((prev) => ({ ...prev, pinCode: '' }));
        setSaveBanner(`Updated Nex Card ${targetId}.`);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    } else {
      try {
        const targetFamily = clean.familyId
          ? families.find((f) => f.familyId === clean.familyId)
          : undefined;

        const createPayload: Record<string, unknown> = {
          profileId: targetId,
          ownerId: currentUser.uid,
          fullName: clean.fullName,
          role: clean.role,
          cardCategory: clean.cardCategory,
          avatarUrl: clean.avatarUrl,
          cardTheme: clean.cardTheme,
          customAccentHex: clean.customAccentHex,
          customGradientToHex: clean.customGradientToHex,
          isPinProtected: clean.isPinProtected,
          scanCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };

        if (targetFamily) {
          if (targetFamily.memberProfileIds.length >= FAMILY_LIMITS.maxMembers) {
            throw new Error(
              `Family ${targetFamily.familyName} already has the maximum ${FAMILY_LIMITS.maxMembers} members.`
            );
          }
          createPayload.familyId = targetFamily.familyId;
          createPayload.familyName = targetFamily.familyName;
          createPayload.familyRelation = clean.familyRelation || 'Member';

          if (!targetFamily.memberProfileIds.includes(targetId)) {
            batch.update(doc(db, 'families', targetFamily.familyId), {
              memberProfileIds: [...targetFamily.memberProfileIds, targetId],
              updatedAt: serverTimestamp(),
            });
          }
        }

        if (clean.isPinProtected) {
          const pinSalt = generatePinSalt();
          const verifierId = await computePinVerifier(targetId, pinSalt, clean.pinCode);
          createPayload.pinSalt = pinSalt;

          const vaultPayload: Record<string, unknown> = {
            profileId: targetId,
            ownerId: currentUser.uid,
            bio: clean.bio,
            phone: clean.phone,
            updatedAt: serverTimestamp(),
          };
          if (clean.email) vaultPayload.email = clean.email;
          if (clean.website) vaultPayload.website = clean.website;
          if (clean.github) vaultPayload.github = clean.github;
          if (clean.linkedin) vaultPayload.linkedin = clean.linkedin;
          if (clean.twitter) vaultPayload.twitter = clean.twitter;

          batch.set(profileRef, createPayload);
          batch.set(
            doc(db, 'profiles', targetId, 'protectedVault', verifierId),
            vaultPayload
          );
          setEditingPinSalt(pinSalt);
          setEditingHasExistingPin(true);
        } else {
          createPayload.bio = clean.bio;
          createPayload.phone = clean.phone;
          if (clean.email) createPayload.email = clean.email;
          if (clean.website) createPayload.website = clean.website;
          if (clean.github) createPayload.github = clean.github;
          if (clean.linkedin) createPayload.linkedin = clean.linkedin;
          if (clean.twitter) createPayload.twitter = clean.twitter;
          batch.set(profileRef, createPayload);
          setEditingPinSalt(undefined);
          setEditingHasExistingPin(false);
        }

        await batch.commit();

        setEditingPrevFamilyId(targetFamily?.familyId);
        setSavedProfileId(targetId);
        setEditingDocId(targetId);
        setFormValues((prev) => ({ ...prev, pinCode: '' }));
        setSaveBanner(`Generated Nex Card ${targetId} and saved to Firestore.`);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    }
  };

  const handleSubmitProfile = async () => {
    setSaveBanner(null);
    setSubmitError(null);

    const validationErrors = validateProfileForm(formValues, {
      hasExistingPin: editingHasExistingPin,
    });
    setFormErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) {
      return;
    }

    const currentUser = auth.currentUser;
    if (!currentUser) {
      setPendingAuthAction(null);
      setShowAuthModal(true);
      return;
    }

    setSubmitting(true);
    try {
      await persistProfileToFirestore(currentUser);
    } catch (error) {
      const rawMsg = error instanceof Error ? error.message : String(error);
      if (rawMsg.includes('Quota exceeded')) {
        setSubmitError(
          'Firestore daily quota exceeded. Quota resets tomorrow, or upgrade the project plan in Firebase Console.'
        );
      } else {
        setSubmitError(rawMsg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleAuthModalSuccess = async () => {
    setShowAuthModal(false);
    if (pendingAuthAction) {
      const callback = pendingAuthAction;
      setPendingAuthAction(null);
      await callback();
      return;
    }

    if (
      auth.currentUser &&
      Object.keys(
        validateProfileForm(formValues, { hasExistingPin: editingHasExistingPin })
      ).length === 0
    ) {
      setSubmitting(true);
      try {
        await persistProfileToFirestore(auth.currentUser);
      } catch (error) {
        setSubmitError(error instanceof Error ? error.message : String(error));
      } finally {
        setSubmitting(false);
      }
    }
  };

  const handleStartNewCard = () => {
    setEditingDocId(null);
    setEditingHasExistingPin(false);
    setEditingPinSalt(undefined);
    setEditingPrevFamilyId(undefined);
    setSavedProfileId(null);
    setFormErrors({});
    setSubmitError(null);
    setSaveBanner(null);
    setFormValues(INITIAL_FORM_VALUES);
    navigateToRoute('studio');
  };

  const handleCreateFamilyMemberCard = (family: FamilyRecord) => {
    setEditingDocId(null);
    setEditingHasExistingPin(false);
    setEditingPinSalt(undefined);
    setEditingPrevFamilyId(undefined);
    setSavedProfileId(null);
    setFormErrors({});
    setSubmitError(null);
    setSaveBanner(null);
    setFormValues({
      ...INITIAL_FORM_VALUES,
      familyId: family.familyId,
      familyName: family.familyName,
      familyRelation:
        family.memberProfileIds.length === 0 ? 'Head of Family' : 'Member',
    });
    navigateToRoute('studio');
  };

  const handleEditExistingCard = async (record: ProfileRecord) => {
    const targetDocId = record.docId || record.profileId;
    let hydratedBio = record.bio ?? '';
    let hydratedPhone = record.phone ?? '';
    let hydratedEmail = record.email ?? '';
    let hydratedWebsite = record.website ?? '';
    let hydratedGithub = record.github ?? '';
    let hydratedLinkedin = record.linkedin ?? '';
    let hydratedTwitter = record.twitter ?? '';

    if (record.isPinProtected && !hydratedPhone && user) {
      try {
        const res = await loadOwnerProfileVault(targetDocId, user.uid);
        if (res) {
          hydratedBio = res.payload.bio;
          hydratedPhone = res.payload.phone;
          hydratedEmail = res.payload.email || '';
          hydratedWebsite = res.payload.website || '';
          hydratedGithub = res.payload.github || '';
          hydratedLinkedin = res.payload.linkedin || '';
          hydratedTwitter = res.payload.twitter || '';
        }
      } catch {
        // Ignore non-blocking hydrate fallback
      }
    }

    setEditingDocId(targetDocId);
    setEditingHasExistingPin(Boolean(record.isPinProtected));
    setEditingPinSalt(record.pinSalt);
    setEditingPrevFamilyId(record.familyId);
    setSavedProfileId(targetDocId);
    setFormErrors({});
    setSubmitError(null);
    setSaveBanner(null);
    setFormValues({
      fullName: record.fullName ?? '',
      role: record.role ?? '',
      cardCategory: record.cardCategory ?? 'developer',
      bio: hydratedBio,
      phone: hydratedPhone,
      avatarUrl: record.avatarUrl ?? STUDIO_PRESET_AVATARS[0].url,
      email: hydratedEmail,
      website: hydratedWebsite,
      github: hydratedGithub,
      linkedin: hydratedLinkedin,
      twitter: hydratedTwitter,
      cardTheme: record.cardTheme ?? 'obsidian',
      customAccentHex: record.customAccentHex ?? '#22C55E',
      customGradientToHex: record.customGradientToHex ?? '#0D9488',
      isPinProtected: Boolean(record.isPinProtected),
      pinCode: '',
      pinSalt: record.pinSalt,
      eventId: record.eventId,
      eventName: record.eventName,
      eventOwnerId: record.eventOwnerId,
      familyId: record.familyId,
      familyName: record.familyName,
      familyRelation: record.familyRelation,
    });
    navigateToRoute('studio');
  };

  return (
    <div className="min-h-screen bg-slate-50 bg-architectural-grid text-slate-900 flex flex-col">
      {/* Strict 3-Zone Top Bar Contract (Light Mode) */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Wordmark */}
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigateToRoute('studio');
            }}
            className="font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            NexID
          </a>

          {/* Zone 2: Concise single-line navigation links */}
          <nav
            aria-label="Primary Navigation"
            className="flex items-center gap-4 sm:gap-7 text-sm font-medium overflow-x-auto"
          >
            <button
              type="button"
              onClick={() => navigateToRoute('studio')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                !publicId && !publicFamilyId && !activeEventId && activeRoute === 'studio'
                  ? 'border-cyan-600 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Studio
            </button>
            <button
              type="button"
              onClick={() => navigateToRoute('events', 'events')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                activeEventId ||
                publicFamilyId ||
                (!publicId && activeRoute === 'events')
                  ? 'border-cyan-600 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Events
            </button>
            <button
              type="button"
              onClick={() => navigateToRoute('dashboard')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                !publicId && !publicFamilyId && !activeEventId && activeRoute === 'dashboard'
                  ? 'border-cyan-600 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Dashboard
            </button>
            <button
              type="button"
              onClick={() => navigateToRoute('lookup')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                !publicId && !publicFamilyId && !activeEventId && activeRoute === 'lookup'
                  ? 'border-cyan-600 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Lookup
            </button>
          </nav>

          {/* Zone 3: Single Primary Auth Action */}
          <div className="flex items-center shrink-0">
            {!authReady ? (
              <div className="w-24 h-9 rounded-xl bg-slate-200 animate-pulse" />
            ) : user ? (
              <button
                type="button"
                onClick={handleSignOut}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span className="max-w-[120px] truncate hidden sm:inline">
                  {user.displayName ?? user.email ?? 'Account'}
                </span>
                <LogOut className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigateToRoute('login')}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5 shrink-0" />
                <span>Sign in</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Viewport */}
      <main className="flex-1">
        {publicId || publicFamilyId ? (
          <PublicProfileView
            profileId={publicId}
            familyId={publicFamilyId}
            onBackToStudio={() => navigateToRoute('studio')}
          />
        ) : activeEventId ? (
          <EventGeneratorView
            eventId={activeEventId}
            user={user}
            families={families}
            onRequireAuth={(callback) => {
              setPendingAuthAction(() => callback);
              setShowAuthModal(true);
            }}
            onOpenPublicProfile={navigateToPublicProfile}
            onOpenFamilyPublic={navigateToPublicFamily}
            onBackToStudio={() => navigateToRoute('studio')}
          />
        ) : activeRoute === 'login' ? (
          <AuthView onSuccess={() => navigateToRoute('dashboard')} />
        ) : activeRoute === 'events' ? (
          <ProtectedRoute
            user={user}
            authReady={authReady}
            onAuthenticated={() => navigateToRoute('events', eventsTab)}
          >
            {user && (
              <EventManagerView
                user={user}
                userCards={userCards}
                families={families}
                familiesLoading={familiesLoading}
                initialTab={eventsTab}
                onOpenEventGenerator={navigateToEventGenerator}
                onOpenPublicProfile={navigateToPublicProfile}
                onOpenFamilyPublic={navigateToPublicFamily}
                onCreateMemberCard={handleCreateFamilyMemberCard}
              />
            )}
          </ProtectedRoute>
        ) : activeRoute === 'dashboard' ? (
          <ProtectedRoute
            user={user}
            authReady={authReady}
            onAuthenticated={() => navigateToRoute('dashboard')}
          >
            {user && (
              <MyCardsView
                user={user}
                onCreateNew={handleStartNewCard}
                onEditCard={handleEditExistingCard}
                onOpenPublic={navigateToPublicProfile}
              />
            )}
          </ProtectedRoute>
        ) : activeRoute === 'lookup' ? (
          <LookupView
            onOpenProfile={navigateToPublicProfile}
            onOpenFamily={navigateToPublicFamily}
          />
        ) : (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
            <section className="max-w-2xl space-y-2.5">
              <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight text-balance">
                Digital Profile &amp; ID Card Generator
              </h1>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                Mint custom-accented digital ID cards with NFC tap sharing, 4-digit PIN locks, event quota sub-generators, vCard downloads, and live QR analytics.
              </p>
            </section>

            {/* Quick Multi-Card Switcher inside Studio when user has saved cards */}
            {user && userCards.length > 0 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={handleStartNewCard}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    !editingDocId
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  + New Card
                </button>
                {userCards.map((card) => {
                  const active = editingDocId === card.docId;
                  const catLabel =
                    CARD_CATEGORY_META[card.cardCategory ?? 'developer']?.label ??
                    'Developer';
                  return (
                    <button
                      key={card.docId}
                      type="button"
                      onClick={() => handleEditExistingCard(card)}
                      className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        active
                          ? 'bg-cyan-600 border-cyan-600 text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {card.fullName} · {catLabel} ({card.scanCount} scans)
                    </button>
                  );
                })}
              </div>
            )}

            {saveBanner && (
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-emerald-800">{saveBanner}</p>
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => navigateToRoute('dashboard')}
                    className="text-xs font-medium text-slate-700 hover:text-slate-900 underline underline-offset-4 cursor-pointer"
                  >
                    Open Dashboard
                  </button>
                  {savedProfileId && (
                    <button
                      type="button"
                      onClick={() => navigateToPublicProfile(savedProfileId)}
                      className="text-xs font-semibold text-cyan-700 hover:text-cyan-800 underline underline-offset-4 cursor-pointer"
                    >
                      View public page ({savedProfileId})
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-7">
                <ProfileForm
                  values={formValues}
                  errors={formErrors}
                  editingProfileId={editingDocId}
                  hasExistingPin={editingHasExistingPin}
                  submitting={submitting}
                  submitError={submitError}
                  isSignedIn={Boolean(user)}
                  families={families}
                  onNavigateToFamily={() => navigateToRoute('events', 'families')}
                  onChange={setFormValues}
                  onSubmit={handleSubmitProfile}
                  onCancelEdit={handleStartNewCard}
                />
              </div>

              <div className="lg:col-span-5 lg:sticky lg:top-24 space-y-3">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-medium text-slate-600">
                    Live Badge Preview
                  </span>
                  <span className="font-mono-code text-xs text-slate-500">
                    {savedProfileId ? 'Saved in Firestore' : 'Draft Preview'}
                  </span>
                </div>
                <DigitalIdCard
                  profile={formValues}
                  profileId={savedProfileId}
                  onOpenPublic={navigateToPublicProfile}
                />
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Sign-in Modal when submitting Studio or Event form while signed out */}
      {showAuthModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Sign in to save your digital ID card"
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="max-w-md w-full">
            <AuthView
              title="Sign in to save card"
              subtitle="Sign in with Email & Password or Google to save this card to Firestore under your account."
              onSuccess={handleAuthModalSuccess}
              onClose={() => {
                setPendingAuthAction(null);
                setShowAuthModal(false);
              }}
            />
          </div>
        </div>
      )}

      <footer className="border-t border-slate-200 bg-white py-6 px-4 sm:px-6 text-center text-xs text-slate-500">
        NexID Digital Identity Cards · Powered by Cloud Firestore
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <NexIdWorkspace />
    </ErrorBoundary>
  );
}
