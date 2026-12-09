import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Edit3,
  Lock,
  MapPin,
  ShieldCheck,
  Sparkles
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ItemImage } from '../components/ItemImage';
import { ScoreBreakdownCard } from '../components/ScoreBreakdownCard';
import { useAppMode } from '../context/AppModeContext';
import { apiClient } from '../services/apiClient';
import {
  CAMPUS_ZONE_LABELS,
  CATEGORY_LABELS,
  type ItemRecord,
  type MatchRecord,
  type VerificationRecord
} from '../types/api';

export function ItemDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { mode, user, getAuthToken } = useAppMode();
  const navigate = useNavigate();

  const [item, setItem] = useState<ItemRecord | null>(null);
  const [allItems, setAllItems] = useState<ItemRecord[]>([]);
  const [candidates, setCandidates] = useState<MatchRecord[]>([]);
  const [rejected, setRejected] = useState<MatchRecord[]>([]);
  const [verifications, setVerifications] = useState<VerificationRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showRejected, setShowRejected] = useState(false);

  // Attribute correction form
  const [editingAttrs, setEditingAttrs] = useState(false);
  const [editColors, setEditColors] = useState('');
  const [editBrand, setEditBrand] = useState('');
  const [editMaterial, setEditMaterial] = useState('');
  const [editCondition, setEditCondition] = useState('');
  const [editMarks, setEditMarks] = useState('');
  const [savingAttrs, setSavingAttrs] = useState(false);

  // Active Verification Challenge
  const [activeVerification, setActiveVerification] = useState<VerificationRecord | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [startingVerif, setStartingVerif] = useState(false);
  const [submittingVerif, setSubmittingVerif] = useState(false);
  const [reviewNote, setReviewNote] = useState('');

  const loadDetail = useCallback(async () => {
    if (!id) return;
    if (mode === 'workspace' && !user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const token = mode === 'workspace' ? await getAuthToken() : null;
      const [detailRes, listRes, verRes] = await Promise.all([
        apiClient.getItemDetail(mode, id, token),
        apiClient.listItems(mode, token),
        apiClient.listVerifications(mode, token)
      ]);
      setItem(detailRes.item);
      setCandidates(detailRes.candidates);
      setRejected(detailRes.rejected);
      setAllItems(listRes.items);
      setVerifications(verRes.verifications);

      setEditColors(detailRes.item.attributes.primaryColors.join(', '));
      setEditBrand(detailRes.item.attributes.brandOrText);
      setEditMaterial(detailRes.item.attributes.material);
      setEditCondition(detailRes.item.attributes.condition);
      setEditMarks(detailRes.item.attributes.distinctiveMarks.join(', '));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load item details.');
    } finally {
      setLoading(false);
    }
  }, [id, mode, user, getAuthToken]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  async function handleSaveAttributes(e: FormEvent) {
    e.preventDefault();
    if (!item) return;
    setSavingAttrs(true);
    setError(null);
    try {
      const token = mode === 'workspace' ? await getAuthToken() : null;
      const res = await apiClient.correctItemAttributes(
        mode,
        item.id,
        {
          primaryColors: editColors
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          brandOrText: editBrand.trim(),
          material: editMaterial.trim(),
          condition: editCondition.trim(),
          distinctiveMarks: editMarks
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        },
        token
      );
      setItem(res.item);
      setCandidates(res.candidates);
      setRejected(res.rejected);
      setEditingAttrs(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update attributes.');
    } finally {
      setSavingAttrs(false);
    }
  }

  async function handleStartVerification(match: MatchRecord) {
    setStartingVerif(true);
    setError(null);
    try {
      const existing = verifications.find((v) => v.matchId === match.id);
      if (existing) {
        setActiveVerification(existing);
        return;
      }
      const token = mode === 'workspace' ? await getAuthToken() : null;
      const res = await apiClient.startVerification(mode, match.id, token);
      setActiveVerification(res.verification);
      setVerifications((prev) => [res.verification, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not initiate verification.');
    } finally {
      setStartingVerif(false);
    }
  }

  async function handleSubmitAnswers(e: FormEvent) {
    e.preventDefault();
    if (!activeVerification) return;
    setSubmittingVerif(true);
    setError(null);
    try {
      const token = mode === 'workspace' ? await getAuthToken() : null;
      const res = await apiClient.submitVerification(mode, activeVerification.id, answers, token);
      setActiveVerification(res.verification);
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification submission failed.');
    } finally {
      setSubmittingVerif(false);
    }
  }

  async function handleHumanReview(approved: boolean) {
    if (!activeVerification) return;
    setSubmittingVerif(true);
    setError(null);
    try {
      const token = mode === 'workspace' ? await getAuthToken() : null;
      const res = await apiClient.reviewVerification(
        mode,
        activeVerification.id,
        approved,
        reviewNote,
        token
      );
      setActiveVerification(res.verification);
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Human review action failed.');
    } finally {
      setSubmittingVerif(false);
    }
  }

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-4 py-12">
        <div className="h-64 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      </div>
    );
  }

  if (!item) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12 space-y-4">
        <p className="text-sm text-rose-700">{error ?? 'Item not found in current mode.'}</p>
        <Link to="/dashboard" className="text-sm font-semibold text-cobalt-600 hover:underline">
          Back to Dashboard
        </Link>
      </div>
    );
  }

  const canEditAttributes = mode === 'demo' || item.ownerUserId === user?.uid;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div className="flex items-center justify-between gap-4">
        <Link
          to="/dashboard"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Dashboard
        </Link>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* Top Item Overview + Extracted Attributes */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <ItemImage item={item} className="h-56 w-full object-cover rounded-xl" />
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-bold uppercase ${
                  item.type === 'lost'
                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                    : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                }`}
              >
                {item.type} Item
              </span>
              <span className="text-xs font-medium text-slate-500">
                {CATEGORY_LABELS[item.category]}
              </span>
            </div>
            <h1 className="text-xl font-bold text-ink">{item.title}</h1>
            <p className="text-sm text-slate-600 leading-relaxed">{item.description}</p>
            <div className="pt-2 text-xs text-slate-500 space-y-1 border-t border-slate-100">
              <div className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                {CAMPUS_ZONE_LABELS[item.location.campusZone]} · {item.location.buildingOrSpot}
              </div>
              <div>Reported by: {item.ownerDisplayName}</div>
              <div>Occurred: {new Date(item.occurredAt).toLocaleString()}</div>
            </div>
          </div>
        </div>

        {/* Structured Attributes + Manual Correction */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-ink flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-cobalt-600" aria-hidden="true" />
                Structured Visual &amp; Semantic Attributes
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Source: <span className="font-mono">{item.attributes.analysisSource}</span> ·
                Confidence: {Math.round(item.attributes.confidence * 100)}%
              </p>
            </div>

            {canEditAttributes && (
              <button
                type="button"
                onClick={() => setEditingAttrs((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-ink hover:bg-slate-50"
              >
                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                {editingAttrs ? 'Cancel Edit' : 'Correct Attributes & Re-Match'}
              </button>
            )}
          </div>

          {editingAttrs ? (
            <form onSubmit={handleSaveAttributes} className="space-y-3 pt-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="editColors" className="block text-xs font-medium text-slate-700 mb-1">
                    Primary Colors (comma-separated)
                  </label>
                  <input
                    id="editColors"
                    type="text"
                    value={editColors}
                    onChange={(e) => setEditColors(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="editBrand" className="block text-xs font-medium text-slate-700 mb-1">
                    Brand / Visible Text
                  </label>
                  <input
                    id="editBrand"
                    type="text"
                    value={editBrand}
                    onChange={(e) => setEditBrand(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="editMaterial" className="block text-xs font-medium text-slate-700 mb-1">
                    Material
                  </label>
                  <input
                    id="editMaterial"
                    type="text"
                    value={editMaterial}
                    onChange={(e) => setEditMaterial(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="editCondition" className="block text-xs font-medium text-slate-700 mb-1">
                    Condition
                  </label>
                  <input
                    id="editCondition"
                    type="text"
                    value={editCondition}
                    onChange={(e) => setEditCondition(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="editMarks" className="block text-xs font-medium text-slate-700 mb-1">
                  Distinctive Marks (comma-separated)
                </label>
                <input
                  id="editMarks"
                  type="text"
                  value={editMarks}
                  onChange={(e) => setEditMarks(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingAttrs}
                  className="px-4 py-2 rounded-xl bg-cobalt-600 text-white text-xs font-semibold hover:bg-cobalt-700 disabled:opacity-50"
                >
                  {savingAttrs ? 'Saving & Re-Matching...' : 'Save & Recompute Compatibility'}
                </button>
              </div>
            </form>
          ) : (
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm pt-2">
              <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
                <dt className="text-xs text-slate-500">Sub-Category</dt>
                <dd className="font-semibold text-ink mt-0.5">{item.attributes.subCategory}</dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
                <dt className="text-xs text-slate-500">Primary Colors</dt>
                <dd className="font-semibold text-ink mt-0.5">
                  {item.attributes.primaryColors.join(', ')}
                </dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
                <dt className="text-xs text-slate-500">Brand / Text</dt>
                <dd className="font-semibold text-ink mt-0.5">{item.attributes.brandOrText}</dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
                <dt className="text-xs text-slate-500">Material &amp; Condition</dt>
                <dd className="font-semibold text-ink mt-0.5">
                  {item.attributes.material} · {item.attributes.condition}
                </dd>
              </div>
              <div className="sm:col-span-2 rounded-xl bg-slate-50 p-3 border border-slate-100">
                <dt className="text-xs text-slate-500">Distinctive Marks</dt>
                <dd className="font-medium text-ink mt-0.5">
                  {item.attributes.distinctiveMarks.length > 0
                    ? item.attributes.distinctiveMarks.join(' · ')
                    : 'None extracted'}
                </dd>
              </div>
            </dl>
          )}
        </div>
      </div>

      {/* Interactive Private Ownership Verification Challenge */}
      {activeVerification && (
        <section
          aria-label="Ownership verification challenge"
          className="rounded-2xl border-2 border-cobalt-200 bg-cobalt-50/40 p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Lock className="h-5 w-5 text-cobalt-600" aria-hidden="true" />
              <h2 className="text-lg font-bold text-ink">Private Ownership Verification</h2>
            </div>
            <span
              className={`px-2.5 py-0.5 rounded-full text-xs font-bold uppercase ${
                activeVerification.status === 'verified'
                  ? 'bg-emerald-100 text-emerald-800'
                  : activeVerification.status === 'needs_human_review'
                  ? 'bg-amber-100 text-amber-800'
                  : activeVerification.status === 'failed'
                  ? 'bg-rose-100 text-rose-800'
                  : 'bg-cobalt-100 text-cobalt-800'
              }`}
            >
              {activeVerification.status.replace(/_/g, ' ')}
            </span>
          </div>

          <p className="text-xs text-slate-600">
            Deterministic checks serve as the primary ownership gate. Expected answers are stored
            server-side and never sent to the browser.
            {mode === 'demo' && (
              <span className="block mt-1 text-amber-800 font-medium">
                Demo Hint for Judges: Try answering &quot;Yellow Yosemite mountain sticker&quot; for the
                headphones, or &quot;Zion park&quot; (partial) on the bottle to trigger Human Review!
              </span>
            )}
          </p>

          {activeVerification.status === 'pending' && (
            <form onSubmit={handleSubmitAnswers} className="space-y-4">
              {activeVerification.questions.map((q) => (
                <div key={q.id}>
                  <label htmlFor={q.id} className="block text-sm font-semibold text-ink mb-1.5">
                    {q.question}
                  </label>
                  <input
                    id={q.id}
                    type="text"
                    required
                    value={answers[q.id] ?? ''}
                    onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                    placeholder="Enter your private ownership detail..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm"
                  />
                </div>
              ))}
              <button
                type="submit"
                disabled={submittingVerif}
                className="px-4 py-2.5 rounded-xl bg-cobalt-600 text-white text-sm font-semibold hover:bg-cobalt-700 disabled:opacity-50"
              >
                {submittingVerif ? 'Evaluating...' : 'Submit Private Answer'}
              </button>
            </form>
          )}

          {activeVerification.status !== 'pending' && (
            <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-3">
              <div className="text-sm">
                Deterministic Gate Score:{' '}
                <strong className="font-mono">{activeVerification.deterministicScore}/100</strong>
              </div>
              {activeVerification.geminiAdvisoryNote && (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                  {activeVerification.geminiAdvisoryNote}
                </p>
              )}
              {activeVerification.status === 'needs_human_review' &&
                (mode === 'demo' || activeVerification.custodianUserId === user?.uid) && (
                  <div className="space-y-3 pt-2 border-t border-slate-100">
                    <p className="text-xs font-semibold text-ink">
                      Custodian Human Review Required (AI cannot auto-approve uncertain answers):
                    </p>
                    <input
                      type="text"
                      value={reviewNote}
                      onChange={(e) => setReviewNote(e.target.value)}
                      placeholder="Optional reviewer note..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={submittingVerif}
                        onClick={() => handleHumanReview(true)}
                        className="px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                      >
                        Approve Ownership
                      </button>
                      <button
                        type="button"
                        disabled={submittingVerif}
                        onClick={() => handleHumanReview(false)}
                        className="px-3.5 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
                      >
                        Reject Claim
                      </button>
                    </div>
                  </div>
                )}

              {activeVerification.status === 'verified' && (
                <div className="flex items-center justify-between pt-2">
                  <span className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    Ownership verified! Recovery handover case opened.
                  </span>
                  <button
                    type="button"
                    onClick={() => navigate('/recoveries')}
                    className="px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                  >
                    Proceed to Handover Tracker
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Ranked Candidate Matches */}
      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-bold text-ink">
            Ranked Compatibility Matches ({candidates.length})
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Scored across Visual (35%), Description (30%), Time (15%), and Location Zone (20%).
          </p>
        </div>

        {candidates.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            No compatible candidate matches found yet. Check rejected controls below or refine attributes.
          </div>
        ) : (
          <div className="space-y-4">
            {candidates.map((m) => {
              const counterpartId = m.lostItemId === item.id ? m.foundItemId : m.lostItemId;
              const counterpart = allItems.find((x) => x.id === counterpartId);
              return (
                <ScoreBreakdownCard
                  key={m.id}
                  match={m}
                  counterpart={counterpart}
                  onStartVerification={handleStartVerification}
                  startingVerification={startingVerif}
                />
              );
            })}
          </div>
        )}
      </section>

      {/* Rejected / Excluded Mismatches */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
        <button
          type="button"
          onClick={() => setShowRejected((v) => !v)}
          aria-expanded={showRejected}
          className="w-full flex items-center justify-between text-left"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-rose-600" aria-hidden="true" />
            <span className="text-sm font-bold text-ink">
              Rejected / Excluded Incompatible Items ({rejected.length})
            </span>
          </div>
          {showRejected ? (
            <ChevronUp className="h-4 w-4 text-slate-500" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-500" />
          )}
        </button>

        {showRejected && (
          <div className="space-y-2 pt-2 border-t border-slate-100">
            {rejected.length === 0 ? (
              <p className="text-xs text-slate-500">No rejected comparisons recorded for this item.</p>
            ) : (
              rejected.map((r) => {
                const counterpartId = r.lostItemId === item.id ? r.foundItemId : r.lostItemId;
                const counterpart = allItems.find((x) => x.id === counterpartId);
                return (
                  <div
                    key={r.id}
                    className="rounded-xl border border-rose-100 bg-rose-50/50 p-3 text-xs space-y-1"
                  >
                    <div className="font-semibold text-ink">
                      Excluded: {counterpart?.title ?? counterpartId}
                    </div>
                    <div className="text-rose-800">{r.rejectionReason ?? r.explanation}</div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </section>
    </div>
  );
}

