'use client';

import { useCallback, useEffect, useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useAppStore } from '@/store';
import { NavBar } from '@/components/NavBar';
import { RefreshCcw, X } from 'lucide-react';

interface StudentReviewRecord {
  id: string;
  roundId: string;
  rating?: number | null;
  tags?: string[];
  notes?: string | null;
}

interface ActiveStudentDetail {
  id: string;
  name: string;
  rollNo: string;
  reviews?: StudentReviewRecord[];
}

interface UpNextCandidate {
  id: string;
  name: string;
  rollNo: string;
}

interface PanelContextInfo {
  panelLabel?: string | null;
  company?: string | null;
  driveName?: string | null;
  roleName?: string | null;
  roundName?: string | null;
  roundNumber?: number | null;
}

export default function InterviewerDashboard() {
  const router = useRouter();
  const { auth, _hasHydrated } = useAppStore();

  const [student, setStudent] = useState<ActiveStudentDetail | null>(null);
  const [upNext, setUpNext] = useState<UpNextCandidate[]>([]);
  const [panelStatus, setPanelStatus] = useState<string>('idle');
  const [panelContext, setPanelContext] = useState<PanelContextInfo | null>(null);
  const [pendingStudents, setPendingStudents] = useState<UpNextCandidate[]>([]);
  const [showPending, setShowPending] = useState(false);
  const [warningMsg, setWarningMsg] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tags, setTags] = useState('');
  const [rating, setRating] = useState<number | ''>('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');

  type ResultType = 'pass' | 'reject' | 'hold';
  const [pendingConfirm, setPendingConfirm] = useState<ResultType | null>(null);
  const [parkedConfirm, setParkedConfirm] = useState<{ id: string, result: 'pass' | 'reject' } | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const buttonContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!pendingConfirm) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (buttonContainerRef.current && !buttonContainerRef.current.contains(e.target as Node)) {
        setPendingConfirm(null);
        setParkedConfirm(null);
        if (timerRef.current) clearTimeout(timerRef.current);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [pendingConfirm]);

  const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

  const fetchCurrentStudent = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/api/interviewer/current-student?t=${Date.now()}`, {
        headers: { 'Authorization': `Bearer ${auth.token}` },
        cache: 'no-store'
      });
      if (!res.ok) throw new Error('Failed to fetch current student');
      const json = await res.json();
      setPanelStatus(json.panelStatus || 'idle');
      setUpNext(json.upNext || []);
      if (json.panelContext) setPanelContext(json.panelContext);
      setTimeout(() => {
        setStudent((prev) => {
          if (prev?.id !== json.data?.id) {
            setTags(''); setRating(''); setNotes(''); setSuccessMsg('');
          }
          return json.data;
        });
      }, 0);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to fetch current student');
    } finally {
      setLoading(false);
    }
  }, [API_URL, auth.token]);

  const fetchPendingDecisions = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/api/interviewer/pending-decisions`, {
        headers: { 'Authorization': `Bearer ${auth.token}` },
        cache: 'no-store'
      });
      if (res.ok) {
        const json = await res.json();
        setPendingStudents(json.data || []);
      }
    } catch {
      // Ignore transient network poll failures
    }
  }, [API_URL, auth.token]);

  useEffect(() => {
    if (!_hasHydrated) return;
    if (auth.role !== 'interviewer') {
      router.replace('/interviewer/login');
      return;
    }
    const initTimer = setTimeout(() => {
      void fetchCurrentStudent();
      void fetchPendingDecisions();
    }, 0);
    const interval = setInterval(() => {
      void fetchCurrentStudent();
      void fetchPendingDecisions();
    }, 5000);
    return () => {
      clearTimeout(initTimer);
      clearInterval(interval);
    };
  }, [auth.role, _hasHydrated, router, fetchCurrentStudent, fetchPendingDecisions]);

  const handleActionClick = (result: ResultType) => {
    if (pendingConfirm !== result) {
      // First click: start confirmation
      if (timerRef.current) clearTimeout(timerRef.current);
      setPendingConfirm(result);
      timerRef.current = setTimeout(() => {
        setPendingConfirm(null);
      }, 3000);
    } else {
      // Second click: confirmed
      if (timerRef.current) clearTimeout(timerRef.current);
      setPendingConfirm(null);
      handleReviewSubmit(result);
    }
  };
  
  const cancelConfirmation = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (timerRef.current) clearTimeout(timerRef.current);
    setPendingConfirm(null);
  };

  const handleReviewSubmit = async (result: 'pass' | 'reject' | 'hold') => {
    if (!student) return;
    setSubmitting(true);
    setSuccessMsg('');
    setError('');

    try {
      const res = await fetch(`${API_URL}/api/actions/recordResult`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${auth.token}`,
        },
        body: JSON.stringify({
          panelId: auth.panelId,
          studentId: student.id,
          result,
          tags: tags.split(',').map(t => t.trim()).filter(Boolean),
          rating: rating ? Number(rating) : undefined,
          notes,
        }),
      });

      if (!res.ok) {
        const json = await res.json();
        throw new Error(json.error || 'Failed to submit review');
      }
      setSuccessMsg('Evaluation submitted successfully.');
      await fetchCurrentStudent(); // refresh
      await fetchPendingDecisions(); // refresh parked if any were added
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to submit review');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTogglePause = async () => {
    setSubmitting(true);
    setWarningMsg('');
    setError('');
    try {
      const res = await fetch(`${API_URL}/api/interviewer/toggle-pause`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${auth.token}` }
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to toggle pause');
      }
      setPanelStatus(data.panelStatus);
      if (data.warning) setWarningMsg(data.warning);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to submit review');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResolveParked = async (studentId: string, result: 'pass' | 'reject') => {
    setSubmitting(true);
    setWarningMsg('');
    setError('');
    try {
      const res = await fetch(`${API_URL}/api/interviewer/resolve-held/${studentId}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${auth.token}`,
        },
        body: JSON.stringify({ result })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to resolve candidate');
      }
      setSuccessMsg('Candidate resolved successfully.');
      await fetchPendingDecisions();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to submit review');
    } finally {
      setSubmitting(false);
      setParkedConfirm(null);
    }
  };

  const handleParkedActionClick = (id: string, result: 'pass' | 'reject') => {
    if (parkedConfirm?.id !== id || parkedConfirm?.result !== result) {
      if (timerRef.current) clearTimeout(timerRef.current);
      setParkedConfirm({ id, result });
      timerRef.current = setTimeout(() => {
        setParkedConfirm(null);
      }, 3000);
    } else {
      if (timerRef.current) clearTimeout(timerRef.current);
      handleResolveParked(id, result);
    }
  };

  const cancelParkedConfirm = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (timerRef.current) clearTimeout(timerRef.current);
    setParkedConfirm(null);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#09090b] text-zinc-100 flex items-center justify-center font-sans">
        <div className="flex items-center gap-3 text-zinc-600 font-mono text-xs uppercase tracking-widest animate-pulse">
          <RefreshCcw size={14} className="animate-spin" />
          Synchronizing Panel Data...
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 flex flex-col font-sans selection:bg-cyan-900 selection:text-cyan-50 relative">
      <div className="absolute inset-0 pointer-events-none z-0 bg-ops-grid" />
      <div className="relative z-10 flex flex-col min-h-screen">
        <NavBar
          role="interviewer"
          label={panelContext?.panelLabel || 'Interviewer Console'}
          sublabel={
            panelContext
              ? [panelContext.driveName || panelContext.company, panelContext.roundName].filter(Boolean).join(' · ')
              : `PNL.${auth.panelId?.slice(-4).toUpperCase()}`
          }
        />

        <main className="flex-1 max-w-6xl mx-auto w-full px-8 py-10 relative">
        {warningMsg && <div className="bg-[#eab308] text-black px-4 py-3 font-bold mb-6 text-sm border border-yellow-600 shadow-lg">{warningMsg}</div>}
        
        {/* Parked Candidates Badge & List */}
        {pendingStudents.length > 0 && (
          <div className="mb-8 border border-zinc-800 bg-[#0c0c0e] p-4">
            <div className="flex justify-between items-center cursor-pointer" onClick={() => setShowPending(!showPending)}>
              <h3 className="text-sm font-mono font-bold uppercase tracking-widest text-[#f97316] flex items-center gap-2">
                Parked Candidates
                <span className="bg-[#f97316]/20 border border-[#f97316]/30 text-[#f97316] px-2 py-0.5 text-[10px]">{pendingStudents.length}</span>
              </h3>
              <span className="text-zinc-500 text-xs font-mono">{showPending ? 'HIDE' : 'SHOW'}</span>
            </div>
            
            {showPending && (
              <div className="mt-4 space-y-3">
                {pendingStudents.map(ps => (
                  <div key={ps.id} className="flex justify-between items-center p-3 border border-zinc-800 bg-zinc-950">
                    <div>
                      <div className="font-bold font-mono text-white">{ps.name}</div>
                      <div className="text-xs text-zinc-500 font-mono mt-1">{ps.rollNo}</div>
                    </div>
                    <div className="flex gap-2 relative">
                      <button 
                        onClick={() => handleParkedActionClick(ps.id, 'reject')}
                        disabled={submitting}
                        className={`px-3 py-1 text-xs font-bold border transition-colors relative pr-8 ${
                          parkedConfirm?.id === ps.id && parkedConfirm?.result === 'reject'
                            ? 'bg-red-600 border-red-500 text-white animate-pulse'
                            : 'bg-red-950/30 border-red-900/50 text-red-500 hover:bg-red-900'
                        }`}
                      >
                        {parkedConfirm?.id === ps.id && parkedConfirm?.result === 'reject' ? 'Confirm Reject' : 'Reject'}
                        {parkedConfirm?.id === ps.id && parkedConfirm?.result === 'reject' && (
                          <div onClick={cancelParkedConfirm} className="absolute right-1 top-1 bottom-1 flex items-center px-1 rounded-full hover:bg-red-700">
                            <X size={12} />
                          </div>
                        )}
                      </button>
                      <button 
                        onClick={() => handleParkedActionClick(ps.id, 'pass')}
                        disabled={submitting}
                        className={`px-3 py-1 text-xs font-bold border transition-colors relative pr-8 ${
                          parkedConfirm?.id === ps.id && parkedConfirm?.result === 'pass'
                            ? 'bg-green-600 border-green-500 text-white animate-pulse'
                            : 'bg-green-950/30 border-green-900/50 text-green-500 hover:bg-green-900'
                        }`}
                      >
                        {parkedConfirm?.id === ps.id && parkedConfirm?.result === 'pass' ? 'Confirm Pass' : 'Pass'}
                        {parkedConfirm?.id === ps.id && parkedConfirm?.result === 'pass' && (
                          <div onClick={cancelParkedConfirm} className="absolute right-1 top-1 bottom-1 flex items-center px-1 rounded-full hover:bg-green-700">
                            <X size={12} />
                          </div>
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {!student ? (
          <div className="flex flex-col items-center justify-center min-h-[50vh] text-center space-y-6">
            <div className="text-zinc-600 font-mono text-xs uppercase tracking-widest animate-pulse border border-zinc-800 px-4 py-2 bg-zinc-950">
              [ NO CANDIDATE ASSIGNED ]
            </div>
            <h2 className="text-3xl font-bold text-zinc-300">Ready for next candidate</h2>

            {upNext.length > 0 && (
              <div className="w-full max-w-sm mx-auto text-left border border-zinc-800 bg-[#0c0c0e] p-4 mt-6">
                <h3 className="text-xs font-mono font-bold uppercase tracking-widest text-[#06B6D4] mb-3 border-b border-zinc-800 pb-2">Up Next</h3>
                <ul className="space-y-2">
                  {upNext.map((s) => (
                    <li key={s.id} className="flex justify-between items-center text-sm font-mono p-2 bg-zinc-950 border border-zinc-800/50">
                      <span className="text-zinc-300 truncate max-w-[150px]">{s.name}</span>
                      <span className="text-zinc-500 text-xs">{s.rollNo}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex flex-col items-center gap-4 mt-8">
              <button
                onClick={async () => {
                  setSubmitting(true);
                  setWarningMsg('');
                  setError('');
                  try {
                  const res = await fetch(`${API_URL}/api/actions/callNext`, {
                    method: 'POST',
                    headers: { 
                      'Content-Type': 'application/json',
                      'Authorization': `Bearer ${auth.token}` 
                    },
                    body: JSON.stringify({ panelId: auth.panelId })
                  });
                  console.log('Call Next Response Status:', res.status);
                  const data = await res.json();
                  console.log('Call Next Response Data:', data);
                  
                  if (!res.ok) {
                    setError(data.error || 'Failed to call next');
                  } else {
                    if (!data.studentId) {
                      setError('No eligible students in queue right now');
                    }
                    // Always try to fetch current student after calling next, in case state got out of sync
                    await fetchCurrentStudent();
                  }
                } catch (e: unknown) {
                  setError(e instanceof Error ? e.message : 'Failed to call next');
                  } finally {
                    setSubmitting(false);
                  }
                }}
                disabled={submitting || panelStatus === 'paused'}
                className={`bg-[#06B6D4] hover:bg-[#0891b2] text-[#09090b] font-bold px-8 py-4 transition-colors disabled:opacity-50 text-xl font-mono uppercase tracking-widest ${panelStatus === 'paused' ? 'opacity-50 cursor-not-allowed' : ''}`}
              >
                Call Next
              </button>
              
              <button
                onClick={handleTogglePause}
                disabled={submitting}
                className={`font-bold px-8 py-3 border transition-colors font-mono uppercase tracking-widest text-sm ${
                  panelStatus === 'paused' 
                    ? 'bg-zinc-800/50 border-zinc-500 text-zinc-300 hover:bg-zinc-800' 
                    : 'bg-zinc-950 border-zinc-700 text-zinc-500 hover:bg-zinc-900'
                }`}
              >
                {panelStatus === 'paused' ? 'Resume Panel' : 'Pause Panel (Away)'}
              </button>
            </div>
            {panelStatus === 'paused' && <div className="text-yellow-500 mt-2 font-bold text-sm">Panel is paused. Resume to call next.</div>}
            {error && <div className="text-red-500 mt-4 font-bold">{error}</div>}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
            {/* Left: candidate info + prior reviews */}
            <div className="lg:col-span-5 space-y-10">
              <div className="border-b border-zinc-800 pb-8">
                <div className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#06B6D4] mb-4">Active Candidate</div>
                <div className="text-5xl font-medium text-zinc-100 tracking-tight mb-2">{student.name}</div>
                <div className="text-xl font-mono text-zinc-500">{student.rollNo}</div>
              </div>

              {student.reviews && student.reviews.length > 0 && (
                <div>
                  <h3 className="text-xs font-mono font-bold uppercase tracking-widest text-zinc-500 mb-6">Historical Evaluations</h3>
                  <div className="space-y-4">
                    {student.reviews.map((r) => (
                      <div key={r.id} className="border border-zinc-800 bg-[#0c0c0e] p-5">
                        <div className="flex justify-between items-center mb-4">
                          <span className="text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest">
                            RND.{r.roundId?.slice(-4)}
                          </span>
                          {r.rating && <span className="text-sm font-mono text-[#06B6D4] font-bold">[{r.rating}/5]</span>}
                        </div>
                        {r.tags && r.tags.length > 0 && (
                          <div className="flex flex-wrap gap-2 mb-4">
                            {r.tags.map((t: string) => (
                              <span key={t} className="bg-zinc-800 text-zinc-300 text-[10px] font-mono uppercase tracking-widest px-2 py-1">
                                {t}
                              </span>
                            ))}
                          </div>
                        )}
                        {r.notes && <p className="text-sm text-zinc-400 font-sans leading-relaxed border-l border-zinc-700 pl-4">&ldquo;{r.notes}&rdquo;</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Right: review form */}
            <div className="lg:col-span-7">
              <div className="bg-zinc-950 border border-zinc-800 p-8">
                <h3 className="text-xs font-mono font-bold uppercase tracking-widest text-zinc-500 mb-8">Submit Panel Evaluation</h3>
                
                {error && <div className="bg-[#ef4444] text-white p-4 mb-6 text-sm font-bold">{error}</div>}
                {successMsg && <div className="bg-[#10b981]/10 border border-[#10b981]/30 text-[#10b981] p-4 mb-6 text-sm font-bold">{successMsg}</div>}

                <div className="space-y-8">
                  <div>
                    <label className="block text-xs font-mono font-bold uppercase tracking-widest text-zinc-500 mb-3">
                      Assessment Tags <span className="text-zinc-700 font-normal ml-2">CSV</span>
                    </label>
                    <input
                      type="text"
                      className="w-full bg-[#09090b] border border-zinc-800 px-4 py-3 text-zinc-100 placeholder-zinc-700 focus:border-[#06B6D4] focus:outline-none text-sm font-sans transition-colors"
                      value={tags}
                      onChange={(e) => setTags(e.target.value)}
                      placeholder="e.g. system design, weak sql, cultural fit"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-mono font-bold uppercase tracking-widest text-zinc-500 mb-3">
                      Quantitative Rating <span className="text-zinc-700 font-normal ml-2">1-5</span>
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="5"
                      className="w-full bg-[#09090b] border border-zinc-800 px-4 py-3 text-zinc-100 placeholder-zinc-700 focus:border-[#06B6D4] focus:outline-none text-sm font-sans transition-colors"
                      value={rating}
                      onChange={(e) => setRating(e.target.value ? Number(e.target.value) : '')}
                      placeholder="-"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-mono font-bold uppercase tracking-widest text-zinc-500 mb-3">
                      Qualitative Notes
                    </label>
                    <textarea
                      rows={6}
                      className="w-full bg-[#09090b] border border-zinc-800 px-4 py-3 text-zinc-100 placeholder-zinc-700 focus:border-[#06B6D4] focus:outline-none text-sm font-sans resize-none transition-colors"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Detailed evaluation of candidate performance..."
                    />
                  </div>
                  
                  <div className="grid grid-cols-3 gap-4 pt-4" ref={buttonContainerRef}>
                    <button
                      onClick={() => handleActionClick('reject')}
                      disabled={submitting}
                      className={`relative flex items-center justify-center gap-2 border font-bold px-4 py-4 transition-all duration-200 disabled:opacity-40 font-mono tracking-widest uppercase text-sm ${
                        pendingConfirm === 'reject' 
                          ? 'bg-red-600 text-white border-red-500 animate-pulse' 
                          : 'bg-zinc-900 hover:bg-red-950 border-red-900/50 text-red-500 hover:border-red-600'
                      }`}
                    >
                      {pendingConfirm === 'reject' ? 'Confirm?' : 'Reject'}
                      {pendingConfirm === 'reject' && (
                        <div onClick={cancelConfirmation} className="absolute right-2 p-1 rounded-full hover:bg-red-700">
                          <X size={14} />
                        </div>
                      )}
                    </button>
                    <button
                      onClick={() => handleActionClick('hold')}
                      disabled={submitting}
                      className={`relative flex items-center justify-center gap-2 border font-bold px-4 py-4 transition-all duration-200 disabled:opacity-40 font-mono tracking-widest uppercase text-sm ${
                        pendingConfirm === 'hold' 
                          ? 'bg-[#f97316] text-white border-[#f97316] animate-pulse' 
                          : 'bg-zinc-900 hover:bg-[#f97316]/20 border-[#f97316]/50 text-[#f97316] hover:border-[#f97316]'
                      }`}
                    >
                      {pendingConfirm === 'hold' ? 'Confirm?' : 'Hold'}
                      {pendingConfirm === 'hold' && (
                        <div onClick={cancelConfirmation} className="absolute right-2 p-1 rounded-full hover:bg-[#ea580c]">
                          <X size={14} />
                        </div>
                      )}
                    </button>
                    <button
                      onClick={() => handleActionClick('pass')}
                      disabled={submitting}
                      className={`relative flex items-center justify-center gap-2 border font-bold px-4 py-4 transition-all duration-200 disabled:opacity-40 font-mono tracking-widest uppercase text-sm ${
                        pendingConfirm === 'pass' 
                          ? 'bg-emerald-600 text-white border-emerald-500 animate-pulse' 
                          : 'bg-zinc-900 hover:bg-emerald-950 border-emerald-900/50 text-emerald-500 hover:border-emerald-600'
                      }`}
                    >
                      {pendingConfirm === 'pass' ? 'Confirm?' : 'Pass'}
                      {pendingConfirm === 'pass' && (
                        <div onClick={cancelConfirmation} className="absolute right-2 p-1 rounded-full hover:bg-emerald-700">
                          <X size={14} />
                        </div>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
        </main>
      </div>
    </div>
  );
}
