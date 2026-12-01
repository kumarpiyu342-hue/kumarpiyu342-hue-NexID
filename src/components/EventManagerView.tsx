import { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  AlertTriangle,
  Calendar,
  Check,
  Copy,
  ExternalLink,
  Layers,
  MapPin,
  PauseCircle,
  PlayCircle,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import type {
  CardTheme,
  EventCategory,
  EventFormValues,
  EventRecord,
  FamilyRecord,
  ProfileRecord,
} from '../types/profile';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  CUSTOM_ACCENT_PRESETS,
  EVENT_CATEGORY_META,
  EVENT_LIMITS,
  generateCandidateEventId,
  getEventGeneratorUrl,
  VALID_EVENT_CATEGORIES,
  validateEventForm,
} from '../lib/validation';
import { FamilyView } from './FamilyView';

interface EventManagerViewProps {
  user: User;
  userCards: ProfileRecord[];
  families: FamilyRecord[];
  familiesLoading: boolean;
  initialTab?: 'events' | 'families';
  onOpenEventGenerator: (eventId: string) => void;
  onOpenPublicProfile: (profileId: string) => void;
  onOpenFamilyPublic: (familyId: string) => void;
  onCreateMemberCard: (family: FamilyRecord) => void;
}

const INITIAL_EVENT_FORM: EventFormValues = {
  name: '',
  category: 'college_fest',
  description: '',
  venue: '',
  eventDate: '',
  maxCards: 50,
  defaultCardTheme: 'obsidian',
  defaultCustomAccentHex: '#22C55E',
  defaultCustomGradientToHex: '#0D9488',
  isActive: true,
};

const EVENT_THEME_OPTIONS: { id: CardTheme; label: string }[] = [
  { id: 'obsidian', label: 'Obsidian' },
  { id: 'cobalt', label: 'Cobalt' },
  { id: 'emerald', label: 'Emerald' },
  { id: 'frost', label: 'Frost' },
  { id: 'custom', label: 'Custom' },
];

