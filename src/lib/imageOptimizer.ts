import type { ProfileRecord } from '../types/profile';
import { getPublicProfileUrl, normalizeExternalUrl } from './validation';

export interface OptimizedImageResult {
  dataUrl: string;
  width: number;
  height: number;
  byteSize: number;
  format: string;
}

/**
 * Center-crops and downscales an uploaded avatar to 320x320 WebP/JPEG
 * for sub-50KB instant mobile loading and Firestore document compatibility.
 */
export async function optimizeProfileImage(file: File): Promise<OptimizedImageResult> {
  const MAX_DIM = 320;

  const imageBitmap = await createImageFromFile(file);
  const canvas = document.createElement('canvas');
  canvas.width = MAX_DIM;
  canvas.height = MAX_DIM;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is not available in this browser.');
  }

  const srcSize = Math.min(imageBitmap.width, imageBitmap.height);
  const sx = Math.floor((imageBitmap.width - srcSize) / 2);
  const sy = Math.floor((imageBitmap.height - srcSize) / 2);

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(imageBitmap, sx, sy, srcSize, srcSize, 0, 0, MAX_DIM, MAX_DIM);

  let dataUrl = canvas.toDataURL('image/webp', 0.82);
  let format = 'WebP';

  if (!dataUrl.startsWith('data:image/webp')) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    format = 'JPEG';
  }

  if (dataUrl.length > 110000) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.68);
    format = 'JPEG';
  }

  const byteSize = Math.round((dataUrl.length * 3) / 4);
  return {
    dataUrl,
    width: MAX_DIM,
    height: MAX_DIM,
    byteSize,
    format,
  };
}

function createImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Could not decode the selected image file.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to read the selected image file.'));
    reader.readAsDataURL(file);
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${Math.round(bytes / 1024)} KB`;
}

function escapeVCardText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

export function downloadVCard(profile: ProfileRecord): void {
  const parts = profile.fullName.trim().split(/\s+/);
  const firstName = parts[0] ?? '';
  const lastName = parts.slice(1).join(' ');

  const websiteUrl = normalizeExternalUrl(profile.website || '', 'website');
  const linkedinUrl = normalizeExternalUrl(profile.linkedin || '', 'linkedin');
  const githubUrl = normalizeExternalUrl(profile.github || '', 'github');
  const twitterUrl = normalizeExternalUrl(profile.twitter || '', 'twitter');
  const publicUrl = getPublicProfileUrl(profile.profileId);

  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N:${escapeVCardText(lastName)};${escapeVCardText(firstName)};;;`,
    `FN:${escapeVCardText(profile.fullName)}`,
    `TITLE:${escapeVCardText(profile.role)}`,
    `TEL;TYPE=CELL,VOICE:${profile.phone.trim()}`,
    profile.email ? `EMAIL;TYPE=INTERNET:${profile.email.trim()}` : '',
    websiteUrl ? `URL:${websiteUrl}` : `URL:${publicUrl}`,
    linkedinUrl ? `X-SOCIALPROFILE;type=linkedin:${linkedinUrl}` : '',
    linkedinUrl ? `URL;type=LinkedIn:${linkedinUrl}` : '',
    githubUrl ? `X-SOCIALPROFILE;type=github:${githubUrl}` : '',
    githubUrl ? `URL;type=GitHub:${githubUrl}` : '',
    twitterUrl ? `X-SOCIALPROFILE;type=twitter:${twitterUrl}` : '',
    twitterUrl ? `URL;type=Twitter:${twitterUrl}` : '',
    `NOTE:${escapeVCardText(`${profile.bio} | Nex Card: ${publicUrl}`)}`,
    'END:VCARD',
  ].filter(Boolean);

  const blob = new Blob([lines.join('\r\n')], { type: 'text/vcard;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${profile.fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'contact'}-${profile.profileId}.vcf`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
