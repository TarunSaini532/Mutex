'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppStore } from '@/store';
import { Loader2 } from 'lucide-react';

export default function StudentLogin() {
  const [rollNo, setRollNo] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const setAuth = useAppStore((state) => state.setAuth);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const url = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
      const res = await fetch(`${url}/api/auth/student/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ rollNo, password: pin }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Login failed');
      }

      localStorage.setItem('mutex_token', data.token);
      setAuth({ token: data.token, role: 'student', studentId: data.data.studentId });
      router.push('/student');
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
            <h1 className="text-2xl font-medium mb-1 text-zinc-100 tracking-tight">Student Portal</h1>
            <p className="text-zinc-500 mb-4 text-sm font-mono tracking-tight">Candidate Access</p>

            <div className="mb-6 p-2.5 bg-zinc-900/60 border border-zinc-800 text-xs font-mono text-zinc-400 flex justify-between items-center">
              <span>Demo: <span className="text-cyan-400">21BCS101</span> / <span className="text-zinc-300">123456</span></span>
              <button 
                type="button" 
                suppressHydrationWarning
                onClick={() => { setRollNo('21BCS101'); setPin('123456'); }}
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
                <label className="block text-xs font-mono uppercase tracking-widest text-zinc-500 mb-2">Roll Number</label>
                <input
                  type="text"
                  required
                  suppressHydrationWarning
                  className="w-full bg-[#09090b] border border-zinc-800 px-4 py-3 focus:outline-none focus:border-cyan-700 transition-colors text-zinc-100 placeholder-zinc-700 uppercase"
                  value={rollNo}
                  onChange={(e) => setRollNo(e.target.value.toUpperCase())}
                  placeholder="e.g. 21BCS101"
                  autoComplete="off"
                />
              </div>
              <div>
                <label className="block text-xs font-mono uppercase tracking-widest text-zinc-500 mb-2">6-Digit PIN</label>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  required
                  maxLength={6}
                  suppressHydrationWarning
                  className="w-full bg-[#09090b] border border-zinc-800 px-4 py-3 focus:outline-none focus:border-cyan-700 transition-colors text-zinc-100 placeholder-zinc-700 tracking-[0.5em] font-mono"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="······"
                />
              </div>
              <button
                type="submit"
                suppressHydrationWarning
                disabled={loading}
                className="w-full bg-[#06B6D4] hover:bg-[#0891b2] text-[#09090b] font-bold px-4 py-3 transition-colors flex items-center justify-center disabled:opacity-50 mt-4 shadow-[0_0_15px_rgba(6,182,212,0.2)]"
              >
                {loading ? <Loader2 className="animate-spin w-5 h-5" /> : 'Enter Portal'}
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}
