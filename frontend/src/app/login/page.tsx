'use client';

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
        body: JSON.stringify({ rollNo, password: pin }),
      });
      
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Login failed');
      }
      
      // We will save to localStorage per tradeoff
      localStorage.setItem('mutex_token', data.token);
      setAuth({ token: data.token, role: 'student', studentId: data.data.studentId });
      
      router.push('/student');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-black text-white p-4">
      <div className="w-full max-w-md bg-zinc-900 p-8 rounded-xl border border-zinc-800 shadow-2xl">
        <h1 className="text-3xl font-bold mb-2 tracking-tight">Student Portal</h1>
        <p className="text-zinc-400 mb-8">Enter your Roll No and PIN to continue</p>
        
        {error && (
          <div className="bg-red-950 border border-red-900 text-red-200 p-3 rounded mb-6 text-sm">
            {error}
          </div>
        )}
        
        <form onSubmit={handleLogin} className="space-y-6">
          <div>
            <label className="block text-sm font-medium text-zinc-300 mb-2">Roll Number</label>
            <input
              type="text"
              required
              className="w-full bg-black border border-zinc-700 rounded-lg px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-shadow text-white text-lg"
              value={rollNo}
              onChange={(e) => setRollNo(e.target.value)}
              placeholder="e.g. 21BCS101"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-zinc-300 mb-2">6-Digit PIN</label>
            <input
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              required
              className="w-full bg-black border border-zinc-700 rounded-lg px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-shadow text-white text-lg tracking-widest font-mono"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="••••••"
              maxLength={6}
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full bg-white text-black font-semibold rounded-lg px-4 py-3 hover:bg-zinc-200 transition-colors flex items-center justify-center disabled:opacity-50"
          >
            {loading ? <Loader2 className="animate-spin w-5 h-5" /> : 'Log In'}
          </button>
        </form>
      </div>
    </div>
  );
}
