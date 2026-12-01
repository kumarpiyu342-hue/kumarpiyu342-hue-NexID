import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  BarChart3,
  Check,
  Copy,
  Edit3,
  ExternalLink,
  Lock,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  CardCategory,
  ProfileRecord,
  ProtectedVaultPayload,
} from '../types/profile';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  getAllOwnerVaultDocIds,
  loadOwnerProfileVault,
} from '../lib/security';
import {
  CARD_CATEGORY_META,
  getPublicProfileUrl,
  VALID_CARD_CATEGORIES,
} from '../lib/validation';
import { AvatarImage } from './AvatarImage';
import { DigitalIdCard } from './DigitalIdCard';

interface MyCardsViewProps {
  user: User;
  onCreateNew: () => void;
  onEditCard: (profile: ProfileRecord) => void;
  onOpenPublic: (profileId: string) => void;
}

export function MyCardsView({
  user,
  onCreateNew,
  onEditCard,
  onOpenPublic,
}: MyCardsViewProps) {
  const [cards, setCards] = useState<ProfileRecord[]>([]);
  const [vaultCache, setVaultCache] = useState<Record<string, ProtectedVaultPayload>>({});
  const [loading, setLoading] = useState(true);
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'all' | CardCategory>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deletingDocId, setDeletingDocId] = useState<string | null>(null);
  const [confirmDeleteDocId, setConfirmDeleteDocId] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    const profilesQuery = query(
      collection(db, 'profiles'),
      where('ownerId', '==', user.uid)
    );

    const unsubscribe = onSnapshot(
      profilesQuery,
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
        list.sort((a, b) => {
          const aTime = a.createdAt?.toMillis?.() ?? 0;
          const bTime = b.createdAt?.toMillis?.() ?? 0;
          return bTime - aTime;
        });
        setCards(list);
        setActiveDocId((prev) =>
          prev && list.some((c) => c.docId === prev) ? prev : list[0]?.docId ?? null
        );
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'profiles');
      }
    );

    return () => unsubscribe();
  }, [user.uid]);

  const activeCardRaw = useMemo(
    () => cards.find((c) => c.docId === activeDocId) ?? cards[0] ?? null,
    [cards, activeDocId]
  );

  // Hydrate active PIN-locked card details for owner preview
  useEffect(() => {
    if (!activeCardRaw || !activeCardRaw.isPinProtected) return;
    if (vaultCache[activeCardRaw.docId]) return;

    let cancelled = false;
    loadOwnerProfileVault(activeCardRaw.docId, user.uid)
      .then((res) => {
        if (!cancelled && res) {
          setVaultCache((prev) => ({
            ...prev,
            [activeCardRaw.docId]: res.payload,
          }));
        }
      })
      .catch(() => {
        // Non-blocking fallback
      });

    return () => {
      cancelled = true;
    };
  }, [activeCardRaw, user.uid, vaultCache]);

  const hydrateCardWithVault = (card: ProfileRecord): ProfileRecord => {
    if (!card.isPinProtected) return card;
    const vaulted = vaultCache[card.docId];
    if (!vaulted) return card;
    return {
      ...card,
      bio: vaulted.bio,
      phone: vaulted.phone,
      email: vaulted.email || '',
      website: vaulted.website || '',
      github: vaulted.github || '',
      linkedin: vaulted.linkedin || '',
      twitter: vaulted.twitter || '',
    };
  };

  const activeCard = activeCardRaw ? hydrateCardWithVault(activeCardRaw) : null;

  const totalScans = useMemo(
    () => cards.reduce((sum, item) => sum + (item.scanCount ?? 0), 0),
    [cards]
  );

  const filteredCards = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return cards.filter((c) => {
      const matchesCategory =
        categoryFilter === 'all' || c.cardCategory === categoryFilter;
      const matchesQuery =
        !q ||
        c.fullName.toLowerCase().includes(q) ||
        c.role.toLowerCase().includes(q) ||
        c.docId.toLowerCase().includes(q) ||
        (c.eventName?.toLowerCase().includes(q) ?? false) ||
        (c.familyName?.toLowerCase().includes(q) ?? false);
      return matchesCategory && matchesQuery;
    });
  }, [cards, categoryFilter, searchTerm]);

  const handleCopy = async (docId: string) => {
    const url = getPublicProfileUrl(docId);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(docId);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleEditWithHydration = async (card: ProfileRecord) => {
    if (!card.isPinProtected) {
      onEditCard(card);
      return;
    }
    const cached = vaultCache[card.docId];
    if (cached) {
      onEditCard({
        ...card,
        bio: cached.bio,
        phone: cached.phone,
        email: cached.email || '',
        website: cached.website || '',
        github: cached.github || '',
        linkedin: cached.linkedin || '',
        twitter: cached.twitter || '',
      });
      return;
    }
    try {
      const res = await loadOwnerProfileVault(card.docId, user.uid);
      if (res) {
        onEditCard({
          ...card,
          bio: res.payload.bio,
          phone: res.payload.phone,
          email: res.payload.email || '',
          website: res.payload.website || '',
          github: res.payload.github || '',
          linkedin: res.payload.linkedin || '',
          twitter: res.payload.twitter || '',
        });
        return;
      }
    } catch {
      // Fall through
    }
    onEditCard(card);
  };

  const handleDeleteByDocId = async (docId: string) => {
    setDeletingDocId(docId);
    const path = `profiles/${docId}`;
    const targetCard = cards.find((c) => c.docId === docId);
    try {
      const vaultIds = await getAllOwnerVaultDocIds(docId, user.uid);
      const batch = writeBatch(db);
      for (const vId of vaultIds) {
        batch.delete(doc(db, 'profiles', docId, 'protectedVault', vId));
      }

      if (targetCard?.familyId) {
        const famRef = doc(db, 'families', targetCard.familyId);
        const famSnap = await getDoc(famRef);
        if (famSnap.exists()) {
          const famData = famSnap.data() as {
            ownerId?: string;
            memberProfileIds?: string[];
          };
          if (famData.ownerId === user.uid && Array.isArray(famData.memberProfileIds)) {
            batch.update(famRef, {
              memberProfileIds: famData.memberProfileIds.filter((id) => id !== docId),
              updatedAt: serverTimestamp(),
            });
          }
        }
      }

      batch.delete(doc(db, 'profiles', docId));
      await batch.commit();
      setConfirmDeleteDocId(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    } finally {
      setDeletingDocId(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      {/* Header & Aggregate Analytics Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-6">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            Dashboard
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-slate-600">
            <span>{user.email ?? user.displayName ?? 'Authenticated Account'}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {cards.length} {cards.length === 1 ? 'card' : 'cards'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 font-medium text-cyan-700 tabular-nums">
              <BarChart3 className="w-3.5 h-3.5" />
              {totalScans} total {totalScans === 1 ? 'scan' : 'scans'}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onCreateNew}
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-cyan-600 text-white font-semibold text-sm hover:bg-cyan-700 transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>New Role Card</span>
        </button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="rounded-2xl bg-white border border-slate-200 p-5 h-52 animate-pulse"
            />
          ))}
        </div>
      ) : cards.length === 0 ? (
        <div className="rounded-3xl bg-white border border-slate-200 shadow-sm p-10 text-center space-y-4">
          <h2 className="font-display text-xl font-semibold text-slate-900">
            No digital ID cards yet
          </h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Create cards for your Developer, Gamer, or Business roles in the Studio to unlock multi-card switching, PIN locking, and live QR scan analytics.
          </p>
          <button
            type="button"
            onClick={onCreateNew}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-cyan-600 text-white font-semibold text-sm hover:bg-cyan-700 transition-colors cursor-pointer"
          >
            Create First Card
          </button>
        </div>
      ) : (
        <>
          {/* Multi-Card Dynamic Switcher + Active Card Stage */}
          {activeCard && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  Active Card Switcher
                </h2>
                <span className="text-xs text-slate-500">
                  Switch instantaneously between your role and event profiles
                </span>
              </div>

              {/* Switcher Bar */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {cards.map((card) => {
                  const isActive = card.docId === activeCard.docId;
                  const catLabel =
                    CARD_CATEGORY_META[card.cardCategory ?? 'developer']?.label ??
                    'Developer';
                  return (
                    <button
                      key={card.docId}
                      type="button"
                      onClick={() => setActiveDocId(card.docId)}
                      className={`min-h-[44px] px-4 py-2 rounded-xl border text-left transition-colors whitespace-nowrap shrink-0 flex items-center gap-2 cursor-pointer ${
                        isActive
                          ? 'bg-cyan-600 border-cyan-600 text-white shadow-xs'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {card.isPinProtected && (
                        <Lock className="w-3.5 h-3.5 shrink-0 opacity-85" />
                      )}
                      <span className="text-sm font-medium">{card.fullName}</span>
                      <span
                        className={`text-xs ${
                          isActive ? 'text-cyan-100' : 'text-slate-500'
                        }`}
                      >
                        · {catLabel}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Active Card Details + Live Badge */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start rounded-3xl bg-white border border-slate-200 shadow-sm p-6 sm:p-8">
                <div className="lg:col-span-6 space-y-6">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono-code text-cyan-700 font-medium">
                        {activeCard.docId}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {CARD_CATEGORY_META[activeCard.cardCategory ?? 'developer']?.label}
                      </span>
                      {activeCard.isPinProtected && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                            <Lock className="w-3 h-3" />
                            4-Digit PIN Locked
                          </span>
                        </>
                      )}
                      {activeCard.eventName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-slate-700 font-medium">
                            {activeCard.eventName}
                          </span>
                        </>
                      )}
                      {activeCard.familyName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-cyan-800 font-medium">
                            {activeCard.familyName}
                            {activeCard.familyRelation
                              ? ` (${activeCard.familyRelation})`
                              : ''}
                          </span>
                        </>
                      )}
                    </div>
                    <h3 className="font-display text-2xl font-bold text-slate-900">
                      {activeCard.fullName}
                    </h3>
                    <p className="text-sm font-medium text-slate-700">
                      {activeCard.role}
                    </p>
                  </div>

                  {/* Live Scan Analytics Counter Box */}
                  <div className="grid grid-cols-2 gap-4 border-y border-slate-200 py-5">
                    <div>
                      <p className="text-xs text-slate-500">Unique Card Scans</p>
                      <p className="font-display text-3xl font-bold text-slate-900 tabular-nums mt-1">
                        {activeCard.scanCount ?? 0}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Firestore Doc ID</p>
                      <p className="font-mono-code text-base font-semibold text-cyan-700 mt-2 truncate">
                        {activeCard.docId}
                      </p>
                    </div>
                  </div>

                  <p className="text-sm text-slate-600 leading-relaxed">
                    {activeCard.bio || 'Loading protected card bio...'}
                  </p>

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => handleEditWithHydration(activeCard)}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                      <span>Edit Card</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenPublic(activeCard.docId)}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 text-sm font-medium hover:bg-slate-100 transition-colors inline-flex items-center gap-2 cursor-pointer"
                    >
                      <ExternalLink className="w-4 h-4 text-slate-500" />
                      <span>Public Page</span>
                    </button>

                    {confirmDeleteDocId === activeCard.docId ? (
                      <button
                        type="button"
                        onClick={() => handleDeleteByDocId(activeCard.docId)}
                        disabled={deletingDocId === activeCard.docId}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 text-white text-sm font-medium hover:bg-rose-700 transition-colors cursor-pointer"
                      >
                        {deletingDocId === activeCard.docId
                          ? 'Deleting...'
                          : 'Confirm Delete'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteDocId(activeCard.docId)}
                        className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-rose-600 hover:bg-rose-50 text-sm font-medium transition-colors inline-flex items-center gap-2 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="lg:col-span-6">
                  <DigitalIdCard
                    profile={activeCard}
                    profileId={activeCard.docId}
                    onOpenPublic={onOpenPublic}
                  />
                </div>
              </div>
            </section>
          )}

          {/* Filter & All Cards Grid */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCategoryFilter('all')}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    categoryFilter === 'all'
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All Roles
                </button>
                {VALID_CARD_CATEGORIES.map((category) => (
                  <button
                    key={category}
                    type="button"
                    onClick={() => setCategoryFilter(category)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      categoryFilter === category
                        ? 'bg-slate-900 text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {CARD_CATEGORY_META[category].label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search cards or doc ID..."
                  className="w-full min-h-[40px] pl-10 pr-4 py-2 rounded-xl bg-white border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-cyan-600 transition-colors"
                />
              </div>
            </div>

            {filteredCards.length === 0 ? (
              <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center text-sm text-slate-500">
                No cards match the current filter.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredCards.map((card) => {
                  const isSelected = card.docId === activeCard?.docId;
                  const catLabel =
                    CARD_CATEGORY_META[card.cardCategory ?? 'developer']?.label ??
                    'Developer';
                  return (
                    <article
                      key={card.docId}
                      className={`rounded-2xl bg-white border p-5 flex flex-col justify-between gap-5 transition-colors ${
                        isSelected
                          ? 'border-cyan-600 ring-1 ring-cyan-600/20'
                          : 'border-slate-200'
                      }`}
                    >
                      <div className="space-y-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3.5 min-w-0">
                            <AvatarImage
                              src={card.avatarUrl}
                              alt={card.fullName}
                              fullName={card.fullName}
                              className="w-14 h-14 rounded-xl"
                            />
                            <div className="min-w-0">
                              <h3 className="font-display text-lg font-semibold text-slate-900 truncate">
                                {card.fullName}
                              </h3>
                              <p className="text-xs text-cyan-700 truncate">
                                {card.role}
                              </p>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="font-mono-code text-xs text-slate-700 block">
                              {card.docId}
                            </span>
                            <span className="text-[11px] text-slate-500 block tabular-nums">
                              {card.scanCount ?? 0} scans
                            </span>
                          </div>
                        </div>

                        <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                          <span>{catLabel}</span>
                          {card.isPinProtected && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                                <Lock className="w-3 h-3" />
                                PIN Locked
                              </span>
                            </>
                          )}
                          {card.eventName && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-slate-700">{card.eventName}</span>
                            </>
                          )}
                          {card.familyName && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-cyan-800">
                                {card.familyName}
                                {card.familyRelation ? ` (${card.familyRelation})` : ''}
                              </span>
                            </>
                          )}
                        </div>

                        <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                          {card.isPinProtected
                            ? vaultCache[card.docId]?.bio ||
                              'Protected by 4-digit PIN. Click Switch or Edit to view details.'
                            : card.bio}
                        </p>
                      </div>

                      <div className="border-t border-slate-100 pt-4 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setActiveDocId(card.docId)}
                            className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-cyan-600 text-white'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                            }`}
                          >
                            {isSelected ? 'Selected' : 'Switch'}
                          </button>

                          <button
                            type="button"
                            onClick={() => onOpenPublic(card.docId)}
                            aria-label={`Open public page for ${card.docId}`}
                            className="min-h-[38px] min-w-[38px] rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 inline-flex items-center justify-center transition-colors cursor-pointer"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleCopy(card.docId)}
                            aria-label={`Copy link for ${card.docId}`}
                            className="min-h-[38px] min-w-[38px] rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 inline-flex items-center justify-center transition-colors cursor-pointer"
                          >
                            {copiedId === card.docId ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleEditWithHydration(card)}
                            aria-label={`Edit ${card.fullName}`}
                            className="min-h-[38px] min-w-[38px] rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 inline-flex items-center justify-center transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>

                          {confirmDeleteDocId === card.docId ? (
                            <button
                              type="button"
                              onClick={() => handleDeleteByDocId(card.docId)}
                              disabled={deletingDocId === card.docId}
                              className="min-h-[38px] px-3 rounded-lg bg-rose-600 text-white text-xs font-medium hover:bg-rose-700 transition-colors cursor-pointer"
                            >
                              {deletingDocId === card.docId ? 'Deleting...' : 'Confirm'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteDocId(card.docId)}
                              aria-label={`Delete ${card.fullName}`}
                              className="min-h-[38px] min-w-[38px] rounded-lg border border-slate-200 hover:border-rose-300 hover:text-rose-600 text-slate-500 inline-flex items-center justify-center transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
