import { useState } from 'react';
import { Stethoscope } from 'lucide-react';

interface SafeImageProps {
  src: string | null | undefined;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export function SafeImage({ src, alt, className = '', fallbackLabel }: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-slate-100 via-blue-50 to-emerald-50 text-slate-500 ${className}`}
        role="img"
        aria-label={alt}
      >
        <Stethoscope className="w-7 h-7 text-blue-700/60 mb-1.5" strokeWidth={1.75} />
        {fallbackLabel && (
          <span className="text-xs font-medium text-slate-600 px-3 text-center">{fallbackLabel}</span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
