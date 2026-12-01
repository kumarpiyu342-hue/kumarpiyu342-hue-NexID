import { useRef, useState } from 'react';
import {
  Eye,
  EyeOff,
  ImagePlus,
  Link2,
  Loader2,
  Lock,
  Palette,
  Sparkles,
  Upload,
  Users,
} from 'lucide-react';
import type {
  CardCategory,
  CardTheme,
  FamilyRecord,
  ProfileFormValues,
} from '../types/profile';
import {
  CARD_CATEGORY_META,
  CUSTOM_ACCENT_PRESETS,
  FAMILY_LIMITS,
  FAMILY_RELATIONS,
  PROFILE_LIMITS,
  VALID_CARD_CATEGORIES,
} from '../lib/validation';
import { formatBytes, optimizeProfileImage } from '../lib/imageOptimizer';

export const STUDIO_PRESET_AVATARS = [
  {
    label: 'Creator Portrait',
    url: '/src/assets/images/avatar_sample_creator_1795950796274.jpg',
    sampleName: 'Aarav Mehta',
    sampleRole: 'Product Designer & Developer',
    sampleBio:
      'Building fast mobile interfaces, design systems, and cloud-connected web products.',
    samplePhone: '+91 98765 43210',
  },
  {
    label: 'Architect Portrait',
    url: '/src/assets/images/avatar_sample_architect_1795950796075.jpg',
    sampleName: 'Ananya Rao',
    sampleRole: 'Principal Systems Architect',
    sampleBio:
      'Designing distributed cloud architectures, developer tooling, and resilient APIs.',
    samplePhone: '+91 98201 55412',
  },
];

interface ProfileFormProps {
  values: ProfileFormValues;
  errors: Record<string, string>;
  editingProfileId: string | null;
  hasExistingPin?: boolean;
  submitting: boolean;
  submitError: string | null;
  isSignedIn: boolean;
  disabledSubmit?: boolean;
  submitButtonText?: string;
  families?: FamilyRecord[];
  onNavigateToFamily?: () => void;
  onChange: (next: ProfileFormValues) => void;
  onSubmit: () => void;
  onCancelEdit?: () => void;
}

type AvatarInputMode = 'upload' | 'url' | 'preset';

const THEME_OPTIONS: { id: CardTheme; label: string; swatchClass: string }[] = [
  { id: 'obsidian', label: 'Obsidian', swatchClass: 'bg-slate-900' },
  { id: 'cobalt', label: 'Cobalt', swatchClass: 'bg-sky-600' },
  { id: 'emerald', label: 'Emerald', swatchClass: 'bg-emerald-600' },
  { id: 'frost', label: 'Frost', swatchClass: 'bg-slate-200 border border-slate-400' },
  { id: 'custom', label: 'Custom', swatchClass: 'bg-gradient-to-br from-emerald-500 to-violet-600' },
];

