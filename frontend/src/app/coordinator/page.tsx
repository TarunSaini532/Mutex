'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppStore } from '@/store';
import { Plus, Clock, PlayCircle, CheckCircle, LogOut } from 'lucide-react';

interface DriveSummaryItem {
  id: string;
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

  useEffect(() => {
    if (!_hasHydrated) return;
    if (!auth.token || auth.role !== 'coordinator') {
      router.push('/staff/login');
      return;
    }

    let cancelled = false;
    async function loadDrives() {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/setup/drives`, {
        headers: { Authorization: `Bearer ${auth.token}` }
      });
      if (cancelled) return;
      if (res.ok) {
        const data = await res.json();
        if (!cancelled) setDrives(data.data);
      }
    }

    void loadDrives();
    return () => {
      cancelled = true;
    };
  }, [auth.token, auth.role, router, _hasHydrated]);

  const startNewDrive = async () => {
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/setup/drives`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.token}` },
      body: JSON.stringify({ date: new Date().toISOString() })
    });
    if (res.ok) {
      const data = await res.json();
      router.push(`/coordinator/drive/${data.data.id}`);
    } else {
      const errorData = await res.json().catch(() => null);
      alert(errorData?.error || 'Failed to create drive. A live drive may already exist.');
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('mutex_token');
    document.cookie = 'mutex_token=; path=/; max-age=0; SameSite=Lax';
    logout();
    router.push('/staff/login');
  };

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-300 p-10 font-sans">
      <header className="mb-10 flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold text-white">Drive Management</h1>
          <p className="text-zinc-500 font-mono text-xs uppercase tracking-widest mt-1">Master Control</p>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={startNewDrive} className="flex items-center gap-2 bg-[#06B6D4] text-black px-4 py-2 text-sm font-bold hover:bg-cyan-400">
            <Plus size={16} /> New Drive
          </button>
          <button onClick={handleLogout} className="flex items-center gap-2 border border-zinc-800 px-3 py-2 text-xs font-mono uppercase tracking-widest text-zinc-400 hover:text-white">
            <LogOut size={14} /> Logout
          </button>
        </div>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {drives.map(drive => (
          <div key={drive.id} onClick={() => router.push(`/coordinator/drive/${drive.id}`)} className="bg-zinc-900 border border-zinc-800 p-6 cursor-pointer hover:border-[#06B6D4]/50 transition-colors">
            <div className="flex justify-between items-start mb-4">
              <div className="text-white font-medium">{new Date(drive.date).toLocaleDateString()}</div>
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
          </div>
        ))}
      </div>
    </div>
  );
}
