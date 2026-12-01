'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppStore } from '@/store';
import { NavBar } from '@/components/NavBar';
import { RefreshCcw, WifiOff } from 'lucide-react';

export default function StudentPortal() {
  const { auth, studentState, connectionState, _hasHydrated } = useAppStore();
  const router = useRouter();

  const [stats, setStats] = useState<{
    total: number;
    shortlisted: number;
    rejected: number;
    inProgress: number;
    currentRound: string;
    roleName: string;
    driveName?: string | null;
    currentPanelLabel?: string | null;
    queuePosition: number | null;
  } | null>(null);

  const [showConnectionBanner, setShowConnectionBanner] = useState(false);

  useEffect(() => {
    let timeout: NodeJS.Timeout;
    if (connectionState === 'disconnected' || connectionState === 'reconnecting') {
      timeout = setTimeout(() => setShowConnectionBanner(true), 2000);
    } else {
      timeout = setTimeout(() => setShowConnectionBanner(false), 0);
    }
    return () => clearTimeout(timeout);
  }, [connectionState]);

  useEffect(() => {
    if (_hasHydrated && (!auth.token || auth.role !== 'student')) {
      router.push('/login');
    }
  }, [auth, router, _hasHydrated]);

  useEffect(() => {
    if (_hasHydrated && auth.token && auth.role === 'student') {
      const fetchStats = async () => {
        try {
          const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/student/aggregate-stats`, {
            headers: { 'Authorization': `Bearer ${auth.token}` }
          });
          const data = await res.json();
          if (data.success) {
            setStats(data.data);
          }
        } catch (err) {
          console.error('Failed to fetch stats:', err);
        }
      };
      fetchStats();
      const interval = setInterval(fetchStats, 30000); // Poll every 30s
      return () => clearInterval(interval);
    }
  }, [auth.token, auth.role, _hasHydrated]);

  if (!auth.token || auth.role !== 'student') return null;

  const statusConfig: Record<string, { label: string; borderClass: string; textClass: string; bgClass: string }> = {
    waiting: { label: 'Waiting in Queue', borderClass: 'border-zinc-800', textClass: 'text-zinc-100', bgClass: 'bg-zinc-950' },
    called: { label: 'Proceed to Panel', borderClass: 'border-[#06B6D4]', textClass: 'text-black', bgClass: 'bg-[#06B6D4]' },
    in_progress: { label: 'Interview Active', borderClass: 'border-zinc-600', textClass: 'text-white', bgClass: 'bg-zinc-800' },
    shortlisted: { label: 'Shortlisted', borderClass: 'border-[#10b981]', textClass: 'text-black', bgClass: 'bg-[#10b981]' },
    rejected: { label: 'Not Selected', borderClass: 'border-[#ef4444]', textClass: 'text-white', bgClass: 'bg-[#ef4444]' },
    on_hold: { label: 'On Hold', borderClass: 'border-[#f97316]', textClass: 'text-white', bgClass: 'bg-[#f97316]' },
    absent: { label: 'Marked Absent', borderClass: 'border-zinc-800', textClass: 'text-zinc-500', bgClass: 'bg-zinc-950' },
  };

  const status = studentState?.status || 'waiting';
  const cfg = statusConfig[status] || statusConfig.waiting;

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 flex flex-col font-sans selection:bg-cyan-900 selection:text-cyan-50 relative">
      <div className="absolute inset-0 pointer-events-none z-0 bg-ops-grid" />
      <div className="relative z-10 flex flex-col min-h-screen">
        <NavBar
          role="student"
          label={studentState?.name || 'Student'}
          sublabel={
            [studentState?.rollNo, studentState?.role?.drive?.name || stats?.driveName].filter(Boolean).join(' · ')
          }
        />

        {/* Connection banner */}
        {showConnectionBanner && (
          <div className={`flex items-center gap-3 px-8 py-3 text-xs font-mono uppercase tracking-widest font-bold border-b shrink-0 ${connectionState === 'connecting' ? 'bg-indigo-500 text-white border-indigo-700' :
            connectionState === 'reconnecting' ? 'bg-[#f59e0b] text-[#09090b] border-amber-600' :
              'bg-[#ef4444] text-white border-red-700'
            }`}>
            {connectionState === 'disconnected'
              ? <WifiOff size={14} className="shrink-0" />
              : <RefreshCcw size={14} className="animate-spin shrink-0" />
            }
            <span>
              {connectionState === 'connecting' && 'Connecting to server...'}
              {connectionState === 'reconnecting' && 'Reconnecting — network unstable'}
              {connectionState === 'disconnected' && 'Disconnected. Check your internet connection.'}
            </span>
          </div>
        )}

        <main className="flex-1 flex flex-col items-center justify-center p-8 relative">
          {!studentState ? (
            <div className="flex items-center gap-3 text-zinc-600 font-mono text-xs uppercase tracking-widest animate-pulse border border-zinc-800 px-4 py-2 bg-zinc-950">
              <RefreshCcw size={14} className="animate-spin" />
              Synchronizing...
            </div>
          ) : (
            <div className="w-full max-w-2xl space-y-10">
              {/* Name + Roll */}
              <div>
                <p className="text-zinc-500 font-mono text-sm uppercase tracking-widest mb-3">{studentState.rollNo}</p>
                <h2 className="text-5xl font-medium tracking-tight text-zinc-100">{studentState.name}</h2>
              </div>

              {/* Status card */}
              <div className={`p-10 border transition-all duration-500 ${cfg.bgClass} ${cfg.borderClass}`}>
                <div className={`text-2xl font-bold tracking-widest uppercase font-mono ${cfg.textClass}`}>{cfg.label}</div>
                {status === 'waiting' && stats?.queuePosition != null && (
                  <div className={`text-6xl font-bold mt-6 font-mono tracking-widest ${cfg.textClass}`}>
                    POS {stats.queuePosition}
                  </div>
                )}
                {status === 'called' && (
                  <div className={`text-5xl sm:text-7xl font-bold mt-6 font-mono tracking-widest animate-pulse ${cfg.textClass}`}>
                    {studentState.currentPanel?.label || stats?.currentPanelLabel || `PANEL ${studentState.currentPanelId?.slice(-4).toUpperCase()}`}
                  </div>
                )}
              </div>

              {/* Aggregate Stats Dashboard */}
              {stats && (
                <div className="border border-zinc-800 bg-zinc-950 p-6">
                  <h3 className="text-xs font-mono uppercase tracking-widest font-bold text-zinc-500 mb-6">
                    {[stats.driveName || studentState.role?.drive?.name, stats.roleName].filter(Boolean).join(' — ')} · Drive Progress
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 font-mono">
                    <div>
                      <div className="text-zinc-500 text-xs uppercase mb-1">Total Pipeline</div>
                      <div className="text-2xl font-bold text-zinc-300">{stats.total}</div>
                    </div>
                    <div>
                      <div className="text-zinc-500 text-xs uppercase mb-1">In Progress</div>
                      <div className="text-2xl font-bold text-zinc-500">{stats.inProgress}</div>
                    </div>
                    <div>
                      <div className="text-zinc-500 text-xs uppercase mb-1">Shortlisted</div>
                      <div className="text-2xl font-bold text-[#10b981]">{stats.shortlisted}</div>
                    </div>
                    <div>
                      <div className="text-zinc-500 text-xs uppercase mb-1">Rejected</div>
                      <div className="text-2xl font-bold text-[#ef4444]">{stats.rejected}</div>
                    </div>
                  </div>
                  <div className="mt-6 pt-4 border-t border-zinc-800/50">
                    <div className="text-zinc-500 text-xs uppercase mb-1 font-mono">Currently Processing</div>
                    <div className="text-lg font-bold text-zinc-200 font-mono">{stats.currentRound}</div>
                  </div>
                </div>
              )}

              {/* Hold reason */}
              {studentState.holdReason && (
                <div className="p-6 bg-zinc-950 border border-[#f97316] text-[#f97316] text-sm font-medium">
                  <span className="font-mono uppercase text-xs tracking-widest block mb-2 font-bold opacity-60">Hold Reason</span>
                  <p className="leading-relaxed text-base">{studentState.holdReason}</p>
                </div>
              )}

              {/* AI Feedback summaries */}
              {studentState.driveSummaries && studentState.driveSummaries.length > 0 && (
                <div className="space-y-4">
                  <h3 className="text-xs font-mono uppercase tracking-widest font-bold text-zinc-500 border-b border-zinc-800 pb-3">
                    System Feedback Summaries
                  </h3>
                  {studentState.driveSummaries.map((summary, idx) => (
                    <div key={idx} className="bg-zinc-950 border border-zinc-800 p-6">
                      <p className="text-zinc-300 leading-relaxed text-sm">&ldquo;{summary.content}&rdquo;</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
