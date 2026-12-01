import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Check, Copy, Loader2, Radio, Share2, X } from 'lucide-react';
import { isWebNfcSupported, writeProfileUrlToNfc } from '../lib/nfc';

interface NfcShareModalProps {
  open: boolean;
  url: string;
  title: string;
  subtitle?: string;
  onClose: () => void;
}

export function NfcShareModal({
  open,
  url,
  title,
  subtitle,
  onClose,
}: NfcShareModalProps) {
  const [nfcSupported] = useState(() => isWebNfcSupported());
  const [nfcStatus, setNfcStatus] = useState<
    'idle' | 'writing' | 'written' | 'unsupported' | 'error'
  >(nfcSupported ? 'idle' : 'unsupported');
  const [nfcMessage, setNfcMessage] = useState<string>(
    nfcSupported
      ? 'Tap "Start NFC Broadcast" and hold an NFC tag or compatible Android phone near the back of your device.'
      : 'Web NFC works on Chrome for Android over HTTPS. Use instant Web Share or scan the QR code below.'
  );
  const [copied, setCopied] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      abortRef.current = null;
      return;
    }

    // Automatically begin NFC broadcast/write when Web NFC is supported
    if (nfcSupported) {
      const controller = new AbortController();
      abortRef.current = controller;
      setNfcStatus('writing');
      setNfcMessage('Hold an NFC tag or phone near the back of your device...');

      writeProfileUrlToNfc(url, controller.signal).then((outcome) => {
        if (controller.signal.aborted) return;
        if (outcome.status === 'written') {
          setNfcStatus('written');
          setNfcMessage('NFC profile link written and ready for tap sharing.');
        } else if (outcome.status === 'unsupported') {
          setNfcStatus('unsupported');
          setNfcMessage(outcome.reason);
        } else if (outcome.status === 'error') {
          setNfcStatus('error');
          setNfcMessage(outcome.reason);
        } else {
          setNfcStatus('idle');
          setNfcMessage('NFC broadcast cancelled. Tap Retry or scan the QR code below.');
        }
      });

      return () => {
        controller.abort();
      };
    }
  }, [open, nfcSupported, url]);

  if (!open) return null;

  const handleRetryNfc = async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setNfcStatus('writing');
    setNfcMessage('Hold an NFC tag or phone near the back of your device...');
    const outcome = await writeProfileUrlToNfc(url, controller.signal);
    if (controller.signal.aborted) return;
    if (outcome.status === 'written') {
      setNfcStatus('written');
      setNfcMessage('NFC profile link written and ready for tap sharing.');
    } else if (outcome.status === 'unsupported') {
      setNfcStatus('unsupported');
      setNfcMessage(outcome.reason);
    } else if (outcome.status === 'error') {
      setNfcStatus('error');
      setNfcMessage(outcome.reason);
    } else {
      setNfcStatus('idle');
      setNfcMessage('NFC broadcast cancelled.');
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = url;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title,
          text: subtitle || title,
          url,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    await handleCopy();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="NFC Tap-to-Share"
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="w-full max-w-md rounded-3xl bg-white border border-slate-200 shadow-xl p-6 space-y-5">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="space-y-1">
            <h3 className="font-display text-lg font-bold text-slate-900">
              NFC &amp; Tap-to-Share
            </h3>
            <p className="text-xs text-slate-600">{title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close NFC share modal"
            className="min-h-[36px] min-w-[36px] rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-600 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* NFC Live Status Banner */}
        <div
          className={`rounded-2xl border p-4 flex items-start gap-3 ${
            nfcStatus === 'written'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : nfcStatus === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-900'
                : 'bg-cyan-50/70 border-cyan-200 text-slate-800'
          }`}
        >
          <div className="mt-0.5 shrink-0">
            {nfcStatus === 'writing' ? (
              <Loader2 className="w-5 h-5 animate-spin text-cyan-600" />
            ) : nfcStatus === 'written' ? (
              <Check className="w-5 h-5 text-emerald-600" />
            ) : (
              <Radio className="w-5 h-5 text-cyan-700" />
            )}
          </div>
          <div className="space-y-2 text-xs leading-relaxed">
            <p className="font-medium">{nfcMessage}</p>
            {nfcSupported && nfcStatus !== 'writing' && (
              <button
                type="button"
                onClick={handleRetryNfc}
                className="inline-flex items-center gap-1.5 font-semibold text-cyan-700 hover:text-cyan-800 underline underline-offset-4 cursor-pointer"
              >
                <Radio className="w-3.5 h-3.5" />
                <span>{nfcStatus === 'written' ? 'Write another NFC tag' : 'Start NFC Broadcast'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Fallback QR Code & URL */}
        <div className="rounded-2xl bg-slate-50 border border-slate-200 p-5 flex flex-col items-center gap-4 text-center">
          <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-xs">
            <QRCodeSVG
              value={url}
              size={156}
              level="M"
              bgColor="#FFFFFF"
              fgColor="#0F172A"
            />
          </div>
          <p className="font-mono-code text-xs text-slate-600 break-all">{url}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleNativeShare}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
          >
            <Share2 className="w-4 h-4 shrink-0" />
            <span>Share Sheet</span>
          </button>

          <button
            type="button"
            onClick={handleCopy}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-sm font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-cyan-600 shrink-0" />
                <span>Copy URL</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
