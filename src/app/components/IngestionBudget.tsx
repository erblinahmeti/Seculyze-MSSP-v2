import { useEffect, useMemo, useState } from 'react';
import { PinnableDrawer } from './SidePanel';
import { toast } from 'sonner@2.0.3';
import {
  Wallet, Search, Calendar, ChevronDown, ChevronRight, X, Info, Check,
  MonitorCheck, Shield, Terminal, Cloud, KeyRound, Activity, Mail, FileText,
  TrendingUp, AlertTriangle, Ban, MessageSquare, History, ScrollText, Send, Pencil, Plus,
} from 'lucide-react';
import { TABLE_SHELL, GRID_HEAD, GRID_ROW, GRID_BODY, GRID_SCROLL } from './tableStyles';
import Pagination from './Pagination';
import { useScoped, useWorkspace } from './WorkspaceContext';
import { TENANTS } from './tenants';
import { ListTitle, MenuButton, SearchBox, Segmented } from './Toolbar';
import { HOME_TENANT, unit, tenantScale, roundNice, tenantsIn, tenantsLabel, TenantSelect, TenantLink } from './costTenants';

// ─── Data model ───────────────────────────────────────────────────────────────
// Prototype only. A budget is set per log source; everything else on the page is
// derived from the daily cost series so far, so the projection and the status
// can never disagree with the graph.
//
// A budget is also a figure agreed with one customer. Every source belongs to a
// tenant, and nothing on the page adds budgets from different tenants together
// — across the book the unit is the tenant, and its sources sit inside it.

type Status = 'exceeded' | 'projected' | 'within' | 'unset';
type SourceIcon = 'monitor-check' | 'shield' | 'terminal' | 'cloud' | 'key-round' | 'activity' | 'mail' | 'file-text';

interface SystemEvent { at: string; text: string }
interface ChangeEvent { at: string; who: string; text: string }
interface Comment { id: string; who: string; at: string; text: string }

interface BudgetSource {
  id: string;
  tenant: string;
  name: string;
  icon: SourceIcon;
  // null = no budget set yet. Everything about status hangs off this.
  budget: number | null;
  // Cost per day for the period so far. Length is the day of the period.
  daily: number[];
  system: SystemEvent[];
  changes: ChangeEvent[];
  comments: Comment[];
}

// August, and we are 22 days into it.
const PERIOD_DAYS = 31;
const DAY = 22;
const PERIOD_LABEL = '1–22 August';

// A base daily rate shaped by a fixed weekly ripple — weekends run lighter — so
// the curve looks like real ingestion without hand-writing 22 numbers a source.
function dailySeries(base: number, days: number, seed: number): number[] {
  const ripple = [1, 1.04, 0.98, 1.06, 1.02, 0.72, 0.68];
  return Array.from({ length: days }, (_, i) => {
    const wobble = 1 + (((i * 7 + seed * 13) % 9) - 4) / 100;
    return Math.round(base * ripple[(i + seed) % 7] * wobble);
  });
}

// Defined ahead of the data: the generated tenants' changelogs format with it.
const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US');

const HOME_SOURCES: Omit<BudgetSource, 'tenant'>[] = [
  {
    id: 'sec', name: 'SecurityEvent', icon: 'monitor-check', budget: 16000,
    daily: dailySeries(601, DAY, 0),
    system: [
      { at: '4 Aug 03:00', text: 'Budget tracking started for the August period' },
      { at: '13 Aug 09:12', text: '80% of budget reached with 18 days remaining' },
      { at: '16 Aug 03:00', text: 'Projected to exceed budget before the period ends' },
      { at: '18 Aug 06:15', text: 'Daily ingestion 34% above the 7-day average' },
    ],
    changes: [
      { at: '2 Aug 10:22', who: 'Sarah Chen', text: 'Set budget to $16,000 (was $14,000)' },
      { at: '9 Aug 14:05', who: 'David Martinez', text: 'Raised alert threshold to 90%' },
    ],
    comments: [
      { id: 'c1', who: 'Sarah Chen', at: '16 Aug 11:40', text: 'The 4688 volume from workstations is what is pushing this. There is an open recommendation in Data Collection that would cut ~$4.1k/mo — worth applying before we raise the budget again.' },
      { id: 'c2', who: 'Mike Johnson', at: '17 Aug 08:02', text: 'Agreed. Holding the budget where it is until we see the effect.' },
    ],
  },
  {
    id: 'csl', name: 'CommonSecurityLog', icon: 'shield', budget: 7000,
    daily: dailySeries(361, DAY, 3),
    system: [
      { at: '4 Aug 03:00', text: 'Budget tracking started for the August period' },
      { at: '15 Aug 22:31', text: '80% of budget reached with 16 days remaining' },
      { at: '20 Aug 11:47', text: 'Budget exceeded — spend has passed $7,000' },
    ],
    changes: [
      { at: '1 Aug 09:14', who: 'Jessica Park', text: 'Set budget to $7,000' },
    ],
    comments: [
      { id: 'c3', who: 'Jessica Park', at: '20 Aug 12:10', text: 'The firewall started logging allowed DNS traffic again after the PA-5220 upgrade. Raising this to $9,000 for August and filtering it properly next period.' },
    ],
  },
  {
    id: 'sys', name: 'Syslog', icon: 'terminal', budget: 9000,
    daily: dailySeries(224, DAY, 1),
    system: [{ at: '4 Aug 03:00', text: 'Budget tracking started for the August period' }],
    changes: [{ at: '1 Aug 09:16', who: 'Jessica Park', text: 'Set budget to $9,000' }],
    comments: [],
  },
  {
    id: 'azd', name: 'AzureDiagnostics', icon: 'cloud', budget: 4600,
    daily: dailySeries(175, DAY, 5),
    system: [
      { at: '4 Aug 03:00', text: 'Budget tracking started for the August period' },
      { at: '19 Aug 03:00', text: 'Projected to exceed budget before the period ends' },
    ],
    changes: [
      { at: '1 Aug 09:18', who: 'Jessica Park', text: 'Set budget to $6,200' },
      { at: '12 Aug 16:40', who: 'Robert Williams', text: 'Lowered budget to $4,600 (was $6,200)' },
    ],
    comments: [
      { id: 'c4', who: 'Robert Williams', at: '19 Aug 09:30', text: 'This is Key Vault SecretGet noise. It will come back under budget once the filter lands.' },
    ],
  },
  {
    id: 'office', name: 'OfficeActivity', icon: 'mail', budget: 6000,
    daily: dailySeries(135, DAY, 2),
    system: [{ at: '4 Aug 03:00', text: 'Budget tracking started for the August period' }],
    changes: [
      { at: '1 Aug 09:20', who: 'Jessica Park', text: 'Set budget to $6,000' },
      { at: '6 Feb 11:02', who: 'Sarah Chen', text: 'Applied SharePoint FileAccessed filter — expected to reduce monthly spend' },
    ],
    comments: [],
  },
  {
    id: 'sign', name: 'SigninLogs', icon: 'key-round', budget: 2700,
    daily: dailySeries(103, DAY, 4),
    system: [
      { at: '4 Aug 03:00', text: 'Budget tracking started for the August period' },
      { at: '21 Aug 03:00', text: 'Projected to exceed budget before the period ends' },
    ],
    changes: [{ at: '1 Aug 09:22', who: 'Jessica Park', text: 'Set budget to $2,700' }],
    comments: [],
  },
  {
    id: 'perf', name: 'Perf', icon: 'activity', budget: 1700,
    daily: dailySeries(89, DAY, 6),
    system: [
      { at: '4 Aug 03:00', text: 'Budget tracking started for the August period' },
      { at: '17 Aug 05:20', text: '80% of budget reached with 14 days remaining' },
      { at: '21 Aug 04:55', text: 'Budget exceeded — spend has passed $1,700' },
    ],
    changes: [
      { at: '1 Aug 09:24', who: 'Jessica Park', text: 'Set budget to $1,700' },
      { at: '19 Mar 10:11', who: 'Emily Rodriguez', text: 'Paused the LogicalDisk counter filter' },
    ],
    comments: [
      { id: 'c5', who: 'Emily Rodriguez', at: '21 Aug 09:15', text: 'The disk-counter filter is paused, which is why this went over. Re-enabling it in Data Collection should bring it back inside.' },
    ],
  },
  {
    // No budget yet — the state the page has to handle before anyone sets one.
    id: 'azact', name: 'AzureActivity', icon: 'file-text', budget: null,
    daily: dailySeries(21, DAY, 2),
    system: [{ at: '4 Aug 03:00', text: 'Cost tracking started — no budget set for this source' }],
    changes: [],
    comments: [],
  },
];

