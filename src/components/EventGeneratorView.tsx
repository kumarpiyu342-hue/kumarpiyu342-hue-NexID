import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  MapPin,
  Ticket,
} from 'lucide-react';
import type { EventRecord, ProfileFormValues } from '../types/profile';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { computePinVerifier, generatePinSalt } from '../lib/security';
import {
  EVENT_CATEGORY_META,
  generateCandidateProfileId,
  isValidEventId,
  sanitizeProfilePayload,
  validateProfileForm,
} from '../lib/validation';
import { DigitalIdCard } from './DigitalIdCard';
import { ProfileForm, STUDIO_PRESET_AVATARS } from './ProfileForm';

interface EventGeneratorViewProps {
  eventId: string;
  user: User | null;
  onRequireAuth: (pendingCallback: () => Promise<void>) => void;
  onOpenPublicProfile: (profileId: string) => void;
  onBackToStudio: () => void;
}

export function EventGeneratorView({
  eventId,
  user,
  onRequireAuth,
  onOpenPublicProfile,
  onBackToStudio,
}: EventGeneratorViewProps) {
  const [eventData, setEventData] = useState<EventRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [formValues, setFormValues] = useState<ProfileFormValues>({
    fullName: '',
    role: '',
    cardCategory: 'custom',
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
  });
  const [themeInitialized, setThemeInitialized] = useState(false);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [mintedProfileId, setMintedProfileId] = useState<string | null>(null);

  useEffect(() => {
    const normalizedEventId = eventId.trim().toUpperCase();
    if (!isValidEventId(normalizedEventId)) {
      setNotFound(true);
      setLoading(false);
      return;
    }

    setLoading(true);
    setNotFound(false);
    setThemeInitialized(false);
    setMintedProfileId(null);

    const unsubscribe = onSnapshot(
      doc(db, 'events', normalizedEventId),
      (snap) => {
        if (!snap.exists()) {
          setNotFound(true);
          setEventData(null);
          setLoading(false);
          return;
        }
        const data = snap.data() as Partial<EventRecord>;
        const record: EventRecord = {
          docId: snap.id,
          eventId: data.eventId || snap.id,
          ownerId: data.ownerId || '',
          name: data.name || 'Event Pass Generator',
          category: data.category || 'custom',
          description: data.description || '',
          venue: data.venue || '',
          eventDate: data.eventDate || '',
          maxCards: typeof data.maxCards === 'number' ? data.maxCards : 50,
          generatedCount:
            typeof data.generatedCount === 'number' ? data.generatedCount : 0,
          defaultCardTheme: data.defaultCardTheme || 'obsidian',
          defaultCustomAccentHex: data.defaultCustomAccentHex || '#22C55E',
          defaultCustomGradientToHex: data.defaultCustomGradientToHex || '#0D9488',
          isActive: data.isActive !== false,
          lastIssuedProfileId: data.lastIssuedProfileId,
          createdAt: data.createdAt ?? null,
          updatedAt: data.updatedAt ?? null,
        };
        setEventData(record);
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.GET, `events/${normalizedEventId}`);
      }
    );

    return () => unsubscribe();
  }, [eventId]);

  useEffect(() => {
    if (eventData && !themeInitialized) {
      setFormValues((prev) => ({
        ...prev,
        cardTheme: eventData.defaultCardTheme,
        customAccentHex: eventData.defaultCustomAccentHex || '#22C55E',
        customGradientToHex: eventData.defaultCustomGradientToHex || '#0D9488',
        eventId: eventData.eventId,
        eventName: eventData.name,
        eventOwnerId: eventData.ownerId,
      }));
      setThemeInitialized(true);
    }
  }, [eventData, themeInitialized]);

  const allocateUniqueId = async (): Promise<string> => {
    for (let attempt = 0; attempt < 6; attempt++) {
      const candidate = generateCandidateProfileId();
      const snap = await getDoc(doc(db, 'profiles', candidate));
      if (!snap.exists()) return candidate;
    }
    return `UID-${Date.now().toString().slice(-6)}`;
  };

  const mintEventCardTransaction = async (currentUser: User) => {
    if (!eventData) return;

    const clean = sanitizeProfilePayload(formValues);
    const newId = await allocateUniqueId();

    const pinSalt = clean.isPinProtected ? generatePinSalt() : undefined;
    const pinVerifier =
      clean.isPinProtected && pinSalt
        ? await computePinVerifier(newId, pinSalt, clean.pinCode)
        : undefined;

    await runTransaction(db, async (transaction) => {
      const eventRef = doc(db, 'events', eventData.eventId);
      const eventSnap = await transaction.get(eventRef);
      if (!eventSnap.exists()) {
        throw new Error('This event no longer exists.');
      }

      const latest = eventSnap.data() as Partial<EventRecord>;
      const latestCount =
        typeof latest.generatedCount === 'number' ? latest.generatedCount : 0;
      const latestMax =
        typeof latest.maxCards === 'number' ? latest.maxCards : 50;

      if (latest.isActive === false) {
        throw new Error('Pass generation for this event is currently paused by the organizer.');
      }

      if (latestCount >= latestMax) {
        throw new Error(
          `Event Card Limit Reached (Max ${latestCount}/${latestMax} IDs generated)`
        );
      }

      const profileRef = doc(db, 'profiles', newId);
      const existingProfile = await transaction.get(profileRef);
      if (existingProfile.exists()) {
        throw new Error('Generated ID collision occurred. Please submit again.');
      }

      const baseProfile: Record<string, unknown> = {
        profileId: newId,
        ownerId: currentUser.uid,
        fullName: clean.fullName,
        role: clean.role,
        cardCategory: clean.cardCategory,
        avatarUrl: clean.avatarUrl,
        cardTheme: clean.cardTheme,
        customAccentHex: clean.customAccentHex,
        customGradientToHex: clean.customGradientToHex,
        isPinProtected: clean.isPinProtected,
        eventId: eventData.eventId,
        eventName: eventData.name,
        eventOwnerId: eventData.ownerId,
        scanCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      if (clean.isPinProtected && pinSalt && pinVerifier) {
        baseProfile.pinSalt = pinSalt;

        const vaultData: Record<string, unknown> = {
          profileId: newId,
          ownerId: currentUser.uid,
          bio: clean.bio,
          phone: clean.phone,
          updatedAt: serverTimestamp(),
        };
        if (clean.email) vaultData.email = clean.email;
        if (clean.website) vaultData.website = clean.website;
        if (clean.github) vaultData.github = clean.github;
        if (clean.linkedin) vaultData.linkedin = clean.linkedin;
        if (clean.twitter) vaultData.twitter = clean.twitter;

        transaction.set(
          doc(db, 'profiles', newId, 'protectedVault', pinVerifier),
          vaultData
        );
      } else {
        baseProfile.bio = clean.bio;
        baseProfile.phone = clean.phone;
        if (clean.email) baseProfile.email = clean.email;
        if (clean.website) baseProfile.website = clean.website;
        if (clean.github) baseProfile.github = clean.github;
        if (clean.linkedin) baseProfile.linkedin = clean.linkedin;
        if (clean.twitter) baseProfile.twitter = clean.twitter;
      }

      transaction.set(profileRef, baseProfile);
      transaction.update(eventRef, {
        generatedCount: latestCount + 1,
        lastIssuedProfileId: newId,
        updatedAt: serverTimestamp(),
      });
    });

    setMintedProfileId(newId);
  };

  const handleSubmitEventForm = async () => {
    setSubmitError(null);
    if (!eventData) return;

    if (eventData.generatedCount >= eventData.maxCards) {
      setSubmitError(
        `Event Card Limit Reached (Max ${eventData.generatedCount}/${eventData.maxCards} IDs generated)`
      );
      return;
    }

    const errors = validateProfileForm(formValues);
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) return;

    const executeMint = async () => {
      const activeUser = auth.currentUser;
      if (!activeUser) return;
      setSubmitting(true);
      setSubmitError(null);
      try {
        await mintEventCardTransaction(activeUser);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('Missing or insufficient permissions')) {
          setSubmitError(
            `Event Card Limit Reached (Max ${eventData.generatedCount}/${eventData.maxCards} IDs generated)`
          );
        } else {
          setSubmitError(msg);
        }
      } finally {
        setSubmitting(false);
      }
    };

    if (!user && !auth.currentUser) {
      onRequireAuth(executeMint);
      return;
    }

    await executeMint();
  };

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10">
        <div className="rounded-3xl bg-white border border-slate-200 p-8 h-64 animate-pulse" />
      </div>
    );
  }

  if (notFound || !eventData) {
    return (
      <div className="max-w-xl mx-auto px-4 sm:px-6 py-16 text-center space-y-5">
        <div className="rounded-3xl bg-white border border-slate-200 shadow-sm p-8 space-y-4">
          <p className="font-mono-code text-sm text-cyan-700">{eventId}</p>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Event sub-generator not found
          </h1>
          <p className="text-sm text-slate-600">
            Verify the event link with the organizer or return to the main Studio.
          </p>
          <button
            type="button"
            onClick={onBackToStudio}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-cyan-600 text-white font-semibold text-sm hover:bg-cyan-700 inline-flex items-center gap-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Studio</span>
          </button>
        </div>
      </div>
    );
  }

  const remaining = Math.max(0, eventData.maxCards - eventData.generatedCount);
  const limitReached = eventData.generatedCount >= eventData.maxCards;
  const pct = Math.min(
    100,
    Math.round((eventData.generatedCount / Math.max(1, eventData.maxCards)) * 100)
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      {/* Event Sub-Generator Header & Live Quota Bar */}
      <div className="rounded-3xl bg-white border border-slate-200 shadow-sm p-6 sm:p-8 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1 font-mono-code font-semibold text-cyan-700">
                <Ticket className="w-3.5 h-3.5" />
                {eventData.eventId}
              </span>
              <span aria-hidden="true">·</span>
              <span>{EVENT_CATEGORY_META[eventData.category]?.label}</span>
              {eventData.eventDate && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    {eventData.eventDate}
                  </span>
                </>
              )}
              {eventData.venue && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-slate-400" />
                    {eventData.venue}
                  </span>
                </>
              )}
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
              {eventData.name}
            </h1>
            {eventData.description && (
              <p className="text-sm text-slate-600 max-w-2xl">
                {eventData.description}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onBackToStudio}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Main Studio</span>
          </button>
        </div>

        {/* Live Quota Progress */}
        <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
            <span className="font-medium text-slate-800 tabular-nums">
              Passes Issued: {eventData.generatedCount} / {eventData.maxCards}
            </span>
            <span
              className={`font-mono-code font-semibold tabular-nums ${
                limitReached ? 'text-rose-600' : 'text-cyan-700'
              }`}
            >
              {remaining} {remaining === 1 ? 'slot' : 'slots'} left
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-slate-200 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                limitReached ? 'bg-rose-600' : 'bg-cyan-600'
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        {limitReached && (
          <div
            role="alert"
            className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3.5 flex items-center gap-3 text-sm font-medium text-rose-800"
          >
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
            <span>
              Event Card Limit Reached (Max {eventData.generatedCount}/{eventData.maxCards} IDs generated)
            </span>
          </div>
        )}

        {!limitReached && !eventData.isActive && (
          <div
            role="alert"
            className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3.5 text-sm font-medium text-amber-800"
          >
            Pass generation for this event is currently paused by the organizer.
          </div>
        )}
      </div>

      {mintedProfileId && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-medium text-emerald-900">
            Event ID card <span className="font-mono-code font-bold">{mintedProfileId}</span> issued for {eventData.name}.
          </p>
          <button
            type="button"
            onClick={() => onOpenPublicProfile(mintedProfileId)}
            className="text-xs font-semibold text-cyan-700 hover:text-cyan-800 underline underline-offset-4 cursor-pointer"
          >
            Open Public Pass ({mintedProfileId})
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7">
          <ProfileForm
            values={formValues}
            errors={formErrors}
            editingProfileId={null}
            submitting={submitting}
            submitError={submitError}
            isSignedIn={Boolean(user)}
            disabledSubmit={limitReached || !eventData.isActive}
            submitButtonText={
              limitReached
                ? `Limit Reached (${eventData.generatedCount}/${eventData.maxCards})`
                : `Generate Event Pass (${remaining} left)`
            }
            onChange={setFormValues}
            onSubmit={handleSubmitEventForm}
          />
        </div>

        <div className="lg:col-span-5 lg:sticky lg:top-24 space-y-3">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-medium text-slate-600">
              Event Pass Preview
            </span>
            <span className="font-mono-code text-xs text-slate-500">
              {mintedProfileId ? 'Issued' : eventData.eventId}
            </span>
          </div>
          <DigitalIdCard
            profile={{ ...formValues, eventName: eventData.name }}
            profileId={mintedProfileId}
            onOpenPublic={onOpenPublicProfile}
          />
        </div>
      </div>
    </div>
  );
}
