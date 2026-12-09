import { ListTitle, MenuButton, SearchBox, Segmented } from './Toolbar';
import { useState, useMemo } from 'react';
import { toast } from 'sonner@2.0.3';
import {
  Workflow, Plus, Copy, MoreHorizontal, Trash2,
  ShieldCheck, ChevronRight, AlertTriangle, ScrollText,
  Filter,
} from 'lucide-react';
import {
  TRIGGER_BY_ID, CONDITION_BY_ID, ACTION_BY_ID,
  actionChangesCustomerSystems,
  GROUP_LABEL, emptyFlow, cloneFlow as makeCopy, makeKey,
  type Flow, type Group, type TriggerId,
} from './flowRegister';
import {
  RECOMMENDATIONS, recommendationToFlow, type Recommendation,
} from './flowRecommendations';
import FlowBuilderAB from './FlowBuilderAB';
import Switch from './Switch';
import AuditLogDrawer from './AuditLogDrawer';
import { useWorkspace } from './WorkspaceContext';
import { scopedTenants } from './playbookInstalls';
import { useFlows } from './FlowsContext';
import DeleteFlowDialog from './DeleteFlowDialog';
import FlowReview from './FlowReview';
import ConfirmStopDialog from './ConfirmStopDialog';
import FlowColumnsBuilder from './FlowColumnsBuilder';
import { TABLE_SHELL, TABLE_HEAD, TABLE_TH, TABLE_BODY, TABLE_ROW, TABLE_TD } from './tableStyles';

type Show = 'all' | 'recommended' | 'live' | 'paused';

// ─── Attention and Action ────────────────────────────────────────────────────
//
// The same idea as the Incidents table: Attention says why a row wants a look,
// Action is the one thing to do about it. A recommendation not yet switched on
// is the main reason; a live flow changing systems with nobody approving is the
// most urgent; a flow missing its trigger or actions can't run at all.

type Att = 'unapproved' | 'recommended' | 'incomplete' | 'none';
type Status = 'live' | 'paused' | 'new';

interface Row {
  key: string;
  flow: Flow;
  /** The recommendation this row is, or was adopted from. */
  rec?: Recommendation;
  /** False for a recommendation that isn't one of your flows yet. */
  exists: boolean;
  att: Att;
  why?: string;
  status: Status;
}

const ATT_RANK: Record<Att, number> = { unapproved: 0, recommended: 1, incomplete: 2, none: 3 };
const ATT_LABEL: Record<Att, string> = {
  unapproved: 'No approval',
  recommended: 'Recommended',
  incomplete: 'Incomplete',
  none: 'No attention',
};
const ATT_BADGE: Record<Att, string> = {
  unapproved: 'bg-[#b73520] text-white',
  recommended: 'bg-[#2a96a8] text-white',
  incomplete: 'bg-[#f7efdf] text-[#c07d1e]',
  none: 'bg-gray-100 text-gray-500',
};
const ACT_LABEL: Record<Exclude<Att, 'none'>, string> = {
  unapproved: 'Add approval',
  recommended: 'Enable',
  incomplete: 'Finish setup',
};
const STATUS_LABEL: Record<Status, string> = { live: 'Live', paused: 'Paused', new: 'Not added' };

function withAttention(r: Omit<Row, 'att' | 'why' | 'status'>, here: string | null): Row {
  const { flow, rec, exists } = r;
  const status: Status = !exists ? 'new' : flow.isActive ? 'live' : 'paused';
  if (exists && flow.isActive && unapproved(flow)) {
    return { ...r, status, att: 'unapproved', why: `Changes ${here ? 'your' : 'customer'} systems with no human in the loop.` };
  }
  if (rec && !flow.isActive) return { ...r, status, att: 'recommended', why: rec.reason };
  if (exists && (!flow.trigger || flow.actions.length === 0)) {
    return { ...r, status, att: 'incomplete', why: !flow.trigger ? 'No trigger yet, so it can’t run.' : 'No actions yet, so it does nothing.' };
  }
  return { ...r, status, att: 'none' };
}

const GROUPS: Group[] = ['alert', 'schedule', 'platform'];

const groupOf = (f: Flow): Group | null => (f.trigger ? TRIGGER_BY_ID[f.trigger].group : null);

