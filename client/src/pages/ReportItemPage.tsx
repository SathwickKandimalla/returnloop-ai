import { useState, type ChangeEvent, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Lock, Sparkles, Upload } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAppMode } from '../context/AppModeContext';
import { apiClient } from '../services/apiClient';
import {
  CAMPUS_ZONE_LABELS,
  CATEGORY_LABELS,
  type CampusZone,
  type ItemCategory,
  type ItemType
} from '../types/api';

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export function ReportItemPage() {
  const { mode, user, getAuthToken } = useAppMode();
  const navigate = useNavigate();

  const [type, setType] = useState<ItemType>('lost');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ItemCategory>('electronics');
  const [description, setDescription] = useState('');
  const [occurredAt, setOccurredAt] = useState(() => toLocalDateTimeInput(new Date()));
  const [campusZone, setCampusZone] = useState<CampusZone>('north_library');
  const [buildingOrSpot, setBuildingOrSpot] = useState('');
  const [locationNotes, setLocationNotes] = useState('');

  const [privateQuestion, setPrivateQuestion] = useState('');
  const [privateAnswer, setPrivateAnswer] = useState('');

  const [showAttributeOverrides, setShowAttributeOverrides] = useState(false);
  const [overrideColors, setOverrideColors] = useState('');
  const [overrideBrand, setOverrideBrand] = useState('');
  const [overrideMaterial, setOverrideMaterial] = useState('');
  const [overrideMarks, setOverrideMarks] = useState('');

  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (mode === 'workspace' && !user) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="text-2xl font-bold text-ink">Sign in required to report to Workspace</h1>
        <p className="text-sm text-slate-600">
          Authenticate first, or switch to Demo Mode to test reporting safely.
        </p>
        <Link
          to="/auth"
          className="inline-flex px-4 py-2.5 rounded-xl bg-cobalt-600 text-white text-sm font-semibold"
        >
          Go to Sign In
        </Link>
      </div>
    );
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setImageFile(null);
      setPreviewUrl(null);
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Photo must be 5 MB or smaller.');
      return;
    }
    setError(null);
    setImageFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const formData = new FormData();
      formData.append('type', type);
      formData.append('title', title.trim());
      formData.append('category', category);
      formData.append('description', description.trim());
      formData.append('occurredAt', new Date(occurredAt).toISOString());
      formData.append('campusZone', campusZone);
      formData.append('buildingOrSpot', buildingOrSpot.trim());
      if (locationNotes.trim()) formData.append('locationNotes', locationNotes.trim());
      if (privateQuestion.trim()) formData.append('privateQuestion', privateQuestion.trim());
      if (privateAnswer.trim()) formData.append('privateAnswer', privateAnswer.trim());

      if (showAttributeOverrides) {
        const overrides: Record<string, unknown> = {};
        if (overrideColors.trim()) {
          overrides.primaryColors = overrideColors
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
        }
        if (overrideBrand.trim()) overrides.brandOrText = overrideBrand.trim();
        if (overrideMaterial.trim()) overrides.material = overrideMaterial.trim();
        if (overrideMarks.trim()) {
          overrides.distinctiveMarks = overrideMarks
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
        }
        if (Object.keys(overrides).length > 0) {
          formData.append('overrideAttributes', JSON.stringify(overrides));
        }
      }

      if (imageFile) {
        formData.append('image', imageFile);
      }

      const token = mode === 'workspace' ? await getAuthToken() : null;
      const idempotencyKey = crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
      const res = await apiClient.createItem(mode, formData, token, idempotencyKey);
      navigate(`/items/${res.item.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit report.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-ink">
          Report a {type === 'lost' ? 'Lost' : 'Found'} Item
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Submitting runs <span className="font-mono font-semibold">IntakeAgent</span>, extracts
          attributes via Gemini Vision, runs{' '}
          <span className="font-mono font-semibold">MatchingAgent</span> (35/30/15/20), and logs
          real workflow telemetry.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 flex items-center gap-2"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-6"
      >
        {/* Lost vs Found Toggle */}
        <div>
          <span className="block text-sm font-semibold text-ink mb-2">Report Type</span>
          <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Report type">
            {(['lost', 'found'] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={type === t}
                onClick={() => setType(t)}
                className={`py-3 px-4 rounded-xl border text-sm font-semibold transition-all ${
                  type === t
                    ? t === 'lost'
                      ? 'border-rose-600 bg-rose-50 text-rose-800'
                      : 'border-emerald-600 bg-emerald-50 text-emerald-800'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {t === 'lost' ? 'I Lost This Item' : 'I Found This Item'}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="title" className="block text-sm font-medium text-slate-700 mb-1">
              Item Title *
            </label>
            <input
              id="title"
              type="text"
              required
              minLength={3}
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Midnight Blue Sony Headphones"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label htmlFor="category" className="block text-sm font-medium text-slate-700 mb-1">
              Category *
            </label>
            <select
              id="category"
              value={category}
              onChange={(e) => setCategory(e.target.value as ItemCategory)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white"
            >
              {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="description" className="block text-sm font-medium text-slate-700 mb-1">
            Detailed Description *
          </label>
          <textarea
            id="description"
            required
            minLength={10}
            maxLength={1500}
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Color, brand, carrying case, wear/scratches, and context where it was lost or found..."
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="occurredAt" className="block text-sm font-medium text-slate-700 mb-1">
              Date &amp; Time *
            </label>
            <input
              id="occurredAt"
              type="datetime-local"
              required
              value={occurredAt}
              onChange={(e) => setOccurredAt(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
            />
          </div>

          <div>
            <label htmlFor="campusZone" className="block text-sm font-medium text-slate-700 mb-1">
              Campus Zone *
            </label>
            <select
              id="campusZone"
              value={campusZone}
              onChange={(e) => setCampusZone(e.target.value as CampusZone)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm bg-white"
            >
              {Object.entries(CAMPUS_ZONE_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="buildingOrSpot" className="block text-sm font-medium text-slate-700 mb-1">
              Building / Spot *
            </label>
            <input
              id="buildingOrSpot"
              type="text"
              required
              minLength={2}
              value={buildingOrSpot}
              onChange={(e) => setBuildingOrSpot(e.target.value)}
              placeholder="e.g., 3rd Floor Quiet Study"
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
            />
          </div>
        </div>

        {/* Photo Upload */}
        <div className="space-y-2">
          <label htmlFor="photoUpload" className="block text-sm font-medium text-slate-700">
            Item Photo (Optional · JPEG, PNG, WebP up to 5 MB · Stored Privately)
          </label>
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
            <label
              htmlFor="photoUpload"
              className="cursor-pointer inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-ink hover:bg-slate-100"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              {imageFile ? 'Replace Photo' : 'Choose Photo'}
            </label>
            <input
              id="photoUpload"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              className="sr-only"
            />
            <span className="text-xs text-slate-500">
              {imageFile ? `${imageFile.name} (${Math.round(imageFile.size / 1024)} KB)` : 'No file selected'}
            </span>
          </div>
          {previewUrl && (
            <img
              src={previewUrl}
              alt="Selected item preview"
              className="h-36 rounded-xl border border-slate-200 object-cover"
            />
          )}
        </div>

        {/* Private Ownership Verification Clue */}
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-cobalt-600" aria-hidden="true" />
            <h2 className="text-sm font-bold text-ink">
              Private Ownership Verification Detail (Server-Only)
            </h2>
          </div>
          <p className="text-xs text-slate-600">
            Stored exclusively in <span className="font-mono">verificationSecrets</span> and never
            shown in public listings, match explanations, or agent logs.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="privateQuestion" className="block text-xs font-medium text-slate-700 mb-1">
                Verification Prompt (Optional)
              </label>
              <input
                id="privateQuestion"
                type="text"
                value={privateQuestion}
                onChange={(e) => setPrivateQuestion(e.target.value)}
                placeholder="e.g., What sticker is inside the lid?"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label htmlFor="privateAnswer" className="block text-xs font-medium text-slate-700 mb-1">
                Expected Private Answer (Optional)
              </label>
              <input
                id="privateAnswer"
                type="text"
                value={privateAnswer}
                onChange={(e) => setPrivateAnswer(e.target.value)}
                placeholder="e.g., Yellow Yosemite sticker"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </div>
          </div>
        </div>

        {/* Manual Attribute Overrides */}
        <div>
          <button
            type="button"
            onClick={() => setShowAttributeOverrides((v) => !v)}
            className="text-xs font-semibold text-cobalt-600 hover:underline inline-flex items-center gap-1"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {showAttributeOverrides
              ? 'Hide manual attribute overrides'
              : 'Optional: Manually specify/override AI-extracted attributes'}
          </button>

          {showAttributeOverrides && (
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-slate-200 p-4">
              <div>
                <label htmlFor="overrideColors" className="block text-xs font-medium text-slate-700 mb-1">
                  Primary Colors (comma-separated)
                </label>
                <input
                  id="overrideColors"
                  type="text"
                  value={overrideColors}
                  onChange={(e) => setOverrideColors(e.target.value)}
                  placeholder="midnight blue, dark gray"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="overrideBrand" className="block text-xs font-medium text-slate-700 mb-1">
                  Brand / Visible Text
                </label>
                <input
                  id="overrideBrand"
                  type="text"
                  value={overrideBrand}
                  onChange={(e) => setOverrideBrand(e.target.value)}
                  placeholder="Sony"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="overrideMaterial" className="block text-xs font-medium text-slate-700 mb-1">
                  Material
                </label>
                <input
                  id="overrideMaterial"
                  type="text"
                  value={overrideMaterial}
                  onChange={(e) => setOverrideMaterial(e.target.value)}
                  placeholder="Matte Plastic"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="overrideMarks" className="block text-xs font-medium text-slate-700 mb-1">
                  Distinctive Marks (comma-separated)
                </label>
                <input
                  id="overrideMarks"
                  type="text"
                  value={overrideMarks}
                  onChange={(e) => setOverrideMarks(e.target.value)}
                  placeholder="Zippered case, corner scuff"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <Link
            to="/dashboard"
            className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cobalt-600 text-white text-sm font-semibold hover:bg-cobalt-700 disabled:opacity-50 shadow-sm"
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            {submitting ? 'Running Intake & Matching...' : 'Submit Report & Run Matching'}
          </button>
        </div>
      </form>
    </div>
  );
}

