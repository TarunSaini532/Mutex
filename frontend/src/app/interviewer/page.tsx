'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppStore } from '@/store';

export default function InterviewerDashboard() {
  const router = useRouter();
  const { auth, logout } = useAppStore();
  
  const [hasHydrated, setHasHydrated] = useState(false);

  useEffect(() => {
    useAppStore.persist.onFinishHydration(() => setHasHydrated(true));
    setHasHydrated(useAppStore.persist.hasHydrated());
  }, []);

  const [student, setStudent] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  
  const [tags, setTags] = useState('');
  const [rating, setRating] = useState<number | ''>('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (!hasHydrated) return;
    if (auth.role !== 'interviewer') {
      router.replace('/interviewer/login');
      return;
    }
    fetchCurrentStudent();
    
    // Polling is a simple way for the interviewer portal to stay updated
    // Alternatively, Socket.io could be used, but since Interviewer portal is light, polling every 5s is ok for v1.
    const interval = setInterval(fetchCurrentStudent, 5000);
    return () => clearInterval(interval);
  }, [auth, hasHydrated]);

  const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

  const fetchCurrentStudent = async () => {
    try {
      const res = await fetch(`${API_URL}/api/interviewer/current-student`, {
        headers: {
          'Authorization': `Bearer ${auth.token}`
        }
      });
      if (!res.ok) throw new Error('Failed to fetch current student');
      const json = await res.json();
      
      // If the student changed, reset form
      setStudent((prev: any) => {
        if (prev?.id !== json.data?.id) {
          setTags('');
          setRating('');
          setNotes('');
          setSuccessMsg('');
        }
        return json.data;
      });
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student) return;
    setSubmitting(true);
    setSuccessMsg('');
    setError('');

    try {
      const res = await fetch(`${API_URL}/api/interviewer/review`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${auth.token}`
        },
        body: JSON.stringify({
          tags: tags.split(',').map(t => t.trim()).filter(Boolean),
          rating: rating ? Number(rating) : undefined,
          notes
        })
      });

      if (!res.ok) {
        const json = await res.json();
        throw new Error(json.error || 'Failed to submit review');
      }

      setSuccessMsg('Review submitted successfully!');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <div className="p-8">Loading...</div>;

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white shadow px-6 py-4 flex justify-between items-center">
        <h1 className="text-xl font-bold text-gray-800">Interviewer Portal - Panel {auth.panelId}</h1>
        <button onClick={() => { logout(); router.replace('/interviewer/login'); }} className="text-gray-500 hover:text-gray-800">
          Log Out
        </button>
      </header>

      <main className="max-w-4xl mx-auto p-6 mt-6">
        {!student ? (
          <div className="bg-white p-8 rounded-xl shadow text-center">
            <h2 className="text-xl text-gray-600">No student is currently assigned to your panel.</h2>
            <p className="text-sm text-gray-400 mt-2">Waiting for the SPC to call the next candidate...</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            
            {/* Student Info & Prior Reviews */}
            <div className="space-y-6">
              <div className="bg-white p-6 rounded-xl shadow border-t-4 border-blue-500">
                <h2 className="text-sm font-semibold text-blue-500 uppercase tracking-wider mb-1">Current Candidate</h2>
                <div className="text-3xl font-bold text-gray-900">{student.name}</div>
                <div className="text-lg text-gray-500 font-mono mt-1">{student.rollNo}</div>
              </div>

              {student.reviews && student.reviews.length > 0 && (
                <div className="bg-white p-6 rounded-xl shadow">
                  <h3 className="text-lg font-bold text-gray-800 mb-4">Prior Round Reviews</h3>
                  <div className="space-y-4">
                    {student.reviews.map((r: any) => (
                      <div key={r.id} className="border border-gray-100 bg-gray-50 rounded-lg p-4">
                        <div className="flex justify-between items-start mb-2">
                          <div className="text-xs font-semibold text-gray-500 bg-gray-200 px-2 py-1 rounded">Round {r.roundId}</div>
                          {r.rating && <div className="text-sm font-medium">Rating: {r.rating}/5</div>}
                        </div>
                        {r.tags && r.tags.length > 0 && (
                          <div className="flex flex-wrap gap-2 mb-3">
                            {r.tags.map((t: string) => (
                              <span key={t} className="bg-blue-100 text-blue-800 text-xs px-2 py-0.5 rounded">{t}</span>
                            ))}
                          </div>
                        )}
                        {r.notes && (
                          <p className="text-sm text-gray-700 italic border-l-2 border-gray-300 pl-3">"{r.notes}"</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Review Form */}
            <div className="bg-white p-6 rounded-xl shadow">
              <h3 className="text-lg font-bold text-gray-800 mb-4">Submit Review</h3>
              {error && <div className="bg-red-50 text-red-600 p-3 rounded mb-4 text-sm">{error}</div>}
              {successMsg && <div className="bg-green-50 text-green-600 p-3 rounded mb-4 text-sm">{successMsg}</div>}
              
              <form onSubmit={handleReviewSubmit} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Tags (comma separated)</label>
                  <input
                    type="text"
                    className="w-full border border-gray-300 rounded-lg p-2.5 focus:ring-2 focus:ring-blue-500 outline-none"
                    value={tags}
                    onChange={(e) => setTags(e.target.value)}
                    placeholder="e.g. strong react, weak sql, good communicator"
                  />
                </div>
                
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Rating (1-5)</label>
                  <input
                    type="number"
                    min="1"
                    max="5"
                    className="w-full border border-gray-300 rounded-lg p-2.5 focus:ring-2 focus:ring-blue-500 outline-none"
                    value={rating}
                    onChange={(e) => setRating(e.target.value ? Number(e.target.value) : '')}
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
                  <textarea
                    rows={4}
                    className="w-full border border-gray-300 rounded-lg p-2.5 focus:ring-2 focus:ring-blue-500 outline-none"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Specific areas to probe in the next round..."
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full bg-blue-600 text-white font-medium p-2.5 rounded-lg hover:bg-blue-700 transition disabled:opacity-50"
                >
                  {submitting ? 'Submitting...' : 'Submit Review'}
                </button>
              </form>
            </div>

          </div>
        )}
      </main>
    </div>
  );
}
