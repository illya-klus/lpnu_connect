import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError, apiJson } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { CalendarItem } from '../types/api';

type CalendarKind = 'event' | 'deadline';
type KindFilter = 'all' | CalendarKind;
type ModalMode = 'create' | 'edit';

const WINDOW_DAYS = 14;

function startOfToday(): Date {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function toDateKey(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function toDateTimeLocal(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

function localInputToIso(value: string): string {
  return new Date(value).toISOString();
}

function formatDayLabel(date: Date): string {
  return date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

function formatTime(value: string): string {
  return new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

const Schedule: React.FC = () => {
  const { getIdToken, profile } = useAuth();
  const toast = useToast();
  const [windowStart, setWindowStart] = useState<Date>(() => startOfToday());
  const [items, setItems] = useState<CalendarItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<ModalMode>('create');
  const [editingItem, setEditingItem] = useState<CalendarItem | null>(null);
  const [formKind, setFormKind] = useState<CalendarKind>('event');
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formStartsAt, setFormStartsAt] = useState('');
  const [formEndsAt, setFormEndsAt] = useState('');
  const [formLocation, setFormLocation] = useState('');
  const [formPinned, setFormPinned] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const days = useMemo(
    () => Array.from({ length: WINDOW_DAYS }, (_, index) => addDays(windowStart, index)),
    [windowStart],
  );

  const windowEnd = useMemo(() => {
    const end = addDays(windowStart, WINDOW_DAYS);
    end.setMilliseconds(end.getMilliseconds() - 1);
    return end;
  }, [windowStart]);

  const load = useCallback(async () => {
    const token = await getIdToken();
    if (!token) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        from: windowStart.toISOString(),
        to: windowEnd.toISOString(),
        limit: '500',
      });
      if (kindFilter !== 'all') params.set('kind', kindFilter);
      const list = await apiJson<CalendarItem[]>(`/calendar/items?${params.toString()}`, {
        token,
      });
      setItems(
        [...list].sort(
          (a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime(),
        ),
      );
    } catch (e) {
      const message = e instanceof ApiError ? e.body : String(e);
      setError(message);
      toast.error({ title: 'Could not load calendar.', message });
    } finally {
      setLoading(false);
    }
  }, [getIdToken, kindFilter, toast, windowEnd, windowStart]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!modalOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) setModalOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [modalOpen, saving]);

  const itemsByDay = useMemo(() => {
    const map: Record<string, CalendarItem[]> = {};
    days.forEach((day) => {
      map[toDateKey(day)] = [];
    });
    items.forEach((item) => {
      const key = toDateKey(item.starts_at);
      if (map[key]) map[key].push(item);
    });
    return map;
  }, [days, items]);

  const resetForm = (startsAt?: Date) => {
    const defaultStart = startsAt ?? new Date();
    defaultStart.setMinutes(0, 0, 0);
    if (!startsAt) defaultStart.setHours(defaultStart.getHours() + 1);

    setFormKind('event');
    setFormTitle('');
    setFormDescription('');
    setFormStartsAt(toDateTimeLocal(defaultStart));
    setFormEndsAt('');
    setFormLocation('');
    setFormPinned(false);
    setFormError(null);
    setEditingItem(null);
  };

  const openCreate = (day?: Date) => {
    const start = day ? new Date(day) : new Date();
    if (day) start.setHours(9, 0, 0, 0);
    resetForm(start);
    setModalMode('create');
    setModalOpen(true);
  };

  const openEdit = (item: CalendarItem) => {
    setEditingItem(item);
    setModalMode('edit');
    setFormKind(item.kind as CalendarKind);
    setFormTitle(item.title);
    setFormDescription(item.description ?? '');
    setFormStartsAt(toDateTimeLocal(item.starts_at));
    setFormEndsAt(item.ends_at ? toDateTimeLocal(item.ends_at) : '');
    setFormLocation(item.location ?? '');
    setFormPinned(item.pinned);
    setFormError(null);
    setModalOpen(true);
  };

  const closeModal = () => {
    if (saving) return;
    setModalOpen(false);
    setFormError(null);
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!formTitle.trim() || !formStartsAt || saving) return;

    if (formEndsAt && new Date(formEndsAt).getTime() < new Date(formStartsAt).getTime()) {
      setFormError('End time must be after start time.');
      toast.error('End time must be after start time.');
      return;
    }

    const token = await getIdToken();
    if (!token) return;

    const payload = {
      title: formTitle.trim(),
      description: formDescription.trim(),
      starts_at: localInputToIso(formStartsAt),
      ends_at: formEndsAt ? localInputToIso(formEndsAt) : null,
      location: formLocation.trim() || null,
    };

    setSaving(true);
    setFormError(null);
    try {
      if (modalMode === 'create') {
        const created = await apiJson<CalendarItem>('/calendar/items', {
          method: 'POST',
          token,
          body: JSON.stringify({ ...payload, kind: formKind }),
        });
        setItems((current) =>
          [...current, created].sort(
            (a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime(),
          ),
        );
        toast.success('Calendar item created.');
      } else if (editingItem) {
        const updated = await apiJson<CalendarItem>(`/calendar/items/${editingItem.id}`, {
          method: 'PATCH',
          token,
          body: JSON.stringify({ ...payload, pinned: formPinned }),
        });
        setItems((current) =>
          current
            .map((item) => (item.id === updated.id ? updated : item))
            .sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime()),
        );
        toast.success('Calendar item updated.');
      }
      setModalOpen(false);
    } catch (e) {
      const message = e instanceof ApiError ? e.body : String(e);
      setFormError(message);
      toast.error({ title: 'Could not save calendar item.', message });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item: CalendarItem) => {
    if (!confirm('Delete this calendar item?')) return;
    const token = await getIdToken();
    if (!token) return;

    setDeletingId(item.id);
    try {
      await apiJson(`/calendar/items/${item.id}`, { method: 'DELETE', token });
      setItems((current) => current.filter((entry) => entry.id !== item.id));
      if (editingItem?.id === item.id) setModalOpen(false);
      toast.success('Calendar item deleted.');
    } catch (e) {
      const message = e instanceof ApiError ? e.body : String(e);
      setError(message);
      toast.error({ title: 'Could not delete calendar item.', message });
    } finally {
      setDeletingId(null);
    }
  };

  const canManage = (item: CalendarItem) => profile?.uid === item.author_id;

  return (
    <div className="mx-auto max-w-[1120px] pb-10">
      <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-[#191919]">Calendar</h1>
          <p className="text-sm text-[#666666]">
            {formatDayLabel(windowStart)} - {formatDayLabel(windowEnd)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setWindowStart(addDays(windowStart, -WINDOW_DAYS))}
            className="rounded-full border border-black/15 bg-white px-4 py-2 text-sm font-semibold text-[#404040] transition hover:bg-black/[0.04]"
          >
            Previous
          </button>
          <button
            type="button"
            onClick={() => setWindowStart(startOfToday())}
            className="rounded-full border border-black/15 bg-white px-4 py-2 text-sm font-semibold text-[#404040] transition hover:bg-black/[0.04]"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => setWindowStart(addDays(windowStart, WINDOW_DAYS))}
            className="rounded-full border border-black/15 bg-white px-4 py-2 text-sm font-semibold text-[#404040] transition hover:bg-black/[0.04]"
          >
            Next
          </button>
          <select
            value={kindFilter}
            onChange={(event) => setKindFilter(event.target.value as KindFilter)}
            className="h-10 rounded-full border border-black/15 bg-white px-4 text-sm font-semibold text-[#404040] outline-none transition focus:border-[#0a66c2] focus:ring-1 focus:ring-[#0a66c2]"
          >
            <option value="all">All</option>
            <option value="event">Events</option>
            <option value="deadline">Deadlines</option>
          </select>
          <button
            type="button"
            onClick={() => openCreate()}
            className="rounded-full bg-[#0a66c2] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#084f96]"
          >
            New item
          </button>
        </div>
      </div>

      {error ? (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-7">
          {Array.from({ length: WINDOW_DAYS }).map((_, index) => (
            <div key={index} className="min-h-44 rounded-lg border border-black/10 bg-white p-3 shadow-sm">
              <div className="h-4 w-24 animate-pulse rounded bg-gray-200" />
              <div className="mt-4 space-y-2">
                <div className="h-12 animate-pulse rounded bg-gray-200" />
                <div className="h-10 animate-pulse rounded bg-gray-200" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-7">
          {days.map((day) => {
            const key = toDateKey(day);
            const dayItems = itemsByDay[key] ?? [];
            const isToday = key === toDateKey(new Date());
            return (
              <section
                key={key}
                className={`min-h-48 rounded-lg border bg-white p-3 shadow-sm ${
                  isToday ? 'border-[#0a66c2]' : 'border-black/10'
                }`}
              >
                <div className="mb-3 flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-[#191919]">{formatDayLabel(day)}</h2>
                    <p className="text-xs text-[#666666]">{dayItems.length} items</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openCreate(day)}
                    className="flex h-7 w-7 items-center justify-center rounded-full bg-[#eef3f8] text-[#0a66c2] transition hover:bg-[#dcecf8]"
                    aria-label={`Add item on ${formatDayLabel(day)}`}
                  >
                    <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
                    </svg>
                  </button>
                </div>

                <div className="space-y-2">
                  {dayItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => openEdit(item)}
                      className={`w-full rounded-lg border px-3 py-2 text-left transition hover:shadow-sm ${
                        item.kind === 'deadline'
                          ? 'border-red-100 bg-red-50'
                          : 'border-blue-100 bg-[#eef3f8]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="min-w-0 truncate text-sm font-semibold text-[#191919]">
                          {item.title}
                        </p>
                        {item.pinned ? <span className="text-xs text-[#0a66c2]">Pinned</span> : null}
                      </div>
                      <p className="mt-1 text-xs text-[#666666]">
                        {formatTime(item.starts_at)}
                        {item.ends_at ? ` - ${formatTime(item.ends_at)}` : ''}
                      </p>
                      {item.location ? (
                        <p className="mt-1 truncate text-xs text-[#404040]">{item.location}</p>
                      ) : null}
                    </button>
                  ))}
                  {dayItems.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-black/10 px-3 py-5 text-center text-xs text-[#999999]">
                      No items
                    </p>
                  ) : null}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {modalOpen ? (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 px-4 py-8 sm:items-center">
          <button
            type="button"
            aria-label="Close calendar modal"
            className="absolute inset-0 cursor-default"
            onClick={closeModal}
          />
          <form
            onSubmit={(event) => void handleSave(event)}
            className="relative z-10 w-full max-w-xl rounded-lg bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-black/10 px-5 py-4">
              <div>
                <h2 className="text-lg font-semibold text-[#191919]">
                  {modalMode === 'create' ? 'Create calendar item' : 'Edit calendar item'}
                </h2>
                <p className="text-sm text-[#666666]">Events and deadlines appear on their start day.</p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#666666] transition hover:bg-black/[0.05] hover:text-[#191919]"
                aria-label="Close"
              >
                <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="space-y-4 px-5 py-4">
              {modalMode === 'create' ? (
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-[#191919]">Kind</span>
                  <select
                    value={formKind}
                    onChange={(event) => setFormKind(event.target.value as CalendarKind)}
                    className="h-10 w-full rounded-lg border border-black/15 bg-white px-3 text-sm outline-none transition focus:border-[#0a66c2] focus:ring-1 focus:ring-[#0a66c2]"
                  >
                    <option value="event">Event</option>
                    <option value="deadline">Deadline</option>
                  </select>
                </label>
              ) : null}

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#191919]">Title</span>
                <input
                  value={formTitle}
                  onChange={(event) => setFormTitle(event.target.value)}
                  maxLength={200}
                  required
                  autoFocus
                  className="w-full rounded-lg border border-black/15 px-3 py-2 text-sm outline-none transition focus:border-[#0a66c2] focus:ring-1 focus:ring-[#0a66c2]"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#191919]">Description</span>
                <textarea
                  value={formDescription}
                  onChange={(event) => setFormDescription(event.target.value)}
                  maxLength={4000}
                  className="min-h-24 w-full resize-y rounded-lg border border-black/15 px-3 py-2 text-sm outline-none transition focus:border-[#0a66c2] focus:ring-1 focus:ring-[#0a66c2]"
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-[#191919]">Starts at</span>
                  <input
                    type="datetime-local"
                    value={formStartsAt}
                    onChange={(event) => setFormStartsAt(event.target.value)}
                    required
                    className="h-10 w-full rounded-lg border border-black/15 px-3 text-sm outline-none transition focus:border-[#0a66c2] focus:ring-1 focus:ring-[#0a66c2]"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-[#191919]">Ends at</span>
                  <input
                    type="datetime-local"
                    value={formEndsAt}
                    onChange={(event) => setFormEndsAt(event.target.value)}
                    className="h-10 w-full rounded-lg border border-black/15 px-3 text-sm outline-none transition focus:border-[#0a66c2] focus:ring-1 focus:ring-[#0a66c2]"
                  />
                </label>
              </div>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#191919]">Location</span>
                <input
                  value={formLocation}
                  onChange={(event) => setFormLocation(event.target.value)}
                  maxLength={200}
                  className="w-full rounded-lg border border-black/15 px-3 py-2 text-sm outline-none transition focus:border-[#0a66c2] focus:ring-1 focus:ring-[#0a66c2]"
                />
              </label>

              {modalMode === 'edit' ? (
                <label className="flex items-center gap-3 rounded-lg border border-black/10 bg-[#f7f7f7] px-3 py-2">
                  <input
                    type="checkbox"
                    checked={formPinned}
                    onChange={(event) => setFormPinned(event.target.checked)}
                    className="h-4 w-4 rounded border-black/20 text-[#0a66c2] focus:ring-[#0a66c2]"
                  />
                  <span className="text-sm font-medium text-[#191919]">Pinned</span>
                </label>
              ) : null}

              {formError ? (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {formError}
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap justify-between gap-2 border-t border-black/10 px-5 py-4">
              <div>
                {modalMode === 'edit' && editingItem && canManage(editingItem) ? (
                  <button
                    type="button"
                    onClick={() => void handleDelete(editingItem)}
                    disabled={deletingId === editingItem.id}
                    className="rounded-full border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {deletingId === editingItem.id ? 'Deleting...' : 'Delete'}
                  </button>
                ) : null}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={closeModal}
                  className="rounded-full border border-black/15 px-4 py-2 text-sm font-semibold text-[#404040] transition hover:bg-black/[0.04]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!formTitle.trim() || !formStartsAt || saving}
                  className="rounded-full bg-[#0a66c2] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#084f96] disabled:cursor-not-allowed disabled:bg-[#8ab7e2]"
                >
                  {saving ? 'Saving...' : modalMode === 'create' ? 'Create' : 'Save'}
                </button>
              </div>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
};

export default Schedule;
