import { useEffect, useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import { QRCodeSVG } from 'qrcode.react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Lock,
  Phone,
  Radio,
  Share2,
} from 'lucide-react';
import type { CardTheme, ProfileFormValues } from '../types/profile';
import {
  CARD_CATEGORY_META,
  getPublicProfileUrl,
  isValidHexColor,
} from '../lib/validation';
import { AvatarImage } from './AvatarImage';
import { NfcShareModal } from './NfcShareModal';

interface DigitalIdCardProps {
  profile: Omit<ProfileFormValues, 'pinCode'> & { pinCode?: string };
  profileId?: string | null;
  onOpenPublic?: (id: string) => void;
  compactActions?: boolean;
}

const THEME_STYLES: Record<
  Exclude<CardTheme, 'custom'>,
  {
    isLight: boolean;
    surface: string;
    exportBg: string;
    accentLine: string;
    accentText: string;
    subtleGlow: string;
  }
> = {
  obsidian: {
    isLight: false,
    surface: 'bg-[#0F172A] border-slate-700/70',
    exportBg: '#0F172A',
    accentLine: 'bg-cyan-400',
    accentText: 'text-cyan-300',
    subtleGlow: 'from-cyan-500/15 via-transparent to-slate-900/50',
  },
  cobalt: {
    isLight: false,
    surface: 'bg-[#0E1B33] border-sky-400/25',
    exportBg: '#0E1B33',
    accentLine: 'bg-sky-400',
    accentText: 'text-sky-300',
    subtleGlow: 'from-sky-500/20 via-transparent to-indigo-950/40',
  },
  emerald: {
    isLight: false,
    surface: 'bg-[#0D1E1B] border-emerald-400/25',
    exportBg: '#0D1E1B',
    accentLine: 'bg-emerald-400',
    accentText: 'text-emerald-300',
    subtleGlow: 'from-emerald-500/15 via-transparent to-slate-950/40',
  },
  frost: {
    isLight: true,
    surface: 'bg-white/90 border-slate-200',
    exportBg: '#FFFFFF',
    accentLine: 'bg-cyan-600',
    accentText: 'text-cyan-700',
    subtleGlow: 'from-cyan-500/10 via-transparent to-slate-100/70',
  },
};

