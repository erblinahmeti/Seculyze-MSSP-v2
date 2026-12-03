import { useEffect, useMemo, useState } from 'react';
import {
  Search, ScrollText, ExternalLink, Bot, UserCheck, Zap, ChevronDown, ChevronRight, Check,
  CalendarDays, ArrowDownUp,
  CheckCircle2, XCircle, MinusCircle, Clock, Ban, ShieldCheck,
  User, Monitor, Globe, Mail, FileWarning, Network, Building2, Workflow,
} from 'lucide-react';
import SidePanel from './SidePanel';
import { useWorkspace } from './WorkspaceContext';
import { StepIoBody } from './RunStepPanel';
import { Calendar } from './ui/calendar';
import {
  AUDIT_NOW, AUDIT_LOG, RUNS, ENTITY_LABEL, STEP_LABEL, OUTCOME_LABEL, stepName, fmtDuration, triggerName, resolveEntry,
  type AuditEntry, type StepStatus, type Entity, type EntityKind, type FlowRun, type RunOutcome,
} from './flowRuns';

// ─── Audit log drawer ────────────────────────────────────────────────────────
//
// The log, where the flows are. Opening a separate page to answer "what has
// this flow actually been doing" loses your place in the list, so this slides
// over instead and closes again.
//
// One entry per automated action, carrying the seven things an audit entry has
// to have: flow, trigger, entity, action, outcome, timestamp and author. None
// of them is optional here — an action with no named entity still says which
// incident it ran on, and an action nobody approved is attributed to the
// automation rather than left blank.
//
// It opens scoped when you ask it from a flow's row menu, because that is the
// question you were asking when you clicked.
//
// Grouped by run. One automation fires many times — three times for Nike in
// an afternoon — and as a flat stream of actions the three runs interleaved,
// held apart only by a run ID in grey under each timestamp. Now each run is
// one row of an accordion: when it ran, which customer, what set it off and
// how it ended, opening to its actions in the order they happened. Closed by
// default, so the list reads as a list of runs. The time leads each row —
// it is what a log is read by. A date range and newest/oldest order sit with
// the filters, which still decide which runs appear and which actions show.

const ENTITY_ICON: Record<EntityKind, any> = {
  user: User, device: Monitor, ip: Network, mailbox: Mail,
  file: FileWarning, domain: Globe, tenant: Building2,
};

const STATUS_ICON: Record<StepStatus, { icon: any; tint: string }> = {
  succeeded: { icon: CheckCircle2, tint: 'text-[#2f7d52]' },
  failed: { icon: XCircle, tint: 'text-[#c2453d]' },
  skipped: { icon: MinusCircle, tint: 'text-[#b7c4c9]' },
  'awaiting-approval': { icon: Clock, tint: 'text-[#c07d1e]' },
  cancelled: { icon: Ban, tint: 'text-[#87999f]' },
};

const STATUS_CHIP: Record<StepStatus, string> = {
  succeeded: 'bg-[#e3f0e8] text-[#2f7d52]',
  failed: 'bg-[#f7e6e4] text-[#c2453d]',
  skipped: 'bg-[#eef1f3] text-[#5c707a]',
  'awaiting-approval': 'bg-[#f7efdf] text-[#c07d1e]',
  cancelled: 'bg-[#eef1f3] text-[#5c707a]',
};

// "Touched customer systems" was a fourth filter here. Taken out: each entry
// still carries its "Changes customer systems" tag, so the information is on
// the row; as a filter it sat beside two outcomes it isn't one of.
const FILTERS = ['all', 'succeeded', 'failed'] as const;
type Filter = typeof FILTERS[number];

const FILTER_LABEL: Record<Filter, string> = {
  all: 'All',
  succeeded: 'Succeeded',
  failed: 'Failed',
};

const RUN_BY_ID = new Map(RUNS.map(r => [r.id, r] as const));

const RUN_STATUS: Record<RunOutcome, { icon: any; tint: string; chip: string }> = {
  succeeded: { icon: CheckCircle2, tint: 'text-[#2f7d52]', chip: STATUS_CHIP.succeeded },
  partial: { icon: MinusCircle, tint: 'text-[#c07d1e]', chip: 'bg-[#f7efdf] text-[#c07d1e]' },
  failed: { icon: XCircle, tint: 'text-[#c2453d]', chip: STATUS_CHIP.failed },
  'awaiting-approval': { icon: Clock, tint: 'text-[#c07d1e]', chip: STATUS_CHIP['awaiting-approval'] },
  cancelled: { icon: Ban, tint: 'text-[#87999f]', chip: STATUS_CHIP.cancelled },
};

