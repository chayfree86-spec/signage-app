import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import chaupalTvIcon from '@/assets/chaupal-tv-icon.png';
import { getAdminSession, loginAdmin, logoutAdmin, type AdminSession } from '@/lib/api';

interface Props {
  children: (logout?: () => Promise<void>) => ReactNode;
}

export default function AdminAccess({ children }: Props) {
  const [session, setSession] = useState<AdminSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let disposed = false;
    const load = async () => {
      try {
        const current = await getAdminSession();
        if (!disposed) setSession(current);
      } catch (failure) {
        if (!disposed) setError(failure instanceof Error ? failure.message : 'Could not connect to the signage backend.');
      } finally {
        if (!disposed) setLoading(false);
      }
    };
    const expired = () => { setSession(null); setError('Your session expired. Sign in again.'); };
    void load();
    window.addEventListener('signage-session-expired', expired);
    return () => {
      disposed = true;
      window.removeEventListener('signage-session-expired', expired);
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setLoading(true);
    setError('');
    try {
      setSession(await loginAdmin(String(form.get('email')).trim(), String(form.get('password'))));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not sign in.');
    } finally {
      setLoading(false);
    }
  }

  if (session?.local) return children();

  if (!session && loading && !error) {
    return <main className="grid min-h-screen place-items-center bg-black text-white" role="status">Opening admin panel…</main>;
  }

  if (session?.email) {
    return children(async () => {
      try {
        await logoutAdmin();
        setSession(null);
      } catch (failure) {
        window.alert(failure instanceof Error ? failure.message : 'Could not sign out.');
      }
    });
  }

  return (
    <main className="grid min-h-screen place-items-center bg-black px-4 text-white">
      <form onSubmit={submit} className="grid w-full max-w-sm gap-4 rounded-2xl border border-zinc-800 bg-zinc-950 p-6">
        <h1 className="flex items-center gap-2 text-xl font-semibold"><img src={chaupalTvIcon} alt="" className="h-9 w-9 rounded-lg" />Chay Signage TV</h1>
        <p className="text-sm text-zinc-400">Sign in to manage the TV screen.</p>
        <label className="grid gap-1.5 text-sm">Admin email<input className="rounded-lg border border-zinc-700 bg-black p-2.5" type="email" name="email" autoComplete="username" required /></label>
        <label className="grid gap-1.5 text-sm">Password<input className="rounded-lg border border-zinc-700 bg-black p-2.5" type="password" name="password" autoComplete="current-password" required /></label>
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
        <button disabled={loading} className="rounded-lg bg-yellow-400 p-2.5 font-semibold text-black disabled:opacity-50">{loading ? 'Connecting…' : 'Sign in'}</button>
      </form>
    </main>
  );
}
