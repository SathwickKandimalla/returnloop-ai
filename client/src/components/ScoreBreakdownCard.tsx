import { AlertTriangle, CheckCircle2, Info, ShieldQuestion } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ItemRecord, MatchRecord } from '../types/api';

interface ScoreBreakdownCardProps {
  match: MatchRecord;
  counterpart?: ItemRecord;
  onStartVerification?: (match: MatchRecord) => void;
  startingVerification?: boolean;
}

function FactorBar({
  label,
  weightPct,
  score
}: {
  label: string;
  weightPct: number;
  score: number;
}) {
  const barColor =
    score >= 75 ? 'bg-emerald-600' : score >= 45 ? 'bg-cobalt-600' : 'bg-amber-500';

  return (
    <div>
      <div className="flex items-center justify-between text-xs mb-1">
        <span className="font-medium text-slate-700">
          {label} <span className="text-slate-400">({weightPct}% weight)</span>
        </span>
        <span className="font-mono font-semibold text-ink">{score}/100</span>
      </div>
      <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all ${barColor}`}
          style={{ width: `${Math.max(4, Math.min(100, score))}%` }}
        />
      </div>
    </div>
  );
}

export function ScoreBreakdownCard({
  match,
  counterpart,
  onStartVerification,
  startingVerification
}: ScoreBreakdownCardProps) {
  const { breakdown } = match;
  const badgeStyle =
    match.compatibilityScore >= 75
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : match.compatibilityScore >= 45
      ? 'bg-cobalt-50 text-cobalt-700 border-cobalt-200'
      : 'bg-amber-50 text-amber-700 border-amber-200';

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${badgeStyle}`}>
              Compatibility: {match.compatibilityScore}/100
            </span>
            <span className="text-xs font-mono uppercase tracking-wider text-slate-500">
              {match.status.replace('_', ' ')}
            </span>
          </div>
          {counterpart ? (
            <h3 className="text-base font-bold text-ink mt-2">
              <Link to={`/items/${counterpart.id}`} className="hover:text-cobalt-600 underline-offset-2 hover:underline">
                {counterpart.title}
              </Link>
            </h3>
          ) : (
            <h3 className="text-base font-bold text-ink mt-2">Candidate Match {match.id}</h3>
          )}
          <p className="text-xs text-slate-500 flex items-center gap-1 mt-1">
            <Info className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            Compatibility score (weighted similarity index, not a probability of ownership).
          </p>
        </div>

        {onStartVerification && match.status !== 'closed' && (
          <button
            type="button"
            disabled={startingVerification || match.status === 'verified'}
            onClick={() => onStartVerification(match)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cobalt-600 text-white text-xs font-semibold hover:bg-cobalt-700 disabled:opacity-50 transition-colors"
          >
            <ShieldQuestion className="h-4 w-4" aria-hidden="true" />
            {match.status === 'verified'
              ? 'Ownership Verified'
              : match.status === 'verification_started'
              ? 'Open Ownership Challenge'
              : startingVerification
              ? 'Starting Challenge...'
              : 'Verify Ownership'}
          </button>
        )}
      </div>

      {/* 4-Factor Breakdown */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        <FactorBar
          label="Visual Attributes"
          weightPct={Math.round(breakdown.weights.visual * 100)}
          score={breakdown.visual}
        />
        <FactorBar
          label="Description Match"
          weightPct={Math.round(breakdown.weights.description * 100)}
          score={breakdown.description}
        />
        <FactorBar
          label="Time Plausibility"
          weightPct={Math.round(breakdown.weights.time * 100)}
          score={breakdown.time}
        />
        <FactorBar
          label="Location Zone"
          weightPct={Math.round(breakdown.weights.location * 100)}
          score={breakdown.location}
        />
      </div>

      <p className="text-sm text-slate-700 bg-slate-50 rounded-xl p-3 border border-slate-100">
        {match.explanation}
      </p>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div>
          <h4 className="font-semibold text-emerald-800 flex items-center gap-1 mb-1.5">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            Matching Traits ({match.matchingTraits.length})
          </h4>
          {match.matchingTraits.length === 0 ? (
            <p className="text-slate-400">None recorded</p>
          ) : (
            <ul className="space-y-1 text-slate-700">
              {match.matchingTraits.map((t, i) => (
                <li key={i} className="bg-emerald-50/60 border border-emerald-100 rounded-lg px-2.5 py-1">
                  {t}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <h4 className="font-semibold text-amber-800 flex items-center gap-1 mb-1.5">
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            Mismatches / Caveats ({match.mismatches.length})
          </h4>
          {match.mismatches.length === 0 ? (
            <p className="text-slate-500 bg-slate-50 rounded-lg px-2.5 py-1">
              No conflicting traits detected.
            </p>
          ) : (
            <ul className="space-y-1 text-slate-700">
              {match.mismatches.map((m, i) => (
                <li key={i} className="bg-amber-50/70 border border-amber-100 rounded-lg px-2.5 py-1">
                  {m}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </article>
  );
}