// The home tenant's sources are the hand-written ones above. Every other tenant
// gets the same eight tables resized to its estate. Most tenants budgeted with
// room to spare; some have one table running hot, a few have one already over
// — the spread a real book has, rather than every tenant breaching somewhere.
// A few tables have no budget yet. Their logs are generated to match the
// status, so the drawer never says "within budget" over a breached graph.
const SETTERS = ['Jessica Park', 'Sarah Chen', 'Robert Williams', 'David Martinez'];

function variant(t: Omit<BudgetSource, 'tenant'>, tenant: string, i: number): BudgetSource {
  const k = tenantScale(tenant);
  const rate = (t.daily.reduce((a, v) => a + v, 0) / t.daily.length) * k * (0.85 + unit(`b-rate:${tenant}:${t.id}`) * 0.3);
  const daily = dailySeries(Math.max(4, Math.round(rate)), DAY, (i + tenant.length) % 7);
  const projected = (daily.reduce((a, v) => a + v, 0) / DAY) * PERIOD_DAYS;
  // How much room this table's budget leaves over its projection. Below
  // DAY / PERIOD_DAYS (~0.71) it is already spent; below 1 it will be.
  const profile = unit(`b-profile:${tenant}`);
  const hot = Math.floor(unit(`b-hot:${tenant}`) * 7);
  const r = unit(`b-room:${tenant}:${t.id}`);
  const room = profile > 0.85 && i === hot ? 0.55 + r * 0.12
    : profile > 0.55 && i === (hot + 3) % 7 ? 0.82 + r * 0.14
      : 1.08 + r * 0.4;
  const unset = t.budget == null ? unit(`b-unset:${tenant}:${t.id}`) < 0.35 : unit(`b-unset:${tenant}:${t.id}`) < 0.02;
  const budget = unset ? null : roundNice(projected * room);
  const who = SETTERS[Math.floor(unit(`b-who:${tenant}`) * SETTERS.length)];
  const base: BudgetSource = {
    id: `${tenant}:${t.id}`, tenant, name: t.name, icon: t.icon, budget, daily,
    system: [{
      at: '4 Aug 03:00',
      text: budget == null ? 'Cost tracking started — no budget set for this source' : 'Budget tracking started for the August period',
    }],
    changes: budget == null ? [] : [{ at: '1 Aug 09:14', who, text: `Set budget to ${money(budget)}` }],
    comments: [],
  };
  const d = derive(base);
  if (d.status === 'exceeded') base.system.push({ at: '18 Aug 06:00', text: `Budget exceeded — spend has passed ${money(budget!)}` });
  if (d.status === 'projected') base.system.push({ at: '16 Aug 03:00', text: 'Projected to exceed budget before the period ends' });
  return base;
}

const SOURCES: BudgetSource[] = TENANTS.flatMap(tenant =>
  tenant === HOME_TENANT
    ? HOME_SOURCES.map(s => ({ ...s, id: `${tenant}:${s.id}`, tenant }))
    : HOME_SOURCES.map((s, i) => variant(s, tenant, i)),
);

const SOURCE_ICON: Record<SourceIcon, typeof Wallet> = {
  'monitor-check': MonitorCheck,
  shield: Shield,
  terminal: Terminal,
  cloud: Cloud,
  'key-round': KeyRound,
  activity: Activity,
  mail: Mail,
  'file-text': FileText,
};

// Status is a state, so it ships with an icon and a label, never colour alone.
const STATUS_META: Record<Status, {
  label: string; short: string; chip: string; line: string; fill: string; icon: typeof Wallet;
}> = {
  exceeded:  { label: 'Budget Exceeded',        short: 'Exceeded', chip: 'bg-[#fdf1ef] text-[#b73520]', line: '#b73520', fill: '#fae1dd', icon: Ban },
  projected: { label: 'Projected Budget Breach', short: 'Projected', chip: 'bg-[#f7efdf] text-[#c07d1e]', line: '#c07d1e', fill: '#fbeed3', icon: TrendingUp },
  within:    { label: 'Within Budget',          short: 'Within',   chip: 'bg-[#e3f0e8] text-[#2f7d52]', line: '#2f7d52', fill: '#dcecdf', icon: Check },
  unset:     { label: 'No budget set',          short: 'No budget', chip: 'bg-[#f1f4f5] text-[#6b828c]', line: '#9aa2b1', fill: '#eef1f3', icon: AlertTriangle },
};

// Everything the page shows about a source, derived from its series and budget
// so the numbers, the status and the graph can never contradict each other.
function derive(s: BudgetSource) {
  const cum: number[] = [];
  s.daily.reduce((a, v) => { const t = a + v; cum.push(t); return t; }, 0);
  const current = cum[cum.length - 1] ?? 0;
  const avgDaily = s.daily.length ? current / s.daily.length : 0;
  const projected = avgDaily * PERIOD_DAYS;
  const budget = s.budget;
  const remaining = budget == null ? null : budget - current;
  const pctUsed = budget == null || budget === 0 ? null : (current / budget) * 100;
  const status: Status =
    budget == null ? 'unset'
      : current >= budget ? 'exceeded'
        : projected > budget ? 'projected'
          : 'within';
  // The day the budget runs out at the current average rate.
  const breachDay = budget != null && avgDaily > 0 ? Math.ceil(budget / avgDaily) : null;
  return { daily: s.daily, cum, current, avgDaily, projected, remaining, pctUsed, status, breachDay };
}

