import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError, apiJson } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatRelativeTime } from '../lib/time';
import type { LabRequest } from '../types/api';

type LabStatusFilter = 'all' | 'open' | 'closed';
type LabStatus = 'open' | 'closed';

const PAGE_SIZE = 12;

const LabRequests: React.FC = () => {
  const { getIdToken, profile } = useAuth();
  const toast = useToast();
  const [items, setItems] = useState<LabRequest[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [query, setQuery] = useState('');
  const [subject, setSubject] = useState('');
  const [status, setStatus] = useState<LabStatusFilter>('all');

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createTitle, setCreateTitle] = useState('');
  const [createBody, setCreateBody] = useState('');
  const [createSubject, setCreateSubject] = useState('');
  const [createTechStack, setCreateTechStack] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const [selected, setSelected] = useState<LabRequest | null>(null);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [startingChatId, setStartingChatId] = useState<string | null>(null);

  const navigate = useNavigate();

  // Open or create a direct chat with the request author, then navigate to it.
  const messageAuthor = useCallback(
    async (recipientUid: string) => {
      if (!recipientUid) return;
      const token = await getIdToken();
      if (!token) return;
      setStartingChatId(recipientUid);
      try {
        const res = await apiJson<{ chat_id: number }>(`/chat/conversations`, {
          method: 'POST',
          token,
          body: JSON.stringify({ recipient_uid: recipientUid }),
        });
        navigate(`/inbox?chat=${res.chat_id}`);
      } catch (e) {
        toast.error(e instanceof ApiError ? e.body : 'Could not start chat.');
      } finally {
        setStartingChatId(null);
      }
    },
    [getIdToken, navigate, toast],
  );

  const buildListPath = useCallback(
    (cursor?: string) => {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
      if (query.trim()) params.set('q', query.trim());
      if (subject.trim()) params.set('subject', subject.trim());
      if (status !== 'all') params.set('status', status);
      if (cursor) params.set('cursor', cursor);
      return `/lab-requests?${params.toString()}`;
    },
    [query, status, subject],
  );

  const load = useCallback(
    async (mode: 'replace' | 'append' = 'replace', cursor?: string) => {
      const token = await getIdToken();
      if (!token) {
        setLoading(false);
        return;
      }

      if (mode === 'append' && !cursor) return;

      if (mode === 'append') setLoadingMore(true);
      else setLoading(true);
      setError(null);

      try {
        const list = await apiJson<LabRequest[]>(buildListPath(cursor), { token });
        setItems((current) => {
          if (mode === 'replace') return list;
          const seen = new Set(current.map((item) => item.id));
          return [...current, ...list.filter((item) => !seen.has(item.id))];
        });
        setHasMore(list.length === PAGE_SIZE);
      } catch (e) {
        const message = e instanceof ApiError ? e.body : String(e);
        setError(message);
        toast.error({ title: 'Could not load lab requests.', message });
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [buildListPath, getIdToken, toast],
  );

  useEffect(() => {
    void load('replace');
  }, [load]);

  useEffect(() => {
    if (!isCreateOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isCreating) setIsCreateOpen(false);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCreateOpen, isCreating]);

  const resetCreateForm = () => {
    setCreateTitle('');
    setCreateBody('');
    setCreateSubject('');
    setCreateTechStack('');
    setCreateError(null);
  };

  const closeCreateModal = () => {
    if (isCreating) return;
    setIsCreateOpen(false);
    setCreateError(null);
  };

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    const token = await getIdToken();
    if (!token || isCreating || !createTitle.trim() || !createBody.trim()) return;

    const techStack = createTechStack
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean)
      .slice(0, 20);

    setIsCreating(true);
    setCreateError(null);
    try {
      const created = await apiJson<LabRequest>('/lab-requests', {
        method: 'POST',
        token,
        body: JSON.stringify({
          title: createTitle.trim(),
          body: createBody.trim(),
          subject: createSubject.trim() || null,
          tech_stack: techStack,
        }),
      });
      setItems((current) => [created, ...current]);
      resetCreateForm();
      setIsCreateOpen(false);
      toast.success('Lab request created.');
    } catch (e) {
      const message = e instanceof ApiError ? e.body : String(e);
      setCreateError(message);
      toast.error({ title: 'Could not create lab request.', message });
    } finally {
      setIsCreating(false);
    }
  };

  const openDetails = async (requestId: string) => {
    const token = await getIdToken();
    if (!token) return;

    setLoadingDetails(true);
    setDetailsError(null);
    try {
      const lab = await apiJson<LabRequest>(`/lab-requests/${requestId}`, { token });
      setSelected(lab);
    } catch (e) {
      const message = e instanceof ApiError ? e.body : String(e);
      setDetailsError(message);
      toast.error({ title: 'Could not load request details.', message });
    } finally {
      setLoadingDetails(false);
    }
  };

  const updateStatus = async (request: LabRequest, nextStatus: LabStatus) => {
    const token = await getIdToken();
    if (!token) return;

    setUpdatingId(request.id);
    setDetailsError(null);
    try {
      const updated = await apiJson<LabRequest>(`/lab-requests/${request.id}`, {
        method: 'PATCH',
        token,
        body: JSON.stringify({ status: nextStatus }),
      });
      setItems((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setSelected((current) => (current?.id === updated.id ? updated : current));
      toast.success(nextStatus === 'open' ? 'Lab request reopened.' : 'Lab request closed.');
    } catch (e) {
      const message = e instanceof ApiError ? e.body : String(e);
      setDetailsError(message);
      toast.error({ title: 'Could not update lab request.', message });
    } finally {
      setUpdatingId(null);
    }
  };

  const remove = async (request: LabRequest) => {
    if (!confirm('Delete this lab request?')) return;
    const token = await getIdToken();
    if (!token) return;

    setDeletingId(request.id);
    setDetailsError(null);
    try {
      await apiJson(`/lab-requests/${request.id}`, { method: 'DELETE', token });
      setItems((current) => current.filter((item) => item.id !== request.id));
      setSelected((current) => (current?.id === request.id ? null : current));
      toast.success('Lab request deleted.');
    } catch (e) {
      const message = e instanceof ApiError ? e.body : String(e);
      setDetailsError(message);
      toast.error({ title: 'Could not delete lab request.', message });
    } finally {
      setDeletingId(null);
    }
  };

  const canManage = (request: LabRequest) => profile?.uid === request.author_id;

  return (
    <div className="mx-auto max-w-[980px] pb-10">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-[#191919]">Lab partners</h1>
          <p className="text-sm text-[#666666]">Find teammates, ask for help, and manage requests.</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setIsCreateOpen(true);
            setCreateError(null);
          }}
          className="rounded-full bg-[#0a66c2] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#084f96]"
        >
          New request
        </button>
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void load('replace');
        }}
        className="mb-5 rounded-lg border border-black/10 bg-white p-4 shadow-sm"
      >
        <div className="grid gap-3 md:grid-cols-[1.5fr_1fr_160px_auto]">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search title or description"
            className="h-10 rounded-lg border border-black/15 px-3 text-sm outline-none transition focus:border-[#0a66c2] focus:ring-1 focus:ring-[#0a66c2]"
          />
          <input
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
            placeholder="Subject"
            className="h-10 rounded-lg border border-black/15 px-3 text-sm outline-none transition focus:border-[#0a66c2] focus:ring-1 focus:ring-[#0a66c2]"
          />
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value as LabStatusFilter)}
            className="h-10 rounded-lg border border-black/15 px-3 text-sm outline-none transition focus:border-[#0a66c2] focus:ring-1 focus:ring-[#0a66c2]"
          >
            <option value="all">All statuses</option>
            <option value="open">Open</option>
            <option value="closed">Closed</option>
          </select>
          <div className="flex gap-2">
            <button
              type="submit"
              className="rounded-full bg-[#0a66c2] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#084f96]"
            >
              Apply
            </button>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setSubject('');
                setStatus('all');
                window.setTimeout(() => void load('replace'), 0);
              }}
              className="rounded-full border border-black/15 px-4 py-2 text-sm font-semibold text-[#404040] transition hover:bg-black/[0.04]"
            >
              Reset
            </button>
          </div>
        </div>
      </form>

      {error ? (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      ) : null}

      {loading && items.length === 0 ? (
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="rounded-lg border border-black/10 bg-white p-5 shadow-sm">
              <div className="h-5 w-2/3 animate-pulse rounded bg-gray-200" />
              <div className="mt-3 space-y-2">
                <div className="h-4 w-full animate-pulse rounded bg-gray-200" />
                <div className="h-4 w-10/12 animate-pulse rounded bg-gray-200" />
              </div>
              <div className="mt-4 flex gap-2">
                <div className="h-7 w-20 animate-pulse rounded-full bg-gray-200" />
                <div className="h-7 w-24 animate-pulse rounded-full bg-gray-200" />
              </div>
            </div>
          ))}
        </div>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2">
        {items.map((request) => (
          <article
            key={request.id}
            className="flex min-h-56 flex-col rounded-lg border border-black/10 bg-white p-5 shadow-sm"
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="line-clamp-2 text-lg font-semibold text-[#191919]">
                  {request.title}
                </h2>
                <p className="mt-1 text-xs text-[#666666]">
                  {request.subject || 'No subject'} - {formatRelativeTime(request.created_at)}
                </p>
              </div>
              <span
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${
                  request.status === 'open'
                    ? 'bg-green-50 text-green-700'
                    : 'bg-gray-100 text-gray-600'
                }`}
              >
                {request.status}
              </span>
            </div>

            <p className="line-clamp-4 flex-1 text-sm leading-relaxed text-[#404040]">
              {request.body}
            </p>

            {request.tech_stack.length > 0 ? (
              <div className="mt-4 flex flex-wrap gap-2">
                {request.tech_stack.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full bg-[#eef3f8] px-3 py-1 text-xs font-semibold text-[#0a66c2]"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            ) : null}

            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void openDetails(request.id)}
                className="rounded-full bg-[#eef3f8] px-4 py-2 text-sm font-semibold text-[#0a66c2] transition hover:bg-[#dcecf8]"
              >
                View
              </button>
              {canManage(request) ? (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      void updateStatus(request, request.status === 'open' ? 'closed' : 'open')
                    }
                    disabled={updatingId === request.id}
                    className="rounded-full border border-black/15 px-4 py-2 text-sm font-semibold text-[#404040] transition hover:bg-black/[0.04] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {updatingId === request.id
                      ? 'Updating...'
                      : request.status === 'open'
                        ? 'Close'
                        : 'Reopen'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void remove(request)}
                    disabled={deletingId === request.id}
                    className="rounded-full border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {deletingId === request.id ? 'Deleting...' : 'Delete'}
                  </button>
                </>
              ) : null}
            </div>
          </article>
        ))}
      </div>

      {!loading && !error && items.length === 0 ? (
        <div className="rounded-lg border border-black/10 bg-white p-5 text-center text-sm text-[#666666] shadow-sm">
          No lab requests match your filters.
        </div>
      ) : null}

      {!loading && !error && items.length > 0 && hasMore ? (
        <div className="mt-6 flex justify-center">
          <button
            type="button"
            onClick={() => void load('append', items[items.length - 1]?.id)}
            disabled={loadingMore}
            className="rounded-full border border-black/15 bg-white px-5 py-2 text-sm font-semibold text-[#0a66c2] shadow-sm transition hover:bg-[#eef3f8] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loadingMore ? 'Loading...' : 'Load more'}
          </button>
        </div>
      ) : null}

      {isCreateOpen ? (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 px-4 py-8 sm:items-center">
          <button
            type="button"
            aria-label="Close lab request modal"
            className="absolute inset-0 cursor-default"
            onClick={closeCreateModal}
          />
          <form
            onSubmit={(event) => void create(event)}
            className="relative z-10 w-full max-w-xl rounded-lg bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-black/10 px-5 py-4">
              <div>
                <h2 className="text-lg font-semibold text-[#191919]">New lab request</h2>
                <p className="text-sm text-[#666666]">Describe what help or teammate you need.</p>
              </div>
              <button
                type="button"
                onClick={closeCreateModal}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#666666] transition hover:bg-black/[0.05] hover:text-[#191919]"
                aria-label="Close"
              >
                <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>

            <div className="space-y-4 px-5 py-4">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#191919]">Title</span>
                <input
                  value={createTitle}
                  onChange={(event) => setCreateTitle(event.target.value)}
                  maxLength={200}
                  required
                  autoFocus
                  className="w-full rounded-lg border border-black/15 px-3 py-2 text-sm outline-none transition focus:border-[#0a66c2] focus:ring-1 focus:ring-[#0a66c2]"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#191919]">Body</span>
                <textarea
                  value={createBody}
                  onChange={(event) => setCreateBody(event.target.value)}
                  maxLength={4000}
                  required
                  className="min-h-32 w-full resize-y rounded-lg border border-black/15 px-3 py-2 text-sm outline-none transition focus:border-[#0a66c2] focus:ring-1 focus:ring-[#0a66c2]"
                />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-[#191919]">Subject</span>
                  <input
                    value={createSubject}
                    onChange={(event) => setCreateSubject(event.target.value)}
                    maxLength={120}
                    placeholder="Algorithms"
                    className="w-full rounded-lg border border-black/15 px-3 py-2 text-sm outline-none transition focus:border-[#0a66c2] focus:ring-1 focus:ring-[#0a66c2]"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-[#191919]">Tech stack</span>
                  <input
                    value={createTechStack}
                    onChange={(event) => setCreateTechStack(event.target.value)}
                    placeholder="React, Python, SQL"
                    className="w-full rounded-lg border border-black/15 px-3 py-2 text-sm outline-none transition focus:border-[#0a66c2] focus:ring-1 focus:ring-[#0a66c2]"
                  />
                </label>
              </div>

              {createError ? (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {createError}
                </div>
              ) : null}
            </div>

            <div className="flex justify-end gap-2 border-t border-black/10 px-5 py-4">
              <button
                type="button"
                onClick={closeCreateModal}
                className="rounded-full border border-black/15 px-4 py-2 text-sm font-semibold text-[#404040] transition hover:bg-black/[0.04]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isCreating || !createTitle.trim() || !createBody.trim()}
                className="rounded-full bg-[#0a66c2] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#084f96] disabled:cursor-not-allowed disabled:bg-[#8ab7e2]"
              >
                {isCreating ? 'Creating...' : 'Create request'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {selected || loadingDetails || detailsError ? (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 px-4 py-8 sm:items-center">
          <button
            type="button"
            aria-label="Close details modal"
            className="absolute inset-0 cursor-default"
            onClick={() => {
              if (!loadingDetails) {
                setSelected(null);
                setDetailsError(null);
              }
            }}
          />
          <div className="relative z-10 w-full max-w-xl rounded-lg bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-black/10 px-5 py-4">
              <h2 className="text-lg font-semibold text-[#191919]">Lab request</h2>
              <button
                type="button"
                onClick={() => {
                  setSelected(null);
                  setDetailsError(null);
                }}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#666666] transition hover:bg-black/[0.05] hover:text-[#191919]"
                aria-label="Close"
              >
                <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>
            <div className="px-5 py-4">
              {loadingDetails ? <p className="text-sm text-[#666666]">Loading...</p> : null}
              {detailsError ? (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {detailsError}
                </div>
              ) : null}
              {selected ? (
                <div>
                  <div className="mb-3 flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-xl font-semibold text-[#191919]">{selected.title}</h3>
                      <p className="mt-1 text-sm text-[#666666]">
                        {selected.subject || 'No subject'} - {formatRelativeTime(selected.created_at)}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${
                        selected.status === 'open'
                          ? 'bg-green-50 text-green-700'
                          : 'bg-gray-100 text-gray-600'
                      }`}
                    >
                      {selected.status}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#404040]">
                    {selected.body}
                  </p>
                  {selected.tech_stack.length > 0 ? (
                    <div className="mt-4 flex flex-wrap gap-2">
                      {selected.tech_stack.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-full bg-[#eef3f8] px-3 py-1 text-xs font-semibold text-[#0a66c2]"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  {canManage(selected) ? (
                    <div className="mt-5 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void updateStatus(
                            selected,
                            selected.status === 'open' ? 'closed' : 'open',
                          )
                        }
                        disabled={updatingId === selected.id}
                        className="rounded-full border border-black/15 px-4 py-2 text-sm font-semibold text-[#404040] transition hover:bg-black/[0.04] disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {updatingId === selected.id
                          ? 'Updating...'
                          : selected.status === 'open'
                            ? 'Close request'
                            : 'Reopen request'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void remove(selected)}
                        disabled={deletingId === selected.id}
                        className="rounded-full border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {deletingId === selected.id ? 'Deleting...' : 'Delete'}
                      </button>
                    </div>
                  ) : (
                    <div className="mt-5 flex flex-wrap gap-2">
                      <Link
                        to={`/profile/${selected.author_id}`}
                        className="rounded-full border border-black/15 px-4 py-2 text-sm font-semibold text-[#0a66c2] transition hover:bg-[#eef3f8]"
                      >
                        View profile
                      </Link>
                      <button
                        type="button"
                        onClick={() => void messageAuthor(selected.author_id)}
                        disabled={startingChatId === selected.author_id}
                        className="rounded-full bg-[#0a66c2] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#084f96] disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {startingChatId === selected.author_id ? 'Opening chat…' : 'Message author'}
                      </button>
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default LabRequests;
