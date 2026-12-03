import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner@2.0.3';
import { Info, Lock, Search, ChevronDown, ChevronRight, SlidersHorizontal } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';
import Switch from './Switch';
import SidePanel from './SidePanel';
import { useWorkspace } from './WorkspaceContext';
import { TENANTS } from './tenants';
import { formatDateTime } from './dates';
import { ChangeHistory, LastModified, type ChangeEntry } from './ChangeHistory';

// ─── LLM Alert Analysis ──────────────────────────────────────────────────────
//
// Whether the AI SOC analyses alerts with an LLM. Only the AI SOC — reporting
// and other LLM-powered features are not covered by this switch. On by
// default; the DPA already covers Azure OpenAI, so there is nothing to accept,
// only a switch for those who want it off.
//
// Two designs, built side by side for stakeholder review and switched from the
// Settings header (prototype only):
//
//   V1  per tenant  — the MSSP sets it tenant by tenant, from a side panel
//                     like Noise Reduction's; a single tenant gets one switch.
//   V2  global      — one MSSP-wide switch for every tenant; a tenant the MSSP
//                     manages sees what its provider set and cannot override.
//
// Each version keeps its own state, so demonstrating one never disturbs the
// other. Every change is recorded and shown through the shared ChangeHistory.

const PROVIDER = { name: 'Azure OpenAI', region: 'Denmark Central' };

// The signed-in user in the sidebar.
const CURRENT_USER_EMAIL = 'john.doe@seculyze.com';

export type Version = 'v1' | 'v2';
export type CustomerType = 'standalone' | 'managed';

export interface LlmChange {
  on: boolean;
  by: string; // email
  at: string; // ISO
  /** Set when the change was part of a bulk action: how many tenants it changed. */
  bulk?: number;
}

/** Per tenant, newest first. No entries = enabled, the default. */
export type TenantLog = Record<string, LlmChange[]>;

export interface GlobalState {
  /** The MSSP-wide switch, newest first. */
  global: LlmChange[];
  /** A standalone customer's own switch. */
  standalone: TenantLog;
}

const ev = (on: boolean, by: string, at: string, bulk?: number): LlmChange => ({ on, by, at, bulk });

export const INITIAL_V1: TenantLog = {
  Puma: [
    ev(false, 'kristian@seculyze.com', '2026-11-18T15:03:00'),
    ev(true, 'kristian@seculyze.com', '2026-11-18T14:58:00'),
    ev(false, 'kristian@seculyze.com', '2026-11-18T12:52:00'),
  ],
  Converse: [ev(false, 'lena.hoff@seculyze.com', '2026-11-12T09:40:00')],
  Fila:     [ev(false, 'sam.ortiz@seculyze.com', '2026-10-29T13:15:00')],
};

export const INITIAL_V2: GlobalState = {
  global: [
    ev(true, 'kristian@seculyze.com', '2026-11-14T10:05:00'),
    ev(false, 'lena.hoff@seculyze.com', '2026-11-12T09:40:00'),
  ],
  standalone: {},
};

const isOn = (log: LlmChange[] | undefined) => log?.[0]?.on ?? true;

const toEntries = (log: LlmChange[] | undefined): ChangeEntry[] =>
  (log ?? []).map(c => ({
    change: c.on ? 'Enabled' : 'Disabled',
    by: c.by,
    at: c.at,
    note: c.bulk ? `bulk action · ${c.bulk} tenant${c.bulk === 1 ? '' : 's'}` : undefined,
  }));

const now = () => new Date().toISOString();
const STATE_LABEL = (on: boolean) => (on ? 'Enabled' : 'Disabled');

// ─── Section ─────────────────────────────────────────────────────────────────

