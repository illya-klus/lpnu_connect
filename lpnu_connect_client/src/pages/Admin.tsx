import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ApiError, apiJson } from '../lib/api';
import type { Report } from '../types/api';

type ReportFilter = 'pending' | 'resolved' | 'dismissed' | 'all';

/** Compact stat card used at the top of the page. */
const Stat: React.FC<{ label: string; value: number | string; tone?: 'default' | 'warn' }> = ({
  label,
  value,
  tone = 'default',
}) => (
  <div className="rounded-lg border border-black/10 bg-white p-4 shadow-sm">
    <p className="text-xs font-semibold uppercase tracking-wide text-[#666666]">{label}</p>
    <p
      className={`mt-1 text-2xl font-semibold ${
        tone === 'warn' ? 'text-red-600' : 'text-[#191919]'
      }`}
    >
      {value}
    </p>
  </div>
);

const Admin: React.FC = () => {
  const { isModerator, isAdmin, getIdToken, runFullSeed } = useAuth();
  const toast = useToast();

  const [reports, setReports] = useState<Report[]>([]);
  const [filter, setFilter] = useState<ReportFilter>('pending');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [suspendTargetId, setSuspendTargetId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const token = await getIdToken();
    if (!token) return;
    setLoading(true);
    setLoadError(null);
    try {
      const params = new URLSearchParams({ limit: '100' });
      if (filter !== 'all') params.set('status', filter);
      const res = await apiJson<{ items: Report[] } | Report[]>(
        `/admin/reports?${params}`,
        { token },
      );
      setReports(Array.isArray(res) ? res : res?.items ?? []);
    } catch (e) {
      const message = e instanceof ApiError ? e.body : String(e);
      setLoadError(message);
      toast.error({ title: 'Could not load reports.', message });
    } finally {
      setLoading(false);
    }
  }, [filter, getIdToken, toast]);

  useEffect(() => {
    if (!isModerator) return;
    void load();
  }, [isModerator, load]);

  if (!isModerator) return <Navigate to="/feed" replace />;

  const stats = useMemo(() => {
    const pending = reports.filter((r) => r.status === 'pending').length;
    const resolved = reports.filter((r) => r.status === 'resolved').length;
    const dismissed = reports.filter((r) => r.status === 'dismissed').length;
    return { pending, resolved, dismissed };
  }, [reports]);

  const updateReport = async (id: string, status: 'resolved' | 'dismissed', notes?: string) => {
    const token = await getIdToken();
    if (!token) return;
    setBusyId(id);
    try {
      await apiJson(`/admin/reports/${id}`, {
        method: 'PATCH',
        token,
        body: JSON.stringify({ status, notes: notes ?? null }),
      });
      toast.success(`Report ${status}.`);
      await load();
    } catch (e) {
      const message = e instanceof ApiError ? e.body : String(e);
      toast.error({ title: 'Could not update report.', message });
    } finally {
      setBusyId(null);
    }
  };

  const suspendUser = async (uid: string, reason: string, reportId: string) => {
    const token = await getIdToken();
    if (!token || !isAdmin) return;
    setBusyId(reportId);
    try {
      await apiJson(`/admin/users/${uid}/ban`, {
        method: 'POST',
        token,
        body: JSON.stringify({ reason }),
      });
      toast.success('Account suspended.');
      await updateReport(reportId, 'resolved', `Suspended user ${uid}: ${reason}`);
    } catch (e) {
      const message = e instanceof ApiError ? e.body : String(e);
      toast.error({ title: 'Could not suspend account.', message });
    } finally {
      setBusyId(null);
      setSuspendTargetId(null);
    }
  };

  const reseed = async (wipe: boolean) => {
    try {
      const r = await runFullSeed(wipe);
      toast.success(r.message);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.body : 'Seed failed.');
    }
  };

  return (
    <div className="mx-auto max-w-[1000px] space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-[#191919]">Moderation</h1>
          <p className="text-sm text-[#666666]">
            Review and act on community reports. Admins can also reseed the database.
          </p>
        </div>
        {isAdmin ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="rounded-full bg-[#0a66c2] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#084f96]"
              onClick={() => void reseed(false)}
            >
              Run seed
            </button>
            <button
              type="button"
              className="rounded-full border border-red-300 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50"
              onClick={() => void reseed(true)}
            >
              Wipe + seed
            </button>
          </div>
        ) : null}
      </div>

      {/* Stats */}
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Pending" value={stats.pending} tone={stats.pending ? 'warn' : 'default'} />
        <Stat label="Resolved" value={stats.resolved} />
        <Stat label="Dismissed" value={stats.dismissed} />
      </div>

      {/* Filter pills */}
      <div className="flex flex-wrap gap-2">
        {(['pending', 'resolved', 'dismissed', 'all'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`rounded-full px-4 py-1.5 text-sm font-semibold transition ${
              filter === f
                ? 'bg-[#0a66c2] text-white shadow-sm'
                : 'border border-black/10 bg-white text-[#404040] hover:bg-black/[0.04]'
            }`}
          >
            {f.charAt(0).toUpperCase() + f.slice(1)}
          </button>
        ))}
      </div>

      {loadError ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {loadError}
        </div>
      ) : null}

      {/* Report list */}
      <div className="space-y-3">
        {loading ? (
          Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-lg border border-black/10 bg-white" />
          ))
        ) : reports.length === 0 ? (
          <p className="rounded-lg border border-dashed border-black/15 bg-white p-6 text-center text-sm text-[#666666]">
            Nothing here. {filter !== 'all' ? `Try the "All" filter.` : 'Inbox zero.'}
          </p>
        ) : (
          reports.map((r) => {
            const isUserReport = r.entity_type === 'user';
            return (
              <article
                key={r.id}
                className="rounded-lg border border-black/10 bg-white p-4 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${
                          r.status === 'pending'
                            ? 'bg-amber-100 text-amber-800'
                            : r.status === 'resolved'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-gray-100 text-gray-700'
                        }`}
                      >
                        {r.status}
                      </span>
                      <span className="rounded-full bg-[#eef3f8] px-2 py-0.5 text-xs font-semibold text-[#0a66c2]">
                        {r.entity_type}
                      </span>
                      {r.created_at ? (
                        <span className="text-xs text-[#666666]">
                          {new Date(r.created_at).toLocaleString()}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-2 text-sm text-[#191919]">{r.reason}</p>
                    <p className="mt-2 text-xs text-[#666666]">
                      reported by{' '}
                      <Link to={`/profile/${r.reporter_id}`} className="text-[#0a66c2] hover:underline">
                        {r.reporter_id.slice(0, 8)}…
                      </Link>{' '}
                      · target{' '}
                      {isUserReport ? (
                        <Link to={`/profile/${r.entity_id}`} className="font-mono text-[#0a66c2] hover:underline">
                          {r.entity_id.slice(0, 8)}…
                        </Link>
                      ) : (
                        <span className="font-mono">{r.entity_id.slice(0, 8)}…</span>
                      )}
                    </p>
                    {r.notes ? (
                      <p className="mt-2 rounded bg-[#f3f2ef] p-2 text-xs text-[#404040]">
                        Notes: {r.notes}
                      </p>
                    ) : null}
                  </div>
                </div>

                {/* Action row */}
                {r.status === 'pending' ? (
                  <div className="mt-4 flex flex-wrap gap-2 border-t border-black/[0.06] pt-3">
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => void updateReport(r.id, 'resolved')}
                      className="rounded-full bg-[#0a66c2] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#084f96] disabled:opacity-60"
                    >
                      Resolve
                    </button>
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => void updateReport(r.id, 'dismissed')}
                      className="rounded-full border border-black/15 px-4 py-1.5 text-xs font-semibold text-[#404040] hover:bg-black/[0.04] disabled:opacity-60"
                    >
                      Dismiss
                    </button>
                    {isAdmin && isUserReport ? (
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => setSuspendTargetId(r.id)}
                        className="rounded-full border border-red-300 px-4 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
                      >
                        Suspend user
                      </button>
                    ) : null}
                  </div>
                ) : null}

                {/* Inline suspend prompt */}
                {suspendTargetId === r.id ? (
                  <SuspendForm
                    onCancel={() => setSuspendTargetId(null)}
                    onConfirm={(reason) => void suspendUser(r.entity_id, reason, r.id)}
                    busy={busyId === r.id}
                    targetUid={r.entity_id}
                  />
                ) : null}
              </article>
            );
          })
        )}
      </div>
    </div>
  );
};

const SuspendForm: React.FC<{
  targetUid: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}> = ({ targetUid, busy, onCancel, onConfirm }) => {
  const [reason, setReason] = useState('');
  return (
    <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3">
      <p className="text-sm font-semibold text-red-800">
        Suspend account <span className="font-mono">{targetUid.slice(0, 8)}…</span>?
      </p>
      <p className="mt-1 text-xs text-red-700">
        The user will be unable to sign in until you unban them from <code>/admin/users/&lt;uid&gt;/unban</code>.
      </p>
      <textarea
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Reason (will be logged for audit)"
        className="mt-2 w-full rounded border border-red-200 bg-white p-2 text-sm text-[#191919]"
        rows={2}
      />
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy || !reason.trim()}
          onClick={() => onConfirm(reason.trim())}
          className="rounded-full bg-red-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
        >
          {busy ? 'Suspending…' : 'Confirm suspend'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-full border border-red-200 px-4 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
        >
          Cancel
        </button>
      </div>
    </div>
  );
};

export default Admin;
