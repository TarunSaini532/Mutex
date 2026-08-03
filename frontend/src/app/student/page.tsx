'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAppStore } from '@/store';
import { LogOut, WifiOff, RefreshCcw } from 'lucide-react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

// Helper for conditional tailwind classes
function cn(...inputs: (string | undefined | null | false)[]) {
  return twMerge(clsx(inputs));
}

export default function StudentPortal() {
  const { auth, studentState, connectionState, logout } = useAppStore();
  const router = useRouter();

  useEffect(() => {
    if (!auth.token || auth.role !== 'student') {
      router.push('/login');
    }
  }, [auth, router]);

  if (!auth.token || auth.role !== 'student') return null;

  const handleLogout = () => {
    localStorage.removeItem('mutex_token');
    logout();
    router.push('/login');
  };

  // High contrast operational UI
  return (
    <div className="min-h-screen bg-black text-white p-4 sm:p-8 flex flex-col">
      {/* Header */}
      <header className="flex justify-between items-center mb-12 border-b border-zinc-800 pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Mutex</h1>
          <p className="text-zinc-400 font-mono text-sm uppercase">Student Portal</p>
        </div>
        <button 
          onClick={handleLogout}
          className="flex items-center gap-2 px-4 py-2 bg-zinc-900 border border-zinc-700 rounded text-sm font-medium hover:bg-zinc-800 transition-colors"
        >
          <LogOut size={16} />
          Sign Out
        </button>
      </header>

      {/* Connection Banner */}
      {connectionState !== 'connected' && (
        <div className={cn(
          "mb-8 p-4 rounded flex items-center gap-3 font-bold text-lg",
          connectionState === 'connecting' ? "bg-blue-950 text-blue-200 border border-blue-900" :
          connectionState === 'reconnecting' ? "bg-amber-950 text-amber-200 border border-amber-900" :
          "bg-red-950 text-red-200 border border-red-900"
        )}>
          {connectionState === 'disconnected' ? <WifiOff className="shrink-0" /> : <RefreshCcw className="shrink-0 animate-spin" />}
          <span>
            {connectionState === 'connecting' && 'Connecting to server...'}
            {connectionState === 'reconnecting' && 'Reconnecting (Network unstable)...'}
            {connectionState === 'disconnected' && 'Disconnected. Check your internet connection.'}
          </span>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 flex flex-col items-center justify-center max-w-2xl mx-auto w-full text-center">
        {!studentState ? (
          <div className="text-zinc-500 font-mono text-xl animate-pulse">Loading state...</div>
        ) : (
          <div className="w-full space-y-8">
            <div>
              <p className="text-xl text-zinc-400 font-mono mb-2">{studentState.rollNo}</p>
              <h2 className="text-5xl sm:text-6xl font-bold tracking-tight">{studentState.name}</h2>
            </div>
            
            <div className={cn(
              "p-8 sm:p-12 rounded-xl border-4 transition-all duration-300",
              studentState.status === 'called' ? "bg-emerald-950 border-emerald-500 text-emerald-100" :
              studentState.status === 'in_progress' ? "bg-indigo-950 border-indigo-500 text-indigo-100" :
              "bg-zinc-900 border-zinc-700 text-zinc-100"
            )}>
              <h3 className="text-2xl sm:text-3xl font-bold uppercase tracking-widest mb-4">
                {studentState.status === 'waiting' && 'Waiting'}
                {studentState.status === 'called' && 'Proceed to Panel'}
                {studentState.status === 'in_progress' && 'Interview in Progress'}
                {studentState.status === 'shortlisted' && 'Shortlisted!'}
                {studentState.status === 'rejected' && 'Not Selected'}
                {studentState.status === 'on_hold' && 'On Hold'}
                {studentState.status === 'absent' && 'Marked Absent'}
              </h3>
              
              {studentState.status === 'called' && (
                <div className="text-4xl sm:text-7xl font-black mt-6 animate-pulse">
                  {/* Needs Panel Label from backend ideally, but we have currentPanelId for now.
                      In a fully fleshed out app, sync:full_state would populate panelLabel too. */}
                  PANEL {studentState.currentPanelId?.slice(-4).toUpperCase()}
                </div>
              )}
            </div>
            
            {studentState.holdReason && (
              <div className="p-4 bg-amber-950 border border-amber-500 text-amber-200 rounded font-medium">
                Hold Reason: {studentState.holdReason}
              </div>
            )}

            {studentState.driveSummaries && studentState.driveSummaries.length > 0 && (
              <div className="mt-8 space-y-4 text-left">
                <h3 className="text-xl font-bold text-zinc-300 border-b border-zinc-700 pb-2">Feedback Summaries</h3>
                {studentState.driveSummaries.map((summary, idx) => (
                  <div key={idx} className="bg-zinc-900 border border-zinc-700 p-6 rounded-xl">
                    <p className="text-zinc-300 leading-relaxed italic">"{summary.content}"</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
