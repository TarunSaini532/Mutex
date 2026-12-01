'use client';
import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAppStore } from '@/store';
import SetupTab, { InitialDriveData } from '../../SetupTab';
import ResultsTab from '../../ResultsTab';

export default function DriveDetailView() {
  const params = useParams();
  const router = useRouter();
  const { auth, _hasHydrated } = useAppStore();
  const [activeTab, setActiveTab] = useState('setup');
  const [driveData, setDriveData] = useState<InitialDriveData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    if (!_hasHydrated) return;
    if (!auth.token || auth.role !== 'coordinator') {
      router.push('/staff/login');
      return;
    }

    let cancelled = false;
    async function loadDriveData() {
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/setup/drives`, {
          headers: { Authorization: `Bearer ${auth.token}` }
        });
        if (cancelled) return;
        if (res.ok) {
          const { data } = await res.json();
          const drive = data.find((d: InitialDriveData) => d.id === params.id);
          if (!cancelled) {
            if (drive) setDriveData(drive);
            setLoadError('');
          }
        } else {
          const errData = await res.json().catch(() => null);
          if (!cancelled) setLoadError(errData?.error || `Failed to load drive (HTTP ${res.status})`);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Unable to reach backend server.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadDriveData();
    return () => {
      cancelled = true;
    };
  }, [auth.token, auth.role, router, _hasHydrated, params.id, reloadCount]);

  if (!_hasHydrated || !auth.token || auth.role !== 'coordinator' || loading) {
    return <div className="min-h-screen bg-[#09090b] p-10 text-zinc-500 font-mono">Loading drive data...</div>;
  }
  if (loadError) {
    return (
      <div className="min-h-screen bg-[#09090b] p-10 text-red-400 font-mono space-y-4">
        <div>Failed to load drive: {loadError}</div>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setLoadError('');
              setReloadCount((c) => c + 1);
            }}
            className="px-3 py-1.5 bg-red-950 border border-red-800 rounded text-xs uppercase"
          >
            Retry
          </button>
          <button
            type="button"
            onClick={() => router.push('/coordinator')}
            className="px-3 py-1.5 bg-zinc-900 border border-zinc-700 text-zinc-300 rounded text-xs uppercase"
          >
            Back to All Drives
          </button>
        </div>
      </div>
    );
  }
  if (!driveData) return <div className="min-h-screen bg-[#09090b] p-10 text-red-500 font-mono">Drive not found.</div>;

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-300 flex font-sans">
      <aside className="w-64 bg-black/60 border-r border-white/5 p-4 flex flex-col gap-2">
        <button onClick={() => router.push('/coordinator')} className="text-zinc-500 text-xs mb-4 hover:text-white text-left">← Back to All Drives</button>
        <div className="mb-4 px-2 py-2 border border-white/5 rounded bg-white/[0.02]">
          <div className="text-white font-medium text-sm truncate">{driveData.name || 'Untitled Drive'}</div>
          <div className="text-[10px] font-mono uppercase tracking-widest text-zinc-500 mt-0.5">{driveData.driveStatus}</div>
        </div>
        <button onClick={() => setActiveTab('setup')} className={`px-3 py-2 text-left text-sm ${activeTab === 'setup' ? 'bg-[#06B6D4]/20 text-[#06B6D4]' : 'text-zinc-400'}`}>System Setup</button>
        {(driveData.driveStatus === 'ended' || driveData.driveStatus === 'live') && (
          <button onClick={() => setActiveTab('results')} className={`px-3 py-2 text-left text-sm ${activeTab === 'results' ? 'bg-[#06B6D4]/20 text-[#06B6D4]' : 'text-zinc-400'}`}>Results & Summaries</button>
        )}
        <button
          type="button"
          onClick={() => router.push(`/display?driveId=${driveData.id}`)}
          className="mt-2 px-3 py-2 text-left text-xs font-mono uppercase tracking-wider border border-indigo-800/50 bg-indigo-950/30 text-indigo-300 hover:text-white hover:border-indigo-500 transition-colors"
        >
          Open Display Board ↗
        </button>
      </aside>
      <main className="flex-1 p-10 overflow-y-auto">
        {activeTab === 'setup' && <SetupTab key={driveData.id} driveId={params.id as string} driveStatus={driveData.driveStatus} initialDriveData={driveData} />}
        {activeTab === 'results' && <ResultsTab driveId={params.id as string} />}
      </main>
    </div>
  );
}
