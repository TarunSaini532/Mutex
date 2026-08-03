'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppStore } from '@/store';
import { WifiOff, RefreshCcw } from 'lucide-react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: (string | undefined | null | false)[]) {
  return twMerge(clsx(inputs));
}

export default function DisplayBoard() {
  const { auth, driveState, connectionState } = useAppStore();
  const router = useRouter();
  const [currentTime, setCurrentTime] = useState(new Date());

  const [hasHydrated, setHasHydrated] = useState(false);

  useEffect(() => {
    useAppStore.persist.onFinishHydration(() => setHasHydrated(true));
    setHasHydrated(useAppStore.persist.hasHydrated());
  }, []);

  useEffect(() => {
    if (hasHydrated && (!auth.token || (auth.role !== 'coordinator' && auth.role !== 'readonly' && auth.role !== 'spc'))) {
      router.push('/staff/login');
    }
  }, [auth, router, hasHydrated]);

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  if (!auth.token) return null;

  // Extract all called/in-progress students across all active panels
  const activeCalls = driveState?.panels.filter(p => p.active && p.currentStudentId && p.status !== 'idle') || [];

  return (
    <div className="min-h-screen bg-black text-white flex flex-col font-sans">
      {/* Header */}
      <header className="flex justify-between items-center p-6 sm:p-8 bg-zinc-950 border-b-4 border-indigo-600">
        <h1 className="text-4xl sm:text-6xl font-black tracking-tighter uppercase text-white">
          Holding Room Status
        </h1>
        <div className="text-right flex flex-col items-end">
          <div className="text-3xl sm:text-5xl font-mono font-bold tracking-widest text-indigo-400">
            {currentTime.toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' })}
          </div>
          {connectionState !== 'connected' && (
            <div className="flex items-center gap-2 text-amber-500 font-bold mt-2 animate-pulse">
              <RefreshCcw size={20} className="animate-spin" />
              <span>SYNCING...</span>
            </div>
          )}
        </div>
      </header>

      {/* Main Board */}
      <main className="flex-1 p-6 sm:p-8">
        {!driveState ? (
          <div className="flex h-full items-center justify-center">
            <span className="text-4xl font-mono text-zinc-600 animate-pulse">LOADING FLIGHT BOARD...</span>
          </div>
        ) : activeCalls.length === 0 ? (
          <div className="flex h-full items-center justify-center">
            <span className="text-4xl font-bold text-zinc-600 uppercase">No active interviews</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 auto-rows-max">
            {activeCalls.map(panel => (
              <div 
                key={panel.id} 
                className={cn(
                  "p-6 border-l-8 rounded bg-zinc-900 shadow-2xl transition-colors duration-500",
                  panel.status === 'busy' ? "border-emerald-500" : "border-indigo-500"
                )}
              >
                <div className="text-zinc-400 font-bold text-xl uppercase tracking-widest mb-2">
                  {panel.label}
                </div>
                <div className="text-5xl sm:text-6xl font-black tracking-tight text-white mb-2">
                  {/* Ideally the backend sends student RollNo in sync:full_state or call_next payload.
                      Assuming studentId is actually RollNo for this display, or we need to map it. 
                      For now, we'll display what we have. */}
                  {panel.currentStudentId}
                </div>
                <div className="text-2xl font-medium text-zinc-300">
                  {panel.status === 'busy' ? 'IN PROGRESS' : 'PLEASE PROCEED'}
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