export default function LlmAlertAnalysisSection({ version, customerType, v1, setV1, v2, setV2 }: {
  version: Version;
  customerType: CustomerType;
  v1: TenantLog;
  setV1: React.Dispatch<React.SetStateAction<TenantLog>>;
  v2: GlobalState;
  setV2: React.Dispatch<React.SetStateAction<GlobalState>>;
}) {
  const ws = useWorkspace();

  if (version === 'v1') {
    return ws.single
      ? <V1Single tenant={ws.tenant!} log={v1} setLog={setV1} />
      : <V1Fleet log={v1} setLog={setV1} />;
  }
  if (!ws.single) return <V2Fleet state={v2} setState={setV2} />;
  return customerType === 'managed'
    ? <V2Managed state={v2} />
    : <V2Standalone tenant={ws.tenant!} state={v2} setState={setV2} />;
}

// ─── Shared pieces ───────────────────────────────────────────────────────────

function Title({ children }: { children?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-1.5 min-w-0">
      <h2 className="text-sm font-semibold text-[#092E3F]">LLM Alert Analysis</h2>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            aria-label="What LLM Alert Analysis does"
            className="w-5 h-5 flex items-center justify-center rounded-[4px] text-[#87999f] hover:text-[#092E3F] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2A96A8]/40"
          >
            <Info className="w-4 h-4" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom" align="start" sideOffset={6} className="max-w-[380px] px-3.5 py-3 text-left text-xs leading-5">
          <p>
            Lets Seculyze&rsquo;s AI SOC analyse alerts with a Large Language Model — triage, verdicts and response
            recommendations, and the agent steps in Automated Response flows.
          </p>
          <p className="mt-1.5">
            Alert, incident and entity data is sent to {PROVIDER.name} ({PROVIDER.region}) for the analysis. Other
            LLM-powered features, such as reporting, are not affected by this setting.
          </p>
        </TooltipContent>
      </Tooltip>
      {children}
    </div>
  );
}

/** One switch with its history — the single-setting layout both versions share. */
function SingleSwitch({ on, onFlip, entries, note }: {
  on: boolean;
  onFlip: () => void;
  entries: ChangeEntry[];
  note?: React.ReactNode;
}) {
  return (
    <div>
      <div className="flex items-center justify-between gap-4">
        <Title />
        <Switch on={on} onChange={onFlip} title="LLM Alert Analysis" label={STATE_LABEL(on)} />
      </div>
      {note && <p className="text-xs text-[#6b828c] mt-1">{note}</p>}
      {entries.length > 0 && (
        <div className="mt-3 pt-3 border-t border-gray-100 space-y-1.5">
          <LastModified entries={entries} />
          <ChangeHistory entries={entries} />
        </div>
      )}
    </div>
  );
}

const undoToast = (message: string, undo: () => void) =>
  toast.success(message, { action: { label: 'Undo', onClick: undo }, duration: 6000 });

// ─── V1 · per tenant ─────────────────────────────────────────────────────────

/** Sets every listed tenant to `on`, one history entry each, and says how many changed. */
function applyTo(setLog: React.Dispatch<React.SetStateAction<TenantLog>>, log: TenantLog, tenants: string[], on: boolean) {
  const changing = tenants.filter(t => isOn(log[t]) !== on);
  if (changing.length === 0) return changing;
  const bulk = tenants.length > 1 ? changing.length : undefined;
  const at = now();
  setLog(prev => {
    const next = { ...prev };
    for (const t of changing) next[t] = [ev(on, CURRENT_USER_EMAIL, at, bulk), ...(prev[t] ?? [])];
    return next;
  });
  return changing;
}

function V1Single({ tenant, log, setLog }: {
  tenant: string;
  log: TenantLog;
  setLog: React.Dispatch<React.SetStateAction<TenantLog>>;
}) {
  const on = isOn(log[tenant]);
  const flip = () => {
    applyTo(setLog, log, [tenant], !on);
    undoToast(`LLM Alert Analysis ${on ? 'disabled' : 'enabled'}`, () =>
      setLog(prev => ({ ...prev, [tenant]: [ev(on, CURRENT_USER_EMAIL, now()), ...(prev[tenant] ?? [])] })));
  };
  return <SingleSwitch on={on} onFlip={flip} entries={toEntries(log[tenant])} />;
}

type Filter = 'all' | 'on' | 'off';

