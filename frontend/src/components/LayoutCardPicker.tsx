import { Check, Columns2, Store } from 'lucide-react';
import { LAYOUT_LABELS, type ScreenLayout } from '@/lib/screenLayout';

type PickerMode = 'shop' | 'split';
const MODES: PickerMode[] = ['shop', 'split'];

const MODE_ICON: Record<PickerMode, typeof Store> = {
  shop: Store,
  split: Columns2,
};

const MODE_HINT: Record<PickerMode, string> = {
  shop: '1 single full screen',
  split: '2 screens, stream plus shop',
};

function MiniPreview({ mode, active }: { mode: PickerMode; active: boolean }) {
  const frame = `relative h-24 w-14 shrink-0 overflow-hidden rounded-lg border transition-all ${
    active ? 'border-yellow-500/60' : 'border-zinc-800'
  } bg-black`;
  if (mode === 'split') {
    return (
      <span className={frame} aria-hidden="true">
        <span className="absolute inset-x-1 top-1 flex h-10 flex-col items-center justify-center gap-0.5 rounded bg-gradient-to-br from-red-950/70 via-zinc-900 to-black">
          <span className="text-[6px] font-black uppercase tracking-widest text-red-400">Stream</span>
        </span>
        <span className="absolute inset-x-1 bottom-1 top-[3.4rem] flex flex-col items-center justify-center gap-0.5 rounded bg-yellow-500/15">
          <span className="text-[6px] font-black uppercase tracking-widest text-yellow-400">Shop</span>
        </span>
      </span>
    );
  }
  return (
    <span className={frame} aria-hidden="true">
      <span className="absolute inset-1 flex flex-col items-center justify-center gap-1 rounded bg-gradient-to-br from-yellow-500/25 via-zinc-900 to-black">
        <span className="text-[7px] font-black uppercase tracking-widest text-yellow-400">Full</span>
        <span className="text-[6px] font-bold uppercase tracking-widest text-zinc-400">Shop</span>
      </span>
    </span>
  );
}

interface Props {
  value: ScreenLayout['mode'];
  onChange: (mode: PickerMode) => void;
}

export default function LayoutCardPicker({ value, onChange }: Props) {
  return (
    <div role="radiogroup" aria-label="Layout" className="grid gap-2.5 sm:grid-cols-2">
      {MODES.map(mode => {
        const active = mode === value;
        const Icon = MODE_ICON[mode];
        return (
          <button
            key={mode}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(mode)}
            className={`group flex cursor-pointer items-center gap-3 rounded-2xl border p-3 text-left transition-all ${
              active
                ? 'border-yellow-500/60 bg-yellow-500/10 shadow-lg shadow-yellow-500/10'
                : 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700 hover:bg-zinc-950'
            }`}
          >
            <MiniPreview mode={mode} active={active} />
            <span className="min-w-0 flex-1">
              <span className={`flex items-center gap-1.5 text-xs font-bold ${active ? 'text-yellow-400' : 'text-white'}`}>
                <Icon size={13} className={active ? 'text-yellow-400' : 'text-zinc-500'} />
                <span className="truncate">{LAYOUT_LABELS[mode]}</span>
              </span>
              <span className="mt-1 block truncate text-[11px] text-zinc-500">{MODE_HINT[mode]}</span>
            </span>
            <span
              className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border transition-all ${
                active ? 'border-yellow-500 bg-yellow-500 text-black' : 'border-zinc-700 text-transparent'
              }`}
            >
              <Check size={12} strokeWidth={3.5} />
            </span>
          </button>
        );
      })}
    </div>
  );
}