/** Changes a customer system, with nobody in the loop. */
const unapproved = (f: Flow) =>
  f.actions.some(a => actionChangesCustomerSystems(a)) &&
  !f.conditions.some(c => c.id === 'approval' && c.value);

const customersOf = (f: Flow) => f.conditions.find(c => c.id === 'customers')?.value;

// ─── one tenant's workspace ──────────────────────────────────────────────────
//
// In a tenant's workspace the page is that tenant's automations: the flows
// whose Customers include it, shared ones marked as shared. Anything started
// here — a new flow, a recommendation switched on — is scoped to this tenant
// only. Switching a recommendation on from inside Puma used to scope it to
// every customer, which nobody looking at Puma would expect.
//
// Drafts with no Customers yet stay visible everywhere: they run nowhere, and
// hiding them would lose them.

const runsFor = (f: Flow, tenant: string) => {
  const ts = scopedTenants(f);
  return ts.length === 0 || ts.includes(tenant);
};

// In one tenant's view there are no other customers: a company using
// Seculyze for itself only. The Customers condition is still set underneath,
// so the flow runs here and nowhere else, but nothing on screen mentions it.
// Recommendations that talk about "tenants" are reworded for one company.
const SINGLE_NAME: Record<string, string> = { 'rec-05': 'Monthly security report' };
/** The same rename for a flow already made from one, wherever its name shows. */
const SINGLE_FLOW_NAME: Record<string, string> = { 'Monthly customer report': 'Monthly security report' };
const ORIGINAL_NAME = Object.fromEntries(RECOMMENDATIONS.map(r => [r.id, r.name]));
const SINGLE_REASON: Record<string, string> = {
  'rec-03': 'Ransomware rules fired 6 times in 90 days. None of them are automated today.',
  'rec-05': 'The monthly report is put together by hand today, on a different day each month.',
  'rec-11': 'Ingestion went past the commitment tier twice last quarter, and nobody found out until the invoice.',
};

/** A flow's Customers set to one tenant, adding the condition if it has none. */
function scopeTo(f: Flow, tenant: string): Flow {
  const has = f.conditions.some(c => c.id === 'customers');
  return {
    ...f,
    conditions: has
      ? f.conditions.map(c => (c.id === 'customers' ? { ...c, value: tenant } : c))
      : [{ key: makeKey(), id: 'customers', operator: 'is one of', value: tenant }, ...f.conditions],
  };
}


interface Props {
  /** Supplied by App, so the drawer can hand off to the full audit page. */
  onNavigate?: (page: string) => void;
  /**
   * `'C'` drops the A–E switch and uses the columns builder on its own — the
   * version users picked. It also moves the audit log inside an opened
   * automation, where the question "what has this one done" is actually asked,
   * instead of offering the whole log from the list.
   */
  lockBuilder?: 'C';
  title?: string;
  subtitle?: string;
  /**
   * Arrive straight in the builder on a new flow with this trigger already
   * picked. Configurations uses it to hand off a recommendation without making
   * someone hunt for the trigger it just named.
   */
  startTrigger?: TriggerId;
}

