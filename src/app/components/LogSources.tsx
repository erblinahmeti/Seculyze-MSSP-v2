import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner@2.0.3';
import {
  Database, Search, Building, ChevronRight, ExternalLink, Check, X, AlertTriangle,
  CheckCircle2, CircleOff, RefreshCw, BookOpen, Radio, ShieldCheck,
  MoreHorizontal, ArrowDown, ArrowUp, Eye,
} from 'lucide-react';
import {
  TABLE_SHELL, TABLE_HEAD, TABLE_TH, TABLE_TH_TYPE, TABLE_TH_INTERACTIVE, TABLE_BODY, TABLE_ROW, TABLE_TD,
} from './tableStyles';
import SidePanel from './SidePanel';
import { useWorkspace } from './WorkspaceContext';
import { sentinelUrl } from './configData';
import {
  sourcesFor, scoreOf, scoreTone, healthy, today, SCORE_MAX, PRICE_PER_GB,
  type TenantSource, type SourceState, type Tier,
} from './logSourceData';

// ─── Log Sources (single tenant) ─────────────────────────────────────────────
//
// One workspace's answer to "are we collecting the right things?". Across the
// book that question is a column on Calibrate Overview; here it is a list of
// that tenant's own sources, each with what it costs and what reads it.
//
// The page is built around one split, the one Calibrate's attention labels
// already use: high-value sources should be on, low-value ones should be off.
// That gives four boxes, two of which are fine and two of which are work, and
// the summary is those four boxes rather than four unrelated numbers.
//
// Nothing here changes the workspace. Connectors are switched in Sentinel, so
// the page says what to do, links straight to the Data connectors blade, and
// re-checks once it has been done.

const TONE = {
  good: 'text-[#2f7d52]',
  warn: 'text-[#c07d1e]',
  bad: 'text-[#b73520]',
} as const;

const money = (n: number) => '€' + n.toLocaleString('en-US');
const gb = (n: number) => n >= 1000 ? `${(n / 1000).toFixed(2)} TB` : `${n} GB`;

type Quadrant = 'high-on' | 'high-off' | 'low-on' | 'low-off';
/** Medium-value sources sit outside the four boxes: neither state is wrong. */
const quadrantOf = (s: TenantSource): Quadrant | null =>
  s.tier === 'medium' ? null : `${s.tier}-${s.state}` as Quadrant;

const TIER_ORDER: Record<Tier, number> = { high: 0, medium: 1, low: 2 };