const PROJECTION_TIP = 'Projected Cost is based on the average daily costs over the billing period.';

function InfoTip({ children, align = 'center' }: { children: React.ReactNode; align?: 'center' | 'left' | 'right' }) {
  const pos = align === 'left' ? 'left-0' : align === 'right' ? 'right-0' : 'left-1/2 -translate-x-1/2';
  return (
    <span className="relative group/tip inline-flex align-middle">
      <Info className="w-3 h-3 text-[#092E3F]/35 hover:text-[#2A96A8] cursor-help transition-colors" />
      <span className={`absolute ${pos} top-full mt-2 w-64 p-3 bg-[#092E3F] text-white text-[11px] normal-case tracking-normal font-normal leading-relaxed rounded-[8px] shadow-lg opacity-0 invisible group-hover/tip:opacity-100 group-hover/tip:visible transition-all z-20 pointer-events-none`}>
        {children}
      </span>
    </span>
  );
}

// ─── Charts ───────────────────────────────────────────────────────────────────
// Cumulative spend against a flat budget, with the remaining days projected at
// the average daily rate. A line, because the question is "when does this cross
// the limit", which a single ratio cannot answer.

function BudgetSpark({ d, budget, status }: { d: ReturnType<typeof derive>; budget: number | null; status: Status }) {
  const w = 96, h = 34, pad = 2;
  const yMax = Math.max(d.projected, budget ?? 0) * 1.1 || 1;
  const x = (day: number) => ((day - 1) / (PERIOD_DAYS - 1)) * w;
  const y = (v: number) => h - pad - (v / yMax) * (h - pad * 2);
  const pts = d.cum.map((v, i) => `${x(i + 1).toFixed(1)} ${y(v).toFixed(1)}`);
  const line = 'M' + pts.join(' L ');
  const meta = STATUS_META[status];
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} className="overflow-visible">
      {budget != null && (
        <line x1="0" y1={y(budget)} x2={w} y2={y(budget)} stroke="#092E3F" strokeOpacity="0.3" strokeWidth="1" strokeDasharray="3 3" />
      )}
      <path d={`${line} L ${x(DAY).toFixed(1)} ${h - pad} L 0 ${h - pad} Z`} fill={meta.fill} />
      <path d={line} fill="none" stroke={meta.line} strokeWidth="1.5" strokeLinejoin="round" />
      <path
        d={`M${x(DAY).toFixed(1)} ${y(d.current).toFixed(1)} L ${x(PERIOD_DAYS).toFixed(1)} ${y(d.projected).toFixed(1)}`}
        fill="none" stroke={meta.line} strokeWidth="1.5" strokeDasharray="2.5 2.5" strokeOpacity="0.75"
      />
    </svg>
  );
}

function BudgetChart({ d, budget, status }: { d: ReturnType<typeof derive>; budget: number | null; status: Status }) {
  const [hover, setHover] = useState<number | null>(null);
  const w = 620, h = 210;
  const m = { top: 16, right: 58, bottom: 26, left: 52 };
  const iw = w - m.left - m.right;
  const ih = h - m.top - m.bottom;
  const yMax = Math.max(d.projected, budget ?? 0) * 1.12 || 1;
  const x = (day: number) => m.left + ((day - 1) / (PERIOD_DAYS - 1)) * iw;
  const y = (v: number) => m.top + ih - (v / yMax) * ih;
  const meta = STATUS_META[status];

  const pts = d.cum.map((v, i) => `${x(i + 1).toFixed(1)} ${y(v).toFixed(1)}`);
  const line = 'M' + pts.join(' L ');
  const ticks = [0, yMax / 2, yMax];
  const dayTicks = [1, 8, 15, 22, PERIOD_DAYS];
  const breach = d.breachDay != null && d.breachDay <= PERIOD_DAYS ? d.breachDay : null;
  const breachVal = breach != null ? Math.min(budget ?? 0, d.avgDaily * breach) : null;

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full h-auto"
        onMouseLeave={() => setHover(null)}
        onMouseMove={e => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const px = ((e.clientX - r.left) / r.width) * w;
          const day = Math.round(((px - m.left) / iw) * (PERIOD_DAYS - 1)) + 1;
          setHover(day >= 1 && day <= PERIOD_DAYS ? day : null);
        }}
      >
        {/* grid + y axis */}
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={m.left} y1={y(t)} x2={m.left + iw} y2={y(t)} stroke="#e4e7ec" strokeWidth="1" />
            <text x={m.left - 8} y={y(t) + 3.5} textAnchor="end" className="fill-[#87999f]" style={{ fontSize: 9 }}>
              {money(t)}
            </text>
          </g>
        ))}
        {dayTicks.map(t => (
          <text key={t} x={x(t)} y={m.top + ih + 16} textAnchor="middle" className="fill-[#87999f]" style={{ fontSize: 9 }}>
            {t === PERIOD_DAYS ? `${t} Aug` : t}
          </text>
        ))}

        {/* budget rule, labelled at the end so it needs no legend entry */}
        {budget != null && (
          <>
            <line x1={m.left} y1={y(budget)} x2={m.left + iw} y2={y(budget)} stroke="#092E3F" strokeOpacity="0.45" strokeWidth="1" strokeDasharray="4 3" />
            <text x={m.left + iw + 6} y={y(budget) + 3.5} className="fill-[#092E3F]" style={{ fontSize: 9, fontWeight: 500 }}>
              Budget
            </text>
          </>
        )}

        {/* spend so far */}
        <path d={`${line} L ${x(DAY).toFixed(1)} ${y(0)} L ${x(1).toFixed(1)} ${y(0)} Z`} fill={meta.fill} fillOpacity="0.75" />
        <path d={line} fill="none" stroke={meta.line} strokeWidth="2" strokeLinejoin="round" />

        {/* the rest of the period at the current average rate */}
        <path
          d={`M${x(DAY).toFixed(1)} ${y(d.current).toFixed(1)} L ${x(PERIOD_DAYS).toFixed(1)} ${y(d.projected).toFixed(1)}`}
          fill="none" stroke={meta.line} strokeWidth="2" strokeDasharray="4 4" strokeOpacity="0.7"
        />
        <text x={x(PERIOD_DAYS) + 6} y={y(d.projected) + 3.5} className="fill-[#092E3F]" style={{ fontSize: 9, fontWeight: 600 }}>
          {money(d.projected)}
        </text>

        {/* where the average rate runs the budget out */}
        {breach != null && breachVal != null && (
          <g>
            <line x1={x(breach)} y1={m.top} x2={x(breach)} y2={m.top + ih} stroke={meta.line} strokeOpacity="0.35" strokeWidth="1" strokeDasharray="2 3" />
            <circle cx={x(breach)} cy={y(breachVal)} r="4.5" fill={meta.line} stroke="#fff" strokeWidth="2" />
          </g>
        )}

        {/* today */}
        <circle cx={x(DAY)} cy={y(d.current)} r="4.5" fill={meta.line} stroke="#fff" strokeWidth="2" />

        {/* hover crosshair */}
        {hover != null && hover <= DAY && (
          <>
            <line x1={x(hover)} y1={m.top} x2={x(hover)} y2={m.top + ih} stroke="#092E3F" strokeOpacity="0.25" strokeWidth="1" />
            <circle cx={x(hover)} cy={y(d.cum[hover - 1])} r="4" fill="#fff" stroke={meta.line} strokeWidth="2" />
          </>
        )}
      </svg>

      {hover != null && hover <= DAY && (
        <div
          className="absolute -translate-x-1/2 -translate-y-full pointer-events-none bg-[#092E3F] text-white text-[11px] leading-relaxed rounded-[8px] shadow-lg px-2.5 py-2 whitespace-nowrap z-10"
          style={{ left: `${(x(hover) / w) * 100}%`, top: `${(y(d.cum[hover - 1]) / h) * 100}%` }}
        >
          <span className="font-medium">{hover} Aug</span>
          <span className="block text-white/70">
            {money(d.cum[hover - 1])} spent · {money(d.daily[hover - 1])} that day
          </span>
        </div>
      )}

      <div className="flex items-center gap-4 mt-1 pl-[52px]">
        <span className="inline-flex items-center gap-1.5 text-[11px] text-[#092E3F]/70">
          <span className="w-4 h-[2px] rounded-full" style={{ background: meta.line }} />
          Spend to date
        </span>
        <span className="inline-flex items-center gap-1.5 text-[11px] text-[#092E3F]/70">
          <span className="w-4 border-t-2 border-dashed" style={{ borderColor: meta.line, opacity: 0.7 }} />
          Projected to {PERIOD_DAYS} Aug
        </span>
        {budget != null && (
          <span className="inline-flex items-center gap-1.5 text-[11px] text-[#092E3F]/70">
            <span className="w-4 border-t border-dashed border-[#092E3F]/45" />
            Budget {money(budget)}
          </span>
        )}
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

