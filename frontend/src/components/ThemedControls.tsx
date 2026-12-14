import { useEffect, useId, useRef, useState } from 'react';
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Clock3, Minus, Plus, Upload } from 'lucide-react';

const controlShell = 'w-full rounded-xl border border-zinc-900 bg-zinc-950/80 px-3.5 py-2.5 text-left text-xs font-medium text-zinc-300 outline-none transition-all hover:border-zinc-800 focus-visible:border-yellow-500/50';
const popupShell = 'absolute z-50 mt-2 w-full min-w-56 rounded-2xl border border-zinc-800 bg-zinc-950 p-3 shadow-2xl shadow-black/60';

function useDismiss(onDismiss: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onPointer = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) onDismiss();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onDismiss();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [onDismiss]);
  return ref;
}

export interface SelectOption {
  value: string;
  label: string;
  group?: string;
}

interface ThemedSelectProps {
  id?: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  label: string;
}

export function ThemedSelect({ id, value, options, onChange, label }: ThemedSelectProps) {
  const [open, setOpen] = useState(false);
  const fallbackId = useId();
  const controlId = id ?? fallbackId;
  const ref = useDismiss(() => setOpen(false));
  const selected = options.find(option => option.value === value);
  const groups: { name: string | null; items: SelectOption[] }[] = [];
  for (const option of options) {
    const last = groups[groups.length - 1];
    if (last && last.name === (option.group ?? null)) last.items.push(option);
    else groups.push({ name: option.group ?? null, items: [option] });
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        id={controlId}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        onClick={() => setOpen(current => !current)}
        className={`${controlShell} flex cursor-pointer items-center justify-between gap-2`}
      >
        <span className="truncate">{selected?.label ?? 'Select'}</span>
        <ChevronDown size={14} className={`shrink-0 text-zinc-500 transition-transform ${open ? 'rotate-180 text-yellow-500' : ''}`} />
      </button>
      {open && (
        <div role="listbox" aria-label={label} className={`${popupShell} max-h-64 overflow-y-auto`}>
          {groups.map(group => (
            <div key={group.name ?? 'root'}>
              {group.name && <p className="px-2 pb-1 pt-2 text-[10px] font-bold uppercase tracking-wider text-zinc-500">{group.name}</p>}
              {group.items.map(option => {
                const active = option.value === value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => {
                      onChange(option.value);
                      setOpen(false);
                    }}
                    className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition-all ${
                      active ? 'bg-yellow-500/10 font-bold text-yellow-400' : 'text-zinc-300 hover:bg-zinc-900 hover:text-white'
                    }`}
                  >
                    <span className="truncate">{option.label}</span>
                    {active && <Check size={13} className="shrink-0" />}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function pad(unit: number) {
  return String(unit).padStart(2, '0');
}

function parseDateValue(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  return { year: Number(match[1]), month: Number(match[2]) - 1, day: Number(match[3]) };
}

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

interface ThemedCalendarProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder?: string;
}

export function ThemedCalendar({ id, value, onChange, label, placeholder = 'Pick a date' }: ThemedCalendarProps) {
  const [open, setOpen] = useState(false);
  const fallbackId = useId();
  const today = new Date();
  const parsed = parseDateValue(value);
  const [cursor, setCursor] = useState({ year: parsed?.year ?? today.getFullYear(), month: parsed?.month ?? today.getMonth() });
  const ref = useDismiss(() => setOpen(false));

  useEffect(() => {
    if (open && parsed) setCursor({ year: parsed.year, month: parsed.month });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const first = new Date(cursor.year, cursor.month, 1);
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(cursor.year, cursor.month + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, index) => index + 1)];
  while (cells.length % 7 !== 0) cells.push(null);
  const monthName = first.toLocaleString('en-US', { month: 'long', year: 'numeric' });

  const shift = (delta: number) => {
    setCursor(current => {
      const next = new Date(current.year, current.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        id={id ?? fallbackId}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={label}
        onClick={() => setOpen(current => !current)}
        className={`${controlShell} flex cursor-pointer items-center justify-between gap-2`}
      >
        <span className={value ? '' : 'text-zinc-600'}>{value || placeholder}</span>
        <CalendarDays size={14} className={`shrink-0 ${open ? 'text-yellow-500' : 'text-zinc-500'}`} />
      </button>
      {open && (
        <div role="dialog" aria-label={label} className={popupShell}>
          <div className="mb-2 flex items-center justify-between">
            <button type="button" aria-label="Previous month" onClick={() => shift(-1)} className="rounded-lg p-1.5 text-zinc-400 transition-all hover:bg-zinc-900 hover:text-yellow-400">
              <ChevronLeft size={15} />
            </button>
            <p className="text-xs font-bold text-white">{monthName}</p>
            <button type="button" aria-label="Next month" onClick={() => shift(1)} className="rounded-lg p-1.5 text-zinc-400 transition-all hover:bg-zinc-900 hover:text-yellow-400">
              <ChevronRight size={15} />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold uppercase text-zinc-600">
            {WEEKDAYS.map(day => <span key={day} className="py-1">{day}</span>)}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {cells.map((day, index) => {
              if (!day) return <span key={`blank-${index}`} />;
              const stamp = `${cursor.year}-${pad(cursor.month + 1)}-${pad(day)}`;
              const active = stamp === value;
              const isToday = stamp === `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
              return (
                <button
                  key={stamp}
                  type="button"
                  onClick={() => {
                    onChange(stamp);
                    setOpen(false);
                  }}
                  className={`aspect-square rounded-lg text-xs transition-all ${
                    active
                      ? 'bg-yellow-500 font-bold text-black'
                      : isToday
                        ? 'border border-yellow-500/40 text-yellow-400 hover:bg-yellow-500/10'
                        : 'text-zinc-300 hover:bg-zinc-900 hover:text-white'
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>
          {value && (
            <button
              type="button"
              onClick={() => {
                onChange('');
                setOpen(false);
              }}
              className="mt-2 w-full rounded-xl border border-zinc-800 py-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-400 transition-all hover:border-zinc-700 hover:text-white"
            >
              Clear
            </button>
          )}
        </div>
      )}
    </div>
  );
}

interface ThemedTimePickerProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder?: string;
}

export function ThemedTimePicker({ id, value, onChange, label, placeholder = 'Pick a time' }: ThemedTimePickerProps) {
  const [open, setOpen] = useState(false);
  const fallbackId = useId();
  const ref = useDismiss(() => setOpen(false));
  const [hour, minute] = value.split(':');
  const hours = Array.from({ length: 24 }, (_, index) => pad(index));
  const minutes = Array.from({ length: 12 }, (_, index) => pad(index * 5));

  const pick = (nextHour: string, nextMinute: string) => {
    onChange(`${nextHour}:${nextMinute}`);
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        id={id ?? fallbackId}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={label}
        onClick={() => setOpen(current => !current)}
        className={`${controlShell} flex cursor-pointer items-center justify-between gap-2`}
      >
        <span className={value ? 'font-mono' : 'text-zinc-600'}>{value || placeholder}</span>
        <Clock3 size={14} className={`shrink-0 ${open ? 'text-yellow-500' : 'text-zinc-500'}`} />
      </button>
      {open && (
        <div role="dialog" aria-label={label} className={`${popupShell} grid grid-cols-2 gap-2`}>
          <div>
            <p className="px-1 pb-1 text-[10px] font-bold uppercase tracking-wider text-zinc-500">Hour</p>
            <div className="grid max-h-44 grid-cols-3 gap-1 overflow-y-auto pr-1">
              {hours.map(item => (
                <button
                  key={item}
                  type="button"
                  onClick={() => pick(item, minute ?? '00')}
                  className={`rounded-lg py-1.5 font-mono text-xs transition-all ${
                    item === hour ? 'bg-yellow-500 font-bold text-black' : 'text-zinc-300 hover:bg-zinc-900 hover:text-white'
                  }`}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="px-1 pb-1 text-[10px] font-bold uppercase tracking-wider text-zinc-500">Min</p>
            <div className="grid max-h-44 grid-cols-3 gap-1 overflow-y-auto pr-1">
              {minutes.map(item => (
                <button
                  key={item}
                  type="button"
                  onClick={() => {
                    pick(hour ?? '00', item);
                    setOpen(false);
                  }}
                  className={`rounded-lg py-1.5 font-mono text-xs transition-all ${
                    item === minute ? 'bg-yellow-500 font-bold text-black' : 'text-zinc-300 hover:bg-zinc-900 hover:text-white'
                  }`}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
          {value && (
            <button
              type="button"
              onClick={() => {
                onChange('');
                setOpen(false);
              }}
              className="col-span-2 mt-1 w-full rounded-xl border border-zinc-800 py-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-400 transition-all hover:border-zinc-700 hover:text-white"
            >
              Clear
            </button>
          )}
        </div>
      )}
    </div>
  );
}

interface ThemedDateTimePickerProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder?: string;
}

export function ThemedDateTimePicker({ id, value, onChange, label, placeholder = 'Pick date and time' }: ThemedDateTimePickerProps) {
  const [open, setOpen] = useState(false);
  const fallbackId = useId();
  const ref = useDismiss(() => setOpen(false));
  const [datePart, timePart] = value.split('T');
  const [draftDate, setDraftDate] = useState(datePart ?? '');
  const [draftHour, setDraftHour] = useState(timePart?.slice(0, 2) ?? '09');
  const [draftMinute, setDraftMinute] = useState(timePart?.slice(3, 5) ?? '00');

  useEffect(() => {
    if (open) {
      const [date, time] = value.split('T');
      setDraftDate(date ?? '');
      setDraftHour(time?.slice(0, 2) ?? '09');
      setDraftMinute(time?.slice(3, 5) ?? '00');
    }
  }, [open, value]);

  const display = value ? value.replace('T', ' · ') : '';

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        id={id ?? fallbackId}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={label}
        onClick={() => setOpen(current => !current)}
        className={`${controlShell} flex cursor-pointer items-center justify-between gap-2`}
      >
        <span className={value ? 'font-mono' : 'text-zinc-600'}>{display || placeholder}</span>
        <CalendarDays size={14} className={`shrink-0 ${open ? 'text-yellow-500' : 'text-zinc-500'}`} />
      </button>
      {open && (
        <div role="dialog" aria-label={label} className={`${popupShell} space-y-3`}>
          <ThemedCalendar value={draftDate} onChange={setDraftDate} label={`${label} date`} />
          <div className="flex items-center gap-2">
            <ThemedSelect
              value={draftHour}
              onChange={setDraftHour}
              label={`${label} hour`}
              options={Array.from({ length: 24 }, (_, index) => ({ value: pad(index), label: pad(index) }))}
            />
            <span className="font-mono text-zinc-500">:</span>
            <ThemedSelect
              value={draftMinute}
              onChange={setDraftMinute}
              label={`${label} minute`}
              options={Array.from({ length: 12 }, (_, index) => ({ value: pad(index * 5), label: pad(index * 5) }))}
            />
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                onChange('');
                setOpen(false);
              }}
              className="flex-1 rounded-xl border border-zinc-800 py-2 text-[11px] font-bold uppercase tracking-wider text-zinc-400 transition-all hover:border-zinc-700 hover:text-white"
            >
              Clear
            </button>
            <button
              type="button"
              disabled={!draftDate}
              onClick={() => {
                onChange(`${draftDate}T${draftHour}:${draftMinute}`);
                setOpen(false);
              }}
              className="flex-1 rounded-xl bg-yellow-500 py-2 text-[11px] font-bold uppercase tracking-wider text-black transition-all hover:bg-yellow-400 disabled:opacity-40"
            >
              Apply
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

interface ThemedSliderProps {
  id?: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  label: string;
}

export function ThemedSlider({ id, value, min, max, onChange, label }: ThemedSliderProps) {
  const fallbackId = useId();
  const trackRef = useRef<HTMLDivElement>(null);
  const percent = max === min ? 0 : ((value - min) / (max - min)) * 100;

  const commit = (clientX: number) => {
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    onChange(Math.round(min + ratio * (max - min)));
  };

  return (
    <div
      ref={trackRef}
      id={id ?? fallbackId}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      onPointerDown={event => {
        (event.target as HTMLElement).setPointerCapture?.(event.pointerId);
        commit(event.clientX);
        const move = (moveEvent: PointerEvent) => commit(moveEvent.clientX);
        const up = () => {
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', up);
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
      }}
      onKeyDown={event => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
          event.preventDefault();
          onChange(Math.max(min, value - 1));
        }
        if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
          event.preventDefault();
          onChange(Math.min(max, value + 1));
        }
        if (event.key === 'Home') {
          event.preventDefault();
          onChange(min);
        }
        if (event.key === 'End') {
          event.preventDefault();
          onChange(max);
        }
      }}
      className="relative h-6 flex-1 cursor-pointer touch-none select-none outline-none"
    >
      <span className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-zinc-900" />
      <span
        className="absolute left-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-yellow-500"
        style={{ width: `${percent}%` }}
      />
      <span
        className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-yellow-500 bg-zinc-950 shadow-lg shadow-yellow-500/20 transition-transform hover:scale-110"
        style={{ left: `${percent}%` }}
      />
    </div>
  );
}

interface ThemedNumberStepperProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder?: string;
  min?: number;
  step?: number;
}

export function ThemedNumberStepper({ id, value, onChange, label, placeholder, min = 0, step = 1 }: ThemedNumberStepperProps) {
  const fallbackId = useId();
  const numeric = Number(value);

  const shift = (delta: number) => {
    const base = Number.isFinite(numeric) ? numeric : min;
    onChange(String(Math.max(min, base + delta)));
  };

  return (
    <div className="flex items-stretch gap-1.5">
      <button
        type="button"
        aria-label={`Decrease ${label}`}
        onClick={() => shift(-step)}
        className="grid w-10 shrink-0 cursor-pointer place-items-center rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-400 transition-all hover:border-yellow-500/40 hover:text-yellow-400"
      >
        <Minus size={14} />
      </button>
      <input
        id={id ?? fallbackId}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        value={value}
        aria-label={label}
        placeholder={placeholder}
        onChange={event => {
          const next = event.target.value.replace(/[^0-9]/g, '');
          onChange(next);
        }}
        className="min-w-0 flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-2 text-center font-mono text-sm text-white outline-none transition-all placeholder:text-zinc-600 focus:border-yellow-500/50"
      />
      <button
        type="button"
        aria-label={`Increase ${label}`}
        onClick={() => shift(step)}
        className="grid w-10 shrink-0 cursor-pointer place-items-center rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-400 transition-all hover:border-yellow-500/40 hover:text-yellow-400"
      >
        <Plus size={14} />
      </button>
    </div>
  );
}

interface ThemedCheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
  size?: 'small' | 'regular';
}

export function ThemedCheckbox({ checked, onChange, label, disabled = false, size = 'small' }: ThemedCheckboxProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`grid shrink-0 cursor-pointer place-items-center rounded-md border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400 disabled:cursor-default disabled:opacity-50 ${size === 'regular' ? 'size-6' : 'size-4'} ${
        checked ? 'border-yellow-500 bg-yellow-500 text-black' : 'border-zinc-500 bg-zinc-950 text-transparent hover:border-zinc-300'
      }`}
    >
      <Check size={size === 'regular' ? 12 : 11} strokeWidth={3} aria-hidden="true" />
    </button>
  );
}

interface ThemedFileButtonProps {
  onFiles: (files: File[]) => void;
  accept: string;
  multiple?: boolean;
  label: string;
  disabled?: boolean;
  variant?: 'primary' | 'ghost';
}

export function ThemedFileButton({ onFiles, accept, multiple = false, label, disabled = false, variant = 'ghost' }: ThemedFileButtonProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        className={
          variant === 'primary'
            ? 'flex cursor-pointer items-center gap-2 rounded-xl bg-yellow-500 px-3 py-1.5 text-xs font-bold text-black transition-all hover:bg-yellow-400 disabled:opacity-40'
            : 'flex cursor-pointer items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950/80 px-3 py-1.5 text-xs font-bold text-zinc-300 transition-all hover:border-zinc-700 hover:text-white disabled:opacity-40'
        }
      >
        <Upload size={13} />
        <span>{label}</span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        tabIndex={-1}
        aria-hidden="true"
        className="hidden"
        onChange={event => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = '';
          if (files.length) onFiles(files);
        }}
      />
    </>
  );
}
