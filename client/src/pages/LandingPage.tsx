import { ArrowRight, CheckCircle2, Eye, Lock, SearchCheck, Sparkles, Workflow } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAppMode } from '../context/AppModeContext';

const AGENTS_OVERVIEW = [
  {
    name: '1. IntakeAgent',
    desc: 'Validates photos with magic-byte checks, stores to private GCS, and extracts structured visual attributes via Gemini Vision (cached by SHA-256).'
  },
  {
    name: '2. MatchingAgent',
    desc: 'Rejects incompatible categories and timelines, then scores Visual (35%), Description (30%), Time (15%), and Location Zone (20%).'
  },
  {
    name: '3. VerificationAgent',
    desc: 'Issues private ownership questions with answer keys isolated server-side. Uncertain answers require human custodian review.'
  },
  {
    name: '4. NotificationAgent',
    desc: 'Dispatches deduplicated, idempotent in-app alerts on matches, verification reviews, and handover updates.'
  },
  {
    name: '5. RecoveryAgent',
    desc: 'Coordinates safe campus handover scheduling and enforces dual human confirmation before closing the case.'
  }
];

const DEMO_SCENARIOS = [
  {
    badge: 'Scenario 1 · High Match',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    title: 'Midnight Blue Sony WH-1000XM5 Headphones',
    summary:
      'North Library 3rd Floor. Strong visual, description, time, and location compatibility with private carrying-case sticker verification.'
  },
  {
    badge: 'Scenario 2 · Borderline / Review',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
    title: 'Matte Black 32oz Hydro Flask Bottle',
    summary:
      'Student Union vs Science Quad adjacent zone decay. Ideal for testing partial compatibility & human review escalation.'
  },
  {
    badge: 'Scenario 3 · Rejection Control',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    title: 'Brown Leather Wallet & Timeline Control',
    summary:
      'Demonstrates strict category incompatibility rejection and logical found-before-lost chronological filtering.'
  }
];

export function LandingPage() {
  const { setMode } = useAppMode();
  const navigate = useNavigate();

  function launchInteractiveDemo() {
    setMode('demo');
    navigate('/dashboard');
  }

  return (
    <div className="space-y-20 pb-20">
      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-24 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cobalt-50 border border-cobalt-100 text-cobalt-700 text-xs font-semibold">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              ReturnLoop AI · The Lost &amp; Found Detective
            </div>

            <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-ink leading-[1.12]">
              Explainable item recovery, verified before handover.
            </h1>

            <p className="text-lg text-slate-600 max-w-2xl leading-relaxed">
              ReturnLoop AI pairs Gemini multimodal attribute extraction with deterministic
              compatibility scoring, private ownership challenges, and dual-confirmed handover
              tracking—coordinated by five auditable backend agents.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={launchInteractiveDemo}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-cobalt-600 text-white text-sm font-semibold shadow-sm hover:bg-cobalt-700 transition-colors"
              >
                Explore Interactive Demo
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <Link
                to="/report"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-slate-300 bg-white text-ink text-sm font-semibold hover:bg-slate-50 transition-colors"
              >
                Report Lost or Found Item
              </Link>
              <Link
                to="/agents"
                onClick={() => setMode('demo')}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold text-slate-600 hover:text-ink"
              >
                Inspect Live Agent Logs
              </Link>
            </div>

            <div className="grid grid-cols-3 gap-4 pt-6 border-t border-slate-100 max-w-xl">
              <div>
                <div className="text-2xl font-bold font-mono text-ink">35/30/15/20</div>
                <div className="text-xs text-slate-500">Explainable Factor Weights</div>
              </div>
              <div>
                <div className="text-2xl font-bold font-mono text-ink">5 Agents</div>
                <div className="text-xs text-slate-500">Auditable Backend Pipeline</div>
              </div>
              <div>
                <div className="text-2xl font-bold font-mono text-ink">2-Party</div>
                <div className="text-xs text-slate-500">Human Handover Sign-Off</div>
              </div>
            </div>
          </div>

          {/* Right Panel: Detective Pipeline Card */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono uppercase tracking-wider text-slate-500 font-semibold">
                  Recovery Pipeline Architecture
                </span>
                <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-xs font-semibold border border-emerald-200">
                  Zero Secret Leakage
                </span>
              </div>

              <div className="space-y-3">
                {[
                  {
                    icon: Eye,
                    title: 'Gemini Vision Intake + SHA-256 Cache',
                    meta: 'Private GCS storage · User-editable attributes'
                  },
                  {
                    icon: SearchCheck,
                    title: 'Compatibility Scoring (Not Probability)',
                    meta: 'Hard category & timeline gates before ranking'
                  },
                  {
                    icon: Lock,
                    title: 'Server-Only Verification Secrets',
                    meta: 'Deterministic primary check + human review'
                  },
                  {
                    icon: CheckCircle2,
                    title: 'Dual Human Handover Confirmation',
                    meta: 'Owner & finder sign-off closes competing matches'
                  }
                ].map((step) => (
                  <div
                    key={step.title}
                    className="flex items-start gap-3 rounded-xl bg-white p-3.5 border border-slate-200"
                  >
                    <div className="h-8 w-8 rounded-lg bg-cobalt-50 text-cobalt-600 flex items-center justify-center shrink-0">
                      <step.icon className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-ink">{step.title}</div>
                      <div className="text-xs text-slate-500 mt-0.5">{step.meta}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Three Fictional Demo Scenarios */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-ink">Preloaded Detective Scenarios</h2>
            <p className="text-sm text-slate-600 mt-1">
              Isolated fictional campus scenarios let you evaluate matching, verification, and
              rejection logic without touching real user data.
            </p>
          </div>
          <button
            type="button"
            onClick={launchInteractiveDemo}
            className="text-sm font-semibold text-cobalt-600 hover:text-cobalt-700 inline-flex items-center gap-1"
          >
            Open Demo Dashboard <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {DEMO_SCENARIOS.map((sc) => (
            <div
              key={sc.title}
              className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm flex flex-col justify-between space-y-4"
            >
              <div className="space-y-3">
                <span
                  className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold border ${sc.badgeClass}`}
                >
                  {sc.badge}
                </span>
                <h3 className="text-base font-bold text-ink">{sc.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{sc.summary}</p>
              </div>
              <button
                type="button"
                onClick={launchInteractiveDemo}
                className="text-left text-xs font-semibold text-cobalt-600 hover:text-cobalt-700 inline-flex items-center gap-1"
              >
                Inspect in Demo Mode <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Five Backend Agents */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex items-center gap-2">
          <Workflow className="h-5 w-5 text-cobalt-600" aria-hidden="true" />
          <h2 className="text-2xl font-bold text-ink">Five Coordinated Backend Modules</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {AGENTS_OVERVIEW.map((a) => (
            <div
              key={a.name}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-2"
            >
              <h3 className="text-sm font-bold font-mono text-cobalt-700">{a.name}</h3>
              <p className="text-xs text-slate-600 leading-relaxed">{a.desc}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

