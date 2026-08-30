'use client';

import Link from 'next/link';
import { Users, ShieldCheck, Monitor, Tv } from 'lucide-react';

const portals = [
  {
    href: '/login',
    icon: Users,
    title: 'Student Portal',
    description: 'Track your real-time status and panel assignment.',
    accent: 'text-zinc-100',
    borderHover: 'hover:border-zinc-400',
  },
  {
    href: '/staff/login',
    icon: ShieldCheck,
    title: 'Staff Login',
    description: 'Coordinate drives, manage queues, and monitor health.',
    accent: 'text-zinc-100',
    borderHover: 'hover:border-zinc-400',
  },
  {
    href: '/interviewer/login',
    icon: Monitor,
    title: 'Interviewer',
    description: 'Evaluate candidates and submit structured feedback.',
    accent: 'text-zinc-100',
    borderHover: 'hover:border-zinc-400',
  },
  {
    href: '/display',
    icon: Tv,
    title: 'Display Board',
    description: 'Public holding room screen for live announcements.',
    accent: 'text-zinc-100',
    borderHover: 'hover:border-zinc-400',
  },
];

export default function Home() {
  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-300 flex flex-col font-sans selection:bg-cyan-900 selection:text-cyan-50">
      {/* Header */}
      <header className="px-8 py-6 border-b border-zinc-800/50">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-4 h-4 bg-zinc-100" />
            <span className="text-xl font-bold tracking-tight text-zinc-100">
              Mutex
            </span>
            <span className="text-xs font-mono text-zinc-500 uppercase tracking-widest hidden sm:inline-block ml-4">
              [ Placement Coordination System ]
            </span>
          </div>
        </div>
      </header>

      {/* Hero */}
      <main className="flex-1 flex flex-col items-center justify-center px-8 py-20">
        <div className="max-w-5xl w-full mx-auto text-center mb-20">
          <h1 className="text-4xl sm:text-5xl font-medium tracking-tight mb-6 text-zinc-100">
            Chitkara Drive Coordination
          </h1>
          <p className="text-zinc-500 text-lg max-w-xl mx-auto leading-relaxed">
            Real-time interview queue management and panel coordination. Built for high-throughput placement drives.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 max-w-5xl w-full mx-auto">
          {portals.map((p) => (
            <Link
              key={p.href}
              href={p.href}
              className={`group flex flex-col p-6 bg-[#0c0c0e] border border-zinc-800 ${p.borderHover} transition-colors duration-200`}
            >
              <div className="mb-6 flex items-center justify-between">
                <p.icon size={20} className="text-zinc-400 group-hover:text-zinc-100 transition-colors" />
                <span className="text-[10px] font-mono uppercase tracking-widest text-zinc-600 group-hover:text-zinc-400 transition-colors">
                  Enter ↗
                </span>
              </div>
              <div>
                <div className={`font-medium mb-2 ${p.accent}`}>{p.title}</div>
                <div className="text-zinc-500 text-sm leading-relaxed">{p.description}</div>
              </div>
            </Link>
          ))}
        </div>
      </main>

      <footer className="px-8 py-6 border-t border-zinc-800/50">
        <div className="max-w-5xl mx-auto flex items-center justify-between text-zinc-600 text-xs font-mono uppercase tracking-widest">
          <span>Mutex</span>
          <span>Chitkara University</span>
        </div>
      </footer>
    </div>
  );
}