export function ProfileForm({
  values,
  errors,
  editingProfileId,
  hasExistingPin = false,
  submitting,
  submitError,
  isSignedIn,
  disabledSubmit = false,
  submitButtonText,
  families = [],
  onNavigateToFamily,
  onChange,
  onSubmit,
  onCancelEdit,
}: ProfileFormProps) {
  const [avatarMode, setAvatarMode] = useState<AvatarInputMode>('upload');
  const [optimizing, setOptimizing] = useState(false);
  const [uploadMeta, setUploadMeta] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [showPin, setShowPin] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const updateField = <K extends keyof ProfileFormValues>(
    field: K,
    val: ProfileFormValues[K]
  ) => {
    onChange({ ...values, [field]: val });
  };

  const handleSelectCategory = (category: CardCategory) => {
    const suggested = CARD_CATEGORY_META[category].suggestedRole;
    onChange({
      ...values,
      cardCategory: category,
      role: values.role.trim() ? values.role : suggested,
    });
  };

  const handleSelectPresetAccent = (startHex: string, endHex: string) => {
    onChange({
      ...values,
      cardTheme: 'custom',
      customAccentHex: startHex,
      customGradientToHex: endHex,
    });
  };

  const handleTogglePinProtection = () => {
    const nextProtected = !values.isPinProtected;
    onChange({
      ...values,
      isPinProtected: nextProtected,
      pinCode: nextProtected ? values.pinCode : '',
    });
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setUploadError('Please select a valid image file (PNG, JPG, or WebP).');
      return;
    }

    setUploadError(null);
    setOptimizing(true);
    try {
      const optimized = await optimizeProfileImage(file);
      updateField('avatarUrl', optimized.dataUrl);
      setUploadMeta(
        `Optimized to ${optimized.width}×${optimized.height} ${optimized.format} · ${formatBytes(optimized.byteSize)} for fast mobile loading`
      );
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Unable to process this image file.'
      );
    } finally {
      setOptimizing(false);
    }
  };

  const handleApplyPreset = (preset: (typeof STUDIO_PRESET_AVATARS)[number]) => {
    setUploadMeta('Optimized studio portrait asset');
    setUploadError(null);
    onChange({
      ...values,
      avatarUrl: preset.url,
      fullName: values.fullName.trim() ? values.fullName : preset.sampleName,
      role: values.role.trim() ? values.role : preset.sampleRole,
      bio: values.bio.trim() ? values.bio : preset.sampleBio,
      phone: values.phone.trim() ? values.phone : preset.samplePhone,
    });
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit();
  };

  return (
    <form
      onSubmit={handleFormSubmit}
      noValidate
      className="rounded-3xl bg-white border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-semibold text-slate-900">
            {editingProfileId ? `Edit Nex Card ${editingProfileId}` : 'Create Nex Card'}
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Customize role persona, gradient accent, NFC/QR sharing, and optional 4-digit PIN lock.
          </p>
        </div>
        {editingProfileId && onCancelEdit && (
          <button
            type="button"
            onClick={onCancelEdit}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            New Card
          </button>
        )}
      </div>

      {/* Role Persona / Card Category Switcher */}
      <div className="space-y-2">
        <span className="block text-sm font-medium text-slate-800">
          Card Persona
        </span>
        <div className="flex flex-wrap gap-2">
          {VALID_CARD_CATEGORIES.map((category) => {
            const active = values.cardCategory === category;
            return (
              <button
                key={category}
                type="button"
                onClick={() => handleSelectCategory(category)}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-cyan-600 border-cyan-600 text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {CARD_CATEGORY_META[category].label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Core Identity Inputs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label htmlFor="fullName" className="block text-sm font-medium text-slate-800">
            Full Name <span className="text-cyan-600">*</span>
          </label>
          <input
            id="fullName"
            type="text"
            required
            maxLength={PROFILE_LIMITS.fullNameMax}
            value={values.fullName}
            onChange={(e) => updateField('fullName', e.target.value)}
            placeholder="e.g., Aarav Mehta"
            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-cyan-600 focus:bg-white transition-colors"
          />
          {errors.fullName && (
            <p className="text-xs text-rose-600">{errors.fullName}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="role" className="block text-sm font-medium text-slate-800">
            Title / Role <span className="text-cyan-600">*</span>
          </label>
          <input
            id="role"
            type="text"
            required
            maxLength={PROFILE_LIMITS.roleMax}
            value={values.role}
            onChange={(e) => updateField('role', e.target.value)}
            placeholder="e.g., Developer, Gamer, Shop Owner"
            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-cyan-600 focus:bg-white transition-colors"
          />
          {errors.role && (
            <p className="text-xs text-rose-600">{errors.role}</p>
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="bio" className="block text-sm font-medium text-slate-800">
            Bio <span className="text-cyan-600">*</span>
          </label>
          <span className="font-mono-code text-xs text-slate-500">
            {values.bio.length}/{PROFILE_LIMITS.bioMax}
          </span>
        </div>
        <textarea
          id="bio"
          required
          rows={3}
          maxLength={PROFILE_LIMITS.bioMax}
          value={values.bio}
          onChange={(e) => updateField('bio', e.target.value)}
          placeholder="Tell visitors what you build, play, design, or offer..."
          className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-cyan-600 focus:bg-white transition-colors resize-none"
        />
        {errors.bio && <p className="text-xs text-rose-600">{errors.bio}</p>}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="phone" className="block text-sm font-medium text-slate-800">
          Phone Number <span className="text-cyan-600">*</span>
        </label>
        <input
          id="phone"
          type="tel"
          required
          maxLength={PROFILE_LIMITS.phoneMax}
          value={values.phone}
          onChange={(e) => updateField('phone', e.target.value)}
          placeholder="+91 98765 43210"
          className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 font-mono-code placeholder:text-slate-400 focus:outline-none focus:border-cyan-600 focus:bg-white transition-colors"
        />
        {errors.phone && (
          <p className="text-xs text-rose-600">{errors.phone}</p>
        )}
      </div>

      {/* Badge Finish & Custom Gradient Accent Picker */}
      <div className="space-y-3 border-t border-slate-200 pt-5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-800">
            <Palette className="w-4 h-4 text-cyan-600" />
            <span>Badge Finish &amp; Gradient Accent</span>
          </span>
          <span className="text-xs text-slate-500">
            {values.cardTheme === 'custom' ? 'Custom Gradient' : 'Preset Finish'}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {THEME_OPTIONS.map((option) => {
            const active = values.cardTheme === option.id;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => updateField('cardTheme', option.id)}
                className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-cyan-50 border-cyan-600 text-cyan-900'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <span className={`w-2.5 h-2.5 rounded-full ${option.swatchClass} shrink-0`} />
                <span className="truncate">{option.label}</span>
              </button>
            );
          })}
        </div>

        {/* Curated Gradient Presets */}
        <div className="space-y-2 pt-1">
          <span className="block text-xs text-slate-600">
            Quick Gradient Accents
          </span>
          <div className="flex flex-wrap gap-2">
            {CUSTOM_ACCENT_PRESETS.map((preset) => {
              const isSelected =
                values.cardTheme === 'custom' &&
                values.customAccentHex.toUpperCase() === preset.startHex &&
                values.customGradientToHex.toUpperCase() === preset.endHex;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectPresetAccent(preset.startHex, preset.endHex)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
                    isSelected
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/10"
                    style={{
                      backgroundImage: `linear-gradient(135deg, ${preset.startHex}, ${preset.endHex})`,
                    }}
                  />
                  <span>{preset.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom Hex Color Pickers */}
        {values.cardTheme === 'custom' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-2xl bg-slate-50 border border-slate-200 p-3.5">
            <div className="space-y-1">
              <label htmlFor="customAccentHex" className="block text-xs font-medium text-slate-700">
                Primary Accent Hex
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Pick primary accent color"
                  value={/^#[0-9A-Fa-f]{6}$/.test(values.customAccentHex) ? values.customAccentHex : '#22C55E'}
                  onChange={(e) => updateField('customAccentHex', e.target.value.toUpperCase())}
                  className="w-11 h-11 rounded-xl border border-slate-200 bg-white p-1 cursor-pointer shrink-0"
                />
                <input
                  id="customAccentHex"
                  type="text"
                  maxLength={7}
                  value={values.customAccentHex}
                  onChange={(e) => updateField('customAccentHex', e.target.value.toUpperCase())}
                  placeholder="#22C55E"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white border border-slate-200 font-mono-code text-sm text-slate-900 focus:outline-none focus:border-cyan-600"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="customGradientToHex" className="block text-xs font-medium text-slate-700">
                Gradient Blend Hex
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Pick secondary gradient color"
                  value={/^#[0-9A-Fa-f]{6}$/.test(values.customGradientToHex) ? values.customGradientToHex : '#0D9488'}
                  onChange={(e) => updateField('customGradientToHex', e.target.value.toUpperCase())}
                  className="w-11 h-11 rounded-xl border border-slate-200 bg-white p-1 cursor-pointer shrink-0"
                />
                <input
                  id="customGradientToHex"
                  type="text"
                  maxLength={7}
                  value={values.customGradientToHex}
                  onChange={(e) => updateField('customGradientToHex', e.target.value.toUpperCase())}
                  placeholder="#0D9488"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white border border-slate-200 font-mono-code text-sm text-slate-900 focus:outline-none focus:border-cyan-600"
                />
              </div>
            </div>
          </div>
        )}
        {errors.cardTheme && (
          <p className="text-xs text-rose-600">{errors.cardTheme}</p>
        )}
      </div>

      {/* 4-Digit PIN / Password Protection Toggle */}
      <div className="border-t border-slate-200 pt-5 space-y-3">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-0.5">
            <label
              htmlFor="pinLockToggle"
              className="inline-flex items-center gap-2 text-sm font-medium text-slate-800 cursor-pointer"
            >
              <Lock className="w-4 h-4 text-cyan-600 shrink-0" />
              <span>Protect with 4-Digit PIN / Password</span>
            </label>
            <p className="text-xs text-slate-500">
              Visitors must enter the 4-digit PIN to unlock phone, bio, and social links.
            </p>
          </div>
          <button
            id="pinLockToggle"
            type="button"
            role="switch"
            aria-checked={values.isPinProtected}
            onClick={handleTogglePinProtection}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
              values.isPinProtected
                ? 'bg-cyan-600 border-cyan-600'
                : 'bg-slate-200 border-slate-300'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                values.isPinProtected ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {values.isPinProtected && (
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2">
            <label htmlFor="pinCodeInput" className="block text-xs font-medium text-slate-700">
              {hasExistingPin
                ? 'Update 4-Digit PIN (leave blank to keep existing PIN)'
                : 'Set 4-Digit Numeric PIN'}
            </label>
            <div className="relative max-w-xs">
              <input
                id="pinCodeInput"
                type={showPin ? 'text' : 'password'}
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={4}
                autoComplete="new-password"
                value={values.pinCode}
                onChange={(e) =>
                  updateField('pinCode', e.target.value.replace(/[^0-9]/g, '').slice(0, 4))
                }
                placeholder={hasExistingPin ? '•••• (unchanged)' : 'e.g. 4829'}
                className="w-full min-h-[44px] pl-3.5 pr-11 py-2 rounded-xl bg-white border border-slate-200 font-mono-code tracking-[0.35em] text-base text-slate-900 placeholder:tracking-normal placeholder:text-xs placeholder:text-slate-400 focus:outline-none focus:border-cyan-600"
              />
              <button
                type="button"
                onClick={() => setShowPin((prev) => !prev)}
                aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {errors.pinCode && (
              <p className="text-xs text-rose-600">{errors.pinCode}</p>
            )}
          </div>
        )}
      </div>

      {/* Ayushman-style Family / Household Link */}
      <div className="border-t border-slate-200 pt-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <span className="inline-flex items-center gap-2 text-sm font-medium text-slate-800">
              <Users className="w-4 h-4 text-cyan-600 shrink-0" />
              <span>Family / Household Link (Optional)</span>
            </span>
            <p className="text-xs text-slate-500">
              Link members to one household so scanning any member&apos;s QR reveals all family Nex Cards.
            </p>
          </div>
          {onNavigateToFamily && (
            <button
              type="button"
              onClick={onNavigateToFamily}
              className="text-xs font-medium text-cyan-700 hover:text-cyan-800 underline underline-offset-4 whitespace-nowrap cursor-pointer"
            >
              Manage Households
            </button>
          )}
        </div>

        {families.length === 0 ? (
          <div className="rounded-2xl bg-slate-50 border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-600">
              {isSignedIn
                ? 'No family households created yet. Create a household first to link member cards.'
                : 'Sign in and create a family household in the Family tab to group member cards.'}
            </p>
            {onNavigateToFamily && (
              <button
                type="button"
                onClick={onNavigateToFamily}
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-800 hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
              >
                Create Family Group
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 rounded-2xl bg-slate-50 border border-slate-200 p-4">
            <div className="space-y-1.5">
              <label htmlFor="familySelect" className="block text-xs font-medium text-slate-700">
                Household Group
              </label>
              <select
                id="familySelect"
                value={values.familyId || ''}
                onChange={(e) => {
                  const nextFamilyId = e.target.value;
                  if (!nextFamilyId) {
                    onChange({
                      ...values,
                      familyId: undefined,
                      familyName: undefined,
                      familyRelation: undefined,
                    });
                    return;
                  }
                  const chosen = families.find((f) => f.familyId === nextFamilyId);
                  onChange({
                    ...values,
                    familyId: nextFamilyId,
                    familyName: chosen?.familyName || '',
                    familyRelation: values.familyRelation || 'Member',
                  });
                }}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-cyan-600"
              >
                <option value="">Individual Card (No Family Link)</option>
                {families.map((fam) => {
                  const alreadyIn = editingProfileId
                    ? fam.memberProfileIds.includes(editingProfileId)
                    : false;
                  const isFull =
                    fam.memberProfileIds.length >= FAMILY_LIMITS.maxMembers && !alreadyIn;
                  return (
                    <option key={fam.familyId} value={fam.familyId} disabled={isFull}>
                      {fam.familyName} ({fam.familyId} · {fam.memberProfileIds.length}/{FAMILY_LIMITS.maxMembers}
                      {isFull ? ' Full' : ''})
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="familyRelationSelect" className="block text-xs font-medium text-slate-700">
                Relation in Family
              </label>
              <select
                id="familyRelationSelect"
                disabled={!values.familyId}
                value={values.familyId ? values.familyRelation || 'Member' : ''}
                onChange={(e) => updateField('familyRelation', e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm text-slate-900 disabled:opacity-50 disabled:bg-slate-100 focus:outline-none focus:border-cyan-600"
              >
                {!values.familyId && <option value="">Select a household first</option>}
                {FAMILY_RELATIONS.map((rel) => (
                  <option key={rel} value={rel}>
                    {rel}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Profile Picture Section */}
      <div className="space-y-3 border-t border-slate-200 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="block text-sm font-medium text-slate-800">
            Profile Picture <span className="text-cyan-600">*</span>
          </label>
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200">
            <button
              type="button"
              onClick={() => setAvatarMode('upload')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                avatarMode === 'upload'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Upload Photo
            </button>
            <button
              type="button"
              onClick={() => setAvatarMode('url')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                avatarMode === 'url'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Image URL
            </button>
            <button
              type="button"
              onClick={() => setAvatarMode('preset')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                avatarMode === 'preset'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Studio Presets
            </button>
          </div>
        </div>

        {avatarMode === 'upload' && (
          <div className="space-y-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={optimizing}
              className="w-full min-h-[76px] px-4 py-4 rounded-2xl border border-dashed border-slate-300 bg-slate-50 hover:border-cyan-600 hover:bg-cyan-50/30 transition-colors flex items-center justify-center gap-3 text-sm text-slate-700 cursor-pointer"
            >
              {optimizing ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin text-cyan-600 shrink-0" />
                  <span>Optimizing photo for mobile...</span>
                </>
              ) : (
                <>
                  <Upload className="w-5 h-5 text-cyan-600 shrink-0" />
                  <span>Choose a photo (auto-compressed to 320×320 WebP)</span>
                </>
              )}
            </button>
          </div>
        )}

        {avatarMode === 'url' && (
          <div className="relative">
            <Link2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="url"
              value={values.avatarUrl.startsWith('data:') ? '' : values.avatarUrl}
              onChange={(e) => {
                setUploadMeta(null);
                updateField('avatarUrl', e.target.value);
              }}
              placeholder="https://example.com/portrait.jpg"
              className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-cyan-600 focus:bg-white transition-colors"
            />
          </div>
        )}

        {avatarMode === 'preset' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {STUDIO_PRESET_AVATARS.map((preset) => (
              <button
                key={preset.url}
                type="button"
                onClick={() => handleApplyPreset(preset)}
                className={`min-h-[56px] p-2.5 rounded-2xl border text-left flex items-center gap-3 transition-colors cursor-pointer ${
                  values.avatarUrl === preset.url
                    ? 'bg-cyan-50 border-cyan-600'
                    : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                }`}
              >
                <img
                  src={preset.url}
                  alt={preset.label}
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-xl object-cover shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-900 truncate">
                    {preset.label}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {preset.sampleName}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}

        {uploadMeta && !uploadError && (
          <p className="text-xs text-cyan-700 flex items-center gap-1.5">
            <ImagePlus className="w-3.5 h-3.5 shrink-0" />
            <span>{uploadMeta}</span>
          </p>
        )}
        {(uploadError || errors.avatarUrl) && (
          <p className="text-xs text-rose-600">{uploadError || errors.avatarUrl}</p>
        )}
      </div>

      {/* Optional Contact & Social Links */}
      <div className="border-t border-slate-200 pt-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-medium text-slate-800">
            Social &amp; Contact Buttons
          </h3>
          <span className="text-xs text-slate-500">
            Included in Public Page &amp; .vcf Contact
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1">
            <label htmlFor="email" className="block text-xs text-slate-600">
              Email
            </label>
            <input
              id="email"
              type="email"
              maxLength={PROFILE_LIMITS.emailMax}
              value={values.email}
              onChange={(e) => updateField('email', e.target.value)}
              placeholder="name@domain.com"
              className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-cyan-600 focus:bg-white transition-colors"
            />
            {errors.email && (
              <p className="text-xs text-rose-600">{errors.email}</p>
            )}
          </div>

          <div className="space-y-1">
            <label htmlFor="website" className="block text-xs text-slate-600">
              Portfolio / Website
            </label>
            <input
              id="website"
              type="text"
              maxLength={PROFILE_LIMITS.websiteMax}
              value={values.website}
              onChange={(e) => updateField('website', e.target.value)}
              placeholder="https://yoursite.dev"
              className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-cyan-600 focus:bg-white transition-colors"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="linkedin" className="block text-xs text-slate-600">
              LinkedIn
            </label>
            <input
              id="linkedin"
              type="text"
              maxLength={PROFILE_LIMITS.linkedinMax}
              value={values.linkedin}
              onChange={(e) => updateField('linkedin', e.target.value)}
              placeholder="linkedin.com/in/username"
              className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-cyan-600 focus:bg-white transition-colors"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="github" className="block text-xs text-slate-600">
              GitHub
            </label>
            <input
              id="github"
              type="text"
              maxLength={PROFILE_LIMITS.githubMax}
              value={values.github}
              onChange={(e) => updateField('github', e.target.value)}
              placeholder="@username or URL"
              className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-cyan-600 focus:bg-white transition-colors"
            />
          </div>

          <div className="space-y-1 sm:col-span-2">
            <label htmlFor="twitter" className="block text-xs text-slate-600">
              X / Twitter
            </label>
            <input
              id="twitter"
              type="text"
              maxLength={PROFILE_LIMITS.twitterMax}
              value={values.twitter}
              onChange={(e) => updateField('twitter', e.target.value)}
              placeholder="@handle or https://x.com/handle"
              className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-cyan-600 focus:bg-white transition-colors"
            />
          </div>
        </div>
      </div>

      {submitError && (
        <div
          role="alert"
          className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700"
        >
          {submitError}
        </div>
      )}

      {/* Primary Form Submit */}
      <div className="pt-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <p className="text-xs text-slate-500">
          {isSignedIn
            ? 'Saves directly to Cloud Firestore with instant QR & NFC routing.'
            : 'Sign in with Email & Password or Google to save and manage your card.'}
        </p>

        <button
          type="submit"
          disabled={submitting || optimizing || disabledSubmit}
          className="min-h-[46px] px-6 py-3 rounded-xl bg-cyan-600 text-white font-semibold text-sm hover:bg-cyan-700 disabled:opacity-60 disabled:cursor-not-allowed transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Saving to Firestore...</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              <span>
                {submitButtonText
                  ? submitButtonText
                  : editingProfileId
                    ? 'Update Nex Card'
                    : 'Save & Generate Nex Card'}
              </span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