export default function LogSources({ onNavigate }: { onNavigate?: (page: string) => void } = {}) {
  const ws = useWorkspace();
  const tenant = ws.tenant;

  // What a re-check has found since the page opened, per tenant, so switching
  // tenants and back does not undo it.
  const [fixed, setFixed] = useState<Record<string, SourceState>>({});
  const [q, setQ] = useState('');
  const [show, setShow] = useState<'attention' | 'all'>('all');
  const [quadrant, setQuadrant] = useState<Quadrant | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [checking, setChecking] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // The row menu is drawn fixed, so the table's scroll clipping can't cut it off.
  const [menu, setMenu] = useState<{ id: string; top: number; right: number } | null>(null);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('click', close);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', close);
    };
  }, [menu]);

  const sources = useMemo(() => {
    if (!tenant) return [];
    return sourcesFor(tenant).map(s => {
      const f = fixed[`${tenant}:${s.id}`];
      return f ? { ...s, state: f, lastReceived: today(), stale: false } : s;
    });
  }, [tenant, fixed]);

  // A new tenant is a new list; a filter from the last one means nothing.
  useEffect(() => { setQuadrant(null); setOpenId(null); setQ(''); setSelected(new Set()); }, [tenant]);

  const score = scoreOf(sources);
  const tone = scoreTone(score);

  const quads = useMemo(() => {
    const by = (k: Quadrant) => sources.filter(s => quadrantOf(s) === k);
    const hi = by('high-on'), ho = by('high-off'), lo = by('low-on'), lf = by('low-off');
    return {
      'high-on': { list: hi, rules: hi.reduce((n, s) => n + s.rules, 0) },
      'high-off': { list: ho, rules: ho.reduce((n, s) => n + s.rules, 0) },
      'low-on': { list: lo, cost: lo.reduce((n, s) => n + s.monthly, 0) },
      'low-off': { list: lf, cost: lf.reduce((n, s) => n + s.monthly, 0) },
    };
  }, [sources]);

  const attention = sources.filter(s => !healthy(s));
  const needle = q.trim().toLowerCase();
  const rows = sources
    .filter(s => quadrant ? quadrantOf(s) === quadrant : show === 'all' || !healthy(s))
    .filter(s => !needle || s.table.toLowerCase().includes(needle) || s.connector.toLowerCase().includes(needle))
    .sort((a, b) => (sortDir === 'asc' ? 1 : -1) * a.table.localeCompare(b.table));

  const allSelected = rows.length > 0 && rows.every(s => selected.has(s.id));
  const someSelected = !allSelected && rows.some(s => selected.has(s.id));
  const toggleAll = () => setSelected(p => {
    const n = new Set(p);
    rows.forEach(s => allSelected ? n.delete(s.id) : n.add(s.id));
    return n;
  });
  const toggleOne = (id: string) => setSelected(p => {
    const n = new Set(p);
    n.has(id) ? n.delete(id) : n.add(id);
    return n;
  });

  const open = sources.find(s => s.id === openId) ?? null;

  const recheck = (s: TenantSource) => {
    if (!tenant) return;
    setChecking(s.id);
    // Stands in for re-reading the workspace; the prototype assumes the change
    // landed, because that is the path worth designing.
    setTimeout(() => {
      const next: SourceState = s.tier === 'high' ? 'on' : 'off';
      setFixed(p => ({ ...p, [`${tenant}:${s.id}`]: next }));
      setChecking(null);
      toast.success(next === 'on'
        ? `${s.table} is receiving data on ${tenant}`
        : `${s.table} is no longer ingested on ${tenant}`);
    }, 1100);
  };

  if (!tenant) {
    // App sends All tenants to Calibrate Overview; this is only reached if it
    // is rendered some other way.
    return (
      <div className="flex-1 flex items-center justify-center bg-gradient-to-br from-gray-50 to-gray-100 p-6">
        <div className="max-w-sm text-center">
          <p className="text-sm font-medium text-[#092E3F]">Log sources are per workspace</p>
          <p className="text-xs text-[#6b828c] mt-1">Pick a tenant in the workspace switcher to see its log sources.</p>
          {onNavigate && (
            <button
              onClick={() => onNavigate('calibrate-overview')}
              className="mt-4 px-3.5 py-2 rounded-[8px] border border-[var(--stroke)] bg-white text-xs font-medium text-[#092E3F] hover:border-[#2A96A8] transition-colors"
            >
              Go to Calibrate Overview
            </button>
          )}
        </div>
      </div>
    );
  }

  const toggleQuadrant = (k: Quadrant) => setQuadrant(p => p === k ? null : k);

  return (
    <div className="flex-1 bg-gradient-to-br from-gray-50 to-gray-100 overflow-auto" onScroll={() => menu && setMenu(null)}>
      <div className="p-6">

        {/* Header */}
        <div className="mb-6 flex items-center gap-3">
          <div className="w-10 h-10 rounded-[8px] bg-[#092E3F] flex items-center justify-center shrink-0">
            <Database className="w-5 h-5 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-[#092E3F] text-xl font-semibold">Log Sources</h1>
              <span className="px-1.5 py-0.5 rounded-[8px] text-[10px] font-medium bg-[#eef1f3] text-[#5c707a]">Calibrate</span>
            </div>
            <p className="text-sm text-[#092E3F]/60">
              Whether {tenant} collects what its detections need — and stops paying for what nothing reads.
            </p>
          </div>
          <a
            href={sentinelUrl('DataConnectors', tenant)}
            target="_blank"
            rel="noreferrer noopener"
            className="shrink-0 inline-flex items-center gap-2 px-4 py-[10px] bg-white border border-[var(--stroke)] rounded-[8px] text-sm text-[#092E3F] hover:border-[#2A96A8] transition-colors"
          >
            <ExternalLink className="w-4 h-4 text-[#092E3F]/60" />
            Data connectors in Sentinel
          </a>
        </div>

        {/* Summary: the score, and the four boxes it is made of. */}
        <div className="grid grid-cols-1 min-[1100px]:grid-cols-[minmax(260px,1fr)_2.4fr] gap-4 mb-6">
          <ScoreCard sources={sources} score={score} tone={tone} attention={attention.length} />

          <div className="bg-white border border-[var(--stroke)] rounded-[8px] overflow-hidden">
            <div className="grid grid-cols-[96px_1fr_1fr] text-[10px] font-medium uppercase tracking-wide text-[#6b828c] bg-[#f6f6f6] border-b border-[var(--stroke)]">
              <div className="px-4 py-2" />
              <div className="px-4 py-2 border-l border-[var(--stroke)] flex items-center gap-1.5">
                <Radio className="w-3 h-3" />Collecting
              </div>
              <div className="px-4 py-2 border-l border-[var(--stroke)] flex items-center gap-1.5">
                <CircleOff className="w-3 h-3" />Not collecting
              </div>
            </div>

            <div className="grid grid-cols-[96px_1fr_1fr] border-b border-[var(--stroke)]">
              <RowLabel tier="high" />
              <Quad
                active={quadrant === 'high-on'}
                onClick={() => toggleQuadrant('high-on')}
                tone="good"
                count={quads['high-on'].list.length}
                title="Covered"
                line={`Feeding ${quads['high-on'].rules} analytics rules`}
              />
              <Quad
                active={quadrant === 'high-off'}
                onClick={() => toggleQuadrant('high-off')}
                tone={quads['high-off'].list.length ? 'bad' : 'good'}
                count={quads['high-off'].list.length}
                title={quads['high-off'].list.length ? 'Detection gap' : 'No gaps'}
                line={quads['high-off'].list.length
                  ? `${quads['high-off'].rules} rules have no data`
                  : 'Every high-value source is on'}
              />
            </div>

            <div className="grid grid-cols-[96px_1fr_1fr]">
              <RowLabel tier="low" />
              <Quad
                active={quadrant === 'low-on'}
                onClick={() => toggleQuadrant('low-on')}
                tone={quads['low-on'].list.length ? 'warn' : 'good'}
                count={quads['low-on'].list.length}
                title={quads['low-on'].list.length ? 'Paying for little' : 'Nothing wasted'}
                line={quads['low-on'].list.length
                  ? `${money(quads['low-on'].cost)}/mo with little detection use`
                  : 'No low-value source is ingested'}
              />
              <Quad
                active={quadrant === 'low-off'}
                onClick={() => toggleQuadrant('low-off')}
                tone="good"
                count={quads['low-off'].list.length}
                title="Correctly off"
                line={`~${money(quads['low-off'].cost)}/mo not spent`}
              />
            </div>
          </div>
        </div>

        {/* Toolbar */}
        <div className="flex items-center gap-2 mb-3">
          <h2 className="text-sm font-medium text-[#092E3F]">
            Log sources <span className="text-[#092E3F]/50">({rows.length})</span>
          </h2>
        </div>

        <div className="flex items-center gap-3 mb-4 flex-wrap">
          <div className="relative flex-1 min-w-[260px]">
            <Search className="w-4 h-4 text-[#092E3F]/40 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              value={q}
              onChange={e => setQ(e.target.value)}
              placeholder="Search tables or connectors..."
              className="w-full pl-[48px] pr-4 py-[10px] bg-white border border-[var(--stroke)] rounded-[8px] text-sm text-[#092E3F] placeholder:text-[#092E3F]/40 focus:outline-none focus:ring-2 focus:ring-[#2A96A8]/20 focus:border-[#2A96A8] transition-all"
            />
          </div>

          {quadrant ? (
            <button
              onClick={() => setQuadrant(null)}
              title="Clear this filter"
              className="inline-flex items-center gap-2 px-[16px] py-[10px] rounded-[8px] bg-[#e5f2f4] text-sm text-[#1e7d8f] hover:bg-[#d6ecef] transition-colors"
            >
              {QUAD_LABEL[quadrant]}
              <X className="w-3.5 h-3.5" />
            </button>
          ) : (
            <div className="inline-flex p-0.5 bg-[#f1f4f5] rounded-[8px]">
              <Seg active={show === 'attention'} onClick={() => setShow('attention')}>
                Needs attention <span className="tabular-nums text-[#092E3F]/45">{attention.length}</span>
              </Seg>
              <Seg active={show === 'all'} onClick={() => setShow('all')}>
                All <span className="tabular-nums text-[#092E3F]/45">{sources.length}</span>
              </Seg>
            </div>
          )}

          {/* Scope lives in the sidebar; this only reports it. */}
          <span className="inline-flex items-center gap-2 px-[20px] py-[10px] rounded-[8px] bg-[#eef1f3] text-sm text-[#5c707a]">
            <Building className="w-4 h-4" />
            {tenant}
          </span>
        </div>

        {/* Table */}
        <div className={TABLE_SHELL}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className={TABLE_HEAD}>
                <tr>
                  <th className={`${TH} w-10`}>
                    <Checkbox
                      checked={allSelected}
                      indeterminate={someSelected}
                      onChange={toggleAll}
                      label="Select all log sources"
                    />
                  </th>
                  <th
                    className={`${TH} ${TABLE_TH_INTERACTIVE}`}
                    onClick={() => setSortDir(d => d === 'asc' ? 'desc' : 'asc')}
                    aria-sort={sortDir === 'asc' ? 'ascending' : 'descending'}
                  >
                    <span className="inline-flex items-center gap-1">
                      Name
                      {sortDir === 'asc' ? <ArrowDown className="w-3.5 h-3.5" /> : <ArrowUp className="w-3.5 h-3.5" />}
                    </span>
                  </th>
                  {/* Usage and cost read as one split pill, so their headers
                      centre over each half and close the gap between them. */}
                  <th className={TH_PAIR_L}>Data Usage last 30 days</th>
                  <th className={TH_PAIR_R}>Cost last 30 days</th>
                  <th className={TH}>Connector Name</th>
                  <th className={TH}>MITRE Mapping</th>
                  <th className={TH_WRAP}>Alert Rules</th>
                  <th className={TH}>Value</th>
                  <th className={TH}>State</th>
                  <th className={TH_WRAP}>Last Received</th>
                  {/* Banded, as on Configurations: the two act-on-it columns. */}
                  <th className={`${TH_BAND} ${PIN_ATTENTION}`}>Attention</th>
                  <th className={`${TH_BAND} ${PIN_ACTION}`}>Action</th>
                </tr>
              </thead>
              <tbody className={TABLE_BODY}>
                {rows.map(s => {
                  const on = s.state === 'on';
                  const isSel = selected.has(s.id);
                  return (
                    <tr
                      key={s.id}
                      onClick={() => setOpenId(s.id)}
                      className={`${TABLE_ROW} cursor-pointer ${isSel ? 'bg-[#f1f8f9]' : ''}`}
                    >
                      <td className={TD} onClick={e => e.stopPropagation()}>
                        <Checkbox checked={isSel} onChange={() => toggleOne(s.id)} label={`Select ${s.table}`} />
                      </td>
                      <td className={`${TD} font-medium`}>{s.table}</td>
                      <td className={TD_PAIR_L}>
                        <div className={`${PILL_HALF} rounded-l-[4px] bg-[#e3eef1] ${on ? '' : 'text-[#87999f]'}`}>
                          {on ? volume(s.tenantGb) : '0 MB'}
                        </div>
                      </td>
                      <td className={TD_PAIR_R}>
                        <div className={`${PILL_HALF} rounded-r-[4px] bg-[#cddfe4] ${on ? '' : 'text-[#6b828c]'}`}>
                          {!on ? 'Unknown' : s.free ? 'Free' : euro(s.tenantGb * PRICE_PER_GB)}
                        </div>
                      </td>
                      <td className={`${TD} whitespace-nowrap`}>{s.connector}</td>
                      <td className={TD}><Mitre list={s.mitre} /></td>
                      <td className={`${TD} tabular-nums ${s.rules === 0 ? 'text-[#87999f]' : ''}`}>{s.rules}</td>
                      <td className={TD}><ValueBadge tier={s.tier} /></td>
                      <td className={`${TD} ${on ? '' : 'text-[#87999f]'}`}>{on ? 'Enabled' : 'Disabled'}</td>
                      <td className={TD}><Received s={s} /></td>
                      <td className={`${TD} ${BAND_CELL} ${PIN_ATTENTION}`}><Attention s={s} /></td>
                      <td className={`${TD} ${BAND_CELL} ${PIN_ACTION}`} onClick={e => e.stopPropagation()}>
                        <div className="flex items-center justify-between gap-2">
                          {healthy(s) ? (
                            <span className="text-[#87999f]">No Action</span>
                          ) : (
                            <button
                              onClick={() => setOpenId(s.id)}
                              className="px-3 py-2 rounded-[4px] bg-[#2A96A8] text-white text-xs font-medium hover:bg-[#1e7d8f] transition-colors whitespace-nowrap"
                            >
                              {verb(s)}
                            </button>
                          )}
                          <button
                            onClick={e => {
                              e.stopPropagation();
                              const r = e.currentTarget.getBoundingClientRect();
                              setMenu(m => m?.id === s.id ? null : { id: s.id, top: r.bottom + 4, right: window.innerWidth - r.right });
                            }}
                            aria-label={`More actions for ${s.table}`}
                            aria-expanded={menu?.id === s.id}
                            className={`w-8 h-8 shrink-0 flex items-center justify-center rounded-[4px] border transition-colors ${
                              menu?.id === s.id
                                ? 'border-[#2A96A8] text-[#092E3F] bg-white'
                                : 'border-transparent text-[#6b828c] hover:border-[var(--stroke)] hover:bg-white hover:text-[#092E3F]'
                            }`}
                          >
                            <MoreHorizontal className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {rows.length === 0 && (
            <div className="px-5 py-10 text-center">
              {show === 'attention' && !quadrant && !needle ? (
                <>
                  <CheckCircle2 className="w-6 h-6 text-[#2f7d52] mx-auto mb-2" />
                  <p className="text-sm font-medium text-[#092E3F]">Every log source is where it should be</p>
                  <p className="text-xs text-[#6b828c] mt-0.5">
                    High-value sources are on and low-value ones are off.{' '}
                    <button onClick={() => setShow('all')} className="text-[#1e7d8f] hover:underline">Show all {sources.length}</button>
                  </p>
                </>
              ) : (
                <p className="text-sm text-[#6b828c]">No log sources match this filter.</p>
              )}
            </div>
          )}
        </div>
      </div>

      {menu && (() => {
        const m = sources.find(x => x.id === menu.id);
        if (!m) return null;
        return (
          <div
            role="menu"
            onClick={e => e.stopPropagation()}
            style={{ top: menu.top, right: menu.right }}
            className="fixed z-50 w-52 py-1 bg-white border border-[var(--stroke)] rounded-[4px] shadow-[0px_4px_16px_0px_rgba(9,46,63,0.12)]"
          >
            <button
              role="menuitem"
              onClick={() => { setOpenId(m.id); setMenu(null); }}
              className="w-full flex items-center gap-2 px-3 py-2 text-sm text-[#092E3F] hover:bg-[#f1f8f9] text-left"
            >
              <Eye className="w-4 h-4 text-[#6b828c]" />View details
            </button>
            <a
              role="menuitem"
              href={sentinelUrl('DataConnectors', tenant)}
              target="_blank"
              rel="noreferrer noopener"
              onClick={() => setMenu(null)}
              className="w-full flex items-center gap-2 px-3 py-2 text-sm text-[#092E3F] hover:bg-[#f1f8f9]"
            >
              <ExternalLink className="w-4 h-4 text-[#6b828c]" />Open in Sentinel
            </a>
          </div>
        );
      })()}

      {open && (
        <Detail
          s={open}
          tenant={tenant}
          checking={checking === open.id}
          onRecheck={() => recheck(open)}
          onClose={() => setOpenId(null)}
        />
      )}
    </div>
  );
}

// ─── Summary ─────────────────────────────────────────────────────────────────

const QUAD_LABEL: Record<Quadrant, string> = {
  'high-on': 'High value · collecting',
  'high-off': 'High value · not collecting',
  'low-on': 'Low value · collecting',
  'low-off': 'Low value · not collecting',
};

function ScoreCard({ sources, score, tone, attention }: {
  sources: TenantSource[]; score: number; tone: 'good' | 'warn' | 'bad'; attention: number;
}) {
  // One cell per source, in score order, so the bar is the score drawn out:
  // wide cells are high-value sources because they carry more of the points.
  const cells = sources.filter(s => s.tier !== 'medium').sort((a, b) => TIER_ORDER[a.tier] - TIER_ORDER[b.tier]);
  const lostHigh = sources.filter(s => s.tier === 'high' && !healthy(s)).length;
  const lostLow = sources.filter(s => s.tier === 'low' && !healthy(s)).length;
  return (
    <div className="bg-white border border-[var(--stroke)] rounded-[8px] p-4 flex flex-col">
      <p className="text-[10px] font-medium uppercase tracking-wide text-[#6b828c]">Log sources score</p>
      <div className="flex items-baseline gap-1.5 mt-1">
        <span className={`text-3xl font-semibold tabular-nums ${TONE[tone]}`}>{score}</span>
        <span className="text-sm text-[#6b828c]">/ {SCORE_MAX}</span>
      </div>
      <p className="text-xs text-[#6b828c] mt-0.5">
        {attention === 0
          ? 'Nothing left to calibrate'
          : `${attention} source${attention === 1 ? '' : 's'} to calibrate`}
      </p>

      <div className="flex gap-[2px] mt-auto pt-4">
        {cells.map(s => (
          <span
            key={s.id}
            title={`${s.table} · ${healthy(s) ? 'fine' : s.tier === 'high' ? 'gap' : 'waste'}`}
            className={`h-2 rounded-[2px] ${s.tier === 'high' ? 'flex-[3]' : 'flex-1'} ${
              healthy(s) ? 'bg-[#399193]' : s.tier === 'high' ? 'bg-[#b73520]' : 'bg-[#c07d1e]'
            }`}
          />
        ))}
      </div>
      <div className="flex items-center gap-3 mt-2 text-[11px] text-[#6b828c]">
        <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-[2px] bg-[#b73520]" />{lostHigh} gap{lostHigh === 1 ? '' : 's'}</span>
        <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-[2px] bg-[#c07d1e]" />{lostLow} wasted</span>
        <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-[2px] bg-[#399193]" />{cells.length - lostHigh - lostLow} fine</span>
      </div>
    </div>
  );
}

function RowLabel({ tier }: { tier: Tier }) {
  return (
    <div className="px-4 py-3.5 bg-[#fafbfb] flex flex-col justify-center">
      <p className="text-xs font-medium text-[#092E3F]">{tier === 'high' ? 'High value' : 'Low value'}</p>
      <p className="text-[10px] text-[#87999f] mt-0.5">{tier === 'high' ? 'should be on' : 'should be off'}</p>
    </div>
  );
}

function Quad({ active, onClick, tone, count, title, line }: {
  active: boolean; onClick: () => void; tone: 'good' | 'warn' | 'bad';
  count: number; title: string; line: string;
}) {
  const Icon = tone === 'good' ? CheckCircle2 : AlertTriangle;
  const tint = tone === 'bad' ? 'bg-[#fbefed]' : tone === 'warn' ? 'bg-[#fbf5ea]' : '';
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      title={active ? 'Show all again' : 'Show only these in the table'}
      className={`text-left px-4 py-3.5 border-l border-[var(--stroke)] transition-colors flex items-center gap-3.5 ${
        active ? 'bg-[#e5f2f4] shadow-[inset_0_0_0_1.5px_#2A96A8]' : `${tint} hover:bg-[#f1f8f9]`
      }`}
    >
      <span className={`text-2xl font-semibold tabular-nums w-8 shrink-0 ${count === 0 ? 'text-[#b7c4c9]' : TONE[tone]}`}>
        {count}
      </span>
      <span className="min-w-0">
        <span className={`flex items-center gap-1.5 text-sm font-medium ${TONE[tone]}`}>
          <Icon className="w-3.5 h-3.5 shrink-0" />{title}
        </span>
        <span className="block text-xs text-[#6b828c] mt-0.5 truncate">{line}</span>
      </span>
    </button>
  );
}

function Seg({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex items-center gap-1.5 px-3 py-[8px] rounded-[8px] text-sm transition-colors ${
        active
          ? 'bg-white text-[#092E3F] shadow-[0px_1px_2px_0px_rgba(9,46,63,0.10)]'
          : 'text-[#092E3F]/55 hover:text-[#092E3F]/80'
      }`}
    >
      {children}
    </button>
  );
}

// ─── Cells ───────────────────────────────────────────────────────────────────

const verb = (s: TenantSource) => s.tier === 'high' ? 'Enable Manually' : 'Disable Manually';

// Same spacing as the Incidents table: the shared padding, one-line headers,
// and rows 63px tall, so the two lists feel like the same product.
const TH = TABLE_TH;
const TH_WRAP = TABLE_TH;
const TH_BAND = `${TABLE_TH_TYPE} text-[#6b828c] bg-[#e5f2f4]`;
const TD = `${TABLE_TD} h-[63px]`;

// The usage | cost pair: two cells, one pill. The inner padding between the
// cells is dropped so the halves meet; the darker half is the money.
// Their headers wrap onto two lines, as in the product, so the columns stay
// as wide as the pill rather than as wide as the label.
const TH_PAIR = 'whitespace-normal leading-tight text-center w-[156px] min-w-[156px]';
const TH_PAIR_L = `${TABLE_TH.replace('px-4', 'pl-6 pr-2').replace('text-left', '').replace('whitespace-nowrap', '')} ${TH_PAIR}`;
const TH_PAIR_R = `${TABLE_TH.replace('px-4', 'pl-2 pr-6').replace('text-left', '').replace('whitespace-nowrap', '')} ${TH_PAIR}`;
const TD_PAIR_L = TD.replace('px-4', 'pl-4 pr-0');
const TD_PAIR_R = TD.replace('px-4', 'pl-0 pr-4');
const PILL_HALF = 'h-8 w-full px-3 flex items-center justify-center tabular-nums whitespace-nowrap';

// Twelve columns are wider than a laptop next to the sidebar, so the table
// scrolls sideways — with Attention and Action pinned to the right edge, since
// they are what the page is for. Pinned cells need an opaque fill, so the band
// is the solid equivalent of #e5f2f4 at 30% on white.
// Written out in full so Tailwind sees the classes; right-[200px] is the
// Action column's width.
const PIN_ACTION = 'sticky right-0 z-[1] w-[200px] min-w-[200px]';
const PIN_ATTENTION = 'sticky right-[200px] z-[1] min-w-[256px] shadow-[-8px_0_8px_-8px_rgba(9,46,63,0.18)]';
const BAND_CELL = 'bg-[#f7fbfc]';

const volume = (gbs: number) =>
  gbs >= 1000 ? `${(gbs / 1000).toFixed(2)} TB` : gbs < 1 ? `${(gbs * 1000).toFixed(2)} MB` : `${gbs.toFixed(2)} GB`;
const euro = (n: number) =>
  n > 0 && n < 0.005 ? '~€0.00' : '€' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Checkbox({ checked, indeterminate, onChange, label }: {
  checked: boolean; indeterminate?: boolean; onChange: () => void; label: string;
}) {
  return (
    <input
      type="checkbox"
      aria-label={label}
      checked={checked}
      ref={el => { if (el) el.indeterminate = !!indeterminate; }}
      onChange={onChange}
      className="w-4 h-4 align-middle rounded-[4px] accent-[#2A96A8] cursor-pointer"
    />
  );
}

function ValueBadge({ tier }: { tier: Tier }) {
  if (tier === 'high') {
    return <span className="inline-flex px-2 py-0.5 rounded-[4px] text-xs font-medium bg-[#e3f0e8] text-[#2f7d52]">High</span>;
  }
  if (tier === 'low') {
    return <span className="inline-flex px-2 py-0.5 rounded-[4px] text-xs font-medium bg-[#eef1f3] text-[#5c707a]">Low</span>;
  }
  return <span className="text-xs font-medium text-[#092E3F]/80 px-2">Medium</span>;
}

function Received({ s }: { s: TenantSource }) {
  if (!s.stale) return <span className="whitespace-nowrap tabular-nums">{s.lastReceived}</span>;
  return (
    <span className="tabular-nums text-[#87999f]">
      <span className="whitespace-nowrap">{s.lastReceived}</span>
      <span className="block text-xs text-[#c07d1e]">Stale</span>
    </span>
  );
}

function Mitre({ list }: { list: string[] }) {
  if (list.length === 0) return <span className="text-[#87999f]">N/A</span>;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap" title={list.join('\n')}>
      <span className="px-2 py-0.5 rounded-[4px] bg-[#f1f4f5] text-xs text-[#092E3F]/80">{list[0].replace(': ', ':')}</span>
      {list.length > 1 && (
        <span className="px-1.5 py-0.5 rounded-[4px] bg-[#f1f4f5] text-xs text-[#6b828c] tabular-nums">+{list.length - 1}</span>
      )}
    </span>
  );
}

function Attention({ s }: { s: TenantSource }) {
  if (healthy(s)) return <span className="text-[#87999f]">No observations</span>;
  const high = s.tier === 'high';
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[4px] text-xs font-medium whitespace-nowrap ${
      high ? 'bg-[#fbefed] text-[#b73520]' : 'bg-[#f7efdf] text-[#c07d1e]'
    }`}>
      <AlertTriangle className="w-3 h-3 shrink-0" />
      {high ? 'High Value Log Source is Disabled' : 'Low Value Log Source is Enabled'}
    </span>
  );
}

// ─── Detail ──────────────────────────────────────────────────────────────────

function steps(s: TenantSource, tenant: string): string[] {
  if (s.tier === 'high') {
    return [
      `Open Data connectors in ${tenant}'s Sentinel and find ${s.connector}.`,
      `Connect it so events land in ${s.table}. Install the solution from Content hub first if the connector is not listed.`,
      'Re-check here once the first events have arrived — usually within 15 minutes.',
    ];
  }
  if (s.remedy === 'Move to data lake') {
    return [
      `Open Tables in ${tenant}'s Log Analytics workspace and find ${s.table}.`,
      'Switch its tier to the Microsoft Sentinel data lake. Data stays queryable for hunting at a fraction of the price.',
      'Re-check here once the change has applied.',
    ];
  }
  return [
    `Open Data connectors in ${tenant}'s Sentinel and find ${s.connector}.`,
    `Disconnect it, or remove ${s.table} from its data collection rule if other tables share the rule.`,
    'Re-check here once ingestion has stopped.',
  ];
}

function Detail({ s, tenant, checking, onRecheck, onClose }: {
  s: TenantSource; tenant: string; checking: boolean; onRecheck: () => void; onClose: () => void;
}) {
  const ok = healthy(s);
  return (
    <SidePanel
      id="log-source-detail"
      open
      onClose={onClose}
      width={520}
      header={
        <>
          <p className="text-sm font-medium text-white truncate">{s.table}</p>
          <p className="text-xs text-white/60">{s.connector}</p>
        </>
      }
      footer={
        <div className="border-t border-[var(--stroke)] px-5 py-3.5 flex items-center gap-2.5 bg-white">
          <a
            href={sentinelUrl('DataConnectors', tenant)}
            target="_blank"
            rel="noreferrer noopener"
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] text-sm font-medium transition-colors ${
              ok
                ? 'border border-[var(--stroke)] text-[#092E3F] hover:border-[#2A96A8]'
                : 'bg-[#2A96A8] text-white hover:bg-[#1e7d8f]'
            }`}
          >
            <ExternalLink className="w-4 h-4" />Open in {tenant}'s Sentinel
          </a>
          {!ok && (
            <button
              onClick={onRecheck}
              disabled={checking}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] border border-[var(--stroke)] text-sm text-[#092E3F] hover:border-[#2A96A8] disabled:opacity-60 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
              {checking ? 'Checking…' : 'Re-check'}
            </button>
          )}
          <div className="flex-1" />
          <button onClick={onClose} className="px-3 py-2 text-sm text-[#6b828c] hover:text-[#092E3F] transition-colors">
            Close
          </button>
        </div>
      }
    >
      <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-6">
        <div className="flex items-center gap-2.5 flex-wrap text-sm text-[#092E3F]">
          <ValueBadge tier={s.tier} />
          <span className={s.state === 'on' ? '' : 'text-[#87999f]'}>{s.state === 'on' ? 'Enabled' : 'Disabled'}</span>
          <span className="text-[#d3dbde]">·</span>
          <span className={s.stale ? 'text-[#87999f]' : ''}>
            Last received {s.lastReceived}
            {s.stale && <span className="text-[#c07d1e]"> · Stale</span>}
          </span>
        </div>

        {/* The verdict first: is this a problem, and what does it cost. */}
        {ok ? (
          <div className="flex gap-2.5 px-3.5 py-3 rounded-[8px] bg-[#e3f0e8]/60 border border-[#cfe5d7]">
            <ShieldCheck className="w-4 h-4 text-[#2f7d52] shrink-0 mt-0.5" />
            <p className="text-sm text-[#245f3f]">
              {s.tier === 'high'
                ? `Enabled, as it should be. ${s.rules} analytics rule${s.rules === 1 ? '' : 's'} on ${tenant} read this table.`
                : s.tier === 'medium'
                  ? 'Medium value: useful context whether it is enabled or not. Nothing to change.'
                  : `Disabled, as it should be — keeping ~${money(s.monthly)}/mo off the bill.`}
            </p>
          </div>
        ) : (
          <div className={`flex gap-2.5 px-3.5 py-3 rounded-[8px] border-l-2 ${
            s.tier === 'high' ? 'bg-[#fbefed] border-[#b73520]' : 'bg-[#f7efdf] border-[#c07d1e]'
          }`}>
            <AlertTriangle className={`w-4 h-4 shrink-0 mt-0.5 ${s.tier === 'high' ? 'text-[#b73520]' : 'text-[#c07d1e]'}`} />
            <p className={`text-sm leading-relaxed ${s.tier === 'high' ? 'text-[#8f2a19]' : 'text-[#8a5f16]'}`}>
              {s.tier === 'high'
                ? `Disabled. ${s.rules} analytics rules and ${s.techniques} MITRE techniques depend on ${s.table}, so none of them can fire on ${tenant}.`
                : s.rules === 0
                  ? `${tenant} pays ${money(s.monthly)}/mo for ${s.table}, and no analytics rule reads it.`
                  : `${tenant} pays ${money(s.monthly)}/mo for ${s.table} at analytics-tier prices, for ${s.rules} rule${s.rules === 1 ? '' : 's'}.`}
            </p>
          </div>
        )}

        <div>
          <p className="text-[10px] font-medium uppercase tracking-wide text-[#6b828c] mb-1.5">
            Why it is {s.tier} value
          </p>
          <p className="text-sm text-[#092E3F] leading-relaxed">{s.why}</p>
        </div>

        <div>
          <p className="text-[10px] font-medium uppercase tracking-wide text-[#6b828c] mb-2">On {tenant}</p>
          <div className="grid grid-cols-3 border border-[var(--stroke)] rounded-[8px] divide-x divide-[var(--stroke)]">
            <Metric
              label={s.state === 'on' ? '30-day volume' : 'Expected volume'}
              value={gb(s.tenantGb)}
            />
            <Metric
              label={s.state === 'on' ? 'Monthly cost' : s.tier === 'high' ? 'Cost to collect' : 'Not spent'}
              value={s.free ? 'Free' : `${money(s.monthly)}`}
              sub={s.free ? 'not billed' : `at €${PRICE_PER_GB}/GB`}
            />
            <Metric
              label="Rules reading it"
              value={String(s.rules)}
              sub={`${s.techniques} technique${s.techniques === 1 ? '' : 's'}`}
            />
          </div>
        </div>

        {s.tactics.length > 0 && (
          <div>
            <p className="text-[10px] font-medium uppercase tracking-wide text-[#6b828c] mb-2">MITRE ATT&CK tactics covered</p>
            <div className="flex flex-wrap gap-1.5">
              {s.tactics.map(t => (
                <span key={t} className="px-2 py-1 rounded-[8px] bg-[#f1f4f5] text-xs text-[#092E3F]/80">{t}</span>
              ))}
            </div>
          </div>
        )}

        {!ok && (
          <div>
            <p className="text-[10px] font-medium uppercase tracking-wide text-[#6b828c] mb-2">
              How to {verb(s).toLowerCase()}
            </p>
            <ol className="space-y-2.5">
              {steps(s, tenant).map((t, i) => (
                <li key={i} className="flex gap-3">
                  <span className="w-5 h-5 shrink-0 rounded-[4px] bg-[#092E3F] text-white text-[11px] font-medium flex items-center justify-center tabular-nums">
                    {i + 1}
                  </span>
                  <span className="text-sm text-[#092E3F] leading-relaxed">{t}</span>
                </li>
              ))}
            </ol>
            <p className="flex items-start gap-1.5 text-[11px] text-[#87999f] mt-3">
              <BookOpen className="w-3.5 h-3.5 shrink-0 mt-px" />
              Seculyze does not change connectors in your workspace. This is done in Sentinel; the score updates on the next check.
            </p>
          </div>
        )}
      </div>
    </SidePanel>
  );
}

function Metric({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="px-3.5 py-3">
      <p className="text-[10px] text-[#87999f]">{label}</p>
      <p className="text-base font-semibold text-[#092E3F] tabular-nums mt-0.5">{value}</p>
      {sub && <p className="text-[11px] text-[#87999f]">{sub}</p>}
    </div>
  );
}

