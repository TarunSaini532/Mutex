'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppStore } from '@/store';
import { LogOut, Activity, Users, Monitor, Settings } from 'lucide-react';
import { motion } from 'framer-motion';

export default function CoordinatorDashboard() {
  const { auth, driveState, connectionState, logout } = useAppStore();
  const router = useRouter();

  const [hasHydrated, setHasHydrated] = useState(false);

  useEffect(() => {
    useAppStore.persist.onFinishHydration(() => setHasHydrated(true));
    setHasHydrated(useAppStore.persist.hasHydrated());
  }, []);

  useEffect(() => {
    if (hasHydrated && (!auth.token || auth.role !== 'coordinator')) {
      router.push('/staff/login');
    }
  }, [auth, router, hasHydrated]);

  if (!auth.token || auth.role !== 'coordinator') return null;

  const handleLogout = () => {
    localStorage.removeItem('mutex_token');
    logout();
    router.push('/staff/login');
  };

  const activePanelsCount = driveState?.panels.filter(p => p.active).length || 0;
  const busyPanelsCount = driveState?.panels.filter(p => p.active && p.status === 'busy').length || 0;

  return (
    <div className="min-h-screen bg-zinc-950 text-white overflow-hidden relative font-sans">
      {/* Glassmorphic Ambient Background */}
      <div className="absolute inset-0 pointer-events-none z-0">
        <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] bg-indigo-600/20 blur-[150px] rounded-full mix-blend-screen" />
        <div className="absolute bottom-[-20%] right-[-10%] w-[60%] h-[60%] bg-fuchsia-600/10 blur-[150px] rounded-full mix-blend-screen" />
        <div className="absolute top-[40%] left-[60%] w-[30%] h-[30%] bg-blue-500/10 blur-[100px] rounded-full mix-blend-screen" />
      </div>

      <div className="relative z-10 flex h-screen">
        {/* Sidebar */}
        <aside className="w-64 bg-white/5 border-r border-white/10 backdrop-blur-xl flex flex-col">
          <div className="p-6 border-b border-white/10">
            <h1 className="text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-indigo-400 to-fuchsia-400">
              Mutex Control
            </h1>
            <p className="text-zinc-400 text-sm mt-1 flex items-center gap-2">
              <span className={`w-2 h-2 rounded-full ${connectionState === 'connected' ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]' : 'bg-red-500 animate-pulse'}`}></span>
              {connectionState === 'connected' ? 'System Live' : 'Reconnecting...'}
            </p>
          </div>

          <nav className="flex-1 p-4 space-y-2">
            {[
              { label: 'Overview', icon: Activity, active: true },
              { label: 'Students', icon: Users, active: false },
              { label: 'Panels', icon: Monitor, active: false },
              { label: 'Setup', icon: Settings, active: false },
            ].map((item) => (
              <button
                key={item.label}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-all ${
                  item.active 
                    ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-500/30 shadow-[inset_0_1px_1px_rgba(255,255,255,0.1)]' 
                    : 'text-zinc-400 hover:bg-white/5 hover:text-white'
                }`}
              >
                <item.icon size={18} />
                {item.label}
              </button>
            ))}
          </nav>

          <div className="p-4 border-t border-white/10">
            <button 
              onClick={handleLogout}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium text-red-400 hover:bg-red-500/10 transition-colors"
            >
              <LogOut size={18} />
              End Session
            </button>
          </div>
        </aside>

        {/* Main Content Area */}
        <main className="flex-1 p-8 overflow-y-auto">
          <header className="mb-8 flex justify-between items-end">
            <div>
              <h2 className="text-3xl font-bold tracking-tight mb-1">Drive Overview</h2>
              <p className="text-zinc-400">Real-time telemetry and coordination</p>
            </div>
            
            <div className="flex gap-4">
               {/* Summary Stats */}
               <div className="bg-white/5 backdrop-blur-md border border-white/10 rounded-xl p-4 min-w-[150px]">
                 <div className="text-zinc-400 text-sm mb-1">Active Panels</div>
                 <div className="text-3xl font-light">{activePanelsCount}</div>
               </div>
               <div className="bg-white/5 backdrop-blur-md border border-white/10 rounded-xl p-4 min-w-[150px]">
                 <div className="text-zinc-400 text-sm mb-1">Busy / Interviewing</div>
                 <div className="text-3xl font-light text-indigo-400">{busyPanelsCount}</div>
               </div>
            </div>
          </header>

          {/* Panels Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
            {!driveState ? (
              <div className="col-span-full h-64 flex items-center justify-center">
                 <div className="w-8 h-8 border-4 border-indigo-500/30 border-t-indigo-500 rounded-full animate-spin" />
              </div>
            ) : (
              driveState.panels.map((panel, idx) => (
                <motion.div
                  key={panel.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.05 }}
                  className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-2xl p-6 relative overflow-hidden group hover:border-indigo-500/50 transition-colors"
                >
                  {panel.status === 'busy' && (
                    <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-indigo-500 to-fuchsia-500 shadow-[0_0_10px_rgba(99,102,241,0.5)]" />
                  )}
                  
                  <div className="flex justify-between items-start mb-4">
                    <h3 className="font-bold text-lg text-white">{panel.label}</h3>
                    <span className={`px-2 py-1 text-xs rounded-md border backdrop-blur-sm ${
                      panel.status === 'busy' 
                        ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30' 
                        : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                    }`}>
                      {panel.status.toUpperCase()}
                    </span>
                  </div>

                  <div className="space-y-4">
                    <div>
                      <div className="text-xs text-zinc-500 uppercase tracking-wider mb-1">Current Student</div>
                      <div className="text-xl font-mono text-zinc-200">
                        {panel.currentStudentId || <span className="text-zinc-600">None</span>}
                      </div>
                    </div>
                  </div>
                </motion.div>
              ))
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
