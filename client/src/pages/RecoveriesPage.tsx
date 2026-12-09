import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CalendarClock, CheckCircle2, Handshake, MapPin, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAppMode } from '../context/AppModeContext';
import { apiClient } from '../services/apiClient';
import type { ItemRecord, RecoveryRecord } from '../types/api';

export function RecoveriesPage() {
  const { mode, user, getAuthToken } = useAppMode();
  const [recoveries, setRecoveries] = useState<RecoveryRecord[]>([]);
  const [items, setItems] = useState<ItemRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [scheduleDrafts, setScheduleDrafts] = useState<
    Record<string, { location: string; time: string; notes: string }>
  >({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (mode === 'workspace' && !user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const token = mode === 'workspace' ? await getAuthToken() : null;
      const [recRes, itemsRes] = await Promise.all([
        apiClient.listRecoveries(mode, token),
        apiClient.listItems(mode, token)
      ]);
      setRecoveries(recRes.recoveries);
      setItems(itemsRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load recoveries.');
    } finally {
      setLoading(false);
    }
  }, [mode, user, getAuthToken]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleSchedule(e: FormEvent, recId: string) {
    e.preventDefault();
    const draft = scheduleDrafts[recId] ?? {
      location: 'Campus Security / Library Help Desk',
      time: 'Tomorrow 2:00 PM',
      notes: ''
    };
    setBusyId(recId);
    setError(null);
    try {
      const token = mode === 'workspace' ? await getAuthToken() : null;
      await apiClient.scheduleRecovery(
        mode,
        recId,
        {
          meetingLocation: draft.location,
          meetingTime: draft.time,
          handoverNotes: draft.notes
        },
        token
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to schedule handover.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirm(recId: string, roleOverride?: 'owner' | 'finder') {
    setBusyId(recId);
    setError(null);
    try {
      const token = mode === 'workspace' ? await getAuthToken() : null;
      await apiClient.confirmRecovery(mode, recId, roleOverride, token);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Confirmation failed.');
    } finally {
      setBusyId(null);
    }
  }

  if (mode === 'workspace' && !user) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="text-2xl font-bold text-ink">Sign in to manage Recoveries</h1>
        <Link
          to="/auth"
          className="inline-flex px-4 py-2.5 rounded-xl bg-cobalt-600 text-white text-sm font-semibold"
        >
          Sign In
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-ink">Recovery &amp; Handover Tracker</h1>
        <p className="text-sm text-slate-600 mt-1">
          Coordinated by <span className="font-mono font-semibold">RecoveryAgent</span>. Both the
          verified owner and finder must confirm handover before a case is marked{' '}
          <span className="font-mono font-semibold">recovered</span>.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : recoveries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-3">
          <Handshake className="h-8 w-8 text-slate-400 mx-auto" aria-hidden="true" />
          <h2 className="text-base font-bold text-ink">No active recovery cases yet</h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Pass ownership verification on a matched item to unlock handover scheduling and dual
            human confirmation here.
          </p>
          <Link
            to="/dashboard"
            className="inline-flex px-4 py-2 rounded-xl bg-cobalt-600 text-white text-xs font-semibold"
          >
            Browse Matches on Dashboard
          </Link>
        </div>
      ) : (
        <div className="space-y-5">
          {recoveries.map((rec) => {
            const lostItem = items.find((i) => i.id === rec.lostItemId);
            const foundItem = items.find((i) => i.id === rec.foundItemId);
            const draft = scheduleDrafts[rec.id] ?? {
              location: rec.meetingLocation ?? 'North Library Help Desk',
              time: rec.meetingTime ?? 'Today 4:30 PM',
              notes: rec.handoverNotes ?? ''
            };

            return (
              <article
                key={rec.id}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-bold uppercase ${
                          rec.status === 'recovered'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-cobalt-50 text-cobalt-700'
                        }`}
                      >
                        {rec.status.replace(/_/g, ' ')}
                      </span>
                      <span className="text-xs font-mono text-slate-400">{rec.id}</span>
                    </div>
                    <h2 className="text-lg font-bold text-ink mt-2">
                      {lostItem?.title ?? rec.lostItemId} ↔ {foundItem?.title ?? rec.foundItemId}
                    </h2>
                  </div>
                </div>

                {/* Dual Confirmation Status */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div
                    className={`rounded-xl border p-3.5 flex items-center justify-between ${
                      rec.ownerConfirmed
                        ? 'border-emerald-200 bg-emerald-50/70'
                        : 'border-slate-200 bg-slate-50'
                    }`}
                  >
                    <div className="text-xs">
                      <div className="font-bold text-ink">1. Verified Owner Confirmation</div>
                      <div className="text-slate-500 mt-0.5">
                        {rec.ownerConfirmed
                          ? `Confirmed ${new Date(rec.ownerConfirmedAt!).toLocaleString()}`
                          : 'Awaiting owner handover confirmation'}
                      </div>
                    </div>
                    {rec.ownerConfirmed && (
                      <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" aria-hidden="true" />
                    )}
                  </div>

                  <div
                    className={`rounded-xl border p-3.5 flex items-center justify-between ${
                      rec.finderConfirmed
                        ? 'border-emerald-200 bg-emerald-50/70'
                        : 'border-slate-200 bg-slate-50'
                    }`}
                  >
                    <div className="text-xs">
                      <div className="font-bold text-ink">2. Finder / Custodian Confirmation</div>
                      <div className="text-slate-500 mt-0.5">
                        {rec.finderConfirmed
                          ? `Confirmed ${new Date(rec.finderConfirmedAt!).toLocaleString()}`
                          : 'Awaiting finder handover confirmation'}
                      </div>
                    </div>
                    {rec.finderConfirmed && (
                      <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" aria-hidden="true" />
                    )}
                  </div>
                </div>

                {/* Handover Schedule */}
                {rec.status !== 'recovered' && (
                  <form
                    onSubmit={(e) => handleSchedule(e, rec.id)}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold text-ink">
                      <CalendarClock className="h-4 w-4 text-cobalt-600" aria-hidden="true" />
                      Handover Schedule (Safe Public Campus Spot)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        required
                        aria-label="Meeting location"
                        value={draft.location}
                        onChange={(e) =>
                          setScheduleDrafts((prev) => ({
                            ...prev,
                            [rec.id]: { ...draft, location: e.target.value }
                          }))
                        }
                        placeholder="e.g., North Library Security Desk"
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      />
                      <input
                        type="text"
                        required
                        aria-label="Meeting time"
                        value={draft.time}
                        onChange={(e) =>
                          setScheduleDrafts((prev) => ({
                            ...prev,
                            [rec.id]: { ...draft, time: e.target.value }
                          }))
                        }
                        placeholder="e.g., Today 4:30 PM"
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busyId === rec.id}
                      className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-ink hover:bg-slate-100"
                    >
                      {rec.meetingLocation ? 'Update Handover Schedule' : 'Schedule Safe Handover'}
                    </button>
                  </form>
                )}

                {rec.meetingLocation && (
                  <div className="text-xs text-slate-600 flex items-center gap-2">
                    <MapPin className="h-3.5 w-3.5 text-cobalt-600" aria-hidden="true" />
                    Scheduled at <strong>{rec.meetingLocation}</strong> · {rec.meetingTime}
                  </div>
                )}

                {/* Human Confirmation Actions */}
                {rec.status !== 'recovered' && (
                  <div className="flex flex-wrap gap-2.5 pt-2 border-t border-slate-100">
                    {mode === 'demo' ? (
                      <>
                        <button
                          type="button"
                          disabled={rec.ownerConfirmed || busyId === rec.id}
                          onClick={() => handleConfirm(rec.id, 'owner')}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cobalt-600 text-white text-xs font-semibold hover:bg-cobalt-700 disabled:opacity-50"
                        >
                          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                          {rec.ownerConfirmed ? 'Owner Confirmed' : 'Confirm as Owner (Demo)'}
                        </button>
                        <button
                          type="button"
                          disabled={rec.finderConfirmed || busyId === rec.id}
                          onClick={() => handleConfirm(rec.id, 'finder')}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                          {rec.finderConfirmed ? 'Finder Confirmed' : 'Confirm as Finder (Demo)'}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={
                          busyId === rec.id ||
                          (user?.uid === rec.ownerUserId && rec.ownerConfirmed) ||
                          (user?.uid === rec.finderUserId && rec.finderConfirmed)
                        }
                        onClick={() => handleConfirm(rec.id)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                        Confirm Handover Received / Completed
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