type Row = { s: BudgetSource; d: ReturnType<typeof derive> };

const GRID_COLS = 'grid-cols-[minmax(200px,1.4fr)_minmax(110px,0.55fr)_minmax(110px,0.6fr)_minmax(110px,0.55fr)_minmax(130px,0.65fr)_minmax(104px,0.6fr)_minmax(170px,0.85fr)_46px]';

// Worst first, so a tenant's row and the fleet list both lead with what needs
// someone.
const STATUS_RANK: Record<Status, number> = { exceeded: 0, projected: 1, within: 2, unset: 3 };

// One tenant's budget, as the customer would read it: their sources' budgets
// added up, their spend, their projection. The status is the worst of its
// sources rather than the sum against the sum — a breached SecurityEvent is
// still breached when a quiet Syslog has room to spare, because each budget
// was agreed for its own table.
function summarise(tenant: string, list: Row[]) {
  const budgeted = list.filter(r => r.s.budget != null);
  const budget = budgeted.length ? budgeted.reduce((a, r) => a + (r.s.budget ?? 0), 0) : null;
  const daily = list[0].s.daily.map((_, i) => list.reduce((a, r) => a + (r.s.daily[i] ?? 0), 0));
  const d = derive({ id: tenant, tenant, name: tenant, icon: 'shield', budget, daily, system: [], changes: [], comments: [] });
  const exceeded = list.filter(r => r.d.status === 'exceeded').length;
  const projected = list.filter(r => r.d.status === 'projected').length;
  const status: Status = budget == null ? 'unset' : exceeded ? 'exceeded' : projected ? 'projected' : 'within';
  return { tenant, list, budget, budgetedCount: budgeted.length, d, exceeded, projected, status };
}

