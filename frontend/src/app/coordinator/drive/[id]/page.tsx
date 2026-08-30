'use client';
import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAppStore } from '@/store';
import SetupTab from '../../SetupTab'; 
import LiveTelemetry from '../../LiveTelemetry';
import ResultsTab from '../../ResultsTab';

export default function DriveDetailView() {
  const params = useParams();
  const router = useRouter();
  const { auth, _hasHydrated } = useAppStore();
  const [activeTab, setActiveTab] = useState('setup');
  const [driveData, setDriveData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (_hasHydrated) {
      if (!auth.token || auth.role !== 'coordinator') {
        router.push('/staff/login');
      } else {
        fetchDriveData();
      }
    }
  }, [params.id, auth, router, _hasHydrated]);

  const fetchDriveData = async () => {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/setup/drives`, {
        headers: { Authorization: `Bearer ${auth.token}` }
      });
      if (res.ok) {
        const { data } = await res.json();
        const drive = data.find((d: any) => d.id === params.id);
        if (drive) setDriveData(drive);
      }
    } finally {
      setLoading(false);
    }
  };

  if (loading) return <div className="p-10 text-zinc-500 font-mono">Loading drive data...</div>;
  if (!driveData) return <div className="p-10 text-red-500 font-mono">Drive not found.</div>;

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-300 flex font-sans">
      <aside className="w-64 bg-black/60 border-r border-white/5 p-4 flex flex-col gap-2">
        <button onClick={() => router.push('/coordinator')} className="text-zinc-500 text-xs mb-8 hover:text-white text-left">← Back to All Drives</button>
        <button onClick={() => setActiveTab('setup')} className={`px-3 py-2 text-left text-sm ${activeTab === 'setup' ? 'bg-[#06B6D4]/20 text-[#06B6D4]' : 'text-zinc-400'}`}>System Setup</button>
        {driveData.driveStatus === 'live' && (
          <button onClick={() => setActiveTab('telemetry')} className={`px-3 py-2 text-left text-sm ${activeTab === 'telemetry' ? 'bg-[#06B6D4]/20 text-[#06B6D4]' : 'text-zinc-400'}`}>Live Telemetry</button>
        )}
        {(driveData.driveStatus === 'ended' || driveData.driveStatus === 'live') && (
          <button onClick={() => setActiveTab('results')} className={`px-3 py-2 text-left text-sm ${activeTab === 'results' ? 'bg-[#06B6D4]/20 text-[#06B6D4]' : 'text-zinc-400'}`}>Results & Summaries</button>
        )}
      </aside>
      <main className="flex-1 p-10 overflow-y-auto">
        {activeTab === 'setup' && <SetupTab driveId={params.id as string} driveStatus={driveData.driveStatus} initialDriveData={driveData} />}
        {activeTab === 'telemetry' && <LiveTelemetry driveId={params.id as string} />}
        {activeTab === 'results' && <ResultsTab driveId={params.id as string} />}
      </main>
    </div>
  );
}
