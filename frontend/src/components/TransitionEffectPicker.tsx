import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Clock, RotateCw } from 'lucide-react';
import {
  getSlideTransitionStyle,
  SAMPLE_PREVIEW_SLIDES,
  TRANSITION_LIBRARY,
  type TransitionStyle,
} from '@/lib/transitions';

// Module-level blob URL cache so images stay instant across re-renders/tab switches
const previewImageBlobCache = new Map<string, string>();

const EFFECT_SPEED_PRESETS = [300, 500, 800, 1200, 1500, 2000, 3000];

interface Props {
  value: TransitionStyle;
  durationMs?: number;
  playlistImageUrls: string[];
  onChange: (style: TransitionStyle) => void;
  onDurationChange?: (durationMs: number) => void;
}

export default function TransitionEffectPicker({
  value,
  durationMs = 500,
  playlistImageUrls,
  onChange,
  onDurationChange,
}: Props) {
  const [hoveredStyle, setHoveredStyle] = useState<TransitionStyle | null>(null);
  const [cachedUrls, setCachedUrls] = useState<string[]>([]);
  const [slideIndex, setSlideIndex] = useState(0);
  const [prevIndex, setPrevIndex] = useState<number | null>(null);
  const [transitioning, setTransitioning] = useState(false);

  const activeEffect = hoveredStyle ?? value;
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  // Preload & cache up to 2 playlist images in memory for instant offline/slow-net preview
  useEffect(() => {
    let cancelled = false;
    const targets = playlistImageUrls.filter(Boolean).slice(0, 2);
    if (targets.length === 0) {
      setCachedUrls([]);
      return;
    }

    const resolveCached = async () => {
      const resolved: string[] = [];
      for (const url of targets) {
        const existing = previewImageBlobCache.get(url);
        if (existing) {
          resolved.push(existing);
          continue;
        }
        try {
          const response = await fetch(url, { credentials: 'same-origin' });
          if (response.ok) {
            const blob = await response.blob();
            const objectUrl = URL.createObjectURL(blob);
            previewImageBlobCache.set(url, objectUrl);
            resolved.push(objectUrl);
          }
        } catch {
          // Ignore network error and fall back to bundled instant slides
        }
      }
      if (!cancelled) setCachedUrls(resolved);
    };

    void resolveCached();
    return () => {
      cancelled = true;
    };
  }, [playlistImageUrls]);

  const slides: [string, string] = useMemo(() => {
    if (cachedUrls.length >= 2) return [cachedUrls[0], cachedUrls[1]];
    if (cachedUrls.length === 1) return [cachedUrls[0], SAMPLE_PREVIEW_SLIDES[1]];
    return SAMPLE_PREVIEW_SLIDES;
  }, [cachedUrls]);

  const triggerPreview = useCallback(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    if (rafRef.current) window.cancelAnimationFrame(rafRef.current);

    setTransitioning(false);
    setPrevIndex(slideIndex);
    setSlideIndex(current => (current === 0 ? 1 : 0));

    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = window.requestAnimationFrame(() => {
        setTransitioning(true);
        timerRef.current = window.setTimeout(() => {
          setPrevIndex(null);
          setTransitioning(false);
        }, durationMs + 70);
      });
    });
  }, [slideIndex, durationMs]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // Trigger preview whenever hovered or selected effect changes
  const lastPreviewedRef = useRef<string>(activeEffect);
  useEffect(() => {
    if (lastPreviewedRef.current !== activeEffect) {
      lastPreviewedRef.current = activeEffect;
      triggerPreview();
    }
  }, [activeEffect, triggerPreview]);

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_120px] items-start">
      {/* Scrollable Transition List */}
      <div
        role="listbox"
        aria-label="Slide animation effects"
        onMouseLeave={() => setHoveredStyle(null)}
        className="max-h-56 overflow-y-auto rounded-xl border border-zinc-900 bg-zinc-950/60 p-1 space-y-0.5"
      >
        {TRANSITION_LIBRARY.map(effect => {
          const isSelected = effect.id === value;
          const isHovered = effect.id === hoveredStyle;
          return (
            <button
              key={effect.id}
              type="button"
              role="option"
              aria-selected={isSelected}
              onMouseEnter={() => setHoveredStyle(effect.id)}
              onFocus={() => setHoveredStyle(effect.id)}
              onClick={() => {
                onChange(effect.id);
                triggerPreview();
              }}
              className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-yellow-500/15 text-yellow-400 font-semibold'
                  : isHovered
                    ? 'bg-zinc-900 text-white'
                    : 'text-zinc-300 hover:bg-zinc-900/70'
              }`}
            >
              <span className="truncate">{effect.label}</span>
              <span className="flex shrink-0 items-center gap-1.5">
                <span className="text-[9px] uppercase tracking-wider text-zinc-500">{effect.group}</span>
                {isSelected && <Check size={12} className="text-yellow-400" />}
              </span>
            </button>
          );
        })}
      </div>

      {/* Instant Cached 9:16 Live Effect Preview */}
      <div className="flex flex-col items-center gap-1.5">
        <div
          className="relative w-[108px] overflow-hidden rounded-xl border border-zinc-800 bg-black shadow-inner"
          style={{ aspectRatio: '9 / 16' }}
        >
          {slides.map((src, idx) => {
            const role = idx === slideIndex ? 'active' : idx === prevIndex ? 'prev' : 'idle';
            return (
              <img
                key={idx}
                src={src}
                alt={`Transition preview slide ${idx + 1}`}
                className="h-full w-full object-cover select-none"
                style={getSlideTransitionStyle(activeEffect, role, transitioning, durationMs)}
              />
            );
          })}
          <span className="pointer-events-none absolute bottom-1.5 inset-x-1.5 z-30 truncate rounded bg-black/75 px-1.5 py-0.5 text-center text-[9px] font-semibold text-zinc-200 backdrop-blur-sm">
            {TRANSITION_LIBRARY.find(t => t.id === activeEffect)?.label.replace(' (Default)', '')}
          </span>
        </div>

        <button
          type="button"
          onClick={triggerPreview}
          className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1 text-[10px] font-medium text-zinc-400 hover:text-white hover:bg-zinc-900 cursor-pointer transition-colors"
        >
          <RotateCw size={10} /> Replay
        </button>
      </div>
      </div>

      {onDurationChange && (
        <div className="space-y-2 rounded-xl border border-zinc-900 bg-zinc-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-zinc-300">
              <Clock size={12} className="text-yellow-400" />
              Effect Duration
            </span>
            <span className="font-mono font-semibold text-yellow-400">
              {(durationMs / 1000).toFixed(1)}s
            </span>
          </div>

          <div className="flex flex-wrap gap-1">
            {EFFECT_SPEED_PRESETS.map(ms => (
              <button
                key={ms}
                type="button"
                onClick={() => {
                  onDurationChange(ms);
                  triggerPreview();
                }}
                className={`rounded-lg border px-2 py-1 text-[10px] font-mono font-semibold cursor-pointer transition-colors ${
                  durationMs === ms
                    ? 'border-yellow-500 bg-yellow-400 text-black'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-white'
                }`}
              >
                {(ms / 1000).toFixed(1)}s
              </button>
            ))}
          </div>

          <input
            type="range"
            min={200}
            max={3000}
            step={100}
            value={durationMs}
            aria-label="Effect duration in milliseconds"
            onChange={e => onDurationChange(Number(e.target.value))}
            onMouseUp={triggerPreview}
            onTouchEnd={triggerPreview}
            className="w-full accent-yellow-400 cursor-pointer"
          />
        </div>
      )}
    </div>
  );
}
