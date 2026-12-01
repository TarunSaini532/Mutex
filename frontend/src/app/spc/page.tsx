'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppStore } from '@/store';
import { NavBar } from '@/components/NavBar';
import { UserPlus, CheckCircle2, XCircle, PauseCircle, RefreshCcw, AlertCircle } from 'lucide-react';

export default function SpcView() {
  const { auth, driveState, connectionState, _hasHydrated } = useAppStore();
  const router = useRouter();
  const [loadingAction, setLoadingAction] = useState(false);
  const [resultNotes, setResultNotes] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [absentConfirm, setAbsentConfirm] = useState<string | null>(null);

  useEffect(() => {
    if (_hasHydrated && (!auth.token || auth.role !== 'spc')) {
      router.push('/staff/login');
    }
  }, [auth, router, _hasHydrated]);

  if (!auth.token || auth.role !== 'spc') return null;

  const panel = driveState?.panels.find(p => p.id === auth.panelId);
  const students = driveState?.students || [];
  const activeStudent = panel?.currentStudentId
    ? students.find(s => s.id === panel.currentStudentId)
    : undefined;

  const waitingQueue = students
    .filter(s => s.status === 'waiting' && s.roleId === panel?.roleId && s.currentRoundId === panel?.roundId)
    .sort((a, b) => new Date(a.updatedAt || '').getTime() - new Date(b.updatedAt || '').getTime());

  const filteredQueue = waitingQueue.filter(s =>
    s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    s.rollNo.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleMarkAbsent = async (studentId: string) => {
    setLoadingAction(true);
    try {
      const url = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
      const res = await fetch(`${url}/api/actions/mark-absent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${auth.token}`,
        },
        body: JSON.stringify({ studentId }),
      });
      if (!res.ok) {
        const data = await res.json();
        alert(`Error: ${data.error}`);
      } else {
        setAbsentConfirm(null);
      }
    } catch (err: unknown) {
      alert(`Network error: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setLoadingAction(false);
    }
  };

  const handleAbsentClick = (id: string) => {
    if (absentConfirm === id) {
      handleMarkAbsent(id);
    } else {
      setAbsentConfirm(id);
      setTimeout(() => setAbsentConfirm(null), 3000);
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
          'Authorization': `Bearer ${auth.token}`,
        },
        body: JSON.stringify({
          panelId: panel.id,
          studentId: panel.currentStudentId,
          result,
          notes: resultNotes,
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        alert(`Error: ${data.error}`);
      } else {
        setResultNotes('');
      }
    } catch (err: unknown) {
      alert(`Network error: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setLoadingAction(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 flex flex-col font-sans selection:bg-cyan-900 selection:text-cyan-50 relative">
      <div className="absolute inset-0 pointer-events-none z-0 bg-ops-grid" />
      <div className="relative z-10 flex flex-col min-h-screen">
        <NavBar
          role="spc"
          label={panel?.label || 'SPC Console'}
          sublabel={driveState?.drive?.name ? `${driveState.drive.name} · OPERATIONAL` : 'OPERATIONAL'}
          displayHref={driveState?.drive?.id ? `/display?driveId=${driveState.drive.id}` : '/display'}
        />

        {connectionState !== 'connected' && (
          <div className="flex items-center gap-3 px-8 py-3 bg-amber-500 text-[#09090b] text-xs font-mono uppercase tracking-widest font-bold shrink-0">
            <RefreshCcw className="animate-spin shrink-0" size={14} />
            <span>Reconnecting to Telemetry Server...</span>
          </div>
        )}

        <main className="flex-1 flex flex-col items-center justify-center p-8 relative">
          <div className="w-full max-w-md space-y-6 relative z-10">
            {!panel ? (
              <div className="text-center">
                <div className="inline-flex items-center gap-2 text-zinc-600 font-mono text-xs uppercase tracking-widest animate-pulse">
                  <RefreshCcw size={14} className="animate-spin" />
                  Awaiting Initial State Sync
                </div>
              </div>
            ) : (
              <>
                {/* Status card - Operational Flat Style (No blur) */}
                <div className={`p-8 border-l-4 border-y border-r transition-colors duration-300 relative ${panel.status === 'busy'
                  ? 'bg-zinc-950 border-l-[#06B6D4] border-y-zinc-800 border-r-zinc-800'
                  : 'bg-zinc-950 border-zinc-800'
                  }`}>
                  {panel.status === 'busy' && (
                    <div className="absolute top-0 left-0 w-[4px] h-full bg-[#06B6D4]" />
                  )}
                  <div className="text-[10px] font-mono text-zinc-500 uppercase tracking-widest mb-3">Active Candidate</div>
                  <div className="text-6xl font-bold tracking-tight mb-2">
                    {activeStudent?.rollNo || panel.currentStudentId || <span className="text-zinc-700 font-mono tracking-normal">AWAITING</span>}
                  </div>
                  {activeStudent?.name && (
                    <div className="text-lg font-medium text-zinc-300 mb-3">{activeStudent.name}</div>
                  )}
                  <div className={`text-xs font-mono uppercase tracking-widest font-bold ${panel.status === 'busy' ? 'text-[#06B6D4]' : 'text-zinc-500'
                    }`}>
                    {panel.status === 'busy' ? '[ INTERVIEW ACTIVE ]' : '[ PANEL IDLE ]'}
                  </div>
                </div>

                {/* Actions */}
                {panel.status === 'idle' ? (
                  <div className="w-full py-8 border border-zinc-800 bg-[#09090b] text-zinc-600 text-lg font-mono tracking-tight flex flex-col items-center justify-center gap-3">
                    <UserPlus size={36} strokeWidth={2} />
                    <span>Waiting for Interviewer to Call Next</span>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <textarea
                      value={resultNotes}
                      onChange={e => setResultNotes(e.target.value)}
                      placeholder="Enter internal notes (optional)..."
                      className="w-full bg-zinc-950 border border-zinc-800 p-4 text-zinc-100 placeholder-zinc-600 focus:border-[#06B6D4] focus:outline-none resize-none text-sm font-sans transition-colors"
                      rows={3}
                    />
                    <div className="grid grid-cols-2 gap-4">
                      <button
                        onClick={() => handleRecordResult('shortlisted')}
                        disabled={loadingAction}
                        className="py-6 bg-zinc-900 border border-emerald-900 hover:bg-emerald-950 hover:border-emerald-600 text-emerald-500 text-lg font-bold flex flex-col items-center gap-2 transition-all disabled:opacity-40"
                      >
                        <CheckCircle2 size={28} strokeWidth={2.5} />
                        Shortlist
                      </button>
                      <button
                        onClick={() => handleRecordResult('rejected')}
                        disabled={loadingAction}
                        className="py-6 bg-zinc-900 border border-red-900 hover:bg-red-950 hover:border-red-600 text-red-500 text-lg font-bold flex flex-col items-center gap-2 transition-all disabled:opacity-40"
                      >
                        <XCircle size={28} strokeWidth={2.5} />
                        Reject
                      </button>
                    </div>
                    <button
                      onClick={() => handleRecordResult('on_hold')}
                      disabled={loadingAction}
                      className="w-full py-5 bg-zinc-900 border border-[#f97316]/50 hover:bg-[#f97316]/20 hover:border-[#f97316] text-[#f97316] text-base font-bold flex items-center justify-center gap-3 transition-all disabled:opacity-40"
                    >
                      <PauseCircle size={22} strokeWidth={2.5} />
                      Mark On-Hold
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          {/* SPC Queue View (Mobile Card Layout & Search) */}
          {panel && (
            <div className="w-full max-w-4xl mt-12 mb-8 z-10">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
                <div>
                  <h3 className="text-xl font-bold tracking-tight text-white flex items-center gap-3">
                    Waiting Queue
                    <span className="bg-[#06B6D4]/20 text-[#06B6D4] text-xs px-2 py-0.5 rounded border border-[#06B6D4]/30">
                      {waitingQueue.length}
                    </span>
                  </h3>
                </div>
                <input
                  type="text"
                  placeholder="Search by name or roll..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full sm:w-64 bg-zinc-950 border border-zinc-800 px-4 py-2 text-sm text-zinc-100 placeholder-zinc-600 focus:border-[#06B6D4] focus:outline-none transition-colors font-mono"
                />
              </div>

              {waitingQueue.length > 500 && (
                <div className="bg-amber-500/10 border border-amber-500/30 text-amber-500 px-4 py-3 text-sm font-bold mb-6 flex items-center gap-2">
                  <AlertCircle size={16} />
                  Warning: 500+ students in queue. Virtualization recommended for performance.
                </div>
              )}

              {filteredQueue.length === 0 ? (
                <div className="text-center py-10 border border-zinc-800 bg-zinc-950 text-zinc-500 text-sm font-mono">
                  {searchQuery ? 'No matching candidates.' : 'Queue is empty.'}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredQueue.slice(0, 50).map((s, idx) => (
                    <div key={s.id} className="bg-zinc-950 border border-zinc-800 p-4 hover:border-zinc-700 transition-colors flex flex-col justify-between">
                      <div>
                        <div className="text-zinc-500 text-[10px] font-mono mb-1">POS {idx + 1}</div>
                        <div className="text-xl font-bold text-white mb-1">{s.name}</div>
                        <div className="text-zinc-400 text-xs font-mono">{s.rollNo}</div>
                      </div>
                      <div className="mt-4 pt-3 border-t border-zinc-800 flex justify-end">
                        <button
                          onClick={() => handleAbsentClick(s.id)}
                          disabled={loadingAction}
                          className={`px-3 py-1 text-xs font-bold border transition-colors ${absentConfirm === s.id
                            ? 'bg-red-600 border-red-500 text-white animate-pulse'
                            : 'bg-red-950/30 border-red-900/50 text-red-500 hover:bg-red-900'
                            }`}
                        >
                          {absentConfirm === s.id ? 'Confirm Absent' : 'Mark Absent'}
                        </button>
                      </div>
                    </div>
                  ))}
                  {filteredQueue.length > 50 && (
                    <div className="col-span-full text-center py-4 text-zinc-500 text-xs font-mono">
                      Showing top 50 matches. Use search to find specific candidates.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
