'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppStore } from '@/store';
import { Loader2 } from 'lucide-react';

export default function InterviewerLogin() {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const router = useRouter();
  const setAuth = useAppStore((state) => state.setAuth);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
      const res = await fetch(`${API_URL}/api/auth/interviewer/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ name, password }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Login failed');
      }

      setAuth({
        token: json.token,
        role: 'interviewer',
        interviewerId: json.data.interviewerId,
        panelId: json.data.panelId,
      });

      router.push('/interviewer');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#09090b] font-sans selection:bg-cyan-900 selection:text-cyan-50">
      <header className="px-8 py-6">
        <Link href="/" className="text-xs font-mono text-zinc-500 hover:text-zinc-300 transition-colors uppercase tracking-widest">
          ← Mutex Home
        </Link>
      </header>

      <main className="flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-md">
          <div className="bg-[#0c0c0e] border border-zinc-800 p-8 shadow-2xl">
            <h1 className="text-2xl font-medium mb-1 text-zinc-100 tracking-tight">Interviewer Login</h1>
            <p className="text-zinc-500 mb-4 text-sm font-mono tracking-tight">Guest Panel Access</p>

            <div className="mb-6 p-2.5 bg-zinc-900/60 border border-zinc-800 text-xs font-mono text-zinc-400 flex justify-between items-center">
              <span>Demo: <span className="text-cyan-400">Interviewer A</span> / <span className="text-zinc-300">password123</span></span>
              <button
                type="button"
                suppressHydrationWarning
                onClick={() => { setName('Interviewer A'); setPassword('password123'); }}
                className="text-[10px] text-cyan-400 hover:text-cyan-300 underline uppercase tracking-wider"
              >
                Auto-fill
              </button>
            </div>

            {error && (
              <div className="bg-red-950/50 border border-red-900/50 text-red-400 p-3 mb-6 text-sm">
                {error}
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-6">
              <div>
                <label className="block text-xs font-mono uppercase tracking-widest text-zinc-500 mb-2">Full Name</label>
                <input
                  type="text"
                  required
                  suppressHydrationWarning
                  className="w-full bg-[#09090b] border border-zinc-800 px-4 py-3 focus:outline-none focus:border-cyan-700 transition-colors text-zinc-100 placeholder-zinc-700"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your full name"
                />
              </div>
              <div>
                <label className="block text-xs font-mono uppercase tracking-widest text-zinc-500 mb-2">Password</label>
                <input
                  type="password"
                  required
                  suppressHydrationWarning
                  className="w-full bg-[#09090b] border border-zinc-800 px-4 py-3 focus:outline-none focus:border-cyan-700 transition-colors text-zinc-100 placeholder-zinc-700"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </div>
              <button
                type="submit"
                suppressHydrationWarning
                disabled={loading}
                className="w-full bg-[#06B6D4] hover:bg-[#0891b2] text-[#09090b] font-bold px-4 py-3 transition-colors flex items-center justify-center disabled:opacity-50 mt-4 shadow-[0_0_15px_rgba(6,182,212,0.2)]"
              >
                {loading ? <Loader2 className="animate-spin w-5 h-5" /> : 'Authenticate'}
              </button>
            </form>

            <div className="mt-8 pt-6 border-t border-zinc-800/50 text-center">
              <Link href="/staff/login" className="text-xs font-mono uppercase tracking-widest text-zinc-500 hover:text-zinc-300 transition-colors">
                Chitkara Staff? Use Staff Login →
              </Link>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
