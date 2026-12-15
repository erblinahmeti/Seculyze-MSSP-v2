import { useState } from 'react';
import { toast } from 'sonner@2.0.3';
import { ChangeHistory, type ChangeEntry } from '../ChangeHistory';
import { useWorkspace } from '../WorkspaceContext';
import { SettingsCard, SectionHeader, Field, SaveBar, INPUT, CURRENT_USER, now, useScoped } from './parts';

// ─── App currency ────────────────────────────────────────────────────────────

export const CURRENCIES = [
  { code: 'EUR', name: 'Euro' },
  { code: 'USD', name: 'US dollar' },
  { code: 'GBP', name: 'British pound' },
  { code: 'DKK', name: 'Danish krone' },
  { code: 'SEK', name: 'Swedish krona' },
  { code: 'NOK', name: 'Norwegian krone' },
  { code: 'CHF', name: 'Swiss franc' },
] as const;
export type Currency = typeof CURRENCIES[number]['code'];

const symbolOf = (code: Currency) =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency: code }).formatToParts(0).find(p => p.type === 'currency')?.value ?? code;

export const money = (v: number, code: Currency, digits = 0) =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency: code, maximumFractionDigits: digits, minimumFractionDigits: digits }).format(v);

export function CurrencySection({ currency, setCurrency }: { currency: Currency; setCurrency: (c: Currency) => void }) {
  const scoped = useScoped();
  const [history, setHistory] = useState<ChangeEntry[]>([]);
  const change = (next: Currency) => {
    const prev = currency;
    if (next === prev) return;
    setCurrency(next);
    setHistory(h => [{ change: `Changed from ${prev} to ${next}`, by: CURRENT_USER.email, at: now() }, ...h]);
    toast.success(`App currency set to ${next}`, {
      action: { label: 'Undo', onClick: () => { setCurrency(prev); setHistory(h => [{ change: `Changed from ${next} to ${prev}`, by: CURRENT_USER.email, at: now() }, ...h]); } },
      duration: 6000,
    });
  };
  return (
    <SettingsCard id="currency">
      <SectionHeader
        title="App currency"
        description="The currency costs and savings are shown in across the app."
        className="mb-0"
        right={
          <select
            value={currency}
            onChange={e => change(e.target.value as Currency)}
            aria-label="App currency"
            className="w-56 px-3 py-2 bg-white border border-[var(--stroke)] rounded-[4px] text-sm text-[#092E3F] focus:outline-none focus:border-[#2A96A8]"
          >
            {CURRENCIES.map(c => <option key={c.code} value={c.code}>{c.code} · {c.name} ({symbolOf(c.code)})</option>)}
          </select>
        }
      />
      {history.length > 0 && (
        <div className="mt-3 pt-3 border-t border-gray-100 space-y-1.5">
          <ChangeHistory entries={scoped.entries(history)} />
        </div>
      )}
    </SettingsCard>
  );
}

// ─── Cost settings ───────────────────────────────────────────────────────────
//
// The figures the savings reports are worked out from. What each false
// positive costs in analyst time is shown as they're typed, so the three
// numbers read as one calculation rather than three unrelated boxes.

interface CostInputs { salary: string; employees: string; fpMinutes: string }

// Working hours in an analyst's year, after holidays and leave.
const HOURS_PER_YEAR = 1650;

const LABELS: Record<keyof CostInputs, string> = {
  salary: 'Average cyber analyst salary',
  employees: 'Number of employees',
  fpMinutes: 'Average time to handle a false positive',
};

const errorOf = (k: keyof CostInputs, v: string) => {
  const n = Number(v);
  if (v.trim() === '' || Number.isNaN(n)) return 'Enter a number.';
  if (n <= 0) return 'Must be more than 0.';
  if (k !== 'salary' && !Number.isInteger(n)) return 'Use a whole number.';
  if (k === 'fpMinutes' && n > 480) return 'That is more than a working day.';
  return null;
};

export function CostSettingsSection({ currency }: { currency: Currency }) {
  const ws = useWorkspace();
  const scoped = useScoped();
  const [saved, setSaved] = useState<CostInputs>({ salary: '72000', employees: '1200', fpMinutes: '20' });
  const [draft, setDraft] = useState(saved);
  const [history, setHistory] = useState<ChangeEntry[]>([
    { change: 'Average time to handle a false positive changed from 15 min to 20 min', by: 'kristian@seculyze.com', at: '2026-10-14T13:30:00' },
  ]);

  const keys = Object.keys(LABELS) as (keyof CostInputs)[];
  const errors = Object.fromEntries(keys.map(k => [k, errorOf(k, draft[k])])) as Record<keyof CostInputs, string | null>;
  const valid = keys.every(k => !errors[k]);
  const changed = keys.filter(k => Number(draft[k]) !== Number(saved[k]) || draft[k].trim() === '');

  const fmt = (k: keyof CostInputs, v: string) =>
    k === 'salary' ? money(Number(v), currency) : k === 'fpMinutes' ? `${v} min` : Number(v).toLocaleString('en-GB');

  const save = () => {
    const at = now();
    setHistory(h => [
      ...changed.map(k => ({ change: `${LABELS[k]} changed from ${fmt(k, saved[k])} to ${fmt(k, draft[k])}`, by: CURRENT_USER.email, at })),
      ...h,
    ]);
    setSaved(draft);
    toast.success('Cost settings saved');
  };

  const perFp = valid ? (Number(draft.salary) / HOURS_PER_YEAR) * (Number(draft.fpMinutes) / 60) : null;

  return (
    <SettingsCard id="cost">
      <SectionHeader
        title="Cost settings"
        info={<p>Seculyze uses these to put a price on analyst time — what each false positive costs to handle, and what noise reduction and auto-close save {ws.single ? 'you' : 'each tenant'}. Hourly cost assumes {HOURS_PER_YEAR.toLocaleString('en-GB')} working hours a year.</p>}
        description="The figures savings and cost reports are calculated from."
      />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Field label={LABELS.salary} suffix={`${currency} / year`} error={errors.salary} hint="Gross, per analyst.">
          <input inputMode="decimal" value={draft.salary} onChange={e => setDraft(d => ({ ...d, salary: e.target.value }))} className={`${INPUT} pr-24`} />
        </Field>
        <Field label={LABELS.employees} error={errors.employees} hint={ws.single ? 'People in your organisation.' : 'People in your organisation, not your customers.'}>
          <input inputMode="numeric" value={draft.employees} onChange={e => setDraft(d => ({ ...d, employees: e.target.value }))} className={INPUT} />
        </Field>
        <Field label={LABELS.fpMinutes} suffix="minutes" error={errors.fpMinutes} hint="From opening the incident to closing it.">
          <input inputMode="numeric" value={draft.fpMinutes} onChange={e => setDraft(d => ({ ...d, fpMinutes: e.target.value }))} className={`${INPUT} pr-20`} />
        </Field>
      </div>
      <p className="mt-4 text-sm text-[#092E3F]/70">
        {perFp != null
          ? <>Each false positive costs about <span className="font-semibold text-[#092E3F]">{money(perFp, currency, 2)}</span> in analyst time.</>
          : <span className="text-[#87999f]">Fix the fields above to see what a false positive costs.</span>}
      </p>
      <SaveBar dirty={changed.length > 0} valid={valid} onSave={save} onDiscard={() => setDraft(saved)} />
      {history.length > 0 && (
        <div className="mt-4 space-y-1.5">
          <ChangeHistory entries={scoped.entries(history)} />
        </div>
      )}
    </SettingsCard>
  );
}
