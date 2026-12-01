'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAppStore } from '@/store';
import { LogOut, Tv } from 'lucide-react';

interface NavBarProps {
  /** Role determines which page to redirect to on logout */
  role: 'spc' | 'student' | 'interviewer';
  /** Display name or identifier to show in header */
  label: string;
  /** Sub-label under the name (e.g., role badge) */
  sublabel?: string;
  /** Optional link to the company Display Board */
  displayHref?: string;
}

const LOGOUT_ROUTES: Record<NavBarProps['role'], string> = {
  spc: '/staff/login',
  student: '/login',
  interviewer: '/interviewer/login',
};

export function NavBar({ role, label, sublabel, displayHref }: NavBarProps) {
  const { logout } = useAppStore();
  const router = useRouter();

  const handleLogout = () => {
    localStorage.removeItem('mutex_token');
    document.cookie = 'mutex_token=; path=/; max-age=0; SameSite=Lax';
    logout();
    router.push(LOGOUT_ROUTES[role]);
  };

  return (
    <header className="flex justify-between items-center px-8 py-5 border-b border-zinc-800 bg-[#09090b] shrink-0">
      <div className="flex items-center gap-6">
        <Link href="/" className="text-[10px] font-mono text-zinc-600 hover:text-zinc-400 transition-colors uppercase tracking-widest flex items-center gap-2">
          <span>←</span> HOME
        </Link>
        <div className="h-6 w-px bg-zinc-800 hidden sm:block" />
        <div className="flex items-baseline gap-3 flex-wrap">
          <span className="text-zinc-100 font-medium text-lg">{label}</span>
          {sublabel && (
            <span className="text-[10px] font-mono px-1.5 py-0.5 bg-zinc-800 text-zinc-400 uppercase tracking-widest">
              {sublabel}
            </span>
          )}
        </div>
      </div>
      <div className="flex items-center gap-3">
        {displayHref && (
          <Link
            href={displayHref}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono uppercase tracking-widest text-indigo-300 hover:text-white border border-zinc-800 hover:border-indigo-500 transition-colors"
          >
            <Tv size={13} />
            Display Board
          </Link>
        )}
        <button
          type="button"
          suppressHydrationWarning
          onClick={handleLogout}
          className="flex items-center gap-2 px-3 py-1.5 text-xs font-mono uppercase tracking-widest text-zinc-500 hover:text-zinc-100 border border-transparent hover:border-zinc-800 transition-colors"
        >
          <LogOut size={14} />
          Disconnect
        </button>
      </div>
    </header>
  );
}
