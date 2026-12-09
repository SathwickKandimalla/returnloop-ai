import { useCallback, useEffect, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Clock, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAppMode } from '../context/AppModeContext';
import { apiClient } from '../services/apiClient';
import type { AgentName, AgentStatusSummary, WorkflowEventRecord } from '../types/api';

export function AgentActivityPage() {
  const { mode, user, getAuthToken } = useAppMode();
  const [summaries, setSummaries] = useState<AgentStatusSummary[]>([]);
  const [events, setEvents] = useState<WorkflowEventRecord[]>([]);
  const [selectedAgent, setSelectedAgent] = useState<AgentName | 'ALL'>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadActivity = useCallback(async () => {
    if (mode === 'workspace' && !user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const token = mode === 'workspace' ? await getAuthToken() : null;
      const res = await apiClient.getAgentActivity(mode, token);
      setSummaries(res.summaries);
      setEvents(res.events);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load agent activity.');
    } finally {
      setLoading(false);
    }
  }, [mode, user, getAuthToken]);

  useEffect(() => {
    loadActivity();
  }, [loadActivity]);

  if (mode === 'workspace' && !user) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="text-2xl font-bold text-ink">Sign in to inspect Workspace Agent Activity</h1>
        <Link
          to="/auth"
          className="inline-flex px-4 py-2.5 rounded-xl bg-cobalt-600 text-white text-sm font-semibold"
        >
          Sign In
        </Link>
      </div>
    );
  }

  const visibleEvents =
    selectedAgent === 'ALL' ? events : events.filter((e) => e.agentName === selectedAgent);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink flex items-center gap-2.5">
            <Activity className="h-6 w-6 text-cobalt-600" aria-hidden="true" />
            Workflow Orchestrator &amp; Agent Activity
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Live execution telemetry from the five backend workflow modules. Every event is
            generated from real backend execution—never hardcoded fake logs—and private answers are
            strictly redacted.
          </p>
        </div>

        <button
          type="button"
          onClick={loadActivity}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-ink hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Refresh Telemetry
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* 5 Agent Status Cards */}
      <section aria-label="Agent module cards" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
        {summaries.map((ag) => (
          <div
            key={ag.agentName}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col justify-between space-y-3"
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold font-mono text-ink">{ag.agentName}</h2>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                    ag.currentState === 'completed'
                      ? 'bg-emerald-100 text-emerald-800'
                      : ag.currentState === 'failed'
                      ? 'bg-rose-100 text-rose-800'
                      : ag.currentState === 'degraded'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {ag.currentState}
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">{ag.role}</p>
            </div>

            <div className="pt-3 border-t border-slate-100 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">Executions</span>
                <span className="font-mono font-semibold text-ink">
                  {ag.totalRuns} ({ag.successCount} ok / {ag.failureCount} err)
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Last Duration</span>
                <span className="font-mono text-ink">
                  {ag.lastDurationMs !== null ? `${ag.lastDurationMs} ms` : '—'}
                </span>
              </div>
              {ag.lastSummary && (
                <p className="text-[11px] text-slate-500 pt-1 line-clamp-2">{ag.lastSummary}</p>
              )}
            </div>
          </div>
        ))}
      </section>

      {/* Filter & Chronological Event Table */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-ink">
            Execution Event Log ({visibleEvents.length})
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                'ALL',
                'IntakeAgent',
                'MatchingAgent',
                'VerificationAgent',
                'NotificationAgent',
                'RecoveryAgent'
              ] as const
            ).map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => setSelectedAgent(name)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                  selectedAgent === name
                    ? 'bg-ink text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {name === 'ALL' ? 'All Agents' : name}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading real workflow events...</div>
        ) : visibleEvents.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No workflow events recorded yet in this scope. Submit a report or run verification to
            generate live agent telemetry.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[11px]">
                <tr>
                  <th scope="col" className="px-4 py-3 text-left font-semibold">
                    Agent &amp; Action
                  </th>
                  <th scope="col" className="px-4 py-3 text-left font-semibold">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-3 text-left font-semibold">
                    Duration
                  </th>
                  <th scope="col" className="px-4 py-3 text-left font-semibold">
                    Input Summary
                  </th>
                  <th scope="col" className="px-4 py-3 text-left font-semibold">
                    Output Summary
                  </th>
                  <th scope="col" className="px-4 py-3 text-left font-semibold">
                    Timestamp
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {visibleEvents.map((evt) => (
                  <tr key={evt.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-bold font-mono text-ink">{evt.agentName}</div>
                      <div className="text-[11px] text-slate-500 font-mono">{evt.action}</div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold ${
                          evt.status === 'success'
                            ? 'bg-emerald-50 text-emerald-700'
                            : evt.status === 'degraded'
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {evt.status === 'success' ? (
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                        )}
                        {evt.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap font-mono text-slate-700">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3 text-slate-400" aria-hidden="true" />
                        {evt.durationMs}ms
                      </span>
                    </td>
                    <td className="px-4 py-3 max-w-xs text-slate-600">{evt.inputSummary}</td>
                    <td className="px-4 py-3 max-w-sm text-ink">
                      {evt.outputSummary}
                      {evt.errorMessage && (
                        <div className="text-rose-700 font-medium mt-0.5">{evt.errorMessage}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap font-mono text-[11px] text-slate-500">
                      {new Date(evt.createdAt).toLocaleTimeString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

