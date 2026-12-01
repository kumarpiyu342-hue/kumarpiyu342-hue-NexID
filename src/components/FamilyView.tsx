import { useMemo, useState } from 'react';
import {
  deleteField,
  doc,
  getDoc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { QRCodeSVG } from 'qrcode.react';
import {
  Check,
  Copy,
  Edit3,
  ExternalLink,
  Link2,
  Loader2,
  Lock,
  MapPin,
  Plus,
  Trash2,
  Unlink,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  FamilyFormValues,
  FamilyRecord,
  FamilyRelation,
  ProfileRecord,
} from '../types/profile';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  FAMILY_LIMITS,
  FAMILY_RELATIONS,
  generateCandidateFamilyId,
  getFamilyUrl,
  validateFamilyForm,
} from '../lib/validation';
import { AvatarImage } from './AvatarImage';

interface FamilyViewProps {
  user: User;
  userCards: ProfileRecord[];
  families: FamilyRecord[];
  familiesLoading: boolean;
  embedded?: boolean;
  onCreateMemberCard: (family: FamilyRecord) => void;
  onOpenFamilyPublic: (familyId: string) => void;
  onOpenProfile: (profileId: string) => void;
}

const EMPTY_FAMILY_FORM: FamilyFormValues = {
  familyName: '',
  headName: '',
  city: '',
};

