import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Clock,
  MapPin,
  PlusCircle,
  RefreshCw,
  Search
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { ItemImage } from '../components/ItemImage';
import { useAppMode } from '../context/AppModeContext';
import { apiClient } from '../services/apiClient';
import {
  CAMPUS_ZONE_LABELS,
  CATEGORY_LABELS,
  type AgentStatusSummary,
  type DashboardSummary,
  type ItemRecord,
  type MatchRecord
} from '../types/api';

export function DashboardPage() {
  const { mode, user, getAuthToken } = useAppMode();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [items, setItems] = useState<ItemRecord[]>([]);
  const [matches, setMatches] = useState<MatchRecord[]>([]);
  const [agents, setAgents] = useState<AgentStatusSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [typeFilter, setTypeFilter] = useState<'all' | 'lost' | 'found'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const loadDashboard = useCallback(async () => {
    if (mode === 'workspace' && !user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const token = mode === 'workspace' ? await getAuthToken() : null;
      const [sumRes, itemsRes, matchesRes, agentRes] = await Promise.all([
        apiClient.getSummary(mode, token),
        apiClient.listItems(mode, token),
        apiClient.listMatches(mode, token),
        apiClient.getAgentActivity(mode, token)
      ]);
      setSummary(sumRes);
      setItems(itemsRes.items);
      setMatches(matchesRes.candidates);
      setAgents(agentRes.summaries);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard data.');
    } finally {
      setLoading(false);
    }
  }, [mode, user, getAuthToken]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hay = `${item.title} ${item.description} ${item.location.buildingOrSpot} ${item.attributes.brandOrText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, typeFilter, searchQuery]);

  if (mode === 'workspace' && !user) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="text-2xl font-bold text-ink">Sign in to view your Workspace</h1>
        <p className="text-sm text-slate-600">
          Your real Lost &amp; Found reports, matches, and verification workflows are protected.
        </p>
        <div className="flex justify-center gap-3 pt-2">
          <Link
            to="/auth"
            className="px-4 py-2.5 rounded-xl bg-cobalt-600 text-white text-sm font-semibold hover:bg-cobalt-700"
          >
            Sign In
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">
              {mode === 'demo' ? 'Interactive Demo Dashboard' : 'Recovery Workspace Dashboard'}
            </h1>
            <span
              className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                mode === 'demo'
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
              }`}
            >
              {mode === 'demo' ? 'Demo Sandbox' : summary?.dataSource === 'firestore' ? 'Firestore Live' : 'Workspace'}
            </span>
          </div>
          <p className="text-sm text-slate-600 mt-1">
            {mode === 'demo'
              ? 'Exploring isolated fictional campus scenarios. Click any item to inspect 4-factor compatibility breakdowns and test verification.'
              : 'Live metrics derived from your workspace database records.'}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadDashboard}
            aria-label="Refresh dashboard"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </button>
          <Link
            to="/report"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cobalt-600 text-white text-xs font-semibold hover:bg-cobalt-700 shadow-sm"
          >
            <PlusCircle className="h-4 w-4" aria-hidden="true" />
            Report Lost / Found Item
          </Link>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* 5-KPI Summary Strip */}
      <section aria-label="Workspace metrics summary" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {[
          { label: 'Lost Items', value: summary?.lostItems ?? 0, tone: 'text-rose-700' },
          { label: 'Found Items', value: summary?.foundItems ?? 0, tone: 'text-cobalt-700' },
          { label: 'Potential Matches', value: summary?.potentialMatches ?? 0, tone: 'text-amber-700' },
          { label: 'Active Recoveries', value: summary?.activeRecoveries ?? 0, tone: 'text-indigo-700' },
          { label: 'Successful Recoveries', value: summary?.successfulRecoveries ?? 0, tone: 'text-emerald-700' }
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <div className="text-xs font-medium text-slate-500">{kpi.label}</div>
            <div className={`text-2xl font-bold font-mono mt-1 ${kpi.tone}`}>
              {loading ? '—' : kpi.value}
            </div>
          </div>
        ))}
      </section>

      {/* Compact Real Backend Agent Strip */}
      <section aria-label="Five backend agents live status" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-cobalt-600" aria-hidden="true" />
            <h2 className="text-sm font-bold text-ink">
              Backend Workflow Agents (Real Execution Telemetry)
            </h2>
          </div>
          <Link
            to="/agents"
            className="text-xs font-semibold text-cobalt-600 hover:underline inline-flex items-center gap-1"
          >
            Full Agent Logs <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {agents.map((ag) => (
            <div
              key={ag.agentName}
              className="rounded-xl border border-slate-100 bg-slate-50 p-3 flex flex-col justify-between gap-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold font-mono text-ink">{ag.agentName}</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
                    ag.currentState === 'completed'
                      ? 'bg-emerald-100 text-emerald-800'
                      : ag.currentState === 'failed'
                      ? 'bg-rose-100 text-rose-800'
                      : ag.currentState === 'degraded'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {ag.currentState}
                </span>
              </div>
              <div className="text-[11px] text-slate-600">
                Runs: <strong className="font-mono">{ag.totalRuns}</strong>
                {ag.lastDurationMs !== null ? ` · ${ag.lastDurationMs}ms` : ''}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl p-1">
          {(['all', 'lost', 'found'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors ${
                typeFilter === t ? 'bg-ink text-white' : 'text-slate-600 hover:text-ink'
              }`}
            >
              {t === 'all' ? 'All Items' : `${t} Items`}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-80">
          <Search
            className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Filter items by keyword, brand, or location"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search title, brand, or building..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
          />
        </div>
      </div>

      {/* Items Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-72 rounded-2xl border border-slate-200 bg-white animate-pulse p-4" />
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-3">
          <h2 className="text-base font-bold text-ink">No items match your current filter</h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            {items.length === 0
              ? 'Report a lost or found item to trigger IntakeAgent, Gemini Vision attribute extraction, and multi-factor matching.'
              : 'Try clearing your search query or switching the Lost/Found filter.'}
          </p>
          <Link
            to="/report"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cobalt-600 text-white text-xs font-semibold hover:bg-cobalt-700"
          >
            <PlusCircle className="h-4 w-4" aria-hidden="true" />
            Report an Item
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredItems.map((item) => {
            const topMatch = matches
              .filter((m) => m.lostItemId === item.id || m.foundItemId === item.id)
              .sort((a, b) => b.compatibilityScore - a.compatibilityScore)[0];

            return (
              <Link
                key={item.id}
                to={`/items/${item.id}`}
                className="group rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm hover:shadow-md hover:border-cobalt-200 transition-all flex flex-col"
              >
                <div className="p-3 pb-0">
                  <ItemImage item={item} className="h-40 w-full object-cover rounded-xl" />
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                          item.type === 'lost'
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        }`}
                      >
                        {item.type}
                      </span>
                      <span className="text-[11px] font-medium text-slate-500">
                        {CATEGORY_LABELS[item.category]}
                      </span>
                    </div>

                    <h3 className="text-base font-bold text-ink group-hover:text-cobalt-700 transition-colors line-clamp-1">
                      {item.title}
                    </h3>
                    <p className="text-xs text-slate-600 line-clamp-2">{item.description}</p>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-slate-100 text-xs text-slate-500">
                    <div className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        {CAMPUS_ZONE_LABELS[item.location.campusZone]} · {item.location.buildingOrSpot}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        {new Date(item.occurredAt).toLocaleDateString()}
                      </span>
                      {topMatch ? (
                        <span className="inline-flex items-center gap-1 font-mono font-semibold text-cobalt-700">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Top Compat: {topMatch.compatibilityScore}/100
                        </span>
                      ) : (
                        <span className="text-slate-400">Status: {item.status}</span>
                      )}
                    </div>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