export default function ResponseFlows({ onNavigate, lockBuilder, title, subtitle, startTrigger }: Props = {}) {
  // Shared, so a flow created here survives navigating away and other pages
  // can see whether an automation already exists.
  const { flows: allFlows, setFlows } = useFlows();
  const { single, tenant } = useWorkspace();
  const here = single && tenant ? tenant : null;
  // Everything below reads `flows`: every flow across the book, or this
  // tenant's. Writes still go through setFlows on the whole list.
  const flows = useMemo(() => (here ? allFlows.filter(f => runsFor(f, here)) : allFlows), [allFlows, here]);
  /** A new flow, scoped to the tenant in view when there is one. */
  const fresh = (f: Flow) => (here ? scopeTo(f, here) : f);
  // From inside a tenant a recommendation is offered for that tenant only, so
  // its sentence and the flow it adopts both say so.
  const recsHere = useMemo(() => (here
    ? RECOMMENDATIONS.map(r => ({
        ...r,
        name: SINGLE_NAME[r.id] ?? r.name,
        reason: SINGLE_REASON[r.id] ?? r.reason,
        // Off screen: fresh() pins Customers to this tenant when it is adopted.
        conditions: r.conditions.filter(c => c[0] !== 'customers'),
      }))
    : RECOMMENDATIONS), [here]);

  const [editing, setEditing] = useState<Flow | null>(
    () => (startTrigger ? fresh({ ...emptyFlow(), trigger: startTrigger }) : null));
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState<Group | 'all'>('all');
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [show, setShow] = useState<Show>('all');
  // `null` is closed; a string scopes the log to that flow, '' to everything.
  const [auditFor, setAuditFor] = useState<string | null>(null);
  /** The flow being deleted, while the dialog is up. */
  const [deleting, setDeleting] = useState<Flow | null>(null);
  /** The flow being switched on, while its review is up. */
  const [enabling, setEnabling] = useState<Flow | null>(null);
  /** The stop waiting to be confirmed — a toggle, or a save that turns it off. */
  const [stopping, setStopping] = useState<{ flow: Flow; save?: Flow } | null>(null);

  const activeCount = flows.filter(f => f.isActive).length;
  const changingCount = flows.filter(f =>
    f.isActive && f.actions.some(a => actionChangesCustomerSystems(a))).length;
  const riskyCount = flows.filter(f => f.isActive && unapproved(f)).length;

  // A recommendation has three states, not two: never adopted, adopted but
  // switched off, and running. The switch shows the third; `adopted` tells the
  // first two apart so an existing-but-paused flow isn't offered as if it were
  // new.
  const adoptedOf = (r: Recommendation) => flows.find(f => f.name === r.name || f.name === ORIGINAL_NAME[r.id]);

  // Every row of the one table: each flow you have, then each recommendation
  // not yet made into one. A recommendation you adopted is just that flow —
  // still flagged as recommended while it is switched off.
  const rows = useMemo<Row[]>(() => {
    const own: Row[] = flows.map(f => {
      const rec = recsHere.find(r => f.name === r.name || f.name === ORIGINAL_NAME[r.id]);
      return withAttention({ key: f.id, flow: f, rec, exists: true }, here);
    });
    const notYet: Row[] = recsHere
      .filter(r => !own.some(o => o.rec?.id === r.id))
      .map(r => withAttention({ key: r.id, flow: recommendationToFlow(r), rec: r, exists: false }, here));
    return [...own, ...notYet].sort((a, b) => ATT_RANK[a.att] - ATT_RANK[b.att]);
  }, [flows, recsHere, here]);

  const byTrigger = useMemo(() => rows.filter(({ flow: f, rec }) => {
    if (groupFilter !== 'all' && groupOf(f) !== groupFilter) return false;
    const q = search.toLowerCase();
    return !q
      || f.name.toLowerCase().includes(q)
      || (rec ? rec.name.toLowerCase().includes(q) || rec.reason.toLowerCase().includes(q) : false)
      || (f.trigger ? TRIGGER_BY_ID[f.trigger].name.toLowerCase().includes(q) : false)
      || f.actions.some(a => ACTION_BY_ID[a.action].name.toLowerCase().includes(q));
  }), [rows, search, groupFilter]);

  const shown = byTrigger.filter(r =>
    show === 'all' ? true : show === 'recommended' ? r.att === 'recommended' : r.status === show);

  const adopt = (r: Recommendation) => setEditing(adoptedOf(r) ?? fresh(recommendationToFlow(r)));

  /**
   * Turning one on adopts it if it isn't already a flow. Turning it off keeps
   * the flow — switching off is pausing, not throwing away whatever was edited
   * since it was adopted.
   */
  const toggleRec = (r: Recommendation) => {
    const existing = adoptedOf(r);
    if (existing) {
      setFlows(prev => prev.map(f => (f.id === existing.id ? { ...f, isActive: !f.isActive } : f)));
      toast.success(`${existing.isActive ? 'Disabled' : 'Enabled'}: ${r.name}`);
      return;
    }
    setFlows(prev => [...prev, { ...fresh(recommendationToFlow(r)), isActive: true }]);
    toast.success(`Enabled: ${r.name}`);
  };

  // Saving is not leaving. You stay on the automation you just saved — now a
  // saved one, so the builder locks itself and shows it as a record. Walking
  // out is Back to flows, which is its own button and always has been.
  const writeFlow = (flow: Flow) => {
    setFlows(prev => prev.some(f => f.id === flow.id) ? prev.map(f => f.id === flow.id ? flow : f) : [...prev, flow]);
    setEditing(flow);
  };

  const saveFlow = (flow: Flow) => {
    const before = flows.find(f => f.id === flow.id);

    // A save that stops a running automation is a stop, and is asked about
    // like one — whichever button started it. The save rides along with the
    // answer, so nothing is written until the question is answered.
    if (before?.isActive && !flow.isActive) {
      setStopping({ flow, save: flow });
      return;
    }

    writeFlow(flow);
    if (flow.isActive) toast.success(`Running: ${flow.name}`);
    else toast.success(`Saved as draft: ${flow.name}`);
  };

  const deleteFlow = (flow: Flow) => {
    setFlows(prev => prev.filter(f => f.id !== flow.id));
    setDeleting(null);
    // Leave the builder too if it is the thing that just stopped existing.
    setEditing(e => (e && e.id === flow.id ? null : e));
    toast.success(`Deleted: ${flow.name}`);
  };

  const cloneFlow = (flow: Flow) => {
    setFlows(prev => [...prev, makeCopy(flow, `${flow.name} (copy)`)]);
    setOpenMenu(null);
    toast.success(`Cloned: ${flow.name}`);
  };

  const setLive = (id: string, live: boolean) => {
    setFlows(prev => prev.map(f => (f.id === id ? { ...f, isActive: live } : f)));
    // The builder may be open on this very flow, so it has to hear about it too.
    setEditing(e => (e && e.id === id ? { ...e, isActive: live } : e));
  };

  /**
   * Stopping a live automation, announced the same way wherever it was done —
   * the row toggle, the Turn off button in the builder, the status drawer, or
   * Save and turn off. It used to depend on the route: stopping from the
   * builder went through the ordinary save and said "Saved as draft", which
   * describes the filing and not the thing that actually happened.
   */
  const announceStopped = (flow: Flow) => {
    toast.success(`Stopped: ${flow.name}`, {
      description: 'It will not act on new alerts.',
      // Longer than the default four seconds: this is the only thing standing
      // between a mis-click and a customer quietly losing a safeguard, and
      // four seconds is not long enough to notice, read and reach for it.
      duration: 10000,
      action: { label: 'Undo', onClick: () => setLive(flow.id, true) },
    });
  };

  /**
   * On and off are not mirror images, so they are not guarded the same way.
   *
   * Switching ON starts something acting on customers, and an action it takes
   * in the meantime cannot be recalled — isolating a device is done the moment
   * it happens. So it goes through the review, the same as going live from the
   * builder: nothing reaches live alerts without someone seeing what it would
   * have done first. This row used to be a way round that gate.
   *
   * Switching OFF only stops something. Nothing irreversible happens in the
   * gap, and the one moment it matters most — an automation misbehaving during
   * an incident — is the moment a confirm dialog is pure obstruction. So it is
   * immediate, and the toast carries the undo. Fast when you need it, and
   * recoverable when the click was a mistake.
   */
  const toggleFlow = (id: string) => {
    const flow = flows.find(f => f.id === id);
    if (!flow) return;

    if (!flow.isActive) {
      if (!flow.trigger || flow.actions.length === 0) {
        toast.error(`Can't run ${flow.name} — it has no trigger or no actions`);
        return;
      }
      setEnabling(flow);
      return;
    }

    setStopping({ flow });
  };

  /** Everything that happens once a stop is confirmed, however it was asked for. */
  const confirmStop = () => {
    if (!stopping) return;
    const { flow, save } = stopping;
    if (save) writeFlow(save);
    else setLive(flow.id, false);
    setStopping(null);
    announceStopped(flow);
  };

  if (editing) {
    // The drawer rides along with the builder, so opening the log never takes
    // you out of the automation you are looking at.
    // Only for an automation that exists. A flow that was never saved has no
    // history, and a button that opens an empty list is worse than none.
    const auditThis = flows.some(f => f.name === editing.name)
      ? () => setAuditFor(editing.name)
      : undefined;

    const builder = lockBuilder === 'C'
      ? <FlowColumnsBuilder flow={editing} onSave={saveFlow} onBack={() => setEditing(null)} onAuditLog={auditThis} />
      : <FlowBuilderAB flow={editing} onSave={saveFlow} onBack={() => setEditing(null)} onAuditLog={auditThis} />;

    return (
      <>
        {builder}
        <AuditLogDrawer
          open={auditFor !== null}
          flowName={auditFor || undefined}
          onClose={() => setAuditFor(null)}
          onOpenFullAudit={onNavigate ? () => onNavigate('automation-audit') : undefined}
        />
        {/* Turning off is asked about from in here as well — the builder is a
            separate return, so the dialog has to exist on both sides of it. */}
        {stopping && (
          <ConfirmStopDialog
            flow={stopping.flow}
            alsoSaving={!!stopping.save}
            onCancel={() => setStopping(null)}
            onConfirm={confirmStop}
          />
        )}
      </>
    );
  }

  return (
    <div className="flex-1 bg-gradient-to-br from-gray-50 to-gray-100 overflow-auto">
      <div className="p-6">

        {/* Header */}
        <div className="flex items-start justify-between mb-6 flex-wrap gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-[8px] bg-[#092E3F] flex items-center justify-center shrink-0">
              <Workflow className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-[#092E3F] text-xl font-semibold">{title ?? 'Response Flows'}</h1>
              <p className="text-sm text-[#092E3F]/60">
                {subtitle ?? 'What starts a flow decides what it can be asked about and what it can do.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {/* Every flow's log, in one place — and the drawer can narrow to
                any single flow from inside it. */}
            <button
              onClick={() => setAuditFor('')}
              title="Every action every automation has taken"
              className="flex items-center gap-2 px-4 py-2 bg-white border border-[var(--stroke)] rounded-[8px] text-sm font-medium text-[#092E3F] hover:border-[#2A96A8] transition-colors"
            >
              <ScrollText className="w-4 h-4" /> Audit log
            </button>
            <button
              onClick={() => setEditing(fresh(emptyFlow()))}
              className="flex items-center gap-2 px-4 py-2 bg-[#092e3f] text-white rounded-[8px] text-sm font-medium hover:bg-[#092e3f]/90 transition-colors"
            >
              <Plus className="w-4 h-4" /> New flow
            </button>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-3 gap-4 mb-6">
          <StatCard icon={Workflow} tint="text-[#2A96A8]" label="Active flows"
            value={<>{activeCount}<span className="text-sm text-[#6b828c] font-normal"> / {flows.length}</span></>} />
          <StatCard icon={ShieldCheck} tint="text-[#2A96A8]" label={here ? 'Can change your systems' : 'Can change customer systems'} value={changingCount}
            hint="Isolate, disable, revoke, reset, block, quarantine — or run any playbook" />
          <StatCard
            icon={AlertTriangle}
            tint={riskyCount > 0 ? 'text-[#c07d1e]' : 'text-[#2f7d52]'}
            label="Running without approval"
            value={riskyCount}
            hint={riskyCount === 0 ? `Every change to ${here ? 'your systems' : 'a customer system'} has a human in the loop` : 'No human in the loop on these'}
          />
        </div>

        {/* One list: what Seculyze recommends switching on, and every flow you
            already have, live or paused. Like Incidents, Attention says what
            needs a look and Action is the one thing to do about it. */}
        <ListTitle title="Flows" count={shown.length} />
        <div className="flex items-center gap-3 mb-3 flex-wrap">
          <SearchBox value={search} onChange={setSearch} placeholder="Search flows, triggers, actions…" />
          <Segmented<Show>
            value={show}
            onChange={setShow}
            options={[
              { id: 'all', label: 'All', count: byTrigger.length },
              { id: 'recommended', label: 'Recommended', count: byTrigger.filter(r => r.att === 'recommended').length },
              { id: 'live', label: 'Live', count: byTrigger.filter(r => r.status === 'live').length },
              { id: 'paused', label: 'Paused', count: byTrigger.filter(r => r.status === 'paused').length },
            ]}
          />
          <MenuButton
            label="Trigger"
            icon={Filter}
            value={groupFilter}
            onChange={v => setGroupFilter(v as Group | 'all')}
            align="right"
            options={(['all', ...GROUPS] as const).map(o => ({ value: o, label: o === 'all' ? 'All triggers' : GROUP_LABEL[o as Group] }))}
          />
        </div>

        <div className={TABLE_SHELL}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className={TABLE_HEAD}>
                <tr>
                  {['Flow', 'Starts on', 'Only when', ...(here ? [] : ['Customers']), 'Attention', 'Action', 'Last run', 'Status'].map((h, i, all) => (
                    <th key={h} className={`${TABLE_TH} ${i === all.length - 1 ? 'w-32' : ''}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className={TABLE_BODY}>
                {shown.map(row => {
                  const { flow, rec, exists } = row;
                  const t = flow.trigger ? TRIGGER_BY_ID[flow.trigger] : null;
                  const name = rec && !exists ? rec.name : here ? SINGLE_FLOW_NAME[flow.name] ?? flow.name : flow.name;
                  const live = exists && flow.isActive;
                  const open = () => (exists ? setEditing(flow) : rec && adopt(rec));
                  const toggle = () => (exists ? toggleFlow(flow.id) : rec && toggleRec(rec));
                  const conds = here ? flow.conditions.filter(c => c.id !== 'customers') : flow.conditions;
                  return (
                    <tr key={row.key} onClick={open} className={`${TABLE_ROW} cursor-pointer align-top`}>
                      <td className={`${TABLE_TD} min-w-[200px]`}>
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-sm font-medium text-[#092E3F]">{name}</span>
                          {flow.isPrebuilt && (
                            <span className="px-1.5 py-0.5 rounded-[8px] text-[9px] font-semibold uppercase tracking-wide bg-[#eef1f3] text-[#5c707a]">Seculyze</span>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {flow.actions.slice(0, 4).map(a => {
                            const d = ACTION_BY_ID[a.action];
                            return (
                              <span key={a.key} title={d.system}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[8px] text-[10px] font-medium bg-[#eef1f3] text-[#5c707a]">
                                {d.name}
                              </span>
                            );
                          })}
                          {flow.actions.length > 4 && (
                            <span className="px-1.5 py-0.5 rounded-[8px] text-[10px] font-medium bg-[#eef1f3] text-[#5c707a]">+{flow.actions.length - 4}</span>
                          )}
                        </div>
                      </td>
                      <td className={TABLE_TD}>
                        {t
                          ? <p className="text-sm text-[#092E3F]">{t.name}</p>
                          : <span className="text-sm text-[#87999f]">Not set</span>}
                      </td>
                      <td className={TABLE_TD}>
                        {conds.length === 0
                          ? <span className="text-sm text-[#87999f]">Always</span>
                          : (
                            <>
                              <p className="text-sm text-[#092E3F]">{CONDITION_BY_ID[conds[0].id].name}</p>
                              <p className="text-[10px] text-[#87999f] mt-0.5 truncate max-w-[130px]">
                                {conds[0].operator} {conds[0].value}
                                {conds.length > 1 ? ` +${conds.length - 1}` : ''}
                              </p>
                            </>
                          )}
                      </td>
                      {!here && (
                        <td className={TABLE_TD}>
                          <span className={`text-sm ${customersOf(flow) ? 'text-[#092E3F]' : 'text-[#87999f]'}`}>
                            {customersOf(flow) ?? 'Not scoped'}
                          </span>
                        </td>
                      )}
                      <td className={`${TABLE_TD} min-w-[180px] max-w-[260px]`}>
                        <span className={`inline-block px-3 py-1.5 rounded-[8px] text-xs whitespace-nowrap ${ATT_BADGE[row.att]}`}>
                          {ATT_LABEL[row.att]}
                        </span>
                        {row.why && (
                          <p className="text-[11px] text-[#6b828c] mt-1.5 line-clamp-2" title={row.why}>{row.why}</p>
                        )}
                        {row.att === 'recommended' && rec && (
                          <p className="text-[11px] text-[#2f7d52] mt-1">{rec.impact}</p>
                        )}
                      </td>
                      <td className={TABLE_TD} onClick={e => e.stopPropagation()}>
                        {row.att === 'none'
                          ? <span className="text-sm text-[#87999f]">—</span>
                          : (
                            <>
                              <button
                                onClick={() => (row.att === 'recommended' ? toggle() : setEditing(flow))}
                                className="px-2.5 py-1 rounded-[8px] text-[11px] font-medium whitespace-nowrap bg-white border border-[var(--stroke)] text-[#092E3F] hover:bg-[#092E3F] hover:text-white transition-colors"
                              >
                                {ACT_LABEL[row.att]}
                              </button>
                            </>
                          )}
                      </td>
                      <td className={TABLE_TD}>
                        <p className="text-sm text-[#6b828c] whitespace-nowrap">{flow.lastRun ?? '—'}</p>
                        {exists && (
                          <p className="text-[11px] text-[#87999f] mt-0.5 whitespace-nowrap" title="Runs in the last 30 days">{flow.runs30d ?? 0} runs (30d)</p>
                        )}
                      </td>
                      <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                        <div className="relative flex items-center justify-between gap-1">
                          <Switch on={live} onChange={toggle} label={STATUS_LABEL[row.status]} title={live ? `Disable ${name}` : `Enable ${name}`} />
                          {exists && (
                            <button
                              onClick={() => setOpenMenu(openMenu === flow.id ? null : flow.id)}
                              aria-label={`More for ${name}`}
                              className="p-1.5 rounded-[8px] text-[#6b828c] hover:bg-[#f0f3f4] hover:text-[#092E3F] transition-colors"
                            >
                              <MoreHorizontal className="w-4 h-4" />
                            </button>
                          )}
                          {exists && openMenu === flow.id && (
                            <>
                              <div className="fixed inset-0 z-40" onClick={() => setOpenMenu(null)} />
                              <div className="absolute right-0 top-full mt-1 w-40 bg-white rounded-[8px] shadow-xl border border-[var(--stroke)] py-1 z-50">
                                <button onClick={() => { setEditing(flow); setOpenMenu(null); }} className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-[#092E3F] hover:bg-[#f6f6f6] transition-colors">
                                  <ChevronRight className="w-3.5 h-3.5" /> Open builder
                                </button>
                                <button onClick={() => cloneFlow(flow)} className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-[#092E3F] hover:bg-[#f6f6f6] transition-colors">
                                  <Copy className="w-3.5 h-3.5" /> Clone
                                </button>
                                <button onClick={() => { setAuditFor(flow.name); setOpenMenu(null); }} className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-[#092E3F] hover:bg-[#f6f6f6] transition-colors">
                                  <ScrollText className="w-3.5 h-3.5" /> Audit log
                                </button>
                                <button
                                  onClick={() => { setDeleting(flow); setOpenMenu(null); }}
                                  className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-[#c2453d] border-t border-gray-100 hover:bg-[#fdeceb] transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" /> Delete
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {shown.length === 0 && (
            <div className="text-center py-12">
              <Workflow className="w-10 h-10 text-gray-300 mx-auto mb-3" />
              <p className="text-sm text-gray-500">No flows match</p>
            </div>
          )}
        </div>
      </div>

      <AuditLogDrawer
        open={auditFor !== null}
        flowName={auditFor || undefined}
        onClose={() => setAuditFor(null)}
        onOpenFullAudit={onNavigate ? () => onNavigate('automation-audit') : undefined}
      />

      {/* Going live is decided in the review, wherever it is started from. */}
      {enabling && (
        <FlowReview
          flow={enabling}
          alreadyLive={false}
          confirmLabel="Turn on automation"
          onConfirm={() => {
            setLive(enabling.id, true);
            toast.success(`Running: ${enabling.name}`);
            setEnabling(null);
          }}
          onClose={() => setEnabling(null)}
        />
      )}

      {stopping && (
        <ConfirmStopDialog
          flow={stopping.flow}
          alsoSaving={!!stopping.save}
          onCancel={() => setStopping(null)}
          onConfirm={confirmStop}
        />
      )}

      {deleting && (
        <DeleteFlowDialog
          flow={deleting}
          onCancel={() => setDeleting(null)}
          onConfirm={() => deleteFlow(deleting)}
          onTurnOff={() => { setDeleting(null); setStopping({ flow: deleting }); }}
        />
      )}
    </div>
  );
}

function StatCard({ icon: Icon, tint, label, value, hint }: {
  icon: any; tint: string; label: string; value: React.ReactNode; hint?: string;
}) {
  return (
    <div className="bg-white border border-[var(--stroke)] rounded-[8px] p-4">
      <div className="flex items-center gap-2 mb-2">
        <Icon className={`w-4 h-4 ${tint}`} />
        <span className="text-xs text-[#6b828c] uppercase tracking-wide">{label}</span>
      </div>
      <p className="text-2xl font-bold text-[#092E3F]">{value}</p>
      {hint && <p className="text-[10px] text-[#87999f] mt-1">{hint}</p>}
    </div>
  );
}