export function FamilyView({
  user,
  userCards,
  families,
  familiesLoading,
  embedded = false,
  onCreateMemberCard,
  onOpenFamilyPublic,
  onOpenProfile,
}: FamilyViewProps) {
  const [selectedFamilyId, setSelectedFamilyId] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingFamilyId, setEditingFamilyId] = useState<string | null>(null);
  const [formValues, setFormValues] = useState<FamilyFormValues>(EMPTY_FAMILY_FORM);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [savingFamily, setSavingFamily] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [linkCardId, setLinkCardId] = useState<string>('');
  const [linkRelation, setLinkRelation] = useState<FamilyRelation>('Member');
  const [mutatingMemberId, setMutatingMemberId] = useState<string | null>(null);
  const [deletingFamilyId, setDeletingFamilyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedFamilyId, setCopiedFamilyId] = useState<string | null>(null);

  const activeFamily = useMemo(
    () =>
      families.find((f) => f.familyId === selectedFamilyId) ??
      families[0] ??
      null,
    [families, selectedFamilyId]
  );

  const cardById = useMemo(() => {
    const map = new Map<string, ProfileRecord>();
    for (const card of userCards) {
      map.set(card.docId, card);
    }
    return map;
  }, [userCards]);

  const activeMembers = useMemo(() => {
    if (!activeFamily) return [];
    return activeFamily.memberProfileIds
      .map((id) => cardById.get(id))
      .filter((item): item is ProfileRecord => Boolean(item));
  }, [activeFamily, cardById]);

  const unlinkedOrOtherCards = useMemo(() => {
    if (!activeFamily) return [];
    return userCards.filter(
      (c) => !activeFamily.memberProfileIds.includes(c.docId)
    );
  }, [activeFamily, userCards]);

  const allocateUniqueFamilyId = async (name: string): Promise<string> => {
    for (let attempt = 0; attempt < 6; attempt++) {
      const candidate = generateCandidateFamilyId(name);
      const snap = await getDoc(doc(db, 'families', candidate));
      if (!snap.exists()) return candidate;
    }
    return `FAM-${Date.now().toString().slice(-6)}`;
  };

  const handleOpenCreate = () => {
    setEditingFamilyId(null);
    setFormValues(EMPTY_FAMILY_FORM);
    setFormErrors({});
    setActionError(null);
    setShowCreateForm(true);
  };

  const handleOpenEdit = (family: FamilyRecord) => {
    setEditingFamilyId(family.familyId);
    setFormValues({
      familyName: family.familyName,
      headName: family.headName || '',
      city: family.city || '',
    });
    setFormErrors({});
    setActionError(null);
    setShowCreateForm(true);
  };

  const handleSaveFamily = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    const errs = validateFamilyForm(formValues);
    setFormErrors(errs);
    if (Object.keys(errs).length > 0) return;

    const cleanName = formValues.familyName.trim().slice(0, FAMILY_LIMITS.familyNameMax);
    const cleanHead = formValues.headName.trim().slice(0, FAMILY_LIMITS.headNameMax);
    const cleanCity = formValues.city.trim().slice(0, FAMILY_LIMITS.cityMax);

    setSavingFamily(true);
    try {
      if (editingFamilyId) {
        const existingFamily = families.find((f) => f.familyId === editingFamilyId);
        const batch = writeBatch(db);
        const famUpdate: Record<string, unknown> = {
          familyName: cleanName,
          headName: cleanHead ? cleanHead : deleteField(),
          city: cleanCity ? cleanCity : deleteField(),
          updatedAt: serverTimestamp(),
        };
        batch.update(doc(db, 'families', editingFamilyId), famUpdate);

        // Sync updated familyName onto linked member cards owned by this user
        if (existingFamily) {
          for (const memberId of existingFamily.memberProfileIds) {
            if (cardById.has(memberId)) {
              batch.update(doc(db, 'profiles', memberId), {
                familyName: cleanName,
                updatedAt: serverTimestamp(),
              });
            }
          }
        }
        await batch.commit();
        setSelectedFamilyId(editingFamilyId);
      } else {
        const newId = await allocateUniqueFamilyId(cleanName);
        const payload: Record<string, unknown> = {
          familyId: newId,
          ownerId: user.uid,
          familyName: cleanName,
          memberProfileIds: [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (cleanHead) payload.headName = cleanHead;
        if (cleanCity) payload.city = cleanCity;

        const batch = writeBatch(db);
        batch.set(doc(db, 'families', newId), payload);
        await batch.commit();
        setSelectedFamilyId(newId);
      }
      setShowCreateForm(false);
      setEditingFamilyId(null);
      setFormValues(EMPTY_FAMILY_FORM);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Could not save family household.'
      );
      handleFirestoreError(
        error,
        editingFamilyId ? OperationType.UPDATE : OperationType.CREATE,
        editingFamilyId ? `families/${editingFamilyId}` : 'families'
      );
    } finally {
      setSavingFamily(false);
    }
  };

  const handleLinkExistingCard = async () => {
    if (!activeFamily || !linkCardId) return;
    const card = cardById.get(linkCardId);
    if (!card) return;

    if (activeFamily.memberProfileIds.length >= FAMILY_LIMITS.maxMembers) {
      setActionError(`Maximum ${FAMILY_LIMITS.maxMembers} members allowed per family card.`);
      return;
    }

    setMutatingMemberId(card.docId);
    setActionError(null);
    try {
      const batch = writeBatch(db);

      // Remove from previous family if linked elsewhere
      if (card.familyId && card.familyId !== activeFamily.familyId) {
        const prevFam = families.find((f) => f.familyId === card.familyId);
        if (prevFam) {
          batch.update(doc(db, 'families', prevFam.familyId), {
            memberProfileIds: prevFam.memberProfileIds.filter((id) => id !== card.docId),
            updatedAt: serverTimestamp(),
          });
        }
      }

      const nextMembers = activeFamily.memberProfileIds.includes(card.docId)
        ? activeFamily.memberProfileIds
        : [...activeFamily.memberProfileIds, card.docId];

      batch.update(doc(db, 'families', activeFamily.familyId), {
        memberProfileIds: nextMembers,
        updatedAt: serverTimestamp(),
      });

      batch.update(doc(db, 'profiles', card.docId), {
        familyId: activeFamily.familyId,
        familyName: activeFamily.familyName,
        familyRelation: linkRelation,
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
      setLinkCardId('');
      setLinkRelation('Member');
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Failed to link card.');
      handleFirestoreError(error, OperationType.UPDATE, `families/${activeFamily.familyId}`);
    } finally {
      setMutatingMemberId(null);
    }
  };

  const handleChangeMemberRelation = async (
    card: ProfileRecord,
    nextRelation: string
  ) => {
    setMutatingMemberId(card.docId);
    setActionError(null);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'profiles', card.docId), {
        familyRelation: nextRelation,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `profiles/${card.docId}`);
    } finally {
      setMutatingMemberId(null);
    }
  };

  const handleUnlinkMember = async (card: ProfileRecord) => {
    if (!activeFamily) return;
    setMutatingMemberId(card.docId);
    setActionError(null);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'families', activeFamily.familyId), {
        memberProfileIds: activeFamily.memberProfileIds.filter((id) => id !== card.docId),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'profiles', card.docId), {
        familyId: deleteField(),
        familyName: deleteField(),
        familyRelation: deleteField(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `families/${activeFamily.familyId}`);
    } finally {
      setMutatingMemberId(null);
    }
  };

  const handleDeleteFamily = async (family: FamilyRecord) => {
    setDeletingFamilyId(family.familyId);
    setActionError(null);
    try {
      const batch = writeBatch(db);
      for (const memberId of family.memberProfileIds) {
        if (cardById.has(memberId)) {
          batch.update(doc(db, 'profiles', memberId), {
            familyId: deleteField(),
            familyName: deleteField(),
            familyRelation: deleteField(),
            updatedAt: serverTimestamp(),
          });
        }
      }
      batch.delete(doc(db, 'families', family.familyId));
      await batch.commit();
      setConfirmDeleteId(null);
      setSelectedFamilyId(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `families/${family.familyId}`);
    } finally {
      setDeletingFamilyId(null);
    }
  };

  const handleCopyFamilyUrl = async (familyId: string) => {
    const url = getFamilyUrl(familyId);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedFamilyId(familyId);
      window.setTimeout(() => setCopiedFamilyId(null), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div
      className={
        embedded
          ? 'space-y-6'
          : 'max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8'
      }
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="space-y-1 max-w-2xl">
          {embedded ? (
            <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
              Event &amp; Function Family Cards (Group QR)
            </h2>
          ) : (
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
              Family Cards (Household Hub)
            </h1>
          )}
          <p className="text-sm text-slate-600">
            Group family or invitee Nex Cards for any event or function under one ID (`FAM-XXXX`). Scanning any single member&apos;s QR code opens the entire family&apos;s cards together.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenCreate}
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-cyan-600 text-white font-semibold text-sm hover:bg-cyan-700 transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>New Event Family Group</span>
        </button>
      </div>

      {actionError && (
        <div
          role="alert"
          className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700"
        >
          {actionError}
        </div>
      )}

      {/* Create / Edit Family Form */}
      {showCreateForm && (
        <form
          onSubmit={handleSaveFamily}
          noValidate
          className="rounded-3xl bg-white border border-slate-200 shadow-sm p-6 sm:p-7 space-y-5"
        >
          <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-4">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              {editingFamilyId
                ? `Edit Household (${editingFamilyId})`
                : 'Create Family Household'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setShowCreateForm(false);
                setEditingFamilyId(null);
              }}
              className="text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="familyNameInput" className="block text-xs font-medium text-slate-700">
                Family / Household Name <span className="text-cyan-600">*</span>
              </label>
              <input
                id="familyNameInput"
                type="text"
                maxLength={FAMILY_LIMITS.familyNameMax}
                value={formValues.familyName}
                onChange={(e) =>
                  setFormValues((prev) => ({ ...prev, familyName: e.target.value }))
                }
                placeholder="e.g., Sharma Family"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-cyan-600 focus:bg-white"
              />
              {formErrors.familyName && (
                <p className="text-xs text-rose-600">{formErrors.familyName}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="headNameInput" className="block text-xs font-medium text-slate-700">
                Head of Family (Optional)
              </label>
              <input
                id="headNameInput"
                type="text"
                maxLength={FAMILY_LIMITS.headNameMax}
                value={formValues.headName}
                onChange={(e) =>
                  setFormValues((prev) => ({ ...prev, headName: e.target.value }))
                }
                placeholder="e.g., Rajesh Sharma"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-cyan-600 focus:bg-white"
              />
              {formErrors.headName && (
                <p className="text-xs text-rose-600">{formErrors.headName}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="cityInput" className="block text-xs font-medium text-slate-700">
                City / Locality (Optional)
              </label>
              <input
                id="cityInput"
                type="text"
                maxLength={FAMILY_LIMITS.cityMax}
                value={formValues.city}
                onChange={(e) =>
                  setFormValues((prev) => ({ ...prev, city: e.target.value }))
                }
                placeholder="e.g., Jaipur, Rajasthan"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-cyan-600 focus:bg-white"
              />
              {formErrors.city && (
                <p className="text-xs text-rose-600">{formErrors.city}</p>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-3">
            <button
              type="submit"
              disabled={savingFamily}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-cyan-600 text-white font-semibold text-sm hover:bg-cyan-700 disabled:opacity-60 inline-flex items-center gap-2 cursor-pointer"
            >
              {savingFamily && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{editingFamilyId ? 'Save Changes' : 'Create Household'}</span>
            </button>
          </div>
        </form>
      )}

      {familiesLoading ? (
        <div className="rounded-3xl bg-white border border-slate-200 p-8 h-56 animate-pulse" />
      ) : families.length === 0 ? (
        <div className="rounded-3xl bg-white border border-slate-200 shadow-sm p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-cyan-50 text-cyan-700 mx-auto flex items-center justify-center">
            <Users className="w-6 h-6" />
          </div>
          <h2 className="font-display text-xl font-semibold text-slate-900">
            No family households yet
          </h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Create an Ayushman-style family group, then link your family members&apos; Nex Cards. Scanning any single member&apos;s QR code will display the whole family together.
          </p>
          <button
            type="button"
            onClick={handleOpenCreate}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-cyan-600 text-white font-semibold text-sm hover:bg-cyan-700 transition-colors cursor-pointer"
          >
            Create First Family Household
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Household Switcher */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {families.map((fam) => {
              const isSelected = activeFamily?.familyId === fam.familyId;
              return (
                <button
                  key={fam.familyId}
                  type="button"
                  onClick={() => setSelectedFamilyId(fam.familyId)}
                  className={`min-h-[44px] px-4 py-2 rounded-xl border text-sm font-medium whitespace-nowrap shrink-0 flex items-center gap-2 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-cyan-600 border-cyan-600 text-white shadow-xs'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span>{fam.familyName}</span>
                  <span
                    className={`text-xs tabular-nums ${
                      isSelected ? 'text-cyan-100' : 'text-slate-500'
                    }`}
                  >
                    · {fam.memberProfileIds.length}/{FAMILY_LIMITS.maxMembers}
                  </span>
                </button>
              );
            })}
          </div>

          {activeFamily && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left Column: Members Roster + Link Existing Card */}
              <div className="lg:col-span-8 space-y-6">
                <section className="rounded-3xl bg-white border border-slate-200 shadow-sm p-6 sm:p-7 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono-code font-semibold text-cyan-700">
                          {activeFamily.familyId}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {activeMembers.length} / {FAMILY_LIMITS.maxMembers} members
                        </span>
                        {activeFamily.city && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 text-slate-600">
                              <MapPin className="w-3.5 h-3.5 text-slate-400" />
                              {activeFamily.city}
                            </span>
                          </>
                        )}
                      </div>
                      <h2 className="font-display text-2xl font-bold text-slate-900">
                        {activeFamily.familyName}
                      </h2>
                      {activeFamily.headName && (
                        <p className="text-sm text-slate-600">
                          Head of Family: <span className="font-medium text-slate-800">{activeFamily.headName}</span>
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(activeFamily)}
                        className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>

                      {confirmDeleteId === activeFamily.familyId ? (
                        <button
                          type="button"
                          onClick={() => handleDeleteFamily(activeFamily)}
                          disabled={deletingFamilyId === activeFamily.familyId}
                          className="min-h-[40px] px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-medium hover:bg-rose-700 cursor-pointer"
                        >
                          {deletingFamilyId === activeFamily.familyId
                            ? 'Deleting...'
                            : 'Confirm Delete'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(activeFamily.familyId)}
                          className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 text-rose-600 hover:bg-rose-50 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Quick Actions for Adding Members */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-sm font-semibold text-slate-800">
                      Linked Family Member Cards
                    </h3>
                    <button
                      type="button"
                      disabled={activeMembers.length >= FAMILY_LIMITS.maxMembers}
                      onClick={() => onCreateMemberCard(activeFamily)}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Create New Member Card</span>
                    </button>
                  </div>

                  {activeMembers.length === 0 ? (
                    <div className="rounded-2xl bg-slate-50 border border-dashed border-slate-300 p-6 text-center text-sm text-slate-600">
                      No Nex Cards linked to this household yet. Link an existing card below or create a new member card.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {activeMembers.map((member) => {
                        const isMutating = mutatingMemberId === member.docId;
                        return (
                          <div
                            key={member.docId}
                            className="rounded-2xl bg-slate-50 border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                          >
                            <div className="flex items-center gap-3.5 min-w-0">
                              <AvatarImage
                                src={member.avatarUrl}
                                alt={member.fullName}
                                fullName={member.fullName}
                                className="w-12 h-12 rounded-xl"
                              />
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex items-center gap-2">
                                  <p className="font-display text-base font-semibold text-slate-900 truncate">
                                    {member.fullName}
                                  </p>
                                  {member.isPinProtected && (
                                    <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                  )}
                                </div>
                                <p className="text-xs text-slate-600 truncate">
                                  {member.role}
                                  {member.eventName ? ` · ${member.eventName}` : ''}
                                </p>
                                <p className="font-mono-code text-[11px] text-cyan-700">
                                  {member.docId}
                                </p>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                              <select
                                aria-label={`Relation for ${member.fullName}`}
                                disabled={isMutating}
                                value={member.familyRelation || 'Member'}
                                onChange={(e) =>
                                  handleChangeMemberRelation(member, e.target.value)
                                }
                                className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-800 focus:outline-none focus:border-cyan-600"
                              >
                                {FAMILY_RELATIONS.map((rel) => (
                                  <option key={rel} value={rel}>
                                    {rel}
                                  </option>
                                ))}
                              </select>

                              <button
                                type="button"
                                onClick={() => onOpenProfile(member.docId)}
                                className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>Open</span>
                              </button>

                              <button
                                type="button"
                                disabled={isMutating}
                                onClick={() => handleUnlinkMember(member)}
                                aria-label={`Unlink ${member.fullName} from family`}
                                className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-rose-300 hover:text-rose-600 text-xs font-medium text-slate-500 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Unlink className="w-3.5 h-3.5" />
                                <span>Unlink</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Link Existing Card Tool */}
                  <div className="border-t border-slate-200 pt-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-800">
                        <Link2 className="w-4 h-4 text-cyan-600" />
                        <span>Add Existing Nex Card to Family</span>
                      </span>
                      <span className="text-xs text-slate-500 tabular-nums">
                        {FAMILY_LIMITS.maxMembers - activeFamily.memberProfileIds.length} slots left
                      </span>
                    </div>

                    {unlinkedOrOtherCards.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        All of your existing Nex Cards are already linked to this family.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                        <select
                          aria-label="Select existing Nex Card to link"
                          value={linkCardId}
                          onChange={(e) => setLinkCardId(e.target.value)}
                          className="sm:col-span-6 min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-cyan-600 focus:bg-white"
                        >
                          <option value="">Choose an existing card...</option>
                          {unlinkedOrOtherCards.map((c) => (
                            <option key={c.docId} value={c.docId}>
                              {c.fullName} ({c.docId})
                              {c.familyName ? ` — in ${c.familyName}` : ''}
                            </option>
                          ))}
                        </select>

                        <select
                          aria-label="Select relation in family"
                          value={linkRelation}
                          onChange={(e) =>
                            setLinkRelation(e.target.value as FamilyRelation)
                          }
                          className="sm:col-span-3 min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-cyan-600 focus:bg-white"
                        >
                          {FAMILY_RELATIONS.map((rel) => (
                            <option key={rel} value={rel}>
                              {rel}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          disabled={
                            !linkCardId ||
                            Boolean(mutatingMemberId) ||
                            activeFamily.memberProfileIds.length >= FAMILY_LIMITS.maxMembers
                          }
                          onClick={handleLinkExistingCard}
                          className="sm:col-span-3 min-h-[44px] px-4 py-2 rounded-xl bg-cyan-600 text-white text-sm font-semibold hover:bg-cyan-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
                        >
                          {mutatingMemberId ? 'Linking...' : 'Add to Family'}
                        </button>
                      </div>
                    )}
                  </div>
                </section>
              </div>

              {/* Right Column: Master Family QR & Direct Directory Link */}
              <aside className="lg:col-span-4 rounded-3xl bg-white border border-slate-200 shadow-sm p-6 space-y-5 lg:sticky lg:top-24">
                <div className="space-y-1">
                  <p className="font-mono-code text-xs font-medium text-cyan-700">
                    {activeFamily.familyId}
                  </p>
                  <h3 className="font-display text-lg font-bold text-slate-900">
                    Family Master QR
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Scan this Master QR — or any single member&apos;s personal Nex Card QR — to open all {activeMembers.length} linked family cards in one Ayushman-style directory.
                  </p>
                </div>

                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-5 flex flex-col items-center gap-3">
                  <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-xs">
                    <QRCodeSVG
                      value={getFamilyUrl(activeFamily.familyId)}
                      size={164}
                      level="M"
                      bgColor="#FFFFFF"
                      fgColor="#0F172A"
                    />
                  </div>
                  <p className="font-mono-code text-xs text-slate-600 truncate max-w-full">
                    /?family={activeFamily.familyId}
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-2.5">
                  <button
                    type="button"
                    onClick={() => onOpenFamilyPublic(activeFamily.familyId)}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-cyan-600 text-white font-semibold text-sm hover:bg-cyan-700 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Open Family Directory View</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCopyFamilyUrl(activeFamily.familyId)}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 text-sm font-medium hover:bg-slate-100 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {copiedFamilyId === activeFamily.familyId ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-600" />
                        <span>Family Link Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4 text-cyan-600" />
                        <span>Copy Family Link</span>
                      </>
                    )}
                  </button>
                </div>
              </aside>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