/** "Puma, Converse and Fila" — the first few names, then a count. */
function nameList(names: string[], max = 3) {
  if (names.length <= max) {
    return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  }
  return `${names.slice(0, max).join(', ')} and ${names.length - max} more`;
}

// The MSSP view follows Noise Reduction: the page says where things stand in
// one line, and Configure opens a side panel with every tenant — filter,
// search, select, flip, then save once. The page stays small however many
// tenants there are.
function V1Fleet({ log, setLog }: { log: TenantLog; setLog: React.Dispatch<React.SetStateAction<TenantLog>> }) {
  const [panel, setPanel] = useState<Filter | null>(null);
  const onCount = TENANTS.filter(t => isOn(log[t])).length;
  const off = TENANTS.filter(t => !isOn(log[t]));
  const latest = TENANTS
    .flatMap(t => (log[t]?.[0] ? [{ tenant: t, ...log[t][0] }] : []))
    .sort((a, b) => b.at.localeCompare(a.at))[0];

  return (
    <div>
      <div className="flex items-center justify-between gap-4">
        <Title />
        <button
          onClick={() => setPanel('all')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[var(--stroke)] rounded-[4px] text-xs font-medium text-[#092E3F] hover:border-[#2A96A8] hover:bg-[#f8fdfe] transition-colors"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" /> Configure
        </button>
      </div>
      <p className="text-sm text-[#092E3F]/70 mt-2">
        Enabled for <span className="font-medium text-[#092E3F]">{onCount} of {TENANTS.length}</span> tenants.
        {off.length > 0 && off.length < TENANTS.length && (
          <>
            {' '}Disabled for{' '}
            <button onClick={() => setPanel('off')} className="font-medium text-[#2A96A8] hover:text-[#1e7d8f]">
              {nameList(off)}
            </button>
            .
          </>
        )}
      </p>
      {latest && (
        <p className="text-xs text-[#6b828c] mt-1">
          Last modified by <span className="text-[#092E3F]">{latest.by}</span> on {formatDateTime(latest.at)}
          {' '}· {latest.tenant}
        </p>
      )}
      <V1Panel initialFilter={panel} onClose={() => setPanel(null)} log={log} setLog={setLog} />
    </div>
  );
}

function V1Panel({ initialFilter, onClose, log, setLog }: {
  /** Open with this filter; null = closed. */
  initialFilter: Filter | null;
  onClose: () => void;
  log: TenantLog;
  setLog: React.Dispatch<React.SetStateAction<TenantLog>>;
}) {
  const open = initialFilter !== null;
  // Edits are staged, as in Noise Reduction, and saved together: one save is
  // one decision, and the history marks it as a bulk action when it changed
  // more than one tenant.
  const [draft, setDraft] = useState<Record<string, boolean>>({});
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDraft({}); setFilter(initialFilter!); setQ(''); setSelected(new Set()); setExpanded(null);
  }, [open, initialFilter]);

  const saved = (t: string) => isOn(log[t]);
  const stateOf = (t: string) => draft[t] ?? saved(t);
  const setMany = (tenants: string[], on: boolean) => setDraft(prev => {
    const next = { ...prev };
    for (const t of tenants) { if (saved(t) === on) delete next[t]; else next[t] = on; }
    return next;
  });

  const pending = Object.keys(draft);
  const onCount = TENANTS.filter(stateOf).length;
  const allOn = onCount === TENANTS.length;
  const allOff = onCount === 0;

  // Filtered on the saved state, so a row does not vanish the moment it is
  // flipped under "Disabled".
  const savedOn = TENANTS.filter(saved).length;
  const needle = q.trim().toLowerCase();
  const rows = TENANTS.filter(t =>
    (!needle || t.toLowerCase().includes(needle)) &&
    (filter === 'all' || (filter === 'on') === saved(t)));

  const allSelected = rows.length > 0 && rows.every(t => selected.has(t));
  const someSelected = rows.some(t => selected.has(t));
  const headBox = useRef<HTMLInputElement>(null);
  useEffect(() => { if (headBox.current) headBox.current.indeterminate = someSelected && !allSelected; });

  const toggleAll = () => setSelected(prev => {
    const next = new Set(prev);
    if (allSelected) rows.forEach(t => next.delete(t)); else rows.forEach(t => next.add(t));
    return next;
  });
  const toggleOne = (t: string) => setSelected(prev => {
    const next = new Set(prev);
    if (next.has(t)) next.delete(t); else next.add(t);
    return next;
  });
  const selectedList = TENANTS.filter(t => selected.has(t));

  const save = () => {
    const changes = pending.map(t => ({ t, on: draft[t] }));
    if (changes.length === 0) return;
    const at = now();
    const bulk = changes.length > 1 ? changes.length : undefined;
    const write = (flip: boolean) => setLog(prev => {
      const next = { ...prev };
      for (const { t, on } of changes) next[t] = [ev(flip ? !on : on, CURRENT_USER_EMAIL, flip ? now() : at, bulk), ...(prev[t] ?? [])];
      return next;
    });
    write(false);
    onClose();
    const who = changes.length === 1 ? changes[0].t : `${changes.length} tenants`;
    const verb = changes.every(c => c.on) ? 'enabled' : changes.every(c => !c.on) ? 'disabled' : 'updated';
    undoToast(`LLM Alert Analysis ${verb} for ${who}`, () => write(true));
  };

  return (
    <SidePanel
      id="llm-alert-analysis-tenants"
      open={open}
      onClose={onClose}
      width={520}
      header={
        <>
          <p className="text-white text-base font-semibold">LLM Alert Analysis</p>
          <p className="text-white/60 text-xs mt-0.5">Which tenants the AI SOC analyses alerts for</p>
        </>
      }
      footer={
        <div className="px-5 py-3 border-t border-[var(--stroke)] flex items-center gap-3 bg-white">
          <span className="flex-1 text-xs text-[#6b828c]">
            {pending.length > 0 ? `${pending.length} unsaved change${pending.length === 1 ? '' : 's'}` : 'No changes'}
          </span>
          <button onClick={onClose} className="px-4 py-2 text-sm text-[#092E3F] hover:bg-[#f6f6f6] rounded-[4px] transition-colors">
            Cancel
          </button>
          <button
            onClick={save}
            disabled={pending.length === 0}
            className="px-4 py-2 text-sm font-medium bg-[#092E3F] text-white rounded-[4px] hover:bg-[#0a3d52] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            Save
          </button>
        </div>
      }
    >
      {/* Where it stands, and the switch for everyone at once. */}
      <div className="shrink-0 px-5 py-3 bg-[#f3f9fa] border-b border-[var(--stroke)] flex items-center gap-4">
        <div className="flex-1 min-w-0">
          <p className="text-sm text-[#092E3F]">
            <span className="font-semibold">{onCount}</span> of <span className="font-semibold">{TENANTS.length}</span> tenants enabled
          </p>
          <p className="text-xs text-[#6b828c] mt-0.5">
            {allOn ? 'On for every tenant.' : allOff ? 'Off for every tenant.' : 'Mixed — set per tenant below.'}
          </p>
        </div>
        <Switch on={allOn} onChange={() => setMany(TENANTS, !allOn)} title="Apply to all tenants" label="Apply to all" />
      </div>

      {/* Filter and search. */}
      <div className="shrink-0 px-5 py-3 border-b border-[var(--stroke)] flex items-center gap-2">
        <div className="inline-flex p-0.5 bg-[#f1f4f5] rounded-[4px] shrink-0">
          <Seg active={filter === 'all'} onClick={() => setFilter('all')}>All {TENANTS.length}</Seg>
          <Seg active={filter === 'on'} onClick={() => setFilter('on')}><Dot on /> Enabled {savedOn}</Seg>
          <Seg active={filter === 'off'} onClick={() => setFilter('off')}><Dot on={false} /> Disabled {TENANTS.length - savedOn}</Seg>
        </div>
        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 text-[#092E3F]/40 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="Search tenants…"
            className="w-full pl-8 pr-3 py-1.5 bg-white border border-[var(--stroke)] rounded-[4px] text-sm text-[#092E3F] placeholder:text-[#092E3F]/40 focus:outline-none focus:border-[#2A96A8]"
          />
        </div>
      </div>

      {/* Select all, or what to do with the selection. */}
      <div className="shrink-0 px-5 py-2 border-b border-gray-100 flex items-center gap-3 min-h-[40px]">
        <input
          ref={headBox}
          type="checkbox"
          checked={allSelected}
          onChange={toggleAll}
          aria-label={`Select all ${rows.length} tenants`}
          className="w-4 h-4 accent-[#2A96A8] cursor-pointer"
        />
        {selectedList.length > 0 ? (
          <>
            <span className="flex-1 text-xs text-[#092E3F]/70">
              <span className="font-medium text-[#092E3F]">{selectedList.length}</span> selected
            </span>
            <ActionBtn onClick={() => setMany(selectedList, true)}>Enable</ActionBtn>
            <ActionBtn onClick={() => setMany(selectedList, false)}>Disable</ActionBtn>
            <button onClick={() => setSelected(new Set())} className="px-1 text-xs font-medium text-[#6b828c] hover:text-[#092E3F]">
              Clear
            </button>
          </>
        ) : (
          <span className="flex-1 text-xs text-[#6b828c]">Select all {rows.length}</span>
        )}
      </div>

      {/* Every tenant: its switch, who last changed it, and its history. */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {rows.length === 0 && <p className="px-5 py-6 text-sm text-[#6b828c]">No tenants match.</p>}
        {rows.map(t => {
          const entries = toEntries(log[t]);
          const last = log[t]?.[0];
          const on = stateOf(t);
          const changed = t in draft;
          const histOpen = expanded === t;
          return (
            <div key={t} className={`border-b border-gray-100 ${selected.has(t) ? 'bg-[#f3f9fa]' : ''}`}>
              <div className="px-5 py-2.5 flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={selected.has(t)}
                  onChange={() => toggleOne(t)}
                  aria-label={`Select ${t}`}
                  className="w-4 h-4 accent-[#2A96A8] cursor-pointer shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-[#092E3F] truncate">{t}</span>
                    {changed && (
                      <span className="text-[10px] font-medium text-[#c07d1e] bg-[#f7efdf] px-1.5 py-px rounded-[4px]">Unsaved</span>
                    )}
                  </div>
                  {last && (
                    <div className="flex items-center gap-2 mt-0.5 text-[11px] text-[#87999f] min-w-0">
                      <span className="truncate">{last.by} · {formatDateTime(last.at)}</span>
                      <button
                        onClick={() => setExpanded(p => (p === t ? null : t))}
                        aria-expanded={histOpen}
                        className="inline-flex items-center gap-0.5 shrink-0 font-medium text-[#2A96A8] hover:text-[#1e7d8f]"
                      >
                        {histOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                        {entries.length} change{entries.length === 1 ? '' : 's'}
                      </button>
                    </div>
                  )}
                </div>
                <Switch on={on} onChange={() => setMany([t], !on)} title={`LLM Alert Analysis for ${t}`} label={STATE_LABEL(on)} />
              </div>
              {histOpen && (
                <div className="px-5 pl-[48px] pb-3 -mt-0.5">
                  <ChangeHistory entries={entries} collapsible={false} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </SidePanel>
  );
}

// ─── V2 · global ─────────────────────────────────────────────────────────────

function V2Fleet({ state, setState }: { state: GlobalState; setState: React.Dispatch<React.SetStateAction<GlobalState>> }) {
  const on = isOn(state.global);
  const set = (next: boolean) =>
    setState(prev => ({ ...prev, global: [ev(next, CURRENT_USER_EMAIL, now()), ...prev.global] }));
  const flip = () => {
    set(!on);
    undoToast(`LLM Alert Analysis ${on ? 'disabled' : 'enabled'} for all ${TENANTS.length} tenants`, () => set(on));
  };
  return (
    <SingleSwitch
      on={on}
      onFlip={flip}
      entries={toEntries(state.global)}
      note={<>Applies to all {TENANTS.length} tenants you manage. Tenants can&rsquo;t change it individually.</>}
    />
  );
}

function V2Standalone({ tenant, state, setState }: {
  tenant: string;
  state: GlobalState;
  setState: React.Dispatch<React.SetStateAction<GlobalState>>;
}) {
  const log = state.standalone[tenant];
  const on = isOn(log);
  const set = (next: boolean) =>
    setState(prev => ({ ...prev, standalone: { ...prev.standalone, [tenant]: [ev(next, CURRENT_USER_EMAIL, now()), ...(prev.standalone[tenant] ?? [])] } }));
  const flip = () => {
    set(!on);
    undoToast(`LLM Alert Analysis ${on ? 'disabled' : 'enabled'}`, () => set(on));
  };
  return <SingleSwitch on={on} onFlip={flip} entries={toEntries(log)} />;
}

/** A customer whose MSSP sets this: what it is, read-only, and who decides. */
function V2Managed({ state }: { state: GlobalState }) {
  const on = isOn(state.global);
  const last = state.global[0];
  return (
    <div>
      <div className="flex items-center justify-between gap-4">
        <Title />
        <span className="inline-flex items-center gap-2 text-sm text-[#092E3F]">
          <Lock className="w-3.5 h-3.5 text-[#87999f]" />
          <Dot on={on} />
          {STATE_LABEL(on)}
        </span>
      </div>
      <p className="text-xs text-[#6b828c] mt-1">
        Managed by your security provider. Contact them to change it.
        {last && <> Last changed on {formatDateTime(last.at)}.</>}
      </p>
    </div>
  );
}

// ─── Prototype switcher ──────────────────────────────────────────────────────

/** Prototype review only: flips between the two designs (and, for a single
 *  tenant on V2, between a standalone customer and one an MSSP manages). */
export function DesignVersionSwitcher({ version, setVersion, customerType, setCustomerType }: {
  version: Version;
  setVersion: (v: Version) => void;
  customerType: CustomerType;
  setCustomerType: (c: CustomerType) => void;
}) {
  const ws = useWorkspace();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-[11px] text-[#092E3F]/45">Prototype</span>
      <div className="inline-flex p-0.5 bg-[#e8edef] rounded-[4px]" role="group" aria-label="Design version">
        <Seg active={version === 'v1'} onClick={() => setVersion('v1')}>V1 · Per tenant</Seg>
        <Seg active={version === 'v2'} onClick={() => setVersion('v2')}>V2 · Global</Seg>
      </div>
      {ws.single && version === 'v2' && (
        <div className="inline-flex p-0.5 bg-[#e8edef] rounded-[4px]" role="group" aria-label="Customer type">
          <Seg active={customerType === 'standalone'} onClick={() => setCustomerType('standalone')}>Standalone</Seg>
          <Seg active={customerType === 'managed'} onClick={() => setCustomerType('managed')}>MSSP-managed</Seg>
        </div>
      )}
    </div>
  );
}

// ─── Small parts ─────────────────────────────────────────────────────────────

function Dot({ on }: { on: boolean }) {
  return <span className={`inline-block w-1.5 h-1.5 rounded-full ${on ? 'bg-[#2A96A8]' : 'bg-[#b7c4c9]'}`} />;
}

function Seg({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-[4px] text-xs font-medium transition-colors ${
        active
          ? 'bg-white text-[#092E3F] shadow-[0px_1px_2px_0px_rgba(9,46,63,0.10)]'
          : 'text-[#092E3F]/55 hover:text-[#092E3F]/80'
      }`}
    >
      {children}
    </button>
  );
}

function ActionBtn({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="px-3 py-1.5 bg-white border border-[var(--stroke)] rounded-[4px] text-xs font-medium text-[#092E3F] hover:bg-[#f6f6f6] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
    >
      {children}
    </button>
  );
}