export function EventManagerView({
  user,
  userCards,
  families,
  familiesLoading,
  initialTab = 'events',
  onOpenEventGenerator,
  onOpenPublicProfile,
  onOpenFamilyPublic,
  onCreateMemberCard,
}: EventManagerViewProps) {
  const [activeTab, setActiveTab] = useState<'events' | 'families'>(initialTab);
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [eventPasses, setEventPasses] = useState<ProfileRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [formValues, setFormValues] = useState<EventFormValues>(INITIAL_EVENT_FORM);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [copiedEventId, setCopiedEventId] = useState<string | null>(null);
  const [editingQuotaId, setEditingQuotaId] = useState<string | null>(null);
  const [quotaDraft, setQuotaDraft] = useState<string>('50');
  const [quotaError, setQuotaError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setLoading(true);
    const qEvents = query(
      collection(db, 'events'),
      where('ownerId', '==', user.uid)
    );
    const unsubEvents = onSnapshot(
      qEvents,
      (snapshot) => {
        const list: EventRecord[] = snapshot.docs.map((snap) => {
          const data = snap.data() as Partial<EventRecord>;
          return {
            docId: snap.id,
            eventId: data.eventId || snap.id,
            ownerId: data.ownerId || user.uid,
            name: data.name || 'Untitled Event',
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
        });
        list.sort(
          (a, b) =>
            (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)
        );
        setEvents(list);
        setSelectedEventId((prev) =>
          prev && list.some((e) => e.eventId === prev)
            ? prev
            : list[0]?.eventId ?? null
        );
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'events');
      }
    );

    const qPasses = query(
      collection(db, 'profiles'),
      where('eventOwnerId', '==', user.uid)
    );
    const unsubPasses = onSnapshot(
      qPasses,
      (snapshot) => {
        const passes: ProfileRecord[] = snapshot.docs.map((snap) => {
          const data = snap.data() as Partial<ProfileRecord>;
          return {
            docId: snap.id,
            profileId: data.profileId || snap.id,
            ownerId: data.ownerId || '',
            fullName: data.fullName || '',
            role: data.role || '',
            cardCategory: data.cardCategory || 'custom',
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
        passes.sort(
          (a, b) =>
            (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)
        );
        setEventPasses(passes);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'profiles');
      }
    );

    return () => {
      unsubEvents();
      unsubPasses();
    };
  }, [user.uid]);

  const selectedEvent = useMemo(
    () => events.find((e) => e.eventId === selectedEventId) ?? events[0] ?? null,
    [events, selectedEventId]
  );

  const selectedEventPasses = useMemo(
    () =>
      selectedEvent
        ? eventPasses.filter((p) => p.eventId === selectedEvent.eventId)
        : [],
    [eventPasses, selectedEvent]
  );

  const totalAllocatedQuota = useMemo(
    () => events.reduce((sum, e) => sum + e.maxCards, 0),
    [events]
  );

  const totalIssuedPasses = useMemo(
    () => events.reduce((sum, e) => sum + e.generatedCount, 0),
    [events]
  );

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    const errors = validateEventForm(formValues);
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setCreating(true);
    const newEventId = generateCandidateEventId(formValues.name);
    const path = `events/${newEventId}`;
    try {
      await setDoc(doc(db, 'events', newEventId), {
        eventId: newEventId,
        ownerId: user.uid,
        name: formValues.name.trim().slice(0, EVENT_LIMITS.nameMax),
        category: formValues.category,
        description: formValues.description.trim().slice(0, EVENT_LIMITS.descriptionMax),
        venue: formValues.venue.trim().slice(0, EVENT_LIMITS.venueMax),
        eventDate: formValues.eventDate.trim().slice(0, EVENT_LIMITS.eventDateMax),
        maxCards: Math.trunc(formValues.maxCards),
        generatedCount: 0,
        defaultCardTheme: formValues.defaultCardTheme,
        defaultCustomAccentHex: formValues.defaultCustomAccentHex,
        defaultCustomGradientToHex: formValues.defaultCustomGradientToHex,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setFormValues(INITIAL_EVENT_FORM);
      setShowCreateForm(false);
      setSelectedEventId(newEventId);
    } catch (error) {
      setCreateError(
        error instanceof Error ? error.message : 'Unable to create event.'
      );
      handleFirestoreError(error, OperationType.CREATE, path);
    } finally {
      setCreating(false);
    }
  };

  const handleCopyEventLink = async (eventId: string) => {
    const url = getEventGeneratorUrl(eventId);
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Ignore restricted clipboard
    }
    setCopiedEventId(eventId);
    window.setTimeout(() => setCopiedEventId(null), 2000);
  };

  const handleToggleEventActive = async (evt: EventRecord) => {
    const path = `events/${evt.eventId}`;
    try {
      await updateDoc(doc(db, 'events', evt.eventId), {
        isActive: !evt.isActive,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const handleSaveQuota = async (evt: EventRecord) => {
    const parsed = Number.parseInt(quotaDraft, 10);
    if (
      !Number.isInteger(parsed) ||
      parsed < evt.generatedCount ||
      parsed > EVENT_LIMITS.maxCardsMax
    ) {
      setQuotaError(
        `Quota must be between ${evt.generatedCount} (already generated) and ${EVENT_LIMITS.maxCardsMax}.`
      );
      return;
    }

    setQuotaError(null);
    const path = `events/${evt.eventId}`;
    try {
      await updateDoc(doc(db, 'events', evt.eventId), {
        maxCards: parsed,
        updatedAt: serverTimestamp(),
      });
      setEditingQuotaId(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const handleDeleteEvent = async (eventId: string) => {
    setDeletingId(eventId);
    const path = `events/${eventId}`;
    try {
      await deleteDoc(doc(db, 'events', eventId));
      setConfirmDeleteId(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      {/* Header & Organizer Summary */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-6">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            Event Manager
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-slate-600">
            <span>Dedicated sub-generators with strict ID card quotas</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {events.length} {events.length === 1 ? 'event' : 'events'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-medium text-cyan-700 tabular-nums">
              {totalIssuedPasses} / {totalAllocatedQuota} total passes issued
            </span>
          </div>
        </div>

        {activeTab === 'events' && (
          <button
            type="button"
            onClick={() => setShowCreateForm((prev) => !prev)}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-cyan-600 text-white font-semibold text-sm hover:bg-cyan-700 transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{showCreateForm ? 'Close Event Form' : 'Create Event Sub-Generator'}</span>
          </button>
        )}
      </div>

      {/* Events Section Sub-Navigation: Event Quotas vs Family / Group Cards */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-4">
        <button
          type="button"
          onClick={() => setActiveTab('events')}
          className={`min-h-[42px] px-4 py-2 rounded-xl border text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
            activeTab === 'events'
              ? 'bg-slate-900 border-slate-900 text-white'
              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>Event Sub-Generators ({events.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('families')}
          className={`min-h-[42px] px-4 py-2 rounded-xl border text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
            activeTab === 'families'
              ? 'bg-cyan-600 border-cyan-600 text-white'
              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Family Cards for Events ({families.length})</span>
        </button>
      </div>

      {activeTab === 'families' ? (
        <FamilyView
          embedded
          user={user}
          userCards={userCards}
          families={families}
          familiesLoading={familiesLoading}
          onCreateMemberCard={onCreateMemberCard}
          onOpenFamilyPublic={onOpenFamilyPublic}
          onOpenProfile={onOpenPublicProfile}
        />
      ) : (
        <>
          {/* Create Event Form */}
          {showCreateForm && (
        <form
          onSubmit={handleCreateEvent}
          noValidate
          className="rounded-3xl bg-white border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6"
        >
          <div className="space-y-1 border-b border-slate-200 pb-4">
            <h2 className="font-display text-xl font-semibold text-slate-900">
              New Event Sub-Generator
            </h2>
            <p className="text-sm text-slate-600">
              Configure a dedicated registration link with a hard cap on how many ID cards can be generated.
            </p>
          </div>

          <div className="space-y-2">
            <span className="block text-sm font-medium text-slate-800">
              Event Type
            </span>
            <div className="flex flex-wrap gap-2">
              {VALID_EVENT_CATEGORIES.map((category: EventCategory) => {
                const active = formValues.category === category;
                return (
                  <button
                    key={category}
                    type="button"
                    onClick={() =>
                      setFormValues((prev) => ({
                        ...prev,
                        category,
                        name: prev.name.trim()
                          ? prev.name
                          : EVENT_CATEGORY_META[category].sampleTitle,
                      }))
                    }
                    className={`min-h-[40px] px-3.5 py-1.5 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-cyan-600 border-cyan-600 text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {EVENT_CATEGORY_META[category].label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="eventName" className="block text-sm font-medium text-slate-800">
                Event Name <span className="text-cyan-600">*</span>
              </label>
              <input
                id="eventName"
                type="text"
                maxLength={EVENT_LIMITS.nameMax}
                value={formValues.name}
                onChange={(e) =>
                  setFormValues((prev) => ({ ...prev, name: e.target.value }))
                }
                placeholder="e.g., College Tech Fest 2026"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-cyan-600 focus:bg-white"
              />
              {formErrors.name && (
                <p className="text-xs text-rose-600">{formErrors.name}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="maxCards" className="block text-sm font-medium text-slate-800">
                Max Card Limit (Quota) <span className="text-cyan-600">*</span>
              </label>
              <input
                id="maxCards"
                type="number"
                min={EVENT_LIMITS.maxCardsMin}
                max={EVENT_LIMITS.maxCardsMax}
                value={formValues.maxCards}
                onChange={(e) =>
                  setFormValues((prev) => ({
                    ...prev,
                    maxCards: Number.parseInt(e.target.value || '0', 10) || 0,
                  }))
                }
                placeholder="50"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-mono-code text-sm text-slate-900 focus:outline-none focus:border-cyan-600 focus:bg-white"
              />
              {formErrors.maxCards && (
                <p className="text-xs text-rose-600">{formErrors.maxCards}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="eventDate" className="block text-sm font-medium text-slate-800">
                Event Date
              </label>
              <input
                id="eventDate"
                type="text"
                maxLength={EVENT_LIMITS.eventDateMax}
                value={formValues.eventDate}
                onChange={(e) =>
                  setFormValues((prev) => ({ ...prev, eventDate: e.target.value }))
                }
                placeholder="e.g., 14 Dec 2026"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-cyan-600 focus:bg-white"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="eventVenue" className="block text-sm font-medium text-slate-800">
                Venue / Location
              </label>
              <input
                id="eventVenue"
                type="text"
                maxLength={EVENT_LIMITS.venueMax}
                value={formValues.venue}
                onChange={(e) =>
                  setFormValues((prev) => ({ ...prev, venue: e.target.value }))
                }
                placeholder="e.g., Main Auditorium, Pune"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-cyan-600 focus:bg-white"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor="eventDesc" className="block text-sm font-medium text-slate-800">
                Attendee Instructions / Description
              </label>
              <input
                id="eventDesc"
                type="text"
                maxLength={EVENT_LIMITS.descriptionMax}
                value={formValues.description}
                onChange={(e) =>
                  setFormValues((prev) => ({ ...prev, description: e.target.value }))
                }
                placeholder="Generate your official attendee digital badge before entry..."
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-cyan-600 focus:bg-white"
              />
            </div>
          </div>

          {/* Default Event Card Theme */}
          <div className="space-y-3 border-t border-slate-200 pt-4">
            <span className="block text-sm font-medium text-slate-800">
              Default Badge Theme for Event Passes
            </span>
            <div className="flex flex-wrap gap-2">
              {EVENT_THEME_OPTIONS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() =>
                    setFormValues((prev) => ({ ...prev, defaultCardTheme: t.id }))
                  }
                  className={`min-h-[40px] px-3.5 py-1.5 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
                    formValues.defaultCardTheme === t.id
                      ? 'bg-cyan-600 border-cyan-600 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {t.label}
                </button>
              ))}
              {CUSTOM_ACCENT_PRESETS.slice(0, 3).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    setFormValues((prev) => ({
                      ...prev,
                      defaultCardTheme: 'custom',
                      defaultCustomAccentHex: preset.startHex,
                      defaultCustomGradientToHex: preset.endHex,
                    }))
                  }
                  className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-2 cursor-pointer"
                >
                  <span
                    className="w-3 h-3 rounded-full"
                    style={{
                      backgroundImage: `linear-gradient(135deg, ${preset.startHex}, ${preset.endHex})`,
                    }}
                  />
                  <span>{preset.label}</span>
                </button>
              ))}
            </div>
          </div>

          {createError && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700">
              {createError}
            </div>
          )}

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white font-semibold text-sm disabled:opacity-60 cursor-pointer"
            >
              {creating ? 'Creating Event...' : 'Create Event & Sub-Generator'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="rounded-3xl bg-white border border-slate-200 p-6 h-56 animate-pulse"
            />
          ))}
        </div>
      ) : events.length === 0 ? (
        <div className="rounded-3xl bg-white border border-slate-200 shadow-sm p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-cyan-50 text-cyan-700 mx-auto flex items-center justify-center">
            <Layers className="w-6 h-6" />
          </div>
          <h2 className="font-display text-xl font-semibold text-slate-900">
            No event sub-generators yet
          </h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Create an event for your College Fest, Cricket Match, or Community Drive with a strict card limit (e.g., max 50 or 100 IDs) and live pass tracking.
          </p>
          <button
            type="button"
            onClick={() => setShowCreateForm(true)}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-cyan-600 text-white font-semibold text-sm hover:bg-cyan-700 transition-colors cursor-pointer"
          >
            Create First Event
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Events List with Live Quota Counters */}
          <div className="lg:col-span-7 space-y-4">
            {events.map((evt) => {
              const remaining = Math.max(0, evt.maxCards - evt.generatedCount);
              const pct = Math.min(
                100,
                Math.round((evt.generatedCount / Math.max(1, evt.maxCards)) * 100)
              );
              const isFull = evt.generatedCount >= evt.maxCards;
              const isSelected = selectedEvent?.eventId === evt.eventId;

              return (
                <article
                  key={evt.eventId}
                  className={`rounded-3xl bg-white border p-6 space-y-5 transition-colors ${
                    isSelected
                      ? 'border-cyan-600 ring-1 ring-cyan-600/20'
                      : 'border-slate-200'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono-code font-semibold text-cyan-700">
                          {evt.eventId}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{EVENT_CATEGORY_META[evt.category]?.label}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-medium ${
                            isFull
                              ? 'text-rose-600'
                              : evt.isActive
                                ? 'text-emerald-700'
                                : 'text-amber-700'
                          }`}
                        >
                          {isFull
                            ? 'Quota Reached'
                            : evt.isActive
                              ? 'Open'
                              : 'Paused'}
                        </span>
                      </div>
                      <h3 className="font-display text-xl font-bold text-slate-900">
                        {evt.name}
                      </h3>
                      {(evt.venue || evt.eventDate) && (
                        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 pt-0.5">
                          {evt.eventDate && (
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="w-3.5 h-3.5 text-slate-400" />
                              {evt.eventDate}
                            </span>
                          )}
                          {evt.venue && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5 text-slate-400" />
                              {evt.venue}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setSelectedEventId(evt.eventId)}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                      }`}
                    >
                      {isSelected ? 'Inspecting Passes' : 'View Passes'}
                    </button>
                  </div>

                  {/* Live Quota Counter & Progress Bar */}
                  <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-slate-700 tabular-nums">
                        {evt.generatedCount} / {evt.maxCards} IDs generated
                      </span>
                      <span
                        className={`font-mono-code font-medium tabular-nums ${
                          isFull
                            ? 'text-rose-600'
                            : remaining <= Math.ceil(evt.maxCards * 0.15)
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                        }`}
                      >
                        {remaining} remaining ({pct}%)
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isFull
                            ? 'bg-rose-600'
                            : pct >= 85
                              ? 'bg-amber-500'
                              : 'bg-cyan-600'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    {isFull && (
                      <p className="text-xs font-medium text-rose-700 flex items-center gap-1.5 pt-1">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Event Card Limit Reached (Max {evt.generatedCount}/{evt.maxCards} IDs generated)
                        </span>
                      </p>
                    )}
                  </div>

                  {/* Inline Quota Editor */}
                  {editingQuotaId === evt.eventId && (
                    <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 space-y-2">
                      <label className="block text-xs font-medium text-slate-700">
                        Update Max Card Limit (minimum {evt.generatedCount})
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="number"
                          min={evt.generatedCount}
                          max={EVENT_LIMITS.maxCardsMax}
                          value={quotaDraft}
                          onChange={(e) => setQuotaDraft(e.target.value)}
                          className="w-32 min-h-[40px] px-3 py-1.5 rounded-xl bg-white border border-slate-200 font-mono-code text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveQuota(evt)}
                          className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-cyan-600 text-white text-xs font-semibold hover:bg-cyan-700 cursor-pointer"
                        >
                          Save Limit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingQuotaId(null);
                            setQuotaError(null);
                          }}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 text-xs text-slate-600 hover:bg-white cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                      {quotaError && (
                        <p className="text-xs text-rose-600">{quotaError}</p>
                      )}
                    </div>
                  )}

                  {/* Event Action Row */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onOpenEventGenerator(evt.eventId)}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open Sub-Generator</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopyEventLink(evt.eventId)}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 hover:bg-slate-100 text-slate-800 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      {copiedEventId === evt.eventId ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Link Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-cyan-600" />
                          <span>Copy Link</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setEditingQuotaId(evt.eventId);
                        setQuotaDraft(String(evt.maxCards));
                        setQuotaError(null);
                      }}
                      className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-medium whitespace-nowrap cursor-pointer"
                    >
                      Edit Quota
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleEventActive(evt)}
                      className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      {evt.isActive ? (
                        <>
                          <PauseCircle className="w-3.5 h-3.5 text-amber-600" />
                          <span>Pause</span>
                        </>
                      ) : (
                        <>
                          <PlayCircle className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Resume</span>
                        </>
                      )}
                    </button>

                    {confirmDeleteId === evt.eventId ? (
                      <button
                        type="button"
                        onClick={() => handleDeleteEvent(evt.eventId)}
                        disabled={deletingId === evt.eventId}
                        className="min-h-[40px] px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-medium hover:bg-rose-700 cursor-pointer"
                      >
                        {deletingId === evt.eventId ? 'Deleting...' : 'Confirm Delete'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(evt.eventId)}
                        aria-label={`Delete ${evt.name}`}
                        className="min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 hover:border-rose-300 hover:text-rose-600 text-slate-500 inline-flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {/* Right Panel: Issued Event Passes Live Feed */}
          <aside className="lg:col-span-5 lg:sticky lg:top-24 rounded-3xl bg-white border border-slate-200 shadow-sm p-6 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-4">
              <div className="min-w-0">
                <h2 className="font-display text-lg font-semibold text-slate-900 truncate">
                  {selectedEvent ? `${selectedEvent.name} Passes` : 'Issued Passes'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {selectedEvent
                    ? `${selectedEvent.generatedCount} of ${selectedEvent.maxCards} quota used · ${Math.max(0, selectedEvent.maxCards - selectedEvent.generatedCount)} left`
                    : 'Select an event'}
                </p>
              </div>
              <Users className="w-5 h-5 text-cyan-600 shrink-0" />
            </div>

            {selectedEventPasses.length === 0 ? (
              <div className="py-8 text-center space-y-2">
                <p className="text-sm text-slate-600">
                  No passes generated yet for this event.
                </p>
                {selectedEvent && (
                  <p className="text-xs text-slate-500">
                    Share <span className="font-mono-code">/?event={selectedEvent.eventId}</span> with attendees to mint passes.
                  </p>
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[520px] overflow-y-auto pr-1">
                {selectedEventPasses.map((pass) => (
                  <div
                    key={pass.docId}
                    className="py-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {pass.fullName}
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        <span className="font-mono-code text-cyan-700">
                          {pass.profileId}
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span>{pass.role}</span>
                        {pass.familyName && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="text-cyan-800 font-medium">
                              {pass.familyName}
                            </span>
                          </>
                        )}
                        <span aria-hidden="true"> · </span>
                        <span className="tabular-nums">{pass.scanCount} scans</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenPublicProfile(pass.profileId)}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      View
                    </button>
                  </div>
                ))}
              </div>
            )}
          </aside>
        </div>
      )}
        </>
      )}
    </div>
  );
}