export function DigitalIdCard({
  profile,
  profileId,
  onOpenPublic,
  compactActions = false,
}: DigitalIdCardProps) {
  const [copied, setCopied] = useState(false);
  const [showCopyToast, setShowCopyToast] = useState(false);
  const [nfcModalOpen, setNfcModalOpen] = useState(false);
  const [downloadingPng, setDownloadingPng] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const cardRef = useRef<HTMLElement>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const effectiveId = profileId || 'UID-8492';
  const isSaved = Boolean(profileId);
  const shareUrl = getPublicProfileUrl(effectiveId);

  const isCustomTheme = profile.cardTheme === 'custom';
  const customStart = isValidHexColor(profile.customAccentHex)
    ? profile.customAccentHex
    : '#22C55E';
  const customEnd = isValidHexColor(profile.customGradientToHex)
    ? profile.customGradientToHex
    : '#0D9488';

  const baseTheme =
    !isCustomTheme && profile.cardTheme in THEME_STYLES
      ? THEME_STYLES[profile.cardTheme as Exclude<CardTheme, 'custom'>]
      : THEME_STYLES.obsidian;

  const isLightCard = !isCustomTheme && baseTheme.isLight;
  const categoryLabel =
    CARD_CATEGORY_META[profile.cardCategory ?? 'developer']?.label ?? 'Developer';

  const displayName = profile.fullName.trim() || 'Aarav Mehta';
  const displayRole = profile.role.trim() || 'Product Designer & Developer';
  const displayBio =
    profile.bio.trim() ||
    'Building fast mobile interfaces, design systems, and cloud-connected web products.';
  const displayPhone = profile.phone.trim() || '+91 98765 43210';

  const triggerCopiedFeedback = () => {
    setCopied(true);
    setShowCopyToast(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      setShowCopyToast(false);
    }, 2500);
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      triggerCopiedFeedback();
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = shareUrl;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      triggerCopiedFeedback();
    }
  };

  const handleShare = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `${displayName} — Nex Card`,
          text: `${displayName} · ${displayRole}`,
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to clipboard copy
      }
    }
    await handleCopyLink();
  };

  const handleDownloadCardPng = async () => {
    if (!cardRef.current || downloadingPng) return;
    setDownloadingPng(true);
    setDownloadError(null);

    const exportOptions = {
      pixelRatio: 2,
      cacheBust: true,
      skipFonts: true,
      backgroundColor: isCustomTheme ? '#0B1220' : baseTheme.exportBg,
      style: {
        margin: '0',
      },
    };

    try {
      const dataUrl = await toPng(cardRef.current, exportOptions);

      const safeSlug = displayName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const link = document.createElement('a');
      link.download = `${safeSlug || 'nex-card'}-${effectiveId}.png`;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch {
      setDownloadError(
        'Could not capture external image due to host CORS restrictions. Try uploading your photo or using a studio preset.'
      );
    } finally {
      setDownloadingPng(false);
    }
  };

  const customCardSurfaceStyle = isCustomTheme
    ? {
        backgroundColor: '#0B1220',
        backgroundImage: `linear-gradient(135deg, ${customStart}38 0%, rgba(11, 18, 32, 0.94) 48%, ${customEnd}40 100%)`,
        borderColor: `${customStart}70`,
      }
    : undefined;

  return (
    <div className="space-y-4">
      {/* Glassmorphic Tech Badge captured by html-to-image */}
      <article
        ref={cardRef}
        aria-label="Digital ID Card Preview"
        style={customCardSurfaceStyle}
        className={`relative overflow-hidden rounded-3xl border backdrop-blur-xl shadow-xl shadow-slate-900/15 transition-colors duration-200 ${
          isCustomTheme ? '' : baseTheme.surface
        }`}
      >
        {!isCustomTheme && (
          <div
            className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${baseTheme.subtleGlow}`}
            aria-hidden="true"
          />
        )}
        <div
          className="pointer-events-none absolute inset-0 card-glass-sheen"
          aria-hidden="true"
        />

        {/* Lanyard slot notch */}
        <div className="relative pt-4 pb-2 flex justify-center">
          <div
            className={`w-16 h-2 rounded-full border shadow-inner ${
              isLightCard
                ? 'bg-slate-200 border-slate-300'
                : 'bg-slate-950 border-white/15'
            }`}
          />
        </div>

        <div className="relative px-6 pb-6 pt-2 space-y-6">
          {/* Card top strip: Issuer mark + unboxed category/event + tabular UID */}
          <div
            className={`flex items-center justify-between gap-4 border-b pb-4 ${
              isLightCard ? 'border-slate-200' : 'border-white/[0.1]'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                style={
                  isCustomTheme
                    ? {
                        backgroundImage: `linear-gradient(180deg, ${customStart}, ${customEnd})`,
                      }
                    : undefined
                }
                className={`w-1.5 h-5 rounded-full shrink-0 ${
                  isCustomTheme ? '' : baseTheme.accentLine
                }`}
                aria-hidden="true"
              />
              <div className="flex items-center gap-2 min-w-0 text-sm">
                <span
                  className={`font-display font-semibold tracking-wide whitespace-nowrap ${
                    isLightCard ? 'text-slate-900' : 'text-slate-100'
                  }`}
                >
                  Nex Card
                </span>
                <span
                  aria-hidden="true"
                  className={isLightCard ? 'text-slate-400' : 'text-slate-500'}
                >
                  ·
                </span>
                <span
                  className={`text-xs truncate ${
                    isLightCard ? 'text-slate-600' : 'text-slate-300'
                  }`}
                >
                  {profile.eventName
                    ? profile.eventName
                    : profile.familyName
                      ? `${profile.familyName}${profile.familyRelation ? ` · ${profile.familyRelation}` : ''}`
                      : categoryLabel}
                </span>
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="inline-flex items-center gap-1.5 justify-end">
                {profile.isPinProtected && (
                  <Lock
                    aria-label="PIN protected card"
                    className={`w-3 h-3 shrink-0 ${
                      isLightCard ? 'text-amber-600' : 'text-amber-300'
                    }`}
                  />
                )}
                <span
                  className={`font-mono-code text-xs font-medium tracking-wider ${
                    isLightCard ? 'text-slate-800' : 'text-slate-200'
                  }`}
                >
                  {effectiveId}
                </span>
              </div>
              {!isSaved && (
                <span
                  className={`block text-[11px] ${
                    isLightCard ? 'text-slate-500' : 'text-slate-400'
                  }`}
                >
                  Preview ID
                </span>
              )}
            </div>
          </div>

          {/* Identity lockup */}
          <div className="flex items-start gap-4">
            <AvatarImage
              src={profile.avatarUrl}
              alt={`${displayName} profile portrait`}
              fullName={displayName}
              priority
              className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl shadow-md"
            />
            <div className="min-w-0 flex-1 space-y-1 pt-0.5">
              <h3
                className={`font-display text-xl sm:text-2xl font-bold leading-tight break-words ${
                  isLightCard ? 'text-slate-900' : 'text-white'
                }`}
              >
                {displayName}
              </h3>
              <p
                style={isCustomTheme ? { color: customStart } : undefined}
                className={`text-sm font-medium break-words ${
                  isCustomTheme ? '' : baseTheme.accentText
                }`}
              >
                {displayRole}
              </p>
              <div
                className={`pt-1.5 flex items-center gap-2 text-xs font-mono-code ${
                  isLightCard ? 'text-slate-600' : 'text-slate-300'
                }`}
              >
                <Phone
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isLightCard ? 'text-slate-500' : 'text-slate-400'
                  }`}
                />
                <span className="truncate">{displayPhone}</span>
              </div>
            </div>
          </div>

          {/* Bio excerpt */}
          <p
            className={`text-sm leading-relaxed line-clamp-3 ${
              isLightCard ? 'text-slate-600' : 'text-slate-300/90'
            }`}
          >
            {displayBio}
          </p>

          {/* Static QR Code verification bay */}
          <div
            style={
              isCustomTheme
                ? {
                    borderColor: `${customEnd}45`,
                  }
                : undefined
            }
            className={`rounded-2xl border p-4 flex items-center gap-4 ${
              isLightCard
                ? 'bg-slate-50 border-slate-200'
                : 'bg-slate-950/75 border-white/[0.1]'
            }`}
          >
            <div className="bg-white p-2 rounded-xl shrink-0 shadow-sm border border-slate-100">
              <QRCodeSVG
                value={shareUrl}
                size={84}
                level="M"
                bgColor="#FFFFFF"
                fgColor="#0F172A"
              />
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <p
                className={`text-xs font-medium ${
                  isLightCard ? 'text-slate-800' : 'text-slate-200'
                }`}
              >
                Static QR Profile Link
              </p>
              <p
                style={isCustomTheme ? { color: customStart } : undefined}
                className={`font-mono-code text-xs truncate ${
                  isCustomTheme
                    ? ''
                    : isLightCard
                      ? 'text-cyan-700'
                      : 'text-cyan-300/90'
                }`}
              >
                /?id={effectiveId}
              </p>
              <p
                className={`text-xs leading-snug ${
                  isLightCard ? 'text-slate-500' : 'text-slate-400'
                }`}
              >
                {isSaved
                  ? profile.familyId && profile.familyName
                    ? `Scan QR to view this profile & all linked ${profile.familyName} family cards.`
                    : 'Scan QR or tap via NFC to open this digital profile on mobile.'
                  : 'Save the form to mint your permanent Firestore ID and live link.'}
              </p>
            </div>
          </div>
        </div>
      </article>

      {downloadError && (
        <p role="alert" className="text-xs text-rose-600 px-1">
          {downloadError}
        </p>
      )}

      {/* Light-mode Action Controls Bar */}
      {compactActions ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={handleDownloadCardPng}
            disabled={downloadingPng}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 shadow-xs text-xs sm:text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
          >
            {downloadingPng ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-cyan-600 shrink-0" />
                <span>Exporting...</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4 text-cyan-600 shrink-0" />
                <span>Download PNG</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleCopyLink}
            disabled={!isSaved}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 shadow-xs text-xs sm:text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Link Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-cyan-600 shrink-0" />
                <span>Copy Public Link</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setNfcModalOpen(true)}
            disabled={!isSaved}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white shadow-xs text-xs sm:text-sm font-medium disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer relative overflow-hidden group"
          >
            <span className="absolute inset-0 bg-cyan-500/10 animate-pulse pointer-events-none" />
            <Radio className="w-4 h-4 text-cyan-400 shrink-0 animate-pulse" />
            <span>NFC Share / Tap</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleDownloadCardPng}
            disabled={downloadingPng}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-600 text-white font-semibold text-sm hover:bg-cyan-700 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
          >
            {downloadingPng ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>Exporting...</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4 shrink-0" />
                <span>Download PNG</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleCopyLink}
            disabled={!isSaved}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Link Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-cyan-600 shrink-0" />
                <span>Copy Public Link</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setNfcModalOpen(true)}
            disabled={!isSaved}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer relative overflow-hidden group"
          >
            <span className="absolute inset-0 bg-cyan-500/10 animate-pulse pointer-events-none" />
            <Radio className="w-4 h-4 text-cyan-400 shrink-0 animate-pulse" />
            <span>NFC Share / Tap</span>
          </button>

          <button
            type="button"
            onClick={handleShare}
            disabled={!isSaved}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
          >
            <Share2 className="w-4 h-4 text-cyan-600 shrink-0" />
            <span>Share Link</span>
          </button>

          {onOpenPublic && (
            <button
              type="button"
              onClick={() => isSaved && onOpenPublic(effectiveId)}
              disabled={!isSaved}
              className="sm:col-span-2 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
            >
              <ExternalLink className="w-4 h-4 text-slate-500 shrink-0" />
              <span>Open Public Profile Page</span>
            </button>
          )}
        </div>
      )}

      {isSaved && !compactActions && (
        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200">
          <span className="font-mono-code text-xs text-slate-600 truncate">
            {shareUrl}
          </span>
          <button
            type="button"
            onClick={handleCopyLink}
            aria-label="Copy profile link"
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
          </button>
        </div>
      )}

      {/* Temporary Success Toast Notification */}
      {showCopyToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 rounded-xl bg-slate-900 text-white px-4 py-3 text-sm font-medium shadow-lg border border-slate-800 max-w-[calc(100vw-2.5rem)]"
        >
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="truncate">Public link copied to clipboard</span>
        </div>
      )}

      <NfcShareModal
        open={nfcModalOpen}
        url={shareUrl}
        title={`${displayName} — Nex Card`}
        subtitle={`${displayName} · ${displayRole}`}
        onClose={() => setNfcModalOpen(false)}
      />
    </div>
  );
}
