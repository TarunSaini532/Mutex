'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAppStore } from '@/store';
import {
  Building2,
  CheckCircle2,
  Clock,
  Maximize2,
  Minimize2,
  PauseCircle,
  Radio,
  RefreshCcw,
  Shield,
  Users,
} from 'lucide-react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: (string | undefined | null | false)[]) {
  return twMerge(clsx(inputs));
}

function formatElapsed(isoString?: string | null, nowMs?: number): string | null {
  if (!isoString || !nowMs) return null;
  const started = new Date(isoString).getTime();
  if (Number.isNaN(started)) return null;
  const diffSec = Math.max(0, Math.floor((nowMs - started) / 1000));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
}

export default function DisplayBoard() {
  const { auth, driveState, connectionState, _hasHydrated, setSelectedDisplayDriveId } = useAppStore();
  const router = useRouter();
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Sync URL ?driveId=... with Zustand selectedDisplayDriveId
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const urlDriveId = params.get('driveId');
    setSelectedDisplayDriveId(urlDriveId);
    return () => {
      setSelectedDisplayDriveId(null);
    };
  }, [setSelectedDisplayDriveId]);

  useEffect(() => {
    if (_hasHydrated && (!auth.token || (auth.role !== 'coordinator' && auth.role !== 'readonly' && auth.role !== 'spc'))) {
      const currentSearch = typeof window !== 'undefined' ? window.location.search : '';
      const target = encodeURIComponent(`/display${currentSearch}`);
      router.push(`/staff/login?redirect=${target}`);
    }
  }, [auth, router, _hasHydrated]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const handleDriveSelect = (nextDriveId: string) => {
    setSelectedDisplayDriveId(nextDriveId || null);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (nextDriveId) {
        url.searchParams.set('driveId', nextDriveId);
      } else {
        url.searchParams.delete('driveId');
      }
      window.history.replaceState({}, '', url.toString());
    }
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen rejection if user/environment denies it
    }
  };

  const activeDrive = driveState?.drive || null;
  const availableDrives = useMemo(() => driveState?.drives || [], [driveState?.drives]);
  const roles = useMemo(() => driveState?.roles || [], [driveState?.roles]);
  const rounds = useMemo(() => driveState?.rounds || [], [driveState?.rounds]);
  const panels = useMemo(() => driveState?.panels || [], [driveState?.panels]);
  const students = useMemo(() => driveState?.students || null, [driveState?.students]);
  const queueStats = useMemo(() => driveState?.queueStats || [], [driveState?.queueStats]);

  const studentById = useMemo(() => {
    const map = new Map<string, NonNullable<typeof students>[number]>();
    (students || []).forEach((s) => map.set(s.id, s));
    return map;
  }, [students]);

  const roleById = useMemo(() => new Map(roles.map((r) => [r.id, r])), [roles]);

  if (!_hasHydrated || !auth.token) return null;

  const isReadOnly = auth.role === 'readonly' || students === null;
  const activePanels = panels.filter((p) => p.active);
  const busyPanels = activePanels.filter((p) => p.status === 'busy' && (Boolean(p.currentStudentId) || isReadOnly));
  const idleOrPausedPanels = activePanels.filter((p) => p.status !== 'busy');

  const aggregateCounts = queueStats.reduce(
    (acc, stat) => {
      acc.waiting += stat.waitingCount;
      acc.inProgress += stat.inProgressCount;
      acc.onHold += stat.onHoldCount;
      acc.shortlisted += stat.shortlistedCount;
      acc.rejected += stat.rejectedCount;
      return acc;
    },
    { waiting: 0, inProgress: 0, onHold: 0, shortlisted: 0, rejected: 0 }
  );

  const waitingCount = students ? students.filter((s) => s.status === 'waiting').length : aggregateCounts.waiting;
  const inProgressCount = students ? students.filter((s) => s.status === 'in_progress' || s.status === 'called').length : aggregateCounts.inProgress;
  const onHoldStudents = students ? students.filter((s) => s.status === 'on_hold') : [];
  const onHoldCount = students ? onHoldStudents.length : aggregateCounts.onHold;
  const shortlistedStudents = students ? students.filter((s) => s.status === 'shortlisted') : [];
  const shortlistedCount = students ? shortlistedStudents.length : aggregateCounts.shortlisted;

  const sortedRounds = [...rounds].sort((a, b) => a.roundNumber - b.roundNumber);
  const currentTime = new Date(nowMs);

  const statusBadge =
    activeDrive?.driveStatus === 'live'
      ? { label: 'LIVE DRIVE', cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40' }
      : activeDrive?.driveStatus === 'setup'
        ? { label: 'UPCOMING SETUP', cls: 'bg-amber-500/15 text-amber-400 border-amber-500/40' }
        : activeDrive?.driveStatus === 'ended'
          ? { label: 'DRIVE CONCLUDED', cls: 'bg-zinc-800 text-zinc-300 border-zinc-700' }
          : { label: 'MONITOR', cls: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/40' };

  return (
    <div className="min-h-screen bg-[#070709] text-white flex flex-col font-sans">
      {/* Header */}
      <header className="px-6 sm:px-8 py-5 bg-zinc-950 border-b-4 border-indigo-600 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-mono font-bold uppercase tracking-[0.2em] text-indigo-400 flex items-center gap-2">
              <Radio size={14} className={activeDrive?.driveStatus === 'live' ? 'text-emerald-400 animate-pulse' : 'text-zinc-500'} />
              Holding Room Status
            </span>
            <span className={cn('text-[11px] font-mono font-bold uppercase px-2.5 py-0.5 border rounded-sm', statusBadge.cls)}>
              {statusBadge.label}
            </span>
            {isReadOnly && (
              <span className="text-[11px] font-mono uppercase px-2 py-0.5 bg-zinc-900 border border-zinc-700 text-zinc-400 flex items-center gap-1 rounded-sm">
                <Shield size={11} /> Privacy Mode
              </span>
            )}
          </div>

          <h1
            data-testid="display-company-title"
            className="text-3xl sm:text-5xl font-black tracking-tight uppercase text-white leading-none"
          >
            {activeDrive?.name || 'Campus Placement Drive'}
          </h1>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {activeDrive?.date && (
              <span className="text-xs font-mono text-zinc-400 mr-2">
                {new Date(activeDrive.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
              </span>
            )}
            {roles.map((r) => (
              <span key={r.id} className="text-[11px] font-mono uppercase tracking-wider px-2.5 py-0.5 bg-indigo-950/60 border border-indigo-700/40 text-indigo-300 rounded-sm">
                {r.name}
              </span>
            ))}
          </div>
        </div>

        {/* Company Switcher + Clock */}
        <div className="flex flex-wrap items-center gap-4 lg:justify-end">
          {availableDrives.length > 0 && (
            <div className="flex flex-col gap-1.5 min-w-[240px]">
              <label htmlFor="company-board-select" className="text-[10px] font-mono uppercase tracking-widest text-zinc-500 flex items-center gap-1.5">
                <Building2 size={12} className="text-indigo-400" /> Company Display Board
              </label>
              <select
                id="company-board-select"
                data-testid="display-company-select"
                value={activeDrive?.id || ''}
                onChange={(e) => handleDriveSelect(e.target.value)}
                className="bg-zinc-900 border border-zinc-700 text-zinc-100 text-sm font-mono px-3 py-2 rounded focus:outline-none focus:border-indigo-500"
              >
                {availableDrives.map((d) => (
                  <option key={d.id} value={d.id}>
                    {(d.name || 'Untitled Drive')} ({d.driveStatus.toUpperCase()})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleFullscreen}
              title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
              className="p-2.5 bg-zinc-900 border border-zinc-800 hover:border-zinc-600 text-zinc-400 hover:text-white rounded transition-colors"
            >
              {isFullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
            </button>
            {auth.role === 'coordinator' && (
              <Link
                href={activeDrive ? `/coordinator/drive/${activeDrive.id}` : '/coordinator'}
                className="px-3 py-2 bg-zinc-900 border border-zinc-800 hover:border-indigo-500 text-xs font-mono uppercase tracking-wider text-zinc-300 hover:text-white rounded transition-colors"
              >
                Manage Drive
              </Link>
            )}
            {auth.role === 'spc' && (
              <Link
                href="/spc"
                className="px-3 py-2 bg-zinc-900 border border-zinc-800 hover:border-indigo-500 text-xs font-mono uppercase tracking-wider text-zinc-300 hover:text-white rounded transition-colors"
              >
                SPC Desk
              </Link>
            )}
          </div>

          <div className="text-right flex flex-col items-end pl-2 border-l border-zinc-800">
            <div className="text-3xl sm:text-4xl font-mono font-bold tracking-widest text-indigo-400">
              {currentTime.toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' })}
            </div>
            {connectionState !== 'connected' ? (
              <div className="flex items-center gap-2 text-amber-500 font-bold text-xs font-mono mt-1 animate-pulse">
                <RefreshCcw size={14} className="animate-spin" />
                <span>SYNCING...</span>
              </div>
            ) : (
              <span className="text-[10px] font-mono uppercase tracking-widest text-emerald-400 mt-1">
                REAL-TIME SYNC
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Quick Company Tabs strip when multiple companies exist */}
      {availableDrives.length > 1 && (
        <div className="px-6 sm:px-8 py-2.5 bg-zinc-950/70 border-b border-zinc-800/80 flex items-center gap-2 overflow-x-auto">
          <span className="text-[10px] font-mono uppercase tracking-widest text-zinc-500 mr-2 shrink-0">
            Active Companies ({availableDrives.length}):
          </span>
          {availableDrives.map((d) => {
            const isSelected = d.id === activeDrive?.id;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => handleDriveSelect(d.id)}
                className={cn(
                  'px-3 py-1 text-xs font-mono rounded-sm border transition-colors shrink-0 flex items-center gap-2',
                  isSelected
                    ? 'bg-indigo-600/20 border-indigo-500 text-white font-bold'
                    : 'bg-zinc-900/60 border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                )}
              >
                <span
                  className={cn(
                    'w-2 h-2 rounded-full',
                    d.driveStatus === 'live'
                      ? 'bg-emerald-400 animate-pulse'
                      : d.driveStatus === 'setup'
                        ? 'bg-amber-400'
                        : 'bg-zinc-500'
                  )}
                />
                <span>{d.name || 'Untitled Drive'}</span>
                <span className="text-[10px] uppercase opacity-70">[{d.driveStatus}]</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Telemetry Strip */}
      {driveState && (
        <section className="px-6 sm:px-8 py-4 bg-zinc-950/40 border-b border-zinc-900 grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="bg-zinc-900/60 border border-zinc-800/80 px-4 py-2.5 rounded">
            <div className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">Active Panels</div>
            <div className="text-2xl font-mono font-bold text-white mt-0.5">
              {busyPanels.length} <span className="text-sm text-zinc-500">/ {activePanels.length || panels.length}</span>
            </div>
          </div>
          <div className="bg-zinc-900/60 border border-zinc-800/80 px-4 py-2.5 rounded">
            <div className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">Waiting in Queue</div>
            <div className="text-2xl font-mono font-bold text-cyan-400 mt-0.5">{waitingCount}</div>
          </div>
          <div className="bg-zinc-900/60 border border-zinc-800/80 px-4 py-2.5 rounded">
            <div className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">In Interview</div>
            <div className="text-2xl font-mono font-bold text-emerald-400 mt-0.5">{inProgressCount}</div>
          </div>
          <div className="bg-zinc-900/60 border border-zinc-800/80 px-4 py-2.5 rounded">
            <div className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">On Hold</div>
            <div className="text-2xl font-mono font-bold text-amber-400 mt-0.5">{onHoldCount}</div>
          </div>
          <div className="bg-zinc-900/60 border border-zinc-800/80 px-4 py-2.5 rounded col-span-2 sm:col-span-1">
            <div className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">Shortlisted</div>
            <div className="text-2xl font-mono font-bold text-indigo-400 mt-0.5">{shortlistedCount}</div>
          </div>
        </section>
      )}

      {/* Main Board */}
      <main className="flex-1 p-6 sm:p-8 space-y-8">
        {!driveState ? (
          <div className="flex h-64 items-center justify-center">
            <span className="text-4xl font-mono text-zinc-600 animate-pulse">LOADING FLIGHT BOARD...</span>
          </div>
        ) : activeDrive?.driveStatus === 'ended' ? (
          /* ENDED DRIVE SUMMARY BOARD */
          <div className="space-y-8">
            <div className="bg-zinc-900/80 border border-zinc-800 rounded-lg p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs font-mono uppercase tracking-widest text-zinc-400">Drive Completed</div>
                <h2 className="text-2xl font-bold text-white mt-1">
                  {activeDrive.name || 'Drive'} — Final Selection Roll Call
                </h2>
              </div>
              <div className="flex items-center gap-4 text-sm font-mono">
                <span className="px-3 py-1 bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 rounded">
                  {shortlistedCount} Selected
                </span>
                <span className="px-3 py-1 bg-zinc-800 border border-zinc-700 text-zinc-300 rounded">
                  {sortedRounds.length} Rounds Completed
                </span>
              </div>
            </div>

            {shortlistedStudents.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {shortlistedStudents.map((s) => (
                  <div key={s.id} className="p-6 border-l-8 border-emerald-500 rounded bg-zinc-900 shadow-xl">
                    <div className="flex items-center justify-between text-xs font-mono uppercase tracking-widest text-emerald-400 mb-2">
                      <span>SELECTED</span>
                      <span>{s.roleId ? roleById.get(s.roleId)?.name : ''}</span>
                    </div>
                    <div className="text-4xl font-black tracking-tight text-white">{s.rollNo}</div>
                    <div className="text-lg font-medium text-zinc-300 mt-1">{s.name}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex h-40 items-center justify-center border border-dashed border-zinc-800 rounded">
                <span className="text-2xl font-bold text-zinc-600 uppercase">No active interviews</span>
              </div>
            )}
          </div>
        ) : (
          /* LIVE / SETUP DRIVE BOARD */
          <>
            {/* Section 1: Now Interviewing / Panel Desks */}
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-mono uppercase tracking-widest text-zinc-400 flex items-center gap-2">
                  <CheckCircle2 size={16} className="text-emerald-400" />
                  Now Interviewing ({busyPanels.length} Active)
                </h2>
                {idleOrPausedPanels.length > 0 && (
                  <span className="text-xs font-mono text-zinc-500">
                    {idleOrPausedPanels.filter((p) => p.status === 'idle').length} Idle ·{' '}
                    {idleOrPausedPanels.filter((p) => p.status === 'paused').length} Paused
                  </span>
                )}
              </div>

              {busyPanels.length === 0 ? (
                <div
                  data-testid="display-active-panels"
                  className="flex h-36 items-center justify-center border border-dashed border-zinc-800 rounded-lg bg-zinc-950/50"
                >
                  <span className="text-2xl sm:text-3xl font-bold text-zinc-600 uppercase">No active interviews</span>
                </div>
              ) : (
                <div
                  data-testid="display-active-panels"
                  className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 auto-rows-max"
                >
                  {busyPanels.map((panel) => {
                    const activeStudent = panel.currentStudentId ? studentById.get(panel.currentStudentId) : undefined;
                    const displayRollOrStatus = isReadOnly
                      ? 'OCCUPIED'
                      : activeStudent?.rollNo || panel.currentStudentId || 'ACTIVE';
                    const elapsed = formatElapsed(activeStudent?.panelJoinedAt, nowMs);

                    return (
                      <div
                        key={panel.id}
                        className="p-6 border-l-8 border-emerald-500 rounded bg-zinc-900 shadow-2xl transition-colors duration-500 flex flex-col justify-between gap-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-zinc-300 font-bold text-xl uppercase tracking-wider">
                              {panel.label}
                            </div>
                            <div className="text-xs font-mono text-indigo-300 mt-0.5">
                              {[panel.role?.name, panel.round ? `R${panel.round.roundNumber}: ${panel.round.name}` : null]
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
                          </div>
                          {elapsed && (
                            <span className="text-xs font-mono px-2 py-1 bg-zinc-950 border border-zinc-800 text-emerald-400 rounded flex items-center gap-1 shrink-0">
                              <Clock size={12} /> {elapsed}
                            </span>
                          )}
                        </div>

                        <div>
                          <div className="text-5xl sm:text-6xl font-black tracking-tight text-white">
                            {displayRollOrStatus}
                          </div>
                          {!isReadOnly && activeStudent?.name && (
                            <div className="text-lg font-medium text-zinc-300 mt-1">{activeStudent.name}</div>
                          )}
                        </div>

                        <div className="text-sm font-mono font-bold uppercase tracking-widest text-emerald-400">
                          IN PROGRESS — INTERVIEW ROOM
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Idle / Paused Panels strip */}
              {idleOrPausedPanels.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                  {idleOrPausedPanels.map((panel) => (
                    <div
                      key={panel.id}
                      className={cn(
                        'px-4 py-3 rounded border bg-zinc-950/70 flex items-center justify-between gap-3',
                        panel.status === 'paused' ? 'border-amber-800/50' : 'border-zinc-800'
                      )}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-zinc-200 truncate">{panel.label}</div>
                        <div className="text-[11px] font-mono text-zinc-500 truncate">
                          {panel.round ? `R${panel.round.roundNumber}: ${panel.round.name}` : 'Unassigned'}
                        </div>
                      </div>
                      <span
                        className={cn(
                          'text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded shrink-0 border',
                          panel.status === 'paused'
                            ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                            : 'bg-zinc-900 text-cyan-400 border-cyan-500/30'
                        )}
                      >
                        {panel.status === 'paused' ? 'PAUSED' : 'READY'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Section 2: Holding Room Waiting Queue by Round */}
            <section data-testid="display-waiting-queue" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-mono uppercase tracking-widest text-zinc-400 flex items-center gap-2">
                  <Users size={16} className="text-cyan-400" />
                  Holding Room Waiting Queue ({waitingCount} Waiting)
                </h2>
                <span className="text-xs font-mono text-zinc-500">
                  Ordered FIFO — Next candidates called automatically
                </span>
              </div>

              {isReadOnly ? (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {sortedRounds.map((round) => {
                    const stat = queueStats.find((qs) => qs.roundId === round.id);
                    const count = stat?.waitingCount ?? 0;
                    const activeInRound = stat?.inProgressCount ?? 0;
                    return (
                      <div key={round.id} className="bg-zinc-900/70 border border-zinc-800 rounded p-4">
                        <div className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">
                          Round {round.roundNumber} · {roleById.get(round.roleId)?.name}
                        </div>
                        <div className="text-lg font-bold text-white mt-0.5">{round.name}</div>
                        <div className="mt-3 flex items-center gap-3 text-xs font-mono">
                          <span className="text-cyan-400 font-bold">{count} waiting</span>
                          <span className="text-emerald-400">{activeInRound} interviewing</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-5">
                  {sortedRounds.map((round) => {
                    const roundWaiting = (students || [])
                      .filter((s) => s.status === 'waiting' && s.currentRoundId === round.id)
                      .sort(
                        (a, b) =>
                          new Date(a.updatedAt || 0).getTime() - new Date(b.updatedAt || 0).getTime() ||
                          a.rollNo.localeCompare(b.rollNo)
                      );

                    if (roundWaiting.length === 0) return null;

                    return (
                      <div key={round.id} className="bg-zinc-950/70 border border-zinc-800 rounded-lg p-5 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 pb-3">
                          <div>
                            <span className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">
                              Round {round.roundNumber} {round.roleId ? `· ${roleById.get(round.roleId)?.name}` : ''}
                            </span>
                            <h3 className="text-lg font-bold text-white">{round.name}</h3>
                          </div>
                          <span className="px-2.5 py-1 bg-cyan-500/15 border border-cyan-500/30 text-cyan-400 text-xs font-mono font-bold rounded">
                            {roundWaiting.length} IN QUEUE
                          </span>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3">
                          {roundWaiting.slice(0, 15).map((s, idx) => (
                            <div
                              key={s.id}
                              className={cn(
                                'p-3.5 rounded border flex flex-col justify-between gap-1.5',
                                idx === 0
                                  ? 'bg-cyan-950/30 border-cyan-500/60 shadow-lg'
                                  : 'bg-zinc-900/70 border-zinc-800'
                              )}
                            >
                              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider">
                                <span className={idx === 0 ? 'text-cyan-400 font-bold' : 'text-zinc-500'}>
                                  POS #{idx + 1}
                                </span>
                                {idx === 0 && (
                                  <span className="px-1.5 py-0.5 bg-cyan-500 text-black font-bold rounded-sm">
                                    UP NEXT
                                  </span>
                                )}
                              </div>
                              <div className="text-xl font-black tracking-tight text-white">{s.rollNo}</div>
                              <div className="text-xs text-zinc-400 truncate">{s.name}</div>
                            </div>
                          ))}
                        </div>
                        {roundWaiting.length > 15 && (
                          <div className="text-xs font-mono text-zinc-500 text-right">
                            +{roundWaiting.length - 15} more candidates waiting in queue
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {onHoldStudents.length > 0 && (
                    <div className="bg-amber-950/20 border border-amber-800/40 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-amber-400 font-mono text-xs uppercase tracking-wider font-bold">
                        <PauseCircle size={16} />
                        On Hold / Pending Verification ({onHoldStudents.length})
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {onHoldStudents.map((s) => (
                          <span
                            key={s.id}
                            className="px-2.5 py-1 bg-zinc-900 border border-amber-700/40 text-xs font-mono text-amber-200 rounded"
                          >
                            {s.rollNo} · {s.name}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
