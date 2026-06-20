import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ApiError, apiJson } from '../lib/api';
import type { UserSearchResult } from '../types/api';

const FACULTIES = ['', 'ІКТА', 'ІЕ', 'ІКНІ', 'АТФ', 'ФВ'];
const COURSES = ['', '1', '2', '3', '4', '5', '6'];

const People: React.FC = () => {
  const { profile, getIdToken } = useAuth();
  const toast = useToast();

  const [q, setQ] = useState('');
  const [faculty, setFaculty] = useState('');
  const [course, setCourse] = useState('');
  const [group, setGroup] = useState('');
  const [results, setResults] = useState<UserSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const search = useCallback(async () => {
    const token = await getIdToken();
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ limit: '50' });
      if (q.trim()) params.set('q', q.trim());
      if (faculty) params.set('faculty', faculty);
      if (course) params.set('course', course);
      if (group.trim()) params.set('group', group.trim());
      const list = await apiJson<UserSearchResult[]>(`/users/search?${params}`, { token });
      setResults(list.filter((u) => u.uid !== profile?.uid));
    } catch (e) {
      const message = e instanceof ApiError ? e.body : String(e);
      setError(message);
      toast.error({ title: 'Search failed.', message });
    } finally {
      setLoading(false);
    }
  }, [getIdToken, q, faculty, course, group, profile?.uid, toast]);

  // Initial load — show everyone (limited).
  useEffect(() => {
    void search();
    // We only want the first call; subsequent searches happen on submit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const field =
    'w-full rounded-lg border border-black/15 bg-white px-3 py-2 text-sm text-[#191919] outline-none focus:border-[#0a66c2] focus:ring-1 focus:ring-[#0a66c2]';

  return (
    <div className="mx-auto max-w-[980px] pb-10">
      <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-[#191919]">Find people</h1>
          <p className="text-sm text-[#666666]">Search by name, faculty, course, or group.</p>
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void search();
        }}
        className="mb-6 grid gap-3 rounded-lg border border-black/10 bg-white p-4 shadow-sm sm:grid-cols-[1.5fr_1fr_120px_1fr_auto]"
      >
        <input
          className={field}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Name (e.g. Іван)"
        />
        <select className={field} value={faculty} onChange={(e) => setFaculty(e.target.value)}>
          {FACULTIES.map((f) => (
            <option key={f} value={f}>
              {f || 'All faculties'}
            </option>
          ))}
        </select>
        <select className={field} value={course} onChange={(e) => setCourse(e.target.value)}>
          {COURSES.map((c) => (
            <option key={c} value={c}>
              {c ? `Course ${c}` : 'Any course'}
            </option>
          ))}
        </select>
        <input
          className={field}
          value={group}
          onChange={(e) => setGroup(e.target.value)}
          placeholder="Group (e.g. КН-21)"
        />
        <button
          type="submit"
          disabled={loading}
          className="rounded-full bg-[#0a66c2] px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-[#084f96] disabled:opacity-60"
        >
          {loading ? 'Searching…' : 'Search'}
        </button>
      </form>

      {error ? (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        {results.map((u) => (
          <Link
            key={u.uid}
            to={`/profile/${u.uid}`}
            className="flex items-center gap-3 rounded-lg border border-black/10 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
          >
            <img
              src={u.avatar_url ?? `https://ui-avatars.com/api/?name=${encodeURIComponent(u.name)}&size=96`}
              alt=""
              className="h-12 w-12 shrink-0 rounded-full object-cover"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-[#191919]">{u.name}</p>
              <p className="truncate text-xs text-[#666666]">
                {u.faculty} · {u.group} · course {u.course}
              </p>
            </div>
          </Link>
        ))}
        {!loading && results.length === 0 ? (
          <p className="col-span-full rounded-lg border border-dashed border-black/15 bg-white p-6 text-center text-sm text-[#666666]">
            No people matched. Adjust the filters above.
          </p>
        ) : null}
      </div>
    </div>
  );
};

export default People;