// ── when ──
type Range = { kind: 'preset'; hours: number } | { kind: 'custom'; from: Date; to: Date };
const PRESETS: { label: string; hours: number }[] = [
  { label: 'Last 24 hours', hours: 24 },
  { label: 'Last 7 days', hours: 24 * 7 },
  { label: 'Last 30 days', hours: 24 * 30 },
];
const DEFAULT_RANGE: Range = { kind: 'preset', hours: 24 * 30 };
const dayLabel = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const rangeLabel = (r: Range) =>
  r.kind === 'preset'
    ? PRESETS.find(p => p.hours === r.hours)?.label ?? 'Custom'
    : +r.from === +r.to ? dayLabel(r.from) : `${dayLabel(r.from)} – ${dayLabel(r.to)}`;
/** Whether a moment falls in the range — measured from the log's own "now". */
function inRange(iso: string, r: Range): boolean {
  const t = +new Date(iso);
  if (r.kind === 'preset') return t >= +new Date(AUDIT_NOW) - r.hours * 3600_000;
  const end = new Date(r.to); end.setHours(23, 59, 59, 999);
  const start = new Date(r.from); start.setHours(0, 0, 0, 0);
  return t >= +start && t <= +end;
}

/**
 * The date range, with the presets someone reaches for first and a calendar
 * for anything else. Same menu look as the Picker beside it.
 */
