import { useEffect, useState } from 'react';
import { doc, getDoc, increment, updateDoc } from 'firebase/firestore';
import {
  ArrowLeft,
  Check,
  Eye,
  EyeOff,
  ExternalLink,
  Github,
  Globe,
  LayoutGrid,
  Linkedin,
  Loader2,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Radio,
  Share2,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  FamilyRecord,
  ProfileRecord,
  ProtectedVaultPayload,
} from '../types/profile';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { downloadVCard } from '../lib/imageOptimizer';
import { verifyVisitorPinAndUnlock } from '../lib/security';
import {
  CARD_CATEGORY_META,
  getFamilyUrl,
  getPublicProfileUrl,
  isValidFamilyId,
  isValidPinCode,
  isValidProfileId,
  normalizeExternalUrl,
} from '../lib/validation';
import { AvatarImage } from './AvatarImage';
import { DigitalIdCard } from './DigitalIdCard';
import { NfcShareModal } from './NfcShareModal';

interface PublicProfileViewProps {
  profileId?: string | null;
  familyId?: string | null;
  onBackToStudio: () => void;
}

function mapDocToProfile(id: string, data: Partial<ProfileRecord>): ProfileRecord {
  const isLocked = Boolean(data.isPinProtected && data.pinSalt);
  return {
    docId: id,
    profileId: data.profileId || id,
    ownerId: data.ownerId || '',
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
    isPinProtected: isLocked,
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
}

export function PublicProfileView({
  profileId,
  familyId,
  onBackToStudio,
}: PublicProfileViewProps) {
  const [profile, setProfile] = useState<ProfileRecord | null>(null);
  const [family, setFamily] = useState<FamilyRecord | null>(null);
  const [familyMembers, setFamilyMembers] = useState<ProfileRecord[]>([]);
  const [loadingFamily, setLoadingFamily] = useState(false);
  const [showAllFamilyCards, setShowAllFamilyCards] = useState(false);

  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [copied, setCopied] = useState(false);
  const [nfcOpen, setNfcOpen] = useState(false);

  // PIN unlock state + per-member vault cache
  const [unlockedVaults, setUnlockedVaults] = useState<Record<string, ProtectedVaultPayload>>({});
  const [unlocked, setUnlocked] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [verifyingPin, setVerifyingPin] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutUntil, setLockoutUntil] = useState<number>(0);

  const trackUniqueScan = (targetProfileId: string) => {
    const storageKey = `nexid_scanned_${targetProfileId}`;
    let alreadyScanned = false;
    try {
      alreadyScanned = window.sessionStorage.getItem(storageKey) === '1';
    } catch {
      alreadyScanned = false;
    }
    if (alreadyScanned) return;

    try {
      window.sessionStorage.setItem(storageKey, '1');
    } catch {
      // Ignore restricted storage
    }

    updateDoc(doc(db, 'profiles', targetProfileId), { scanCount: increment(1) })
      .then(() => {
        setProfile((prev) =>
          prev && prev.profileId === targetProfileId
            ? { ...prev, scanCount: (prev.scanCount ?? 0) + 1 }
            : prev
        );
        setFamilyMembers((prev) =>
          prev.map((m) =>
            m.profileId === targetProfileId
              ? { ...m, scanCount: (m.scanCount ?? 0) + 1 }
              : m
          )
        );
      })
      .catch(() => {
        // Silent background telemetry fail-safe
      });
  };

  // Load initial profile OR initial family directory
  useEffect(() => {
    let cancelled = false;

    async function loadInitial() {
      setLoading(true);
      setNotFound(false);
      setFamily(null);
      setFamilyMembers([]);
      setShowAllFamilyCards(false);
      setUnlocked(false);
      setPinInput('');
      setPinError(null);
      setFailedAttempts(0);

      if (profileId) {
        const normalizedId = profileId.trim().toUpperCase();
        if (!isValidProfileId(normalizedId)) {
          setNotFound(true);
          setLoading(false);
          return;
        }

        const path = `profiles/${normalizedId}`;
        try {
          const snap = await getDoc(doc(db, 'profiles', normalizedId));
          if (cancelled) return;
          if (!snap.exists()) {
            setNotFound(true);
            setProfile(null);
            return;
          }

          const loaded = mapDocToProfile(snap.id, snap.data() as Partial<ProfileRecord>);
          setProfile(loaded);
          setUnlocked(!loaded.isPinProtected);
          trackUniqueScan(normalizedId);
        } catch (error) {
          if (!cancelled) {
            handleFirestoreError(error, OperationType.GET, path);
          }
        } finally {
          if (!cancelled) setLoading(false);
        }
        return;
      }

      if (familyId) {
        const normalizedFamilyId = familyId.trim().toUpperCase();
        if (!isValidFamilyId(normalizedFamilyId)) {
          setNotFound(true);
          setLoading(false);
          return;
        }

        const famPath = `families/${normalizedFamilyId}`;
        try {
          const famSnap = await getDoc(doc(db, 'families', normalizedFamilyId));
          if (cancelled) return;
          if (!famSnap.exists()) {
            setNotFound(true);
            setProfile(null);
            return;
          }

          const famData = famSnap.data() as Partial<FamilyRecord>;
          const memberIds = Array.isArray(famData.memberProfileIds)
            ? famData.memberProfileIds.filter((id) => isValidProfileId(id))
            : [];
          const loadedFamily: FamilyRecord = {
            docId: famSnap.id,
            familyId: famData.familyId || famSnap.id,
            ownerId: famData.ownerId || '',
            familyName: famData.familyName || 'Family Household',
            headName: famData.headName || '',
            city: famData.city || '',
            memberProfileIds: memberIds,
            createdAt: famData.createdAt ?? null,
            updatedAt: famData.updatedAt ?? null,
          };
          setFamily(loadedFamily);

          const memberSnaps = await Promise.all(
            memberIds.map((mId) =>
              getDoc(doc(db, 'profiles', mId)).catch(() => null)
            )
          );
          if (cancelled) return;

          const members: ProfileRecord[] = [];
          for (const mSnap of memberSnaps) {
            if (mSnap && mSnap.exists()) {
              members.push(
                mapDocToProfile(mSnap.id, mSnap.data() as Partial<ProfileRecord>)
              );
            }
          }
          setFamilyMembers(members);

          // Prefer Head of Family or first member as active card
          const primary =
            members.find((m) => m.familyRelation === 'Head of Family') ??
            members[0] ??
            null;
          setProfile(primary);
          if (primary) {
            setUnlocked(!primary.isPinProtected);
            trackUniqueScan(primary.profileId);
          } else {
            setNotFound(false);
          }
        } catch (error) {
          if (!cancelled) {
            handleFirestoreError(error, OperationType.GET, famPath);
          }
        } finally {
          if (!cancelled) setLoading(false);
        }
        return;
      }

      setNotFound(true);
      setLoading(false);
    }

    loadInitial();
    return () => {
      cancelled = true;
    };
  }, [profileId, familyId]);

  // Whenever an unlocked member has a familyId and we haven't loaded that family yet, load all siblings
  useEffect(() => {
    const targetFamId = profile?.familyId;
    if (!profile || !unlocked || !targetFamId || !isValidFamilyId(targetFamId)) {
      return;
    }
    if (family && family.familyId === targetFamId) {
      return;
    }

    let cancelled = false;
    setLoadingFamily(true);

    getDoc(doc(db, 'families', targetFamId))
      .then(async (famSnap) => {
        if (cancelled || !famSnap.exists()) return;
        const famData = famSnap.data() as Partial<FamilyRecord>;
        const memberIds = Array.isArray(famData.memberProfileIds)
          ? famData.memberProfileIds.filter((id) => isValidProfileId(id))
          : [];
        const loadedFamily: FamilyRecord = {
          docId: famSnap.id,
          familyId: famData.familyId || famSnap.id,
          ownerId: famData.ownerId || '',
          familyName: famData.familyName || profile.familyName || 'Family Household',
          headName: famData.headName || '',
          city: famData.city || '',
          memberProfileIds: memberIds,
          createdAt: famData.createdAt ?? null,
          updatedAt: famData.updatedAt ?? null,
        };

        const memberSnaps = await Promise.all(
          memberIds.map((mId) =>
            getDoc(doc(db, 'profiles', mId)).catch(() => null)
          )
        );
        if (cancelled) return;

        const members: ProfileRecord[] = [];
        for (const mSnap of memberSnaps) {
          if (mSnap && mSnap.exists()) {
            const mapped = mapDocToProfile(
              mSnap.id,
              mSnap.data() as Partial<ProfileRecord>
            );
            const cachedVault = unlockedVaults[mapped.profileId];
            if (mapped.isPinProtected && cachedVault) {
              members.push({
                ...mapped,
                bio: cachedVault.bio,
                phone: cachedVault.phone,
                email: cachedVault.email || '',
                website: cachedVault.website || '',
                github: cachedVault.github || '',
                linkedin: cachedVault.linkedin || '',
                twitter: cachedVault.twitter || '',
              });
            } else {
              members.push(mapped);
            }
          }
        }

        setFamily(loadedFamily);
        setFamilyMembers(members);
      })
      .catch(() => {
        // Non-blocking family load fallback
      })
      .finally(() => {
        if (!cancelled) setLoadingFamily(false);
      });

    return () => {
      cancelled = true;
    };
  }, [profile, unlocked, family, unlockedVaults]);

  const handleSelectFamilyMember = (member: ProfileRecord) => {
    const cachedVault = unlockedVaults[member.profileId];
    const nextMember =
      member.isPinProtected && cachedVault
        ? {
            ...member,
            bio: cachedVault.bio,
            phone: cachedVault.phone,
            email: cachedVault.email || '',
            website: cachedVault.website || '',
            github: cachedVault.github || '',
            linkedin: cachedVault.linkedin || '',
            twitter: cachedVault.twitter || '',
          }
        : member;

    setProfile(nextMember);
    setPinInput('');
    setPinError(null);
    setFailedAttempts(0);
    setUnlocked(!nextMember.isPinProtected || Boolean(cachedVault));
    trackUniqueScan(member.profileId);

    const nextUrl = `/?id=${encodeURIComponent(member.profileId)}`;
    window.history.replaceState({}, '', nextUrl);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleUnlockPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !profile.pinSalt) return;

    const now = Date.now();
    if (lockoutUntil > now) {
      const secs = Math.ceil((lockoutUntil - now) / 1000);
      setPinError(`Too many incorrect attempts. Try again in ${secs}s.`);
      return;
    }

    const cleanPin = pinInput.trim();
    if (!isValidPinCode(cleanPin)) {
      setPinError('Enter the 4-digit numeric PIN.');
      return;
    }

    setVerifyingPin(true);
    setPinError(null);
    try {
      const vaultPayload = await verifyVisitorPinAndUnlock(
        profile.profileId,
        profile.pinSalt,
        cleanPin
      );
      if (!vaultPayload) {
        const nextAttempts = failedAttempts + 1;
        setFailedAttempts(nextAttempts);
        if (nextAttempts >= 5) {
          setLockoutUntil(Date.now() + 30_000);
          setPinError('Too many failed attempts. Locked for 30 seconds.');
        } else {
          setPinError('Incorrect 4-digit PIN. Please check with the card owner.');
        }
        return;
      }

      setUnlockedVaults((prev) => ({
        ...prev,
        [profile.profileId]: vaultPayload,
      }));

      const mergeVault = (item: ProfileRecord): ProfileRecord =>
        item.profileId === profile.profileId
          ? {
              ...item,
              bio: vaultPayload.bio,
              phone: vaultPayload.phone,
              email: vaultPayload.email || '',
              website: vaultPayload.website || '',
              github: vaultPayload.github || '',
              linkedin: vaultPayload.linkedin || '',
              twitter: vaultPayload.twitter || '',
            }
          : item;

      setProfile((prev) => (prev ? mergeVault(prev) : prev));
      setFamilyMembers((prev) => prev.map(mergeVault));
      setUnlocked(true);
    } catch {
      setPinError('Could not verify PIN right now. Please try again.');
    } finally {
      setVerifyingPin(false);
    }
  };

  const handleCopyOrShare = async () => {
    if (!profile) return;
    const url = family
      ? getFamilyUrl(family.familyId)
      : getPublicProfileUrl(profile.profileId);

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: family
            ? `${family.familyName} — Nex Family Cards`
            : `${profile.fullName} — Digital Profile`,
          text: family
            ? `${family.familyName} (${familyMembers.length} member cards)`
            : `${profile.fullName} · ${profile.role}`,
          url,
        });
        return;
      } catch {
        // Fallback to clipboard copy
      }
    }

    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Ignore if clipboard blocked
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2200);
  };

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10">
        <div className="rounded-3xl bg-white border border-slate-200 p-8 animate-pulse space-y-6">
          <div className="flex items-center gap-5">
            <div className="w-24 h-24 rounded-2xl bg-slate-200" />
            <div className="space-y-3 flex-1">
              <div className="h-7 w-48 rounded-lg bg-slate-200" />
              <div className="h-4 w-36 rounded-lg bg-slate-100" />
            </div>
          </div>
          <div className="h-20 rounded-xl bg-slate-100" />
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="h-12 rounded-xl bg-slate-200" />
            <div className="h-12 rounded-xl bg-slate-200" />
            <div className="h-12 rounded-xl bg-slate-200" />
          </div>
        </div>
      </div>
    );
  }

  if (notFound || (!profile && !family)) {
    return (
      <div className="max-w-xl mx-auto px-4 sm:px-6 py-16 text-center space-y-5">
        <div className="rounded-3xl bg-white border border-slate-200 shadow-sm p-8 space-y-4">
          <p className="font-mono-code text-sm text-cyan-700">
            {profileId || familyId}
          </p>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            {familyId ? 'Family card directory not found' : 'Profile card not found'}
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            No Nex Card exists for this identifier. Double-check the QR code link or create a new digital ID card.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onBackToStudio}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-cyan-600 text-white font-semibold text-sm hover:bg-cyan-700 transition-colors inline-flex items-center gap-2 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Create Your Nex Card
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!profile && family) {
    return (
      <div className="max-w-xl mx-auto px-4 sm:px-6 py-16 text-center space-y-5">
        <div className="rounded-3xl bg-white border border-slate-200 shadow-sm p-8 space-y-4">
          <p className="font-mono-code text-sm text-cyan-700">{family.familyId}</p>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            {family.familyName}
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            This family household has been created, but no member Nex Cards are linked yet.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onBackToStudio}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-cyan-600 text-white font-semibold text-sm hover:bg-cyan-700 transition-colors inline-flex items-center gap-2 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to NexID Studio
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!profile) return null;

  // PIN-Locked Gate: Sensitive details stay isolated in protectedVault until unlocked
  if (profile.isPinProtected && !unlocked) {
    const otherUnlockedSibling = familyMembers.find(
      (m) => m.profileId !== profile.profileId && (!m.isPinProtected || unlockedVaults[m.profileId])
    );

    return (
      <div className="max-w-md mx-auto px-4 sm:px-6 py-14">
        <div className="rounded-3xl bg-white border border-slate-200 shadow-lg p-7 sm:p-8 space-y-6">
          <div className="flex items-center gap-4 border-b border-slate-200 pb-5">
            <div className="w-12 h-12 rounded-2xl bg-slate-900 text-amber-300 flex items-center justify-center shrink-0">
              <Lock className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <p className="font-mono-code text-xs text-cyan-700 font-medium">
                {profile.profileId}
                {profile.familyRelation ? ` · ${profile.familyRelation}` : ''}
              </p>
              <h1 className="font-display text-xl font-bold text-slate-900 truncate">
                {profile.fullName}
              </h1>
              <p className="text-xs text-slate-600 truncate">{profile.role}</p>
            </div>
          </div>

          <div className="space-y-2">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Enter 4-Digit PIN to Unlock
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              This Nex Card is PIN-protected. Enter the 4-digit passcode shared by the owner to view contact details and linked family cards.
            </p>
          </div>

          <form onSubmit={handleUnlockPin} className="space-y-4">
            <div className="relative">
              <input
                type={showPin ? 'text' : 'password'}
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={4}
                autoFocus
                value={pinInput}
                onChange={(e) =>
                  setPinInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 4))
                }
                placeholder="Enter 4-digit PIN"
                className="w-full min-h-[52px] px-4 pr-12 rounded-2xl bg-slate-50 border border-slate-200 font-mono-code text-xl tracking-[0.45em] text-center text-slate-900 placeholder:text-sm placeholder:tracking-normal placeholder:text-slate-400 focus:outline-none focus:border-cyan-600 focus:bg-white transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPin((prev) => !prev)}
                aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                className="absolute right-3 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {pinError && (
              <div
                role="alert"
                className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700"
              >
                {pinError}
              </div>
            )}

            <button
              type="submit"
              disabled={verifyingPin}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {verifyingPin ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Verifying PIN...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>Unlock Nex Card</span>
                </>
              )}
            </button>
          </form>

          <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-center gap-4">
            {otherUnlockedSibling && (
              <button
                type="button"
                onClick={() => handleSelectFamilyMember(otherUnlockedSibling)}
                className="text-xs font-medium text-cyan-700 hover:text-cyan-800 underline underline-offset-4 cursor-pointer"
              >
                Return to {family?.familyName || 'Family Roster'}
              </button>
            )}
            <button
              type="button"
              onClick={onBackToStudio}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 underline underline-offset-4 cursor-pointer"
            >
              Back to NexID Studio
            </button>
          </div>
        </div>
      </div>
    );
  }

  const digitsOnlyPhone = profile.phone.replace(/[^0-9]/g, '');
  const websiteUrl = normalizeExternalUrl(profile.website, 'website');
  const githubUrl = normalizeExternalUrl(profile.github, 'github');
  const linkedinUrl = normalizeExternalUrl(profile.linkedin, 'linkedin');
  const twitterUrl = normalizeExternalUrl(profile.twitter, 'twitter');
  const categoryLabel =
    CARD_CATEGORY_META[profile.cardCategory ?? 'developer']?.label ?? 'Developer';
  const publicUrl = getPublicProfileUrl(profile.profileId);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToStudio}
          className="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 transition-colors whitespace-nowrap cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Create your own ID</span>
        </button>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setNfcOpen(true)}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white shadow-xs text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
          >
            <Radio className="w-4 h-4 text-cyan-400" />
            <span>NFC Share / Tap</span>
          </button>

          <button
            type="button"
            onClick={handleCopyOrShare}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-slate-200 shadow-xs text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-emerald-600" />
                <span>Link copied</span>
              </>
            ) : (
              <>
                <Share2 className="w-4 h-4 text-cyan-600" />
                <span>{family ? 'Share Family' : 'Share Profile'}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Ayushman-Style Linked Family Card Directory */}
      {(loadingFamily || (family && familyMembers.length > 0)) && (
        <section
          aria-label="Linked Family Cards"
          className="rounded-3xl bg-white border border-slate-200 shadow-sm p-5 sm:p-6 space-y-5"
        >
          {loadingFamily && !family ? (
            <div className="h-24 rounded-2xl bg-slate-100 animate-pulse" />
          ) : (
            family && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-cyan-700">
                        <Users className="w-3.5 h-3.5" />
                        <span>Family Card Directory</span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-code font-medium text-slate-700">
                        {family.familyId}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {familyMembers.length}{' '}
                        {familyMembers.length === 1 ? 'member' : 'members'}
                      </span>
                      {family.city && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 text-slate-600">
                            <MapPin className="w-3.5 h-3.5 text-slate-400" />
                            {family.city}
                          </span>
                        </>
                      )}
                    </div>
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
                      {family.familyName}
                      {family.headName && (
                        <span className="text-sm font-normal text-slate-500 ml-2">
                          · Head: {family.headName}
                        </span>
                      )}
                    </h2>
                  </div>

                  {familyMembers.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setShowAllFamilyCards((prev) => !prev)}
                      className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
                        showAllFamilyCards
                          ? 'bg-slate-900 border-slate-900 text-white'
                          : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                      }`}
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                      <span>
                        {showAllFamilyCards
                          ? 'Hide All Family Cards'
                          : `View All ${familyMembers.length} Family Cards`}
                      </span>
                    </button>
                  )}
                </div>

                {/* Member Selector Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {familyMembers.map((member) => {
                    const isActive = member.profileId === profile.profileId;
                    const memberUnlocked =
                      !member.isPinProtected || Boolean(unlockedVaults[member.profileId]);
                    return (
                      <button
                        key={member.profileId}
                        type="button"
                        onClick={() => handleSelectFamilyMember(member)}
                        className={`p-3.5 rounded-2xl border text-left flex items-center gap-3 transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-cyan-50 border-cyan-600 ring-1 ring-cyan-600/20'
                            : 'bg-slate-50 border-slate-200 hover:bg-white hover:border-slate-300'
                        }`}
                      >
                        <AvatarImage
                          src={member.avatarUrl}
                          alt={member.fullName}
                          fullName={member.fullName}
                          className="w-12 h-12 rounded-xl shrink-0"
                        />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[11px] font-semibold text-cyan-700 truncate">
                              {member.familyRelation || 'Member'}
                            </span>
                            {member.isPinProtected && !memberUnlocked && (
                              <Lock className="w-3 h-3 text-amber-600 shrink-0" />
                            )}
                          </div>
                          <p className="font-display text-sm font-semibold text-slate-900 truncate">
                            {member.fullName}
                          </p>
                          <p className="text-xs text-slate-500 truncate">
                            {member.role}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Expanded All Family Nex Cards View */}
                {showAllFamilyCards && (
                  <div className="border-t border-slate-200 pt-5 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-800">
                        All {family.familyName} Nex Cards
                      </h3>
                      <span className="text-xs text-slate-500">
                        Click any member card above or unlock PIN-protected members to download PNG / .vcf
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {familyMembers.map((member) => {
                        const isMemberUnlocked =
                          !member.isPinProtected ||
                          Boolean(unlockedVaults[member.profileId]);
                        if (!isMemberUnlocked) {
                          return (
                            <div
                              key={member.profileId}
                              className="rounded-3xl bg-slate-50 border border-slate-200 p-6 flex flex-col justify-between gap-4"
                            >
                              <div className="flex items-center gap-3.5">
                                <div className="w-12 h-12 rounded-2xl bg-slate-900 text-amber-300 flex items-center justify-center shrink-0">
                                  <Lock className="w-5 h-5" />
                                </div>
                                <div className="min-w-0">
                                  <p className="font-mono-code text-xs text-cyan-700">
                                    {member.profileId} · {member.familyRelation || 'Member'}
                                  </p>
                                  <h4 className="font-display text-lg font-bold text-slate-900 truncate">
                                    {member.fullName}
                                  </h4>
                                  <p className="text-xs text-slate-600 truncate">
                                    {member.role}
                                  </p>
                                </div>
                              </div>
                              <p className="text-xs text-slate-600">
                                This member&apos;s Nex Card is protected with a 4-digit PIN.
                              </p>
                              <button
                                type="button"
                                onClick={() => handleSelectFamilyMember(member)}
                                className="min-h-[42px] px-4 py-2 rounded-xl bg-cyan-600 text-white text-xs font-semibold hover:bg-cyan-700 transition-colors cursor-pointer"
                              >
                                Enter PIN to Unlock Card
                              </button>
                            </div>
                          );
                        }

                        return (
                          <div key={member.profileId} className="space-y-2">
                            <DigitalIdCard
                              profile={member}
                              profileId={member.profileId}
                              compactActions
                            />
                            <div className="flex justify-end">
                              <button
                                type="button"
                                onClick={() => downloadVCard(member)}
                                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200 hover:bg-slate-100 text-xs font-medium text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <UserPlus className="w-3.5 h-3.5 text-cyan-600" />
                                <span>Save {member.fullName.split(' ')[0]}&apos;s Contact (.vcf)</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )
          )}
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Mobile-first Light Mode Public Contact & Bio Details */}
        <section className="lg:col-span-7 rounded-3xl bg-white border border-slate-200 shadow-sm p-6 sm:p-8 space-y-7">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5 border-b border-slate-200 pb-6">
            <AvatarImage
              src={profile.avatarUrl}
              alt={`${profile.fullName} portrait`}
              fullName={profile.fullName}
              priority
              className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl shadow-sm"
            />
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-mono-code font-medium text-cyan-700">
                  {profile.profileId}
                </span>
                <span aria-hidden="true">·</span>
                <span>{categoryLabel}</span>
                {profile.familyName && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-cyan-800">
                      {profile.familyName}
                      {profile.familyRelation ? ` (${profile.familyRelation})` : ''}
                    </span>
                  </>
                )}
                {profile.eventName && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-slate-700">
                      {profile.eventName}
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Eye className="w-3.5 h-3.5 text-slate-400" />
                  {profile.scanCount} {profile.scanCount === 1 ? 'scan' : 'scans'}
                </span>
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 leading-tight break-words">
                {profile.fullName}
              </h1>
              <p className="text-base font-medium text-slate-700 break-words">
                {profile.role}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <h2 className="text-xs font-medium text-slate-500 tracking-wide">
              About
            </h2>
            <p className="text-sm sm:text-base text-slate-700 leading-relaxed whitespace-pre-line">
              {profile.bio}
            </p>
          </div>

          {/* Primary Contact Actions (48px mobile thumb targets) */}
          <div className="space-y-3">
            <h2 className="text-xs font-medium text-slate-500 tracking-wide">
              Direct Contact
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => downloadVCard(profile)}
                className="min-h-[48px] px-4 py-3 rounded-xl bg-cyan-600 text-white font-semibold text-sm hover:bg-cyan-700 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <UserPlus className="w-4 h-4 shrink-0" />
                <span>Save to Contacts</span>
              </button>

              <a
                href={`tel:${profile.phone}`}
                className="min-h-[48px] px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 font-medium text-sm hover:bg-slate-100 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Phone className="w-4 h-4 text-cyan-600 shrink-0" />
                <span>Call Now</span>
              </a>

              {digitsOnlyPhone && (
                <a
                  href={`https://wa.me/${digitsOnlyPhone}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[48px] px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 font-medium text-sm hover:bg-slate-100 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <MessageCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>WhatsApp</span>
                </a>
              )}
            </div>

            <div className="pt-1 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-600">
              <span className="font-mono-code text-slate-800">
                {profile.phone}
              </span>
              {profile.email && (
                <a
                  href={`mailto:${profile.email}`}
                  className="inline-flex items-center gap-1.5 text-slate-600 hover:text-cyan-700 transition-colors"
                >
                  <Mail className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>{profile.email}</span>
                </a>
              )}
            </div>
          </div>

          {/* Social & Web Links */}
          {(websiteUrl || githubUrl || linkedinUrl || twitterUrl || profile.email) && (
            <div className="border-t border-slate-200 pt-6 space-y-3">
              <h2 className="text-xs font-medium text-slate-500 tracking-wide">
                Social &amp; Links
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {websiteUrl && (
                  <a
                    href={websiteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[48px] px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 hover:border-cyan-600/50 hover:bg-white text-sm font-medium text-slate-800 flex items-center justify-between gap-3 transition-colors"
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      <Globe className="w-4 h-4 text-cyan-600 shrink-0" />
                      <span className="truncate">Website</span>
                    </span>
                    <ExternalLink className="w-4 h-4 text-slate-400 shrink-0" />
                  </a>
                )}

                {linkedinUrl && (
                  <a
                    href={linkedinUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[48px] px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 hover:border-cyan-600/50 hover:bg-white text-sm font-medium text-slate-800 flex items-center justify-between gap-3 transition-colors"
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      <Linkedin className="w-4 h-4 text-sky-600 shrink-0" />
                      <span className="truncate">LinkedIn</span>
                    </span>
                    <ExternalLink className="w-4 h-4 text-slate-400 shrink-0" />
                  </a>
                )}

                {githubUrl && (
                  <a
                    href={githubUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[48px] px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 hover:border-cyan-600/50 hover:bg-white text-sm font-medium text-slate-800 flex items-center justify-between gap-3 transition-colors"
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      <Github className="w-4 h-4 text-slate-800 shrink-0" />
                      <span className="truncate">GitHub</span>
                    </span>
                    <ExternalLink className="w-4 h-4 text-slate-400 shrink-0" />
                  </a>
                )}

                {twitterUrl && (
                  <a
                    href={twitterUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[48px] px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 hover:border-cyan-600/50 hover:bg-white text-sm font-medium text-slate-800 flex items-center justify-between gap-3 transition-colors"
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      <span className="font-display font-bold text-slate-800 w-4 text-center shrink-0">
                        X
                      </span>
                      <span className="truncate">X / Twitter</span>
                    </span>
                    <ExternalLink className="w-4 h-4 text-slate-400 shrink-0" />
                  </a>
                )}

                {profile.email && (
                  <a
                    href={`mailto:${profile.email}`}
                    className="min-h-[48px] px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 hover:border-cyan-600/50 hover:bg-white text-sm font-medium text-slate-800 flex items-center justify-between gap-3 transition-colors"
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      <Mail className="w-4 h-4 text-cyan-600 shrink-0" />
                      <span className="truncate">Send Email</span>
                    </span>
                    <ExternalLink className="w-4 h-4 text-slate-400 shrink-0" />
                  </a>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Official Glassmorphic Nex Card */}
        <aside className="lg:col-span-5 lg:sticky lg:top-24">
          <DigitalIdCard
            profile={profile}
            profileId={profile.profileId}
            compactActions
          />
        </aside>
      </div>

      <NfcShareModal
        open={nfcOpen}
        url={publicUrl}
        title={`${profile.fullName} — Nex Card`}
        subtitle={`${profile.fullName} · ${profile.role}`}
        onClose={() => setNfcOpen(false)}
      />
    </div>
  );
}
