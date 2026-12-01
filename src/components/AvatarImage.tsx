import { useEffect, useState } from 'react';
import { User } from 'lucide-react';

interface AvatarImageProps {
  src: string;
  alt: string;
  fullName: string;
  className?: string;
  priority?: boolean;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function AvatarImage({
  src,
  alt,
  fullName,
  className = 'w-20 h-20 rounded-2xl',
  priority = false,
}: AvatarImageProps) {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  const initials = getInitials(fullName);

  if (!src.trim() || hasError) {
    return (
      <div
        className={`${className} bg-gradient-to-br from-slate-200 via-slate-100 to-slate-200 border border-slate-300/70 flex items-center justify-center text-slate-700 font-display font-semibold select-none shrink-0`}
        aria-label={alt}
      >
        {initials ? (
          <span className="text-lg tracking-wider">{initials}</span>
        ) : (
          <User className="w-7 h-7 text-slate-500" />
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      fetchPriority={priority ? 'high' : 'auto'}
      onError={() => setHasError(true)}
      className={`${className} object-cover bg-slate-100 border border-slate-200/80 shrink-0`}
    />
  );
}
