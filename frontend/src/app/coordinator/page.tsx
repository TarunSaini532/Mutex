'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppStore } from '@/store';
import { Plus, Clock, PlayCircle, CheckCircle, LogOut, Tv } from 'lucide-react';

interface DriveSummaryItem {
  id: string;
  name?: string | null;
  date: string;
  driveStatus: 'setup' | 'live' | 'ended';
  _count?: {
    students?: number;
    shortlisted?: number;
  };
}

export default function CoordinatorMasterView() {
  const { auth, _hasHydrated, logout } = useAppStore();
  const router = useRouter();
  const [drives, setDrives] = useState<DriveSummaryItem[]>([]);
  const [newDriveName, setNewDriveName] = useState('');
  const [loadError, setLoadError] = useState('');
  const [loadingDrives, setLoadingDrives] = useState(true);
  const [creatingDrive, setCreatingDrive] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    if (!_hasHydrated) return;
    if (!auth.token || auth.role !== 'coordinator') {
      router.push('/staff/login');
      return;
    }

    let cancelled = false;
    async function loadDrives() {
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/setup/drives`, {
          headers: { Authorization: `Bearer ${auth.token}` }
        });
        if (cancelled) return;
        if (res.ok) {
          const data = await res.json();
          if (!cancelled) {
            setDrives(data.data);
            setLoadError('');
          }
        } else {
          const errData = await res.json().catch(() => null);
          if (!cancelled) setLoadError(errData?.error || `Failed to load drives (HTTP ${res.status})`);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Unable to reach backend server on port 3001.');
        }
      } finally {
        if (!cancelled) setLoadingDrives(false);
      }
    }

    void loadDrives();
    return () => {
      cancelled = true;
    };
  }, [auth.token, auth.role, router, _hasHydrated, reloadCount]);

  const startNewDrive = async () => {
    if (creatingDrive) return;
    setCreatingDrive(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/setup/drives`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.token}` },
        body: JSON.stringify({
          name: newDriveName.trim() || undefined,
          date: new Date().toISOString()
        })
      });
      if (res.ok) {
        const data = await res.json();
        setNewDriveName('');
        router.push(`/coordinator/drive/${data.data.id}`);
      } else {
        const errorData = await res.json().catch(() => null);
        setLoadError(errorData?.error || 'Failed to create drive.');
      }
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : 'Unable to reach backend server.');
    } finally {
      setCreatingDrive(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('mutex_token');
    document.cookie = 'mutex_token=; path=/; max-age=0; SameSite=Lax';
    logout();
    router.push('/staff/login');
  };

  // Skip rendering form inputs/buttons during SSR so client auth hydration matches and browser extensions cannot cause mismatches
  if (!_hasHydrated || !auth.token || auth.role !== 'coordinator') {
    return (
      <div className="min-h-screen bg-[#09090b] text-zinc-500 p-10 font-mono text-sm">
        Loading Coordinator Console...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-300 p-10 font-sans">
      <header className="mb-10 flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold text-white">Drive Management</h1>
          <p className="text-zinc-500 font-mono text-xs uppercase tracking-widest mt-1">Master Control</p>
        </div>
        <div className="flex items-center gap-3">
          <input
            type="text"
            suppressHydrationWarning
            value={newDriveName}
            onChange={(e) => setNewDriveName(e.target.value)}
            data-testid="input-new-drive-name"
            placeholder="Company / Drive Name (optional)"
            className="bg-zinc-900 border border-zinc-800 px-3 py-2 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-[#06B6D4]"
          />
          <button type="button" suppressHydrationWarning disabled={creatingDrive} onClick={startNewDrive} className="flex items-center gap-2 bg-[#06B6D4] text-black px-4 py-2 text-sm font-bold hover:bg-cyan-400 disabled:opacity-50">
            <Plus size={16} /> {creatingDrive ? 'Creating...' : 'New Drive'}
          </button>
          <button type="button" suppressHydrationWarning onClick={() => router.push('/display')} className="flex items-center gap-2 border border-indigo-700/60 bg-indigo-950/30 px-3 py-2 text-xs font-mono uppercase tracking-widest text-indigo-300 hover:text-white hover:border-indigo-400">
            <Tv size={14} /> Display Board
          </button>
          <button type="button" suppressHydrationWarning onClick={handleLogout} className="flex items-center gap-2 border border-zinc-800 px-3 py-2 text-xs font-mono uppercase tracking-widest text-zinc-400 hover:text-white">
            <LogOut size={14} /> Logout
          </button>
        </div>
      </header>

      {loadError && (
        <div className="mb-6 bg-red-950/40 border border-red-900/60 text-red-300 px-4 py-3 rounded flex items-center justify-between gap-4 text-sm">
          <span>Unable to load drives: {loadError}</span>
          <button
            type="button"
            onClick={() => {
              setLoadingDrives(true);
              setLoadError('');
              setReloadCount((c) => c + 1);
            }}
            className="px-3 py-1 bg-red-900/50 hover:bg-red-800/60 text-xs font-mono uppercase rounded"
          >
            Retry
          </button>
        </div>
      )}

      {loadingDrives && drives.length === 0 && !loadError ? (
        <div className="text-zinc-500 font-mono text-sm">Loading drives...</div>
      ) : (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {drives.map(drive => (
          <div key={drive.id} onClick={() => router.push(`/coordinator/drive/${drive.id}`)} className="bg-zinc-900 border border-zinc-800 p-6 cursor-pointer hover:border-[#06B6D4]/50 transition-colors">
            <div className="flex justify-between items-start mb-4">
              <div>
                <div className="text-white font-semibold text-lg leading-tight">{drive.name || 'Untitled Drive'}</div>
                <div className="text-zinc-400 text-xs font-mono mt-1">{new Date(drive.date).toLocaleDateString()}</div>
              </div>
              {drive.driveStatus === 'live' && <span className="text-[#06B6D4] bg-[#06B6D4]/10 px-2 py-1 text-[10px] font-mono font-bold flex items-center gap-1"><PlayCircle size={12} /> LIVE</span>}
              {drive.driveStatus === 'setup' && <span className="text-amber-500 bg-amber-500/10 px-2 py-1 text-[10px] font-mono font-bold flex items-center gap-1"><Clock size={12} /> SETUP</span>}
              {drive.driveStatus === 'ended' && <span className="text-zinc-500 bg-zinc-800 px-2 py-1 text-[10px] font-mono font-bold flex items-center gap-1"><CheckCircle size={12} /> ENDED</span>}
            </div>
            <div className="text-xs text-zinc-500 font-mono mb-2">ID: {drive.id.slice(0, 8)}...</div>
            <div className="pt-4 border-t border-zinc-800/50 flex justify-between text-sm">
              <span className="text-zinc-400">Total Students:</span>
              <span className="text-white font-mono">{drive._count?.students || 0}</span>
            </div>
            <div className="flex justify-between text-sm mt-1">
              <span className="text-zinc-400">Shortlisted:</span>
              <span className="text-cyan-400 font-mono font-bold">
                {drive.driveStatus === 'ended' ? (drive._count?.shortlisted || 0) : 'In Progress'}
              </span>
            </div>
            <div className="mt-4 pt-3 border-t border-zinc-800/50 flex justify-end">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  router.push(`/display?driveId=${drive.id}`);
                }}
                className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-indigo-400 hover:text-indigo-200"
              >
                <Tv size={12} /> Open Display Board →
              </button>
            </div>
          </div>
        ))}
      </div>
      )}
    </div>
  );
}
