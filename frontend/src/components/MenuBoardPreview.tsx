import { useEffect, useState } from 'react';

interface MenuPreviewItem {
  id: number;
  name: string;
  price: number;
  categoryName: string;
  imageUrl: string;
  isPortraitImage: boolean;
}

const menuCache = new Map<string, { items: MenuPreviewItem[]; fetchedAt: number }>();
const CACHE_TTL_MS = 5 * 60 * 1000;

function extractList(decoded: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(decoded)) return decoded.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));
  if (decoded && typeof decoded === 'object' && Array.isArray((decoded as { data?: unknown }).data)) {
    return ((decoded as { data: unknown[] }).data).filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));
  }
  return [];
}

function resolveImageUrl(raw: unknown, origin: string): string {
  if (raw == null) return '';
  let value = String(raw).trim();
  if (!value || value === 'null') return '';
  if (value.startsWith('[')) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed) && parsed.length > 0) {
        value = String(parsed[0] ?? '').trim();
      }
    } catch {
      return '';
    }
  }
  if (!value) return '';
  if (value.startsWith('https://') || value.startsWith('http://')) return value;
  if (value.startsWith('/')) return `${origin}${value}`;
  return `${origin}/${value}`;
}

function formatInr(price: number): string {
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: price % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(price);
  return `₹${formatted}`;
}

export default function MenuBoardPreview({ apiBaseUrl, title }: { apiBaseUrl: string; title: string }) {
  const base = apiBaseUrl.trim().replace(/\/+$/, '');
  const [items, setItems] = useState<MenuPreviewItem[]>(() => menuCache.get(base)?.items ?? []);
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(() => !menuCache.has(base));

  useEffect(() => {
    if (!/^https:\/\/\S+$/i.test(base)) {
      setLoading(false);
      return;
    }
    const cached = menuCache.get(base);
    if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
      setItems(cached.items);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const load = async () => {
      try {
        const origin = new URL(base).origin;
        const [catRes, itemRes] = await Promise.all([
          fetch(`${base}/categories`, { signal: controller.signal }),
          fetch(`${base}/menu-items`, { signal: controller.signal }),
        ]);
        if (!catRes.ok || !itemRes.ok) throw new Error('Menu API error');
        const [catJson, itemJson] = await Promise.all([catRes.json(), itemRes.json()]);
        const catRows = extractList(catJson);
        const itemRows = extractList(itemJson);

        const categoryMap = new Map<number, string>();
        for (const row of catRows) {
          const id = Number(row.id);
          const name = String(row.name ?? '').trim();
          if (Number.isFinite(id) && name) categoryMap.set(id, name);
        }

        const parsed: MenuPreviewItem[] = [];
        for (const row of itemRows) {
          const available = row.is_available;
          if (available === false || available === 0 || available === '0') continue;
          const name = String(row.name ?? '').trim();
          if (!name) continue;
          const price = Number(row.price ?? 0) || 0;
          const catId = Number(row.category_id);
          const catName = String(row.category_name ?? '').trim() || categoryMap.get(catId) || 'Specials';
          const portrait = resolveImageUrl(row.image_mobile, origin);
          const landscape = resolveImageUrl(row.image_website, origin);
          const fallback = resolveImageUrl(row.image, origin);
          const imageUrl = portrait || landscape || fallback;
          parsed.push({
            id: Number(row.id) || parsed.length,
            name,
            price,
            categoryName: catName,
            imageUrl,
            isPortraitImage: Boolean(portrait),
          });
        }
        menuCache.set(base, { items: parsed, fetchedAt: Date.now() });
        if (!controller.signal.aborted) {
          setItems(parsed);
          setLoading(false);
        }
      } catch {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void load();
    return () => controller.abort();
  }, [base]);

  useEffect(() => {
    if (items.length <= 1) return;
    let cancelled = false;
    const timer = window.setInterval(() => {
      const nextIndex = (index + 1) % items.length;
      const nextUrl = items[nextIndex]?.imageUrl;
      if (!nextUrl) {
        setIndex(nextIndex);
        return;
      }
      const img = new Image();
      img.onload = () => {
        if (!cancelled) setIndex(nextIndex);
      };
      img.src = nextUrl;
    }, 6000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [items, index]);

  if (loading) {
    return (
      <div className="grid h-full w-full place-items-center bg-[#140C08] p-4 text-center">
        <p className="text-xs font-semibold text-yellow-400">Loading {title}…</p>
      </div>
    );
  }

  if (!items.length) {
    return (
      <div className="grid h-full w-full place-items-center bg-[#140C08] p-4 text-center">
        <div className="space-y-1">
          <p className="text-[10px] font-bold uppercase tracking-widest text-yellow-400">Live Website Menu</p>
          <p className="text-xs font-semibold text-white">{title}</p>
        </div>
      </div>
    );
  }

  const item = items[index % items.length];

  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      {item.imageUrl ? (
        <img
          src={item.imageUrl}
          alt={item.name}
          className="relative h-full w-full object-cover"
        />
      ) : (
        <div className="grid h-full w-full place-items-center bg-[#140C08] text-xs text-zinc-400">
          {item.name}
        </div>
      )}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/85 to-transparent px-3 pb-3 pt-8">
        <span className="inline-block max-w-full truncate rounded-full border border-yellow-400/40 bg-yellow-400/15 px-2 py-0.5 align-top text-[9px] font-extrabold uppercase tracking-wider text-yellow-300">
          {item.categoryName}
        </span>
        <div className="mt-1 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3">
          <p dir="auto" className="line-clamp-2 text-sm font-extrabold leading-[1.35] text-white [overflow-wrap:anywhere]">
            {item.name}
          </p>
          <span className="whitespace-nowrap rounded-lg bg-yellow-400 px-2.5 py-1 text-xs font-black tabular-nums text-black">
            {formatInr(item.price)}
          </span>
        </div>
      </div>
    </div>
  );
}
