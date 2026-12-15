import { useEffect, useState } from 'react';
import { Check, ExternalLink, X } from 'lucide-react';
import { useWorkspace } from '../WorkspaceContext';
import { SettingsCard, SectionHeader, BTN_TEAL, BTN_SECONDARY } from './parts';

// ─── Current license ─────────────────────────────────────────────────────────
//
// Every plan side by side, with the account's own marked, so "what do I have"
// reads against "what's above it". Each plan is listed by the same six
// features — two each from Calibrate, Cost and Tune — so the cards can be
// compared row by row. View features opens the public pricing page for the
// full list.
//
// Upgrading is a request, not a checkout: Upgrade registers the interest and
// says when sales will be in touch, with Azure Marketplace for anyone who
// would rather buy now.

export type Plan = 'basic' | 'pro-cost' | 'pro-tune' | 'enterprise';

const FEATURES = [
  'Alert Rule Calibration',
  'Log Source Calibration',
  'Ingestion Management',
  'Cost Optimization',
  'False Positive ML',
  'Bulk-close Incidents',
] as const;
type Feature = typeof FEATURES[number];

/** true = included; 'limited' = included, but limited by data source (Basic). */
const PLANS: { key: Plan; name: string; features: Partial<Record<Feature, true | 'limited'>> }[] = [
  { key: 'basic', name: 'Basic', features: {
    'Alert Rule Calibration': 'limited', 'Log Source Calibration': 'limited',
  } },
  { key: 'pro-cost', name: 'Pro Cost', features: {
    'Alert Rule Calibration': true, 'Log Source Calibration': true,
    'Ingestion Management': true, 'Cost Optimization': true,
  } },
  { key: 'pro-tune', name: 'Pro Tune', features: {
    'Alert Rule Calibration': true, 'Log Source Calibration': true,
    'False Positive ML': true, 'Bulk-close Incidents': true,
  } },
  { key: 'enterprise', name: 'Enterprise', features: Object.fromEntries(FEATURES.map(f => [f, true])) },
];

const RENEWS = '31 Mar 2027';
const PRICING_URL = 'https://seculyze.com/pricing/';
// Placeholder until the listing's own URL is confirmed: a Marketplace search
// for Seculyze lands on the listing.
const MARKETPLACE_URL = 'https://azuremarketplace.microsoft.com/en-us/marketplace/apps?search=seculyze';

export default function LicenseSection() {
  const ws = useWorkspace();
  // The MSSP console runs on Enterprise; a single tenant is shown on Pro Tune.
  const plan: Plan = ws.single ? 'pro-tune' : 'enterprise';
  const current = PLANS.find(p => p.key === plan)!;
  const [upgradeOpen, setUpgradeOpen] = useState(false);

  return (
    <SettingsCard id="license">
      <SectionHeader title={`Current license: ${current.name}`} />

      {/* Every plan side by side, so "mine" reads against the rest: yours is
          outlined in teal and carries its renewal date, the others stay plain. */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 pt-2.5">
        {PLANS.map(p => {
          const mine = p.key === plan;
          return (
            <div
              key={p.key}
              aria-current={mine ? 'true' : undefined}
              className={`relative flex flex-col rounded-[8px] px-3.5 py-4 min-w-0 ${
                mine ? 'border border-[#2A96A8] ring-1 ring-[#2A96A8] bg-[#f3f9fa]' : 'border border-[var(--stroke)] bg-white'
              }`}
            >
              {mine && (
                <span className="absolute -top-2.5 left-3 inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] bg-[#2A96A8] text-white text-[11px] font-medium whitespace-nowrap">
                  <Check className="w-3 h-3" /> Your license
                </span>
              )}
              <p className="text-base font-semibold text-[#092E3F] pb-3 mb-3 border-b border-[#092E3F]/10">
                {p.name}{p.key === 'basic' && <span className="text-[#87999f]">*</span>}
              </p>
              <ul className="space-y-2 flex-1">
                {FEATURES.map(f => <FeatureRow key={f} name={f} value={p.features[f]} />)}
              </ul>
              {mine && <p className="text-[11px] text-[#6b828c] mt-3 pt-3 border-t border-[#2A96A8]/20">Renews {RENEWS}</p>}
            </div>
          );
        })}
      </div>
      {/* The way on, after the plans have been compared. */}
      <div className="flex flex-wrap items-center justify-between gap-3 mt-4 pt-4 border-t border-gray-100">
        <p className="text-[11px] text-[#87999f]">* Some Basic features are limited by data source.</p>
        <div className="flex items-center gap-2">
          <a href={PRICING_URL} target="_blank" rel="noopener noreferrer" className={BTN_SECONDARY}>
            View features <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <button onClick={() => setUpgradeOpen(true)} className={BTN_TEAL}>Upgrade</button>
        </div>
      </div>

      <UpgradeDialog open={upgradeOpen} onClose={() => setUpgradeOpen(false)} />
    </SettingsCard>
  );
}

/** One feature on a plan: included (teal tick) or not (grey cross, muted text). */
function FeatureRow({ name, value }: { name: string; value?: true | 'limited' }) {
  return (
    <li className="flex items-center gap-2 text-[13px] min-w-0" title={name}>
      {value
        ? <Check className="w-3.5 h-3.5 shrink-0 text-[#2A96A8]" aria-label="Included" />
        : <X className="w-3.5 h-3.5 shrink-0 text-[#c4cfd3]" aria-label="Not included" />}
      <span className={`truncate ${value ? 'text-[#092E3F]' : 'text-[#87999f]'}`}>
        {name}{value === 'limited' && <span className="text-[#87999f]">*</span>}
      </span>
    </li>
  );
}

function UpgradeDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open, onClose]);
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/30 backdrop-blur-[2px]" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-labelledby="upgrade-title" className="relative w-full max-w-[640px] bg-white rounded-[8px] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-[var(--stroke)]">
          <h3 id="upgrade-title" className="text-base font-semibold text-[#092E3F]">Upgrade Seculyze</h3>
          <button
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 flex items-center justify-center rounded-[4px] text-[#6b828c] hover:bg-[#f1f4f5] hover:text-[#092E3F] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="px-6 py-8 text-center text-sm leading-6 text-[#092E3F]">
          <p>Thank you for your interest — we aim to contact you within the next 8 working hours.</p>
          <p>
            Can&rsquo;t wait? Go through{' '}
            <a
              href={MARKETPLACE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-[#2A96A8] hover:text-[#1e7d8f] underline underline-offset-2"
            >
              Azure Marketplace
            </a>{' '}
            instead.
          </p>
        </div>
        <div className="flex justify-end px-6 py-3 border-t border-[var(--stroke)]">
          <button onClick={onClose} className={BTN_SECONDARY}>Close</button>
        </div>
      </div>
    </div>
  );
}
