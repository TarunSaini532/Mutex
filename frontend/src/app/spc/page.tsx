'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppStore } from '@/store';
import { LogOut, WifiOff, RefreshCcw, UserPlus, CheckCircle2, XCircle, PauseCircle } from 'lucide-react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { io } from 'socket.io-client'; // Wait, we already use SocketProvider which connects io

function cn(...inputs: (string | undefined | null | false)[]) {
  return twMerge(clsx(inputs));
}

export default function SpcView() {
  const { auth, driveState, connectionState, logout } = useAppStore();
  const router = useRouter();
  const [loadingAction, setLoadingAction] = useState(false);
  const [resultNotes, setResultNotes] = useState('');

  const [hasHydrated, setHasHydrated] = useState(false);

  useEffect(() => {
    useAppStore.persist.onFinishHydration(() => setHasHydrated(true));
    setHasHydrated(useAppStore.persist.hasHydrated());
  }, []);

  useEffect(() => {
    if (hasHydrated && (!auth.token || auth.role !== 'spc')) {
      router.push('/staff/login');
    }
  }, [auth, router, hasHydrated]);

  if (!auth.token || auth.role !== 'spc') return null;

  const handleLogout = () => {
    localStorage.removeItem('mutex_token');
    logout();
    router.push('/staff/login');
  };

  // Find the SPC's assigned panel (auth payload would have panelId)
  // For the sake of this UI, let's assume auth.panelId exists (it does from login)
  const panel = driveState?.panels.find(p => p.id === (auth as any).panelId);

  const handleCallNext = async () => {
    if (!panel) return;
    setLoadingAction(true);
    try {
      const url = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
      
      // We need to use REST or Socket to callNext. Socket is easier if we have the reference,
      // but REST is perfectly fine. Let's use REST.
      const res = await fetch(`${url}/api/actions/callNext`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${auth.token}`
        },
        body: JSON.stringify({ panelId: panel.id }),
      });
      
      if (!res.ok) {
        const data = await res.json();
        alert(`Error: ${data.error}`);
      }
    } catch (err: any) {
      alert(`Network error: ${err.message}`);
    } finally {
      setLoadingAction(false);
    }
  };

  const handleRecordResult = async (result: 'shortlisted' | 'rejected' | 'on_hold') => {
    if (!panel || !panel.currentStudentId) return;
    setLoadingAction(true);
    try {
      const url = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
      const res = await fetch(`${url}/api/actions/recordResult`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${auth.token}`
        },
        body: JSON.stringify({ 
          panelId: panel.id, 
          studentId: panel.currentStudentId,
          result,
          notes: resultNotes
        }),
      });
      
      if (!res.ok) {
        const data = await res.json();
        alert(`Error: ${data.error}`);
      } else {
        setResultNotes('');
      }
    } catch (err: any) {
      alert(`Network error: ${err.message}`);
    } finally {
      setLoadingAction(false);
    }
  };

  return (
    <div className="min-h-screen bg-black text-white p-4 flex flex-col font-sans">
      <header className="flex justify-between items-center mb-6 border-b border-zinc-800 pb-4">
        <div>
          <h1 className="text-xl font-bold">SPC Console</h1>
          <p className="text-zinc-400 font-mono text-sm">{panel?.label || 'Loading Panel...'}</p>
        </div>
        <button 
          onClick={handleLogout}
          className="p-2 bg-zinc-900 border border-zinc-700 rounded text-sm font-medium hover:bg-zinc-800"
        >
          <LogOut size={20} />
        </button>
      </header>

      {connectionState !== 'connected' && (
        <div className="mb-6 p-3 rounded flex items-center gap-2 font-bold bg-amber-950 text-amber-200 border border-amber-900 text-sm">
          <RefreshCcw className="animate-spin shrink-0" size={16} />
          <span>Reconnecting...</span>
        </div>
      )}

      <main className="flex-1 flex flex-col max-w-md mx-auto w-full gap-6">
        {!panel ? (
          <div className="text-zinc-500 text-center font-mono animate-pulse mt-10">Waiting for state sync...</div>
        ) : (
          <>
            {/* Status Card */}
            <div className={cn(
              "p-6 rounded-xl border-4 transition-colors",
              panel.status === 'busy' ? "bg-indigo-950 border-indigo-500" : "bg-zinc-900 border-zinc-700"
            )}>
              <div className="text-sm font-bold text-zinc-400 uppercase tracking-widest mb-1">Current Student</div>
              <div className="text-4xl font-black mb-4">
                {panel.currentStudentId || <span className="text-zinc-600">NONE</span>}
              </div>
              <div className="text-lg font-medium text-zinc-300 uppercase">
                Status: {panel.status}
              </div>
            </div>

            {/* Actions */}
            {panel.status === 'idle' ? (
              <button
                onClick={handleCallNext}
                disabled={loadingAction || connectionState !== 'connected'}
                className="w-full py-8 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white rounded-xl text-3xl font-black uppercase tracking-tight flex flex-col items-center justify-center gap-2 transition-colors disabled:opacity-50"
              >
                {loadingAction ? <RefreshCcw className="animate-spin" size={48} /> : <UserPlus size={48} />}
                <span>Call Next</span>
              </button>
            ) : (
              <div className="space-y-4">
                <textarea
                  value={resultNotes}
                  onChange={e => setResultNotes(e.target.value)}
                  placeholder="Optional interview notes..."
                  className="w-full bg-zinc-900 border border-zinc-700 rounded-lg p-4 text-white placeholder-zinc-500 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  rows={3}
                />
                
                <div className="grid grid-cols-2 gap-4">
                  <button
                    onClick={() => handleRecordResult('shortlisted')}
                    disabled={loadingAction}
                    className="py-4 bg-emerald-900 hover:bg-emerald-800 border border-emerald-500 text-emerald-100 rounded-lg font-bold flex flex-col items-center gap-2 disabled:opacity-50"
                  >
                    <CheckCircle2 size={28} />
                    Shortlist
                  </button>
                  <button
                    onClick={() => handleRecordResult('rejected')}
                    disabled={loadingAction}
                    className="py-4 bg-red-900 hover:bg-red-800 border border-red-500 text-red-100 rounded-lg font-bold flex flex-col items-center gap-2 disabled:opacity-50"
                  >
                    <XCircle size={28} />
                    Reject
                  </button>
                </div>
                <button
                  onClick={() => handleRecordResult('on_hold')}
                  disabled={loadingAction}
                  className="w-full py-4 bg-amber-900 hover:bg-amber-800 border border-amber-500 text-amber-100 rounded-lg font-bold flex flex-col items-center gap-2 disabled:opacity-50"
                >
                  <PauseCircle size={28} />
                  Mark On-Hold
                </button>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