export default function IngestionBudget() {
  // In a single workspace this is today's page: the customer's own sources and
  // totals, with no notion that other tenants exist. Across the book the rows are tenants, each opening to its own
  // sources, and a budget is only ever edited inside the tenant it belongs to.
  const ws = useWorkspace();
  const [sources, setSources] = useState<BudgetSource[]>(SOURCES);
  const scoped = useScoped(sources, s => s.tenant);
  const [q, setQ] = useState('');
  const [tenantFilter, setTenantFilter] = useState('all');
  const [filter, setFilter] = useState<Status | 'all'>('all');
  const [expanded, setExpanded] = useState<string[]>([]);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [tab, setTab] = useState<'system' | 'changes' | 'comments'>('system');
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [commentText, setCommentText] = useState('');

  const rows = useMemo<Row[]>(
    () => scoped.map(s => ({ s, d: derive(s) })),
    [scoped]
  );

  const needle = q.trim().toLowerCase();
  const matches = rows.filter(({ s, d }) =>
    (!needle || s.name.toLowerCase().includes(needle)) &&
    (filter === 'all' || d.status === filter)
  );

  // ── Across the book: one row per tenant.
  const groups = useMemo(() => {
    if (ws.single) return [];
    const by = new Map<string, Row[]>();
    rows.forEach(r => {
      const list = by.get(r.s.tenant);
      if (list) list.push(r); else by.set(r.s.tenant, [r]);
    });
    return TENANTS.filter(t => by.has(t))
      .map(t => summarise(t, by.get(t)!))
      .sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status]);
  }, [rows, ws.single]);

  // A search for a table finds the tenants that have it, open, showing just
  // that table; a search for a tenant finds the tenant with all of its sources.
  const groupMatches = groups
    .map(g => {
      const byTenant = !needle || g.tenant.toLowerCase().includes(needle);
      const shown = byTenant ? g.list : g.list.filter(r => r.s.name.toLowerCase().includes(needle));
      return { ...g, shown, bySource: !byTenant };
    })
    .filter(g =>
      g.shown.length > 0 &&
      (tenantFilter === 'all' || g.tenant === tenantFilter) &&
      (filter === 'all' || g.status === filter)
    );

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const visible = matches.slice((page - 1) * pageSize, page * pageSize);
  const visibleGroups = groupMatches.slice((page - 1) * pageSize, page * pageSize);
  // Narrowing the list can strand you past the last page.
  useEffect(() => { setPage(1); }, [needle, filter, tenantFilter, ws.tenant, ws.single]);

  const totals = useMemo(() => {
    const budget = rows.reduce((a, { s }) => a + (s.budget ?? 0), 0);
    const current = rows.reduce((a, { d }) => a + d.current, 0);
    const projected = rows.reduce((a, { d }) => a + d.projected, 0);
    const counts = rows.reduce((acc, { d }) => {
      acc[d.status] = (acc[d.status] || 0) + 1;
      return acc;
    }, {} as Record<Status, number>);
    const tenantsWhere = (pred: (r: Row) => boolean) => new Set(rows.filter(pred).map(r => r.s.tenant)).size;
    return {
      budget, current, projected, remaining: budget - current, counts,
      unsetTenants: tenantsWhere(r => r.d.status === 'unset'),
      attentionTenants: tenantsWhere(r => r.d.status === 'exceeded' || r.d.status === 'projected'),
    };
  }, [rows]);

  const groupCounts = groups.reduce((acc, g) => {
    acc[g.status] = (acc[g.status] || 0) + 1;
    return acc;
  }, {} as Record<Status, number>);

  // The name a source is changed under. Across the book the same table exists
  // in every tenant, so a toast that says "SecurityEvent" does not say whose.
  const nameOf = (s: BudgetSource) => (ws.single ? s.name : `${s.tenant} · ${s.name}`);

  const setBudget = (id: string, value: number | null) => {
    const s = sources.find(x => x.id === id);
    if (!s) return;
    const was = s.budget;
    if (was === value) return;
    const stamp = `${DAY} Aug 14:32`;
    const text = was == null
      ? `Set budget to ${money(value ?? 0)}`
      : value == null
        ? `Removed the budget (was ${money(was)})`
        : `${value > was ? 'Raised' : 'Lowered'} budget to ${money(value)} (was ${money(was)})`;
    setSources(prev => prev.map(x => x.id !== id ? x : {
      ...x,
      budget: value,
      changes: [{ at: stamp, who: 'John Doe', text }, ...x.changes],
    }));
    toast.success(`${nameOf(s)} — ${text.charAt(0).toLowerCase()}${text.slice(1)}`);
  };

  const commitEdit = (id: string) => {
    const n = draft.trim() === '' ? null : Number(draft);
    if (n != null && (!Number.isFinite(n) || n < 0)) {
      toast.error('Enter a budget of 0 or more');
      return;
    }
    setBudget(id, n);
    setEditing(null);
    setDraft('');
  };

  const addComment = (id: string) => {
    const text = commentText.trim();
    if (!text) return;
    setSources(prev => prev.map(x => x.id !== id ? x : {
      ...x,
      comments: [...x.comments, { id: `c-${x.comments.length + 1}-${x.id}`, who: 'John Doe', at: `${DAY} Aug 14:32`, text }],
    }));
    setCommentText('');
    toast.success('Comment added');
  };

  const toggleTenant = (t: string) =>
    setExpanded(p => (p.includes(t) ? p.filter(x => x !== t) : [...p, t]));

  const detail = rows.find(({ s }) => s.id === detailId) ?? null;

  // A source row. The same in both scopes; across the book it sits inside its
  // tenant's row, which is what names whose budget the inline edit changes.
  const sourceRow = ({ s, d }: Row, nested: boolean) => {
    const Icon = SOURCE_ICON[s.icon];
    const meta = STATUS_META[d.status];
    const StatusIcon = meta.icon;
    return (
      <div
        key={s.id}
        onClick={() => { setDetailId(s.id); setTab('system'); }}
        className={`grid ${GRID_COLS} gap-3 items-center cursor-pointer ${GRID_ROW} ${nested ? 'bg-[#fafbfb]' : ''}`}
      >
        <div className={`flex items-center gap-2.5 min-w-0 ${nested ? 'pl-6' : ''}`}>
          <Icon className="w-4 h-4 text-[#1e7d8f] shrink-0" />
          <p className="text-sm font-medium text-[#092E3F] truncate">{s.name}</p>
        </div>

        {/* Budget is the one editable cell, so it stops the row click. */}
        <div onClick={e => e.stopPropagation()}>
          {editing === s.id ? (
            <input
              autoFocus
              value={draft}
              onFocus={e => e.target.select()}
              onChange={e => setDraft(e.target.value)}
              onBlur={() => commitEdit(s.id)}
              onKeyDown={e => {
                if (e.key === 'Enter') commitEdit(s.id);
                if (e.key === 'Escape') { setEditing(null); setDraft(''); }
              }}
              placeholder="No budget"
              aria-label={`Budget for ${nameOf(s)}`}
              className="w-full px-2 py-1 border border-[#2A96A8] rounded-[8px] text-sm text-[#092E3F] tabular-nums focus:outline-none"
            />
          ) : s.budget == null ? (
            <button
              onClick={() => { setEditing(s.id); setDraft(''); }}
              title={`Set a budget for ${nameOf(s)}`}
              className="inline-flex items-center gap-1 px-2 py-1 border border-dashed border-gray-300 rounded-[8px] text-sm font-medium text-[#1e7d8f] hover:border-[#2A96A8] hover:bg-[#e5f2f4] transition-colors"
            >
              <Plus className="w-3 h-3 shrink-0" />
              Set budget
            </button>
          ) : (
            <button
              onClick={() => { setEditing(s.id); setDraft(String(s.budget)); }}
              title={`Edit the budget for ${nameOf(s)}`}
              className="group/edit w-full flex items-center gap-1.5 px-2 py-1 -mx-2 rounded-[8px] text-sm font-medium text-[#092E3F] tabular-nums hover:bg-[#f1f4f5] transition-colors"
            >
              {money(s.budget)}
              <Pencil className="w-3 h-3 shrink-0 text-[#092E3F]/25 group-hover/edit:text-[#2A96A8] transition-colors" />
            </button>
          )}
        </div>

        <div className="text-sm text-[#092E3F] tabular-nums">
          {money(d.current)}
          {d.pctUsed != null && (
            <span className="block text-[11px] text-[#6b828c]">{Math.round(d.pctUsed)}% used</span>
          )}
        </div>

        <div className={`text-sm tabular-nums ${d.remaining == null ? 'text-[#87999f]' : d.remaining < 0 ? 'text-[#b73520] font-medium' : 'text-[#092E3F]/80'}`}>
          {d.remaining == null ? '—' : d.remaining < 0 ? `${money(Math.abs(d.remaining))} over` : money(d.remaining)}
        </div>

        <div className="text-sm tabular-nums text-[#092E3F]/80">
          {money(d.projected)}
          {s.budget != null && d.projected > s.budget && (
            <span className="block text-[11px] text-[#c07d1e]">{money(d.projected - s.budget)} over</span>
          )}
        </div>

        <div title={`${money(d.current)} of ${s.budget != null ? money(s.budget) : 'no budget'} · projected ${money(d.projected)}`}>
          <BudgetSpark d={d} budget={s.budget} status={d.status} />
        </div>

        <div>
          <span className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-[8px] text-[11px] font-medium ${meta.chip}`}>
            <StatusIcon className="w-3 h-3 shrink-0" />
            {meta.label}
          </span>
          {d.status === 'projected' && d.breachDay != null && (
            <span className="block text-[11px] text-[#6b828c] mt-0.5">around {d.breachDay} Aug</span>
          )}
        </div>

        <div className="flex justify-end">
          <ChevronRight className="w-4 h-4 text-[#87999f]" />
        </div>
      </div>
    );
  };

  return (
    <div className="flex-1 bg-gradient-to-br from-gray-50 to-gray-100 overflow-auto">
      <div className="p-6">

        {/* Header */}
        <div className="mb-6 flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-[8px] bg-[#092E3F] flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-[#092E3F] text-xl font-semibold">Ingestion Budget</h1>
                <span className="px-1.5 py-0.5 rounded-[8px] text-[10px] font-medium bg-[#e5f2f4] text-[#1e7d8f]">Cost</span>
              </div>
              <p className="text-sm text-[#092E3F]/60">
                {ws.single
                  ? `Set a budget per log source in your workspace and see which are on track to stay inside it.`
                  : 'Each tenant’s budgets, set per log source, and which tenants are on track to stay inside them.'}
              </p>
            </div>
          </div>
          {/* The period applies to the whole page — cards and table — so it sits
              with the title, as the date range does on Dashboard. */}
          <PeriodMenu />
        </div>

        {/* Totals. In one workspace these are that customer's budget. Across the
            book there is no such thing as one budget — the cards count tenants,
            and the only summed figure is spend, labelled as combined. */}
        {ws.single ? (
          <div className="grid grid-cols-5 gap-4 mb-6">
            <StatCard label="Total budget" value={money(totals.budget)} sub={`${rows.filter(r => r.s.budget != null).length} of ${rows.length} sources budgeted`} />
            <StatCard
              label="Current spend"
              value={money(totals.current)}
              sub={`${totals.budget > 0 ? Math.round((totals.current / totals.budget) * 100) : 0}% of budget · ${PERIOD_LABEL}`}
            />
            <StatCard
              label="Remaining"
              value={money(totals.remaining)}
              sub={`${PERIOD_DAYS - DAY} days left in the period`}
              accent={totals.remaining >= 0 ? 'good' : 'bad'}
            />
            <StatCard
              label="Projected cost"
              value={money(totals.projected)}
              sub={totals.projected > totals.budget
                ? `${money(totals.projected - totals.budget)} over budget`
                : `${money(totals.budget - totals.projected)} under budget`}
              accent={totals.projected > totals.budget ? 'bad' : 'good'}
              tip={PROJECTION_TIP}
            />
            <div className="bg-[#092E3F] rounded-[8px] p-4">
              <p className="text-[10px] font-medium uppercase tracking-wide text-[#2A96A8]">Needs attention</p>
              <p className="text-2xl font-semibold text-white tabular-nums mt-1">
                {(totals.counts.exceeded ?? 0) + (totals.counts.projected ?? 0)} of {rows.length}
              </p>
              <p className="text-xs text-white/55 mt-0.5">
                {totals.counts.exceeded ?? 0} exceeded · {totals.counts.projected ?? 0} projected to breach
              </p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-5 gap-4 mb-6">
            <StatCard
              label="Tenants over budget"
              value={`${groupCounts.exceeded ?? 0} of ${groups.length}`}
              sub="at least one source past its budget"
              accent={(groupCounts.exceeded ?? 0) > 0 ? 'bad' : undefined}
            />
            <StatCard
              label="Projected to breach"
              value={tenantsLabel(groupCounts.projected ?? 0)}
              sub={`on pace to pass a budget by ${PERIOD_DAYS} Aug`}
            />
            <StatCard
              label="Sources without a budget"
              value={String(totals.counts.unset ?? 0)}
              sub={`in ${tenantsLabel(totals.unsetTenants)}`}
            />
            <StatCard
              label="Spend so far"
              value={money(totals.current)}
              sub={`combined, ${groups.length} tenants · each against its own budget`}
              tip="The sum of every tenant's spend this period. It is not measured against a budget — budgets are agreed per tenant, so each is compared only with its own."
            />
            <div className="bg-[#092E3F] rounded-[8px] p-4">
              <p className="text-[10px] font-medium uppercase tracking-wide text-[#2A96A8]">Needs attention</p>
              <p className="text-2xl font-semibold text-white tabular-nums mt-1">
                {(totals.counts.exceeded ?? 0) + (totals.counts.projected ?? 0)} sources
              </p>
              <p className="text-xs text-white/55 mt-0.5">
                in {tenantsLabel(totals.attentionTenants)} · {totals.counts.exceeded ?? 0} exceeded · {totals.counts.projected ?? 0} projected
              </p>
            </div>
          </div>
        )}

        {/* Controls — the shared toolbar, as on Incidents */}
        <ListTitle title={ws.single ? 'Log Sources' : 'Tenants'} count={ws.single ? matches.length : groupMatches.length} />
        <div className="flex items-center gap-3 flex-wrap mb-3">
          <SearchBox value={q} onChange={setQ} placeholder={ws.single ? 'Search log sources' : 'Search tenants or log sources'} />
          <Segmented<'all' | Status>
            value={filter}
            onChange={setFilter}
            options={[
              { id: 'all', label: 'All', count: ws.single ? rows.length : groups.length },
              ...(['exceeded', 'projected', 'within', 'unset'] as Status[]).map(st => ({
                id: st, label: STATUS_META[st].short, count: (ws.single ? totals.counts[st] : groupCounts[st]) ?? 0,
              })),
            ]}
          />
          {!ws.single && (
            <TenantSelect value={tenantFilter} onChange={setTenantFilter} tenants={tenantsIn(sources, s => s.tenant)} />
          )}
        </div>

        {/* Table */}
        <div className={TABLE_SHELL}>
          <div className={GRID_SCROLL}>
            <div className={`grid ${GRID_COLS} gap-3 ${GRID_HEAD}`}>
              <div>{ws.single ? 'Log source' : 'Tenant'}</div>
              <div>Budget</div>
              <div>Current spend</div>
              <div>Remaining</div>
              <div className="flex items-center gap-1">Projected cost <InfoTip>{PROJECTION_TIP}</InfoTip></div>
              <div>Spending</div>
              <div>Status</div>
              <div />
            </div>

            {(ws.single ? matches.length : groupMatches.length) === 0 && (
              <p className="px-5 py-8 text-center text-sm text-[#6b828c]">
                {ws.single ? 'No log sources match this filter.' : 'No tenants match this filter.'}
              </p>
            )}

            <div className={GRID_BODY}>
              {ws.single
                ? visible.map(r => sourceRow(r, false))
                : visibleGroups.map(g => {
                  const open = expanded.includes(g.tenant) || (g.bySource && !!needle);
                  const meta = STATUS_META[g.status];
                  const StatusIcon = meta.icon;
                  const { d } = g;
                  return (
                    <div key={g.tenant}>
                      <div
                        onClick={() => toggleTenant(g.tenant)}
                        className={`grid ${GRID_COLS} gap-3 items-center cursor-pointer ${GRID_ROW}`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {open
                            ? <ChevronDown className="w-4 h-4 text-[#87999f] shrink-0" />
                            : <ChevronRight className="w-4 h-4 text-[#87999f] shrink-0" />}
                          <div className="min-w-0">
                            <p className="text-sm font-medium truncate"><TenantLink tenant={g.tenant} className="text-[#1e7d8f] hover:text-[#092E3F]" /></p>
                            <p className="text-[11px] text-[#87999f]">{g.list.length} log sources</p>
                          </div>
                        </div>

                        {/* The tenant's budget is its sources' budgets added up —
                            read-only here, because it is set table by table. */}
                        <div className="text-sm font-medium text-[#092E3F] tabular-nums">
                          {g.budget == null ? <span className="text-[#87999f] font-normal">No budget</span> : money(g.budget)}
                          <span className="block text-[11px] font-normal text-[#6b828c]">
                            {g.budgetedCount} of {g.list.length} budgeted
                          </span>
                        </div>

                        <div className="text-sm text-[#092E3F] tabular-nums">
                          {money(d.current)}
                          {d.pctUsed != null && (
                            <span className="block text-[11px] text-[#6b828c]">{Math.round(d.pctUsed)}% used</span>
                          )}
                        </div>

                        <div className={`text-sm tabular-nums ${d.remaining == null ? 'text-[#87999f]' : d.remaining < 0 ? 'text-[#b73520] font-medium' : 'text-[#092E3F]/80'}`}>
                          {d.remaining == null ? '—' : d.remaining < 0 ? `${money(Math.abs(d.remaining))} over` : money(d.remaining)}
                        </div>

                        <div className="text-sm tabular-nums text-[#092E3F]/80">
                          {money(d.projected)}
                          {g.budget != null && d.projected > g.budget && (
                            <span className="block text-[11px] text-[#c07d1e]">{money(d.projected - g.budget)} over</span>
                          )}
                        </div>

                        <div title={`${g.tenant}: ${money(d.current)} of ${g.budget != null ? money(g.budget) : 'no budget'} · projected ${money(d.projected)}`}>
                          <BudgetSpark d={d} budget={g.budget} status={g.status} />
                        </div>

                        <div>
                          <span className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-[8px] text-[11px] font-medium ${meta.chip}`}>
                            <StatusIcon className="w-3 h-3 shrink-0" />
                            {meta.label}
                          </span>
                          {(g.exceeded > 0 || g.projected > 0) && (
                            <span className="block text-[11px] text-[#6b828c] mt-0.5">
                              {[
                                g.exceeded > 0 && `${g.exceeded} exceeded`,
                                g.projected > 0 && `${g.projected} projected`,
                              ].filter(Boolean).join(' · ')}
                            </span>
                          )}
                        </div>

                        <div />
                      </div>

                      {open && (
                        <div className="divide-y divide-gray-100 border-t border-gray-100">
                          {[...g.shown]
                            .sort((a, b) => STATUS_RANK[a.d.status] - STATUS_RANK[b.d.status])
                            .map(r => sourceRow(r, true))}
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>

          <Pagination
            page={page}
            pageSize={pageSize}
            total={ws.single ? matches.length : groupMatches.length}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        </div>
      </div>

      {/* Detail drawer */}
      {detail && (() => {
        const { s, d } = detail;
        const Icon = SOURCE_ICON[s.icon];
        const meta = STATUS_META[d.status];
        const StatusIcon = meta.icon;
        return (
          <PinnableDrawer id="ingestionbudget" width={720} onClose={() => setDetailId(null)}>
            <div className="relative w-[720px] h-full bg-white shadow-2xl flex flex-col animate-slide-in-right overflow-hidden">
              <div className="bg-[#092E3F] px-6 py-5 shrink-0 flex items-center gap-3">
                <div className="w-9 h-9 rounded-[8px] bg-white/10 flex items-center justify-center shrink-0">
                  <Icon className="w-4.5 h-4.5 text-[#2A96A8]" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-base font-semibold text-white truncate">{s.name}</p>
                  <p className="text-xs text-white/55 mt-0.5">
                    {!ws.single && <><TenantLink tenant={s.tenant} className="text-[#7fd0dc] hover:text-white" />{' · '}</>}{PERIOD_LABEL} · day {DAY} of {PERIOD_DAYS}
                  </p>
                </div>
                <span className={`shrink-0 inline-flex items-center gap-1.5 px-2 py-1 rounded-[8px] text-[11px] font-medium ${meta.chip}`}>
                  <StatusIcon className="w-3 h-3" />
                  {meta.label}
                </span>
                <button
                  onClick={() => setDetailId(null)}
                  className="w-8 h-8 flex items-center justify-center hover:bg-white/10 rounded-[8px] transition-colors shrink-0"
                >
                  <X className="w-5 h-5 text-white" />
                </button>
              </div>

              <div className="grid grid-cols-4 bg-[#fafbfb] border-b border-[var(--stroke)] shrink-0">
                <MiniStat label="Budget" value={s.budget == null ? '—' : money(s.budget)} pl />
                <MiniStat label="Current spend" value={money(d.current)} />
                <MiniStat label="Remaining" value={d.remaining == null ? '—' : d.remaining < 0 ? `${money(Math.abs(d.remaining))} over` : money(d.remaining)} bad={d.remaining != null && d.remaining < 0} />
                <MiniStat label="Projected cost" value={money(d.projected)} tip={PROJECTION_TIP} />
              </div>

              <div className="px-6 py-5 border-b border-[var(--stroke)] shrink-0">
                <BudgetChart d={d} budget={s.budget} status={d.status} />
              </div>

              <div className="flex gap-5 px-6 border-b border-[var(--stroke)] shrink-0">
                <DrawerTab active={tab === 'system'} onClick={() => setTab('system')} icon={ScrollText}>
                  System log {s.system.length}
                </DrawerTab>
                <DrawerTab active={tab === 'changes'} onClick={() => setTab('changes')} icon={History}>
                  Changelog {s.changes.length}
                </DrawerTab>
                <DrawerTab active={tab === 'comments'} onClick={() => setTab('comments')} icon={MessageSquare}>
                  Comments {s.comments.length}
                </DrawerTab>
              </div>

              <div className="flex-1 overflow-y-auto p-6">
                {tab === 'system' && (
                  <ol className="space-y-0">
                    {s.system.slice().reverse().map((e, i) => (
                      <li key={i} className="flex gap-3 pb-4 last:pb-0 relative">
                        <span className="relative flex flex-col items-center shrink-0">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#2A96A8] mt-1.5" />
                          {i < s.system.length - 1 && <span className="w-px flex-1 bg-gray-200 mt-1" />}
                        </span>
                        <span className="flex-1 min-w-0">
                          <p className="text-xs text-[#092E3F]">{e.text}</p>
                          <p className="text-[11px] text-[#6b828c] mt-0.5">{e.at}</p>
                        </span>
                      </li>
                    ))}
                  </ol>
                )}

                {tab === 'changes' && (
                  s.changes.length === 0 ? (
                    <div className="border border-dashed border-gray-300 rounded-[8px] p-7 text-center text-sm text-[#6b828c]">
                      Nothing has been changed on this source yet.
                    </div>
                  ) : (
                    <div className="border border-[var(--stroke)] rounded-[8px] overflow-hidden divide-y divide-gray-100">
                      {s.changes.map((c, i) => (
                        <div key={i} className="flex items-start gap-3 px-3.5 py-3">
                          <span className="w-6 h-6 shrink-0 rounded-full bg-[#e5f2f4] text-[#1e7d8f] text-[10px] font-medium flex items-center justify-center">
                            {c.who.split(' ').map(p => p[0]).join('').slice(0, 2)}
                          </span>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs text-[#092E3F]">
                              <span className="font-medium">{c.who}</span> — {c.text}
                            </p>
                            <p className="text-[11px] text-[#6b828c] mt-0.5">{c.at}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )
                )}

                {tab === 'comments' && (
                  <div>
                    {s.comments.length === 0 ? (
                      <div className="border border-dashed border-gray-300 rounded-[8px] p-7 text-center text-sm text-[#6b828c] mb-4">
                        No comments yet.
                      </div>
                    ) : (
                      <div className="space-y-3 mb-4">
                        {s.comments.map(c => (
                          <div key={c.id} className="flex items-start gap-3">
                            <span className="w-7 h-7 shrink-0 rounded-full bg-[#e5f2f4] text-[#1e7d8f] text-[10px] font-medium flex items-center justify-center">
                              {c.who.split(' ').map(p => p[0]).join('').slice(0, 2)}
                            </span>
                            <div className="flex-1 min-w-0 bg-[#fafbfb] border border-[var(--stroke)] rounded-[8px] px-3.5 py-2.5">
                              <p className="text-xs">
                                <span className="font-medium text-[#092E3F]">{c.who}</span>
                                <span className="text-[#6b828c]"> · {c.at}</span>
                              </p>
                              <p className="text-xs text-[#092E3F]/80 mt-1 leading-relaxed">{c.text}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex items-start gap-2">
                      <textarea
                        value={commentText}
                        onChange={e => setCommentText(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) addComment(s.id);
                        }}
                        rows={2}
                        placeholder="Add a comment…"
                        className="flex-1 px-3 py-2 bg-white border border-[var(--stroke)] rounded-[8px] text-xs text-[#092E3F] placeholder:text-[#b7c4c9] resize-y focus:outline-none focus:border-[#2A96A8]"
                      />
                      <button
                        onClick={() => addComment(s.id)}
                        disabled={!commentText.trim()}
                        className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#2A96A8] text-white rounded-[8px] text-sm font-medium hover:bg-[#1e7d8f] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Comment
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="border-t border-[var(--stroke)] px-6 py-3.5 flex items-center gap-2.5 shrink-0">
                <div onClick={e => e.stopPropagation()} className="flex items-center gap-2">
                  <span className="text-xs text-[#6b828c]">{ws.single ? 'Budget' : `${s.tenant} budget`}</span>
                  <span className="group/edit relative inline-flex items-center">
                    <span className="absolute left-2.5 text-xs text-[#092E3F]/45 pointer-events-none">$</span>
                    <input
                      value={editing === s.id ? draft : (s.budget == null ? '' : String(s.budget))}
                      onFocus={e => { setEditing(s.id); setDraft(s.budget == null ? '' : String(s.budget)); e.target.select(); }}
                      onChange={e => setDraft(e.target.value)}
                      onBlur={() => editing === s.id && commitEdit(s.id)}
                      onKeyDown={e => { if (e.key === 'Enter') commitEdit(s.id); }}
                      placeholder="No budget set"
                      aria-label={`Budget for ${nameOf(s)}`}
                      className="w-[150px] pl-5 pr-7 py-1.5 border border-[var(--stroke)] rounded-[8px] text-xs text-[#092E3F] tabular-nums placeholder:text-[#b7c4c9] focus:outline-none focus:border-[#2A96A8]"
                    />
                    <Pencil className="absolute right-2.5 w-3 h-3 text-[#092E3F]/25 group-hover/edit:text-[#2A96A8] group-focus-within/edit:text-[#2A96A8] transition-colors pointer-events-none" />
                  </span>
                </div>
                <div className="flex-1" />
                <button
                  onClick={() => setDetailId(null)}
                  className="px-3.5 py-2 border border-[var(--stroke)] rounded-[8px] text-sm font-medium text-[#092E3F]/70 hover:bg-[#f6f6f6] transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </PinnableDrawer>
        );
      })()}
    </div>
  );
}

function StatCard({ label, value, sub, accent, tip }: {
  label: string; value: string; sub: string; accent?: 'good' | 'bad'; tip?: string;
}) {
  return (
    <div className="bg-white border border-[var(--stroke)] rounded-[8px] p-4">
      <p className="text-[10px] font-medium uppercase tracking-wide text-[#6b828c] flex items-center gap-1">
        {label}
        {tip && <InfoTip align="left">{tip}</InfoTip>}
      </p>
      <p className={`text-2xl font-semibold tabular-nums mt-1 ${accent === 'good' ? 'text-[#2f7d52]' : accent === 'bad' ? 'text-[#b73520]' : 'text-[#092E3F]'}`}>
        {value}
      </p>
      <p className="text-xs text-[#6b828c] mt-0.5">{sub}</p>
    </div>
  );
}

function MiniStat({ label, value, pl, bad, tip }: {
  label: string; value: string; pl?: boolean; bad?: boolean; tip?: string;
}) {
  return (
    <div className={`py-3 ${pl ? 'px-6' : ''}`}>
      <p className="text-[10px] font-medium uppercase tracking-wide text-[#6b828c] flex items-center gap-1">
        {label}
        {tip && <InfoTip>{tip}</InfoTip>}
      </p>
      <p className={`text-sm font-semibold tabular-nums mt-0.5 ${bad ? 'text-[#b73520]' : 'text-[#092E3F]'}`}>{value}</p>
    </div>
  );
}

function DrawerTab({ active, onClick, icon: Icon, children }: {
  active: boolean; onClick: () => void; icon: typeof Wallet; children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 py-3 text-xs font-medium border-b-2 transition-colors ${
        active ? 'border-[#2A96A8] text-[#1e7d8f]' : 'border-transparent text-[#6b828c] hover:text-[#092E3F]/80'
      }`}
    >
      <Icon className="w-3.5 h-3.5" />
      {children}
    </button>
  );
}

/** The billing period. One month of mock data, so the others only change the label. */
function PeriodMenu() {
  const [period, setPeriod] = useState('August 2026');
  return (
    <MenuButton
      label="Billing period"
      icon={Calendar}
      value={period}
      onChange={setPeriod}
      align="right"
      options={['August 2026', 'July 2026', 'June 2026', 'May 2026'].map(m => ({ value: m, label: m }))}
    />
  );
}
