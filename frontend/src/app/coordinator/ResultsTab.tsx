'use client';
import { useEffect, useState } from 'react';
import { useAppStore } from '@/store';
import { Loader2, ArrowUpDown } from 'lucide-react';

interface DriveResultRow {
  rollNo: string;
  name: string;
  status: string;
  role?: string | null;
  currentRound?: string | null;
  currentPanel?: string | null;
  aiSummary: string | null;
}

type SortKey = keyof DriveResultRow;

export default function ResultsTab({ driveId }: { driveId: string }) {
  const { auth } = useAppStore();
  const [results, setResults] = useState<DriveResultRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [sortConfig, setSortConfig] = useState<{ key: SortKey; direction: 'asc' | 'desc' } | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadResults() {
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/setup/drives/${driveId}/results`, {
          headers: { Authorization: `Bearer ${auth.token}` }
        });
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok || !data.success) {
          setError(data.error || 'Failed to load results');
        } else {
          setResults(data.data);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load results');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadResults();
    return () => {
      cancelled = true;
    };
  }, [auth.token, driveId]);

  const handleSort = (key: SortKey) => {
    let direction: 'asc' | 'desc' = 'asc';
    if (sortConfig && sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  const sortedResults = [...results].sort((a, b) => {
    if (!sortConfig) return 0;
    const { key, direction } = sortConfig;
    const valA = a[key] || '';
    const valB = b[key] || '';
    if (valA < valB) return direction === 'asc' ? -1 : 1;
    if (valA > valB) return direction === 'asc' ? 1 : -1;
    return 0;
  });

  if (loading) {
    return (
      <div className="flex justify-center items-center p-12">
        <Loader2 className="animate-spin text-cyan-500" size={32} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-950/50 border border-red-900/50 text-red-400 p-4 rounded-lg">
        {error}
      </div>
    );
  }

  const columns: SortKey[] = ['rollNo', 'name', 'status', 'aiSummary'];

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-lg overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-zinc-950 border-b border-zinc-800 text-zinc-400 font-mono text-xs uppercase tracking-wider">
              {columns.map((col) => (
                <th
                  key={col}
                  className="px-6 py-4 cursor-pointer hover:bg-zinc-800/50 transition-colors group"
                  onClick={() => handleSort(col)}
                >
                  <div className="flex items-center gap-2">
                    {col === 'rollNo' ? 'Roll No' : col === 'aiSummary' ? 'Final AI Summary' : col}
                    <ArrowUpDown size={14} className="opacity-0 group-hover:opacity-100 transition-opacity" />
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/50 text-sm">
            {sortedResults.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-6 py-8 text-center text-zinc-500 font-mono">
                  No students found for this drive.
                </td>
              </tr>
            ) : (
              sortedResults.map((s, idx) => (
                <tr key={idx} className="hover:bg-zinc-800/20 transition-colors">
                  <td className="px-6 py-4 font-mono text-zinc-300">{s.rollNo}</td>
                  <td className="px-6 py-4 text-white font-medium">
                    <div>{s.name}</div>
                    {(s.role || s.currentRound) && (
                      <div className="text-[11px] font-mono text-zinc-500 mt-0.5">
                        {[s.role, s.currentRound, s.currentPanel].filter(Boolean).join(' · ')}
                      </div>
                    )}
                  </td>
                  <td className="px-6 py-4">
                    <span className={`px-2 py-1 text-[10px] font-mono font-bold rounded-sm ${s.status === 'shortlisted' ? 'bg-emerald-500/10 text-emerald-400' :
                      s.status === 'rejected' ? 'bg-red-500/10 text-red-400' :
                        s.status === 'absent' ? 'bg-zinc-800 text-zinc-400' :
                          s.status === 'in_progress' ? 'bg-blue-500/10 text-blue-400' :
                            'bg-amber-500/10 text-amber-400'
                      }`}>
                      {s.status.toUpperCase().replace('_', ' ')}
                    </span>
                  </td>
                  <td className="px-6 py-4 max-w-md">
                    {s.aiSummary ? (
                      <div className="text-zinc-400 text-sm line-clamp-3 hover:line-clamp-none transition-all duration-300">
                        {s.aiSummary}
                      </div>
                    ) : (
                      <div className="text-zinc-600 font-mono text-xs italic">
                        {s.status === 'in_progress' || s.status === 'pending' ? 'Pending completion...' : 'No summary generated.'}
                      </div>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