function RangePicker({ value, onPick }: { value: Range; onPick: (r: Range) => void }) {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState<{ from?: Date; to?: Date } | undefined>(
    value.kind === 'custom' ? { from: value.from, to: value.to } : undefined);
  const chosen = !(value.kind === 'preset' && value.hours === DEFAULT_RANGE.hours);
  return (
    <div className="relative">
      <button
        onClick={() => setOpen(o => !o)}
        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] border text-[11px] font-medium transition-colors ${
          chosen ? 'border-[#2A96A8] bg-[#2A96A8]/5 text-[#092E3F]' : 'border-[var(--stroke)] text-[#5c707a] hover:border-[#2A96A8]'
        }`}
      >
        <CalendarDays className="w-3.5 h-3.5" />
        {rangeLabel(value)}
        <ChevronDown className="w-3 h-3" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute left-0 z-50 mt-1 flex bg-white rounded-[8px] shadow-xl border border-[var(--stroke)]">
            <div className="py-1 w-[140px] border-r border-gray-100">
              {PRESETS.map(p => {
                const on = value.kind === 'preset' && value.hours === p.hours;
                return (
                  <button key={p.hours}
                    onClick={() => { onPick({ kind: 'preset', hours: p.hours }); setCustom(undefined); setOpen(false); }}
                    className={`w-full flex items-center gap-2 px-3 py-1.5 text-xs text-left ${on ? 'bg-[#2A96A8]/10 text-[#1e7d8f]' : 'text-[#092E3F] hover:bg-gray-50'}`}>
                    <span className="flex-1">{p.label}</span>{on && <Check className="w-3.5 h-3.5" />}
                  </button>
                );
              })}
              <p className="px-3 pt-2 pb-1 text-[10px] uppercase tracking-wide text-[#87999f]">Or pick dates</p>
            </div>
            <Calendar
              mode="range"
              numberOfMonths={1}
              defaultMonth={new Date(AUDIT_NOW)}
              disabled={{ after: new Date(AUDIT_NOW) }}
              selected={custom as any}
              onSelect={(r: any) => {
                setCustom(r);
                if (r?.from) onPick({ kind: 'custom', from: r.from, to: r.to ?? r.from });
              }}
            />
          </div>
        </>
      )}
    </div>
  );
}

/** Time of day only — the run header already carries the date. */
const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

const stamp = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', {
    day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  });

function EntityChip({ e }: { e: Entity }) {
  const Icon = ENTITY_ICON[e.kind];
  // The single-tenant app has no tenants to name: a run on the workspace is "Your workspace".
  const own = useWorkspace().single;
  return (
    <span
      title={ENTITY_LABEL[e.kind]}
      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[8px] text-[10px] font-medium bg-[#eef1f3] text-[#5c707a] max-w-[200px]"
    >
      <Icon className="w-2.5 h-2.5 shrink-0" />
      <span className="truncate">{own && e.kind === 'tenant' ? 'Your workspace' : e.value}</span>
    </span>
  );
}

const ANY = '__any__';

/** The distinct values in a log, with how many entries each accounts for. */
function tally(entries: AuditEntry[], of: (e: AuditEntry) => string): { value: string; n: number }[] {
  const counts = new Map<string, number>();
  for (const e of entries) {
    const v = of(e);
    counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([value, n]) => ({ value, n }))
    .sort((a, b) => b.n - a.n || a.value.localeCompare(b.value));
}

/**
 * One filter control, built like the Incidents dropdown and sized for a
 * 560px drawer: the trigger says what is selected rather than what it
 * filters, because "Nike" is the useful word once chosen.
 */
function Picker({ icon: Icon, label, value, options, searchable, onPick }: {
  icon: any;
  label: string;
  value: string;
  options: { value: string; n: number }[];
  searchable: boolean;
  onPick: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');

  useEffect(() => { if (open) setQ(''); }, [open]);

  const matches = options.filter(o => o.value.toLowerCase().includes(q.trim().toLowerCase()));
  const chosen = value !== ANY;

  return (
    <div className="relative flex-1 min-w-0">
      <button
        onClick={() => setOpen(v => !v)}
        title={chosen ? `Filtering by ${label}: ${value}` : `Filter by ${label}`}
        className={`w-full flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] border text-[11px] transition-colors ${
          chosen
            ? 'bg-[#e5f2f4] border-[#2A96A8]/30 text-[#1e7d8f]'
            : 'bg-white border-[var(--stroke)] text-[#6b828c] hover:border-[#2A96A8] hover:text-[#092E3F]'
        }`}
      >
        <Icon className="w-3.5 h-3.5 shrink-0" />
        <span className="flex-1 text-left truncate">{chosen ? value : `Any ${label}`}</span>
        <ChevronDown className="w-3 h-3 shrink-0 opacity-60" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute left-0 right-0 top-full mt-1 z-50 bg-white rounded-[8px] shadow-xl border border-[var(--stroke)] py-1 min-w-[220px]">
            {searchable && (
              <div className="relative border-b border-gray-100">
                <Search className="w-3.5 h-3.5 text-[#b7c4c9] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  autoFocus
                  value={q}
                  onChange={e => setQ(e.target.value)}
                  placeholder={`Find a ${label}`}
                  className="w-full pl-8 pr-3 py-2 text-xs text-[#092E3F] placeholder:text-[#b7c4c9] focus:outline-none"
                />
              </div>
            )}

            <div className="max-h-[240px] overflow-y-auto">
              <button
                onClick={() => { onPick(ANY); setOpen(false); }}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs transition-colors ${
                  !chosen ? 'bg-[#2A96A8]/10 text-[#2A96A8]' : 'text-[#092E3F] hover:bg-gray-50'
                }`}
              >
                <span>Any {label}</span>
                {!chosen && <Check className="w-3.5 h-3.5" />}
              </button>

              {matches.length === 0 && (
                <p className="px-3 py-3 text-xs text-[#87999f]">Nothing matches</p>
              )}

              {matches.map(o => (
                <button
                  key={o.value}
                  onClick={() => { onPick(o.value); setOpen(false); }}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs transition-colors ${
                    o.value === value ? 'bg-[#2A96A8]/10 text-[#2A96A8]' : 'text-[#092E3F] hover:bg-gray-50'
                  }`}
                >
                  <span className="truncate text-left">{o.value}</span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    <span className="tabular-nums text-[10px] text-[#87999f]">{o.n}</span>
                    {o.value === value && <Check className="w-3.5 h-3.5" />}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

interface Props {
  open: boolean;
  onClose: () => void;
  /** Set when opened from a row, to scope the log to that flow. */
  flowName?: string;
  /** Takes the reader to the full audit page, when the drawer isn't enough. */
  onOpenFullAudit?: () => void;
}

export default function AuditLogDrawer({ open, onClose, flowName, onOpenFullAudit }: Props) {
  // In one tenant's workspace the log is that tenant's runs: no tenant
  // picker, and no tenant name on every run.
  const { single, tenant: here } = useWorkspace();
  const mine = single && here ? here : null;
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [tenant, setTenant] = useState<string>(ANY);
  // Only in the unscoped drawer: the one place that holds every flow's log
  // has to be able to answer "just this one" without being reopened from
  // somewhere else.
  const [flowPick, setFlowPick] = useState<string>(ANY);
  const [action, setAction] = useState<string>(ANY);
  // Runs shown at once — the log pages by run now, not by action.
  const [limit, setLimit] = useState(20);
  // Runs whose actions are open. All closed to start.
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [range, setRange] = useState<Range>(DEFAULT_RANGE);
  const [newestFirst, setNewestFirst] = useState(true);
  // The line whose call is open beside the log. Same detail the run view
  // shows — a log you can only read is a log you cannot troubleshoot from.
  const [openEntry, setOpenEntry] = useState<AuditEntry | null>(null);

  // A scoped drawer that kept the last search would answer the wrong question.
  useEffect(() => {
    if (open) {
      setSearch(''); setFilter('all'); setTenant(ANY); setAction(ANY); setFlowPick(ANY);
      setExpanded(new Set()); setRange(DEFAULT_RANGE); setNewestFirst(true); setLimit(20); setOpenEntry(null);
    }
  }, [open, flowName]);

  // Escape belongs to SidePanel, which only honours it while the panel is a
  // modal. Keeping a copy here closed a pinned panel that was meant to stay.

  const tenantLog = useMemo(() => (mine ? AUDIT_LOG.filter(e => e.tenant === mine) : AUDIT_LOG), [mine]);

  const scoped = useMemo(
    () => (flowName ? tenantLog.filter(e => e.flowName === flowName) : tenantLog),
    [flowName, tenantLog]);

  /** Every flow that has actually done something, busiest first. */
  const flowOptions = useMemo(() => (flowName ? [] : tally(tenantLog, e => e.flowName)), [flowName, tenantLog]);

  /**
   * Only what this log actually contains. Offering all sixty tenants and all
   * twenty actions when a flow has touched four of each is a menu of dead
   * ends — every option here returns at least one entry.
   */
  const tenantOptions = useMemo(() => tally(scoped, e => e.tenant), [scoped]);
  const actionOptions = useMemo(() => tally(scoped, e => stepName(e as any)), [scoped]);

  const entries = useMemo(() => scoped.filter(e => {
    if (!inRange(RUN_BY_ID.get(e.runId)?.startedAt ?? e.at, range)) return false;
    if (flowPick !== ANY && e.flowName !== flowPick) return false;
    if (filter === 'succeeded' && e.outcome !== 'succeeded') return false;
    if (filter === 'failed' && e.outcome !== 'failed') return false;
    if (tenant !== ANY && e.tenant !== tenant) return false;
    if (action !== ANY && stepName(e as any) !== action) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return e.flowName.toLowerCase().includes(q)
      || stepName(e as any).toLowerCase().includes(q)
      || e.entity?.value.toLowerCase().includes(q)
      || e.author.toLowerCase().includes(q)
      || e.tenant.toLowerCase().includes(q)
      || e.runId.toLowerCase().includes(q)
      || e.sourceRef.toLowerCase().includes(q);
  }), [scoped, search, filter, tenant, action, flowPick, range]);

  // Runs, in the order picked, each with its matching actions in the order
  // they ran.
  const groups = useMemo(() => {
    const byRun = new Map<string, AuditEntry[]>();
    for (const e of entries) {
      const list = byRun.get(e.runId);
      if (list) list.push(e); else byRun.set(e.runId, [e]);
    }
    return [...byRun.entries()]
      .map(([id, steps]) => ({
        run: RUN_BY_ID.get(id)!,
        steps: [...steps].reverse(),
        total: scoped.filter(e => e.runId === id).length,
      }))
      .filter(g => g.run)
      .sort((a, b) => (+new Date(b.run.startedAt) - +new Date(a.run.startedAt)) * (newestFirst ? 1 : -1));
  }, [entries, scoped, newestFirst]);

  const shown = groups.slice(0, limit);
  const actionCount = groups.reduce((n, g) => n + g.steps.length, 0);
  const toggle = (id: string) => setExpanded(s => {
    const next = new Set(s);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const allOpen = shown.length > 0 && shown.every(g => expanded.has(g.run.id));

  if (!open) return null;

  return (
    <SidePanel
      id="audit-log"
      open={open}
      onClose={onClose}
      header={
        <>
          <p className="flex items-center gap-1.5 text-[#2A96A8] text-xs uppercase tracking-widest mb-1">
            <ScrollText className="w-3.5 h-3.5" /> Audit log
          </p>
          <h2 className="text-white text-base font-semibold truncate">
            {flowName ?? (flowPick !== ANY ? flowPick : 'Every automated action')}
          </h2>
          <p className="text-white/60 text-xs mt-0.5">
            {flowName || flowPick !== ANY
              ? `${groups.length} run${groups.length === 1 ? '' : 's'} · ${actionCount} action${actionCount === 1 ? '' : 's'} recorded by this flow`
              : `${groups.length} run${groups.length === 1 ? '' : 's'} · ${actionCount} action${actionCount === 1 ? '' : 's'} across ${flowOptions.length} flows`}
            {` · ${rangeLabel(range).replace(/^L/, 'l')}`}
          </p>
        </>
      }
      footer={
        <div className="px-5 py-3 border-t border-[var(--stroke)] flex items-center justify-between gap-3">
          <span className="text-[11px] text-[#87999f]">
            Showing {shown.length} of {groups.length} run{groups.length === 1 ? '' : 's'}
          </span>
          {onOpenFullAudit && (
            <button
              onClick={() => { onClose(); onOpenFullAudit(); }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border border-[var(--stroke)] text-xs font-medium text-[#092E3F] hover:border-[#2A96A8] hover:bg-[#f8fdfe] transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Full audit &amp; export
            </button>
          )}
        </div>
      }
    >

        {/* Controls */}
        <div className="shrink-0 px-5 py-3 border-b border-[var(--stroke)] space-y-2.5">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#6b828c]" />
            <input
              value={search}
              onChange={e => { setSearch(e.target.value); setLimit(20); }}
              placeholder="Search an entity, action, author or run…"
              className="w-full pl-9 pr-3 py-2 bg-white border border-[var(--stroke)] rounded-[8px] text-sm text-[#092E3F] placeholder:text-[#b7c4c9] focus:outline-none focus:border-[#2A96A8]"
            />
          </div>
          <div className="flex items-center gap-1 bg-[#eef1f3] rounded-[8px] p-1">
            {FILTERS.map(f => (
              <button
                key={f}
                onClick={() => { setFilter(f); setLimit(20); }}
                className={`flex-1 px-2 py-1 rounded-[8px] text-[11px] font-medium transition-colors ${
                  filter === f ? 'bg-white text-[#092E3F] shadow-sm' : 'text-[#092E3F]/60 hover:text-[#092E3F]'
                }`}
              >
                {FILTER_LABEL[f]}
              </button>
            ))}
          </div>

          {/* Which customer, and which action. The two questions asked of a
              log that is already scoped to one automation: what did this do
              to Tenant A, and show me only the emails. */}
          <div className="flex items-center gap-2 flex-wrap">
            <RangePicker value={range} onPick={r => { setRange(r); setLimit(20); }} />
            {flowOptions.length > 1 && (
              <Picker
                icon={Workflow}
                label="flow"
                value={flowPick}
                options={flowOptions}
                searchable={flowOptions.length > 8}
                onPick={v => { setFlowPick(v); setLimit(20); }}
              />
            )}
            {!mine && (
              <Picker
                icon={Building2}
                label="tenant"
                value={tenant}
                options={tenantOptions}
                searchable={tenantOptions.length > 8}
                onPick={v => { setTenant(v); setLimit(20); }}
              />
            )}
            <Picker
              icon={Zap}
              label="action"
              value={action}
              options={actionOptions}
              searchable={actionOptions.length > 8}
              onPick={v => { setAction(v); setLimit(20); }}
            />
            {(tenant !== ANY || action !== ANY || flowPick !== ANY || filter !== 'all' || search || rangeLabel(range) !== rangeLabel(DEFAULT_RANGE)) && (
              <button
                onClick={() => { setTenant(ANY); setAction(ANY); setFlowPick(ANY); setFilter('all'); setSearch(''); setRange(DEFAULT_RANGE); setLimit(20); }}
                title="Clear every filter"
                className="shrink-0 px-2.5 py-1.5 rounded-[8px] text-[11px] font-medium text-[#6b828c] hover:text-[#092E3F] hover:bg-[#f1f4f5] transition-colors"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Entries */}
        <div className="flex-1 min-h-0 overflow-y-auto">
          {groups.length === 0 ? (
            <div className="text-center py-16 px-5">
              <ScrollText className="w-10 h-10 text-gray-300 mx-auto mb-3" />
              <p className="text-sm text-gray-500">Nothing recorded that matches</p>
            </div>
          ) : (
            <div>
              {/* Order and open/close for the whole list */}
              <div className="flex items-center justify-between gap-3 px-5 py-2 border-b border-[var(--stroke)] text-[11px]">
                <button
                  onClick={() => setNewestFirst(v => !v)}
                  title="Change the order"
                  className="inline-flex items-center gap-1 font-medium text-[#5c707a] hover:text-[#092E3F]"
                >
                  <ArrowDownUp className="w-3.5 h-3.5" />
                  {newestFirst ? 'Newest first' : 'Oldest first'}
                </button>
                <button
                  onClick={() => setExpanded(allOpen ? new Set() : new Set(shown.map(g => g.run.id)))}
                  className="font-medium text-[#1e7d8f] hover:text-[#092E3F]"
                >
                  {allOpen ? 'Collapse all' : 'Expand all'}
                </button>
              </div>
              {shown.map(g => {
                const isOpen = expanded.has(g.run.id);
                return (
                  <section key={g.run.id} className="border-b border-[var(--stroke)]">
                    <RunHeader
                      showTenant={!mine}
                      run={g.run}
                      shown={g.steps.length}
                      total={g.total}
                      showFlow={!flowName}
                      open={isOpen}
                      onToggle={() => toggle(g.run.id)}
                    />
                    {isOpen && (
                      <ol className="divide-y divide-gray-100 bg-white">
                        {g.steps.map(e => (
                          <Entry
                            key={e.id}
                            e={e}
                            open={openEntry?.id === e.id}
                            onOpen={() => setOpenEntry(openEntry?.id === e.id ? null : e)}
                          />
                        ))}
                      </ol>
                    )}
                  </section>
                );
              })}
            </div>
          )}

          {groups.length > shown.length && (
            <div className="p-4">
              <button
                onClick={() => setLimit(n => n + 20)}
                className="w-full py-2 rounded-[8px] border border-[var(--stroke)] text-xs font-medium text-[#092E3F] hover:border-[#2A96A8] hover:bg-[#f8fdfe] transition-colors"
              >
                Show 20 more runs — {groups.length - shown.length} older still recorded
              </button>
            </div>
          )}
        </div>

    </SidePanel>
  );
}

/**
 * One run, as an accordion row: when, which customer, what set it off, how it
 * ended. The flow, trigger and customer used to repeat on every action; they
 * belong to the run, so they are said once, here. The time leads the row.
 */
function RunHeader({ run, shown, total, showFlow, showTenant = true, open, onToggle }: {
  showTenant?: boolean;
  run: FlowRun; shown: number; total: number; showFlow: boolean; open: boolean; onToggle: () => void;
}) {
  const st = RUN_STATUS[run.outcome];
  const Icon = st.icon;
  const when = new Date(run.startedAt);
  return (
    <button
      onClick={onToggle}
      aria-expanded={open}
      title={open ? 'Hide this run\'s actions' : 'Show this run\'s actions'}
      className={`w-full text-left px-5 py-3 transition-colors ${open ? 'bg-[#f8fafb]' : 'hover:bg-[#fafbfb]'}`}
    >
      <div className="flex items-start gap-3">
        <ChevronRight className={`w-4 h-4 shrink-0 mt-0.5 text-[#87999f] transition-transform ${open ? 'rotate-90' : ''}`} />
        <div className="w-[64px] shrink-0">
          <p className="text-xs font-medium text-[#092E3F] whitespace-nowrap">{dayLabel(when)}</p>
          <p className="text-[11px] text-[#6b828c] whitespace-nowrap">{clock(run.startedAt)}</p>
        </div>
        <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${st.tint}`} />
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline gap-2 flex-wrap">
            {showTenant && <span className="text-sm font-semibold text-[#092E3F]">{run.tenant}</span>}
            <span className={showTenant ? 'text-xs text-[#6b828c]' : 'text-sm font-semibold text-[#092E3F]'}>{run.id}</span>
            <span className={`px-1.5 py-0.5 rounded-[8px] text-[9px] font-semibold uppercase tracking-wide ${st.chip}`}>
              {OUTCOME_LABEL[run.outcome]}
            </span>
          </div>
          <p className="text-[11px] text-[#87999f] mt-0.5 truncate">
            {showFlow && <><span className="text-[#5c707a]">{run.flowName}</span>{' · '}</>}
            {triggerName(run.trigger)}
            {run.sourceRef !== '—' && <> · from {run.sourceRef}</>}
          </p>
          <p className="text-[11px] text-[#87999f] mt-0.5">
            {shown < total ? `${shown} of ${total}` : total} action{total === 1 ? '' : 's'}
            {run.durationMs > 0 ? ` · ${fmtDuration(run.durationMs)}` : ''}
          </p>
        </div>
      </div>
    </button>
  );
}

/** One automated action inside a run: what it did, to what, and who. */
function Entry({ e, open, onOpen }: {
  e: AuditEntry; open: boolean; onOpen: () => void;
}) {
  const own = useWorkspace().single;
  const { icon: Icon, tint } = STATUS_ICON[e.outcome];
  const AuthorIcon = e.authorKind === 'analyst' ? UserCheck : Bot;

  // Null when a line cannot be traced back to its run — nothing in the data
  // does that, but opening the wrong step would be worse than opening none.
  const resolved = open ? resolveEntry(e) : null;

  return (
    <li className={open ? 'bg-[#f8fdfe]' : ''}>
      <button
        onClick={onOpen}
        title={open ? 'Close' : 'See what this action sent, and what came back'}
        className={`w-full text-left pl-12 pr-5 py-3 transition-colors ${
          open ? 'border-l-2 border-l-[#2A96A8]' : 'hover:bg-[#fafbfb]'
        }`}
      >
      <div className="flex items-start gap-3">
        {/* time leads, lined up under the run's own time */}
        <div className="w-[64px] shrink-0">
          <p className="text-[11px] text-[#6b828c] whitespace-nowrap">{clock(e.at)}</p>
          {e.durationMs > 0 && (
            <p className="text-[10px] text-[#b7c4c9] whitespace-nowrap">{fmtDuration(e.durationMs)}</p>
          )}
        </div>
        <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${tint}`} />

        <div className="flex-1 min-w-0">
          {/* action + outcome */}
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className="text-sm text-[#092E3F]">{stepName(e as any)}</span>
            <span className={`px-1.5 py-0.5 rounded-[8px] text-[9px] font-semibold uppercase tracking-wide ${STATUS_CHIP[e.outcome]}`}>
              {STEP_LABEL[e.outcome]}
            </span>
            {e.changedCustomerSystems && (
              <span
                title={own ? 'This action reached into your environment' : "This action reached into the customer's environment"}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[8px] text-[9px] font-semibold uppercase tracking-wide bg-[#f7efdf] text-[#c07d1e]"
              >
                <ShieldCheck className="w-2.5 h-2.5" />{own ? 'your systems' : 'customer systems'}
              </span>
            )}
          </div>

          {/* entity */}
          <div className="flex items-center gap-1.5 mt-1 flex-wrap">
            {e.entity
              ? <EntityChip e={e.entity} />
              : <span className="text-[10px] text-[#b7c4c9]">No entity — acted on {e.sourceRef === '—' ? e.tenant : e.sourceRef}</span>}
          </div>

          <p className={`text-[11px] mt-1 ${e.outcome === 'failed' ? 'text-[#c2453d]' : 'text-[#87999f]'}`}>
            {e.detail}
          </p>

          {/* author — the flow, trigger and customer are on the run header */}
          <div className="flex items-center gap-2 mt-1.5 flex-wrap text-[11px] text-[#87999f]">
            <span className="inline-flex items-center gap-1">
              <AuthorIcon className="w-3 h-3" />{e.author}
            </span>
          </div>
        </div>

      </div>
      </button>

      {resolved && (
        <div className="px-5 pb-4 border-l-2 border-l-[#2A96A8]">
          <StepIoBody run={resolved.run} step={resolved.step} />
        </div>
      )}
    </li>
  );
}
