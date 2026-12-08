import { useEffect, useState } from 'react';
import { RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';

interface ImageLightboxModalProps {
  src: string | null;
  alt?: string;
  onClose: () => void;
}

const ZOOM_STEPS = [1, 1.5, 2, 2.5, 3];

export function ImageLightboxModal({
  src,
  alt = 'Gambar pendukung soal',
  onClose,
}: ImageLightboxModalProps) {
  const [zoomIdx, setZoomIdx] = useState(0);

  useEffect(() => {
    setZoomIdx(0);
  }, [src]);

  useEffect(() => {
    if (!src) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === '+' || e.key === '=') {
        setZoomIdx((prev) => Math.min(ZOOM_STEPS.length - 1, prev + 1));
      } else if (e.key === '-') {
        setZoomIdx((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [src, onClose]);

  if (!src) return null;

  const zoom = ZOOM_STEPS[zoomIdx];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pratinjau Perbesaran Gambar Soal"
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/90 backdrop-blur-xs"
    >
      {/* Top Controls Bar */}
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-800 bg-slate-900/90 text-slate-100 shrink-0">
        <p className="text-xs sm:text-sm font-medium truncate">{alt}</p>
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => setZoomIdx((prev) => Math.max(0, prev - 1))}
            disabled={zoomIdx === 0}
            aria-label="Perkecil gambar"
            className="p-2 rounded-lg border border-slate-700 hover:bg-slate-800 disabled:opacity-40 transition-colors"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="min-w-[48px] text-center text-xs font-mono font-semibold tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoomIdx((prev) => Math.min(ZOOM_STEPS.length - 1, prev + 1))}
            disabled={zoomIdx === ZOOM_STEPS.length - 1}
            aria-label="Perbesar gambar"
            className="p-2 rounded-lg border border-slate-700 hover:bg-slate-800 disabled:opacity-40 transition-colors"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoomIdx(0)}
            disabled={zoomIdx === 0}
            aria-label="Reset ukuran gambar"
            className="p-2 rounded-lg border border-slate-700 hover:bg-slate-800 disabled:opacity-40 transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup tampilan gambar"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition-colors ml-1"
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">Tutup</span>
          </button>
        </div>
      </div>

      {/* Scrollable Image Stage */}
      <div
        className="flex-1 overflow-auto flex items-center justify-center p-4 sm:p-8"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            onClose();
          }
        }}
      >
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          onClick={() =>
            setZoomIdx((prev) => (prev < ZOOM_STEPS.length - 1 ? prev + 1 : 0))
          }
          style={{
            width: zoom === 1 ? 'auto' : `${zoom * 100}%`,
            maxWidth: zoom === 1 ? '92vw' : 'none',
            maxHeight: zoom === 1 ? '82vh' : 'none',
          }}
          className={`rounded-lg shadow-2xl object-contain transition-all select-none ${
            zoom < ZOOM_STEPS[ZOOM_STEPS.length - 1] ? 'cursor-zoom-in' : 'cursor-zoom-out'
          }`}
        />
      </div>
    </div>
  );
}
