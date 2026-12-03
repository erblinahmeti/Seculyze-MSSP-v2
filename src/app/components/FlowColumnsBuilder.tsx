import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, Check, ScrollText, BookOpen, Info } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';
import PlaybookPicker from './PlaybookPicker';
import { ActionPlaybookNote } from './PlaybookInstall';
import { playbookOf } from './playbookInstalls';
import MultiSelect from './MultiSelect';
import Dropdown from './Dropdown';
import FlowStatus, { SaveActions, CancelEdit } from './FlowStatus';
import FieldNote, { missingParam } from './FieldNote';
import FlowStatusDrawer from './FlowStatusDrawer';
import { actionsLogged } from './flowRuns';
import FlowReview from './FlowReview';
import AutomationGuide from './AutomationGuide';
import { useWorkspace } from './WorkspaceContext';
import {
  TRIGGERS, CONDITION_BY_ID, ACTION_BY_ID,
  conditionsFor, actionsFor, allConditions, allActions, actionChangesCustomerSystems, GROUP_LABEL, makeKey, sameFlow,
  type Flow, type Group, type TriggerId, type ConditionId, type ActionId,
} from './flowRegister';

// ─── Automation builder, version C — three columns ───────────────────────────
//
// Same register again, laid out sideways: trigger, conditions, actions, read
// left to right in the order they happen.
//
// What this buys over B: nothing collapses. The trigger list stays on screen
// after you pick one, so changing your mind is one click in place rather than
// a Change button that resets the page — and the two columns to its right
// visibly reshape when you do, which is the rule of the whole feature made
// literal. The cost is that it needs the width, so below 1100px it stacks.
//
// Each column scrolls on its own, so 20 actions never push the trigger list
// off the top.

const SEL =
  'h-8 px-2 bg-white border border-[var(--stroke)] rounded-[8px] text-xs text-[#092E3F] ' +
  'cursor-pointer transition-colors hover:border-[#2A96A8] focus:outline-none focus:border-[#2A96A8]';
const INP =
  'h-8 px-2 bg-white border border-[var(--stroke)] rounded-[8px] text-xs text-[#092E3F] ' +
  'placeholder:text-[#b7c4c9] transition-colors focus:outline-none focus:border-[#2A96A8]';

const GROUPS: Group[] = ['alert', 'schedule', 'platform'];

/**
 * Conditions every automation has, ticked and impossible to untick, with the
 * value they start from. Customers starts empty because it must be a choice.
 * Repeat / cool-down starts at an hour because it is a guardrail rather than
 * a choice: without it one broken log source can open a ticket a minute, and
 * the older canvas builder had it always on at 60 minutes for that reason.
 * Both sit at the top of the column, in this order.
 */
const ALWAYS_ON: Partial<Record<ConditionId, string>> = { customers: '', cooldown: '1 hour' };
const isAlwaysOn = (id: ConditionId) => id in ALWAYS_ON;
const ORDER = Object.keys(ALWAYS_ON) as ConditionId[];
/** Always-on conditions first, in ALWAYS_ON order; the rest keep theirs. */
const rank = (id: ConditionId) => (ORDER.includes(id) ? ORDER.indexOf(id) - ORDER.length : 0);

/** The flow as it stands once the always-on cool-down is filled in. */
function withGuardrails(f: Flow): Flow {
  if (!conditionsFor(f.trigger).includes('cooldown') || f.conditions.some(c => c.id === 'cooldown')) return f;
  return {
    ...f,
    conditions: [...f.conditions,
      { key: makeKey(), id: 'cooldown', operator: CONDITION_BY_ID.cooldown.operators[0], value: ALWAYS_ON.cooldown! }],
  };
}

/**
 * One of the three columns: a fixed head, a body that scrolls by itself.
 *
 * The head is the term only — Trigger, Conditions, Actions, the words the rest
 * of the product and every other SOAR tool use. The plain-English line that
 * used to sit under each ("when this happens") moved to the How it works
 * article along with every row's own explanation; see AutomationGuide.
 */
function Column({ n, title, count, children }: {
  n: number; title: string; count?: string; children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col bg-white border border-[var(--stroke)] rounded-[8px] overflow-hidden
                    min-[1100px]:min-h-0">
      <div className="shrink-0 flex items-center gap-2 px-4 py-2 bg-[#f6f6f6] border-b border-[var(--stroke)]">
        <span className="w-5 h-5 shrink-0 flex items-center justify-center rounded-[8px] bg-[#092E3F] text-white text-[10px] font-semibold">
          {n}
        </span>
        <span className="min-w-0 text-xs font-medium uppercase tracking-wide text-[#6b828c]">{title}</span>
        {count && <span className="ml-auto text-xs text-[#87999f] shrink-0">{count}</span>}
      </div>
      {/* Stacked, the page scrolls as one. Side by side, each column scrolls
          on its own so 20 actions never push the trigger list off the top. */}
      <div className="flex-1 min-[1100px]:min-h-0 min-[1100px]:overflow-y-auto">{children}</div>
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="px-4 py-6 text-xs text-[#87999f]">{children}</p>;
}

interface CondState { on: boolean; operator: string; value: string }
interface ActState { on: boolean; param: string }

interface Props {
  flow: Flow;
  onSave: (flow: Flow) => void;
  onBack: () => void;
  /**
   * Opens this automation's own audit log. Only passed for a flow that has
   * run — a brand new one has no history to show, so the button isn't there
   * rather than opening on an empty list.
   */
  onAuditLog?: () => void;
}

export default function FlowColumnsBuilder({ flow, onSave, onBack, onAuditLog }: Props) {
  const [name, setName] = useState(flow.name);
  // One tenant's own view: a company with no other customers. Customers is
  // pinned to that tenant and kept off screen — there is nobody else to pick.
  const { single, tenant } = useWorkspace();
  const own = single && tenant ? tenant : null;
  // On the toolbar rather than inside the status drawer: what a flow has
  // done is asked for far too often to be two clicks deep, and the count
  // is what tells you there is anything in there at all.
  const logged = actionsLogged(flow.name);


  const [review, setReview] = useState(false);
  const [status, setStatus] = useState(false);
  const [guide, setGuide] = useState(false);
  const [trigger, setTrigger] = useState<TriggerId | null>(flow.trigger);

  const [conds, setConds] = useState<Partial<Record<ConditionId, CondState>>>(() =>
    Object.fromEntries(flow.conditions.map(c => [c.id, { on: true, operator: c.operator, value: c.value }])));
  const [acts, setActs] = useState<Partial<Record<ActionId, ActState>>>(() =>
    Object.fromEntries(flow.actions.map(a => [a.action, { on: true, param: a.param ?? '' }])));

  const availableConditions = useMemo(() => conditionsFor(trigger), [trigger]);
  const availableActions = useMemo(() => actionsFor(trigger), [trigger]);

  // Customers is never off. A flow with no customer scope used to run on all
  // of them without a word — the source sheet's one hard rule is "never let a
  // flow run tenant-agnostic", so here it is always on and has to be filled
  // in, and the review will not turn a flow on until it is. "All 60" is still
  // one click away; it just has to be a choice rather than a default.
  const condOf = (id: ConditionId): CondState => {
    const st = conds[id] ?? { on: false, operator: CONDITION_BY_ID[id].operators[0], value: '' };
    if (id === 'customers' && own) return { ...st, on: true, value: own };
    return isAlwaysOn(id) ? { ...st, on: true, value: st.value || ALWAYS_ON[id]! } : st;
  };
  const actOf = (id: ActionId): ActState => acts[id] ?? { on: false, param: '' };

  const setCond = (id: ConditionId, patch: Partial<CondState>) =>
    setConds(c => ({ ...c, [id]: { ...condOf(id), ...patch } }));
  const setAct = (id: ActionId, patch: Partial<ActState>) =>
    setActs(a => ({ ...a, [id]: { ...actOf(id), ...patch } }));

  /**
   * Picking a different trigger in place. Anything the new trigger still
   * allows is kept — across groups that is usually only Customers, but within
   * the alert group all twelve triggers share a column, so switching between
   * them costs nothing. That is the point of leaving the list on screen.
   */
  const pickTrigger = (id: TriggerId) => {
    if (id === trigger) return;
    const keepC = conditionsFor(id), keepA = actionsFor(id);
    setConds(c => Object.fromEntries(Object.entries(c).filter(([k]) => keepC.includes(k as ConditionId))));
    setActs(a => Object.fromEntries(Object.entries(a).filter(([k]) => keepA.includes(k as ActionId))));
    setTrigger(id);
  };

  const draft: Flow = useMemo(() => ({
    ...flow,
    name,
    trigger,
    // Every condition has to hold. The all / any switch is out of v1: "any"
    // was the one control that changed a flow's logic rather than its
    // contents, and it was easy to set without noticing what it did.
    matchAll: true,
    // An unfilled Customers row stays out of the saved flow, so opening an old
    // flow that never had one does not show it as edited. The review reads
    // the missing scope and blocks on it.
    conditions: availableConditions
      .filter(id => condOf(id).on && !(id === 'customers' && !condOf(id).value.trim()))
      .map(id => ({ key: makeKey(), id, operator: condOf(id).operator, value: condOf(id).value })),
    actions: availableActions
      .filter(id => actOf(id).on)
      .map(id => ({ key: makeKey(), action: id, param: actOf(id).param || undefined })),
  }), [flow, name, trigger, conds, acts, availableConditions, availableActions, own]);

  // Measured against the flow with its cool-down filled in, so a saved flow
  // from before it was always on does not open looking edited.
  const dirty = !sameFlow(draft, withGuardrails(flow));

  const shownConditions = own ? availableConditions.filter(id => id !== 'customers') : availableConditions;
  const onCount = shownConditions.filter(id => condOf(id).on).length;
  const hasDestructive = draft.actions.some(a => actionChangesCustomerSystems(a));
  const hasApproval = draft.conditions.some(c => c.id === 'approval' && c.value);
  const needsApproval = hasDestructive && !hasApproval && availableConditions.includes('approval');

  // Saved, and back to reading it. The page stays where it is; what it
  // shows changes, because the thing is now a saved automation.
  //
  // Locking up is not done here, though. A save can still be stopped by a
  // confirmation the page puts in front of it, and dropping out of edit mode
  // the moment the button is pressed would leave someone who answered "keep it
  // running" looking at a locked form. The effect below does it when the save
  // actually lands.
  const save = (live: boolean) => {
    // The field says what was saved. Falling back to "Untitled" while leaving
    // the box empty made the flow differ from the draft the moment it was
    // written, so a flow nobody had touched since saving looked unsaved.
    const saved = name.trim() || 'Untitled';
    setName(saved);
    onSave({ ...draft, name: saved, isActive: live });
  };


  // Backing out of an edit puts the flow back the way it was found and locks
  // it again — it does not leave the page. Leaving has its own door at the top.
  // A flow that was never saved has nothing to go back to, so there Cancel
  // really does mean "drop it".
  const cancelEdit = () => {
    // Nothing to put back — a flow that was never saved, or a saved one
    // nobody has touched — so Cancel means leave. With work on screen it
    // means put it back, and the page stays where it is.
    if (!flow.name || !dirty) { onBack(); return; }
    setName(flow.name);
    setTrigger(flow.trigger);
    setConds(Object.fromEntries(flow.conditions.map(c => [c.id, { on: true, operator: c.operator, value: c.value }])));
    setActs(Object.fromEntries(flow.actions.map(a => [a.action, { on: true, param: a.param ?? '' }])));
  };


  return (
    <div className="flex-1 flex flex-col min-h-0 bg-gradient-to-br from-gray-50 to-gray-100">
      {/* Top bar — the name and the verbs, so the columns keep the full height */}
      <div className="shrink-0 px-6 pt-5 pb-4">
        {/* Create → Review → Active, next to the way out. Where the flow has
            got to is the first thing you need to know and the last thing you
            should have to hunt for. */}
        <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 text-sm text-[#6b828c] hover:text-[#092E3F] transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />Back to flows
          </button>
          <FlowStatus
            isNew={!flow.name}
            isActive={!!flow.isActive}
          dirty={dirty}
            onOpenStatus={flow.name ? () => setStatus(true) : undefined}
          />
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <input
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="Untitled"
            className="w-[300px] max-w-full mr-auto h-9 px-3 bg-white border border-[var(--stroke)] rounded-[8px]
                       text-sm text-[#092E3F] placeholder:text-[#b7c4c9]
                       transition-colors focus:outline-none focus:border-[#2A96A8]"
          />
          <button
            onClick={() => setGuide(true)}
            title="What each trigger, condition and action does"
            className="flex items-center gap-2 h-9 px-3 text-sm text-[#6b828c] hover:text-[#092E3F] transition-colors"
          >
            <BookOpen className="w-4 h-4" />How it works
          </button>
          {onAuditLog && (
            <button
              onClick={onAuditLog}
              title="Every action this automation has taken"
              className="flex items-center gap-2 h-9 px-4 bg-white border border-[var(--stroke)] rounded-[8px]
                         text-sm text-[#092E3F] hover:border-[#2A96A8] transition-colors"
            >
              <ScrollText className="w-4 h-4" />Audit log
              {logged > 0 && (
                <span className="px-1.5 py-0.5 rounded-[8px] bg-[#eef1f3] text-[11px] text-[#5c707a] tabular-nums">
                  {logged}
                </span>
              )}
            </button>
          )}
            <CancelEdit isNew={!flow.name} dirty={dirty} onCancel={cancelEdit} />
            <SaveActions
              isLive={!!flow.isActive}
              disabled={!trigger || draft.actions.length === 0}
              dirty={dirty}
              onSave={save}
              onReview={() => setReview(true)}
            />
        </div>
      </div>

      {/* The three columns. Below 1100px there isn't room, so they stack. */}
      <div className="flex-1 min-h-0 px-6 grid gap-4 grid-cols-1 auto-rows-min overflow-y-auto
                      min-[1100px]:grid-cols-3 min-[1100px]:auto-rows-auto min-[1100px]:overflow-hidden">

        {/* 1 — trigger. Stays on screen; picking another reshapes 2 and 3. */}
        <Column n={1} title="Trigger" count={`${TRIGGERS.length}`}>
          {GROUPS.map(g => (
            <div key={g}>
              <p className="sticky top-0 px-4 py-1.5 bg-white text-[10px] font-medium uppercase tracking-wide text-[#87999f] border-b border-gray-100">
                {GROUP_LABEL[g]}
              </p>
              {TRIGGERS.filter(t => t.group === g).map(t => {
                const on = t.id === trigger;
                return (
                  <button
                    key={t.id}
                    onClick={() => pickTrigger(t.id)}
                    className={`w-full text-left px-4 py-2.5 border-b border-gray-100 transition-colors ${
                      on ? 'bg-[#2A96A8]/10' : 'hover:bg-[#fafbfb]'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className={`w-4 h-4 shrink-0 rounded-full border flex items-center justify-center ${
                          on ? 'bg-[#2A96A8] border-[#2A96A8]' : 'border-[#c9d6dc]'
                        }`}
                      >
                        {on && <Check className="w-2.5 h-2.5 text-white" />}
                      </span>
                      <span className={`text-sm ${on ? 'font-medium text-[#092E3F]' : 'text-[#092E3F]'}`}>
                        {t.name}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
        </Column>

        {/* 2 — conditions, generated from column 1 */}
        <Column
          n={2}
          title="Conditions"
          count={trigger ? `${onCount} of ${shownConditions.length}` : undefined}
        >
          {!trigger ? (
            <Empty>Choose a trigger first — it decides which conditions are available.</Empty>
          ) : (
            <>
              {/* Everything, with what this trigger cannot use dimmed and
                  pushed to the bottom. */}
              {/* The always-on ones first — every automation has them. */}
              {[...allConditions(trigger)]
                .filter(c => !(own && c.id === 'customers'))
                .sort((a, b) => rank(a.id) - rank(b.id))
                .map(({ id, available, reason }) => {
                const cfg = CONDITION_BY_ID[id];
                const st = condOf(id);
                const required = isAlwaysOn(id) && available;
                return (
                  <label
                    key={id}
                    title={reason}
                    className={`block px-4 py-2.5 border-b border-gray-100 transition-colors ${
                      !available
                        ? 'opacity-45 cursor-not-allowed'
                        : required ? 'bg-[#f8fdfe]'
                        : st.on ? 'bg-[#f8fdfe] cursor-pointer' : 'hover:bg-[#fafbfb] cursor-pointer'
                    }`}
                  >
                    <span className="flex items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={st.on}
                        disabled={!available}
                        // Shown ticked and left enabled, so it reads as on
                        // rather than greyed out — it just cannot be unticked.
                        onChange={e => { if (!required) setCond(id, { on: e.target.checked }); }}
                        className="mt-0.5 shrink-0 accent-[#2A96A8] disabled:cursor-not-allowed"
                      />
                      <span className="flex-1 min-w-0">
                        {/* Name only. What it is for is in the article; why a
                            dimmed one is unavailable is on hover. */}
                        <span className="flex items-center gap-1.5 text-sm text-[#092E3F]">
                          {cfg.name}
                          {cfg.tooltip && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                {/* Inside the row's label, so a click here
                                    must not tick the condition on. */}
                                <span
                                  role="img"
                                  aria-label={`What ${cfg.name} does`}
                                  onClick={e => e.preventDefault()}
                                  className="inline-flex text-[#87999f] hover:text-[#092E3F] cursor-help"
                                >
                                  <Info className="w-3.5 h-3.5" />
                                </span>
                              </TooltipTrigger>
                              <TooltipContent side="right" className="max-w-[260px] leading-5">
                                {cfg.tooltip}
                              </TooltipContent>
                            </Tooltip>
                          )}
                          {required && (
                            <span className="px-1.5 py-0.5 rounded-[4px] text-[10px] font-medium bg-[#eef1f3] text-[#5c707a]">
                              {id === 'customers' ? 'Required' : 'Always on'}
                            </span>
                          )}
                        </span>
                      </span>
                    </span>

                    {/* The warning lives on the thing that would fix it, and
                        it changes as you get closer: switch it on, then say who. */}
                    {id === 'approval' && needsApproval && available && !st.on && (
                      <FieldNote className="mt-1.5 ml-6">
                        This automation changes systems in {own ? 'your' : "the customer's"} environment and nothing is
                        holding it back. Switch this on if a human should see it first.
                      </FieldNote>
                    )}
                    {st.on && available && !st.value.trim() && (
                      <FieldNote tone="todo" className="mt-1.5 ml-6">
                        {id === 'approval'
                          ? 'Choose who approves — nothing is held back until you do.'
                          : id === 'customers'
                            ? 'Choose who it runs for — it cannot be turned on until you do.'
                            : 'Needs a value — it does nothing while this is empty.'}
                      </FieldNote>
                    )}

                    {st.on && available && (
                      <span className="flex flex-col gap-1.5 mt-2 ml-6" onClick={e => e.preventDefault()}>
                        {/* A picker with one operator says it on its own —
                            a menu that only offers "is one of" is noise. */}
                        {!(cfg.kind === 'multi' && cfg.operators.length === 1) && <Dropdown
                          value={st.operator}
                          // A typed pattern and a list of picks are different
                          // things, so crossing between them starts the value
                          // over rather than reading "*Malware*" as a rule name.
                          onChange={v => setCond(id, {
                            operator: v,
                            ...((v === cfg.patternOperator) !== (st.operator === cfg.patternOperator) ? { value: '' } : {}),
                          })}
                          options={cfg.operators}
                          className={SEL}
                        />}
                        {cfg.kind === 'multi' && st.operator !== cfg.patternOperator ? (
                            <MultiSelect
                              value={st.value}
                              onChange={v => setCond(id, { value: v })}
                              options={cfg.options!}
                              noun={cfg.noun}
                              className={SEL}
                              // Customers keeps to one line. Picked alert rules
                              // are listed underneath, since "3 alert rules"
                              // does not say which three.
                              dense={id === 'customers'}
                            />
                          ) : cfg.kind === 'enum' ? (
                          <Dropdown
                            value={st.value}
                            onChange={v => setCond(id, { value: v })}
                            options={own && id === 'approval' ? cfg.options!.filter(o => o !== 'The customer') : cfg.options!}
                            placeholder="Choose…"
                            className={SEL}
                          />
                        ) : (
                          <input
                            value={st.value}
                            onChange={e => setCond(id, { value: e.target.value })}
                            placeholder={cfg.placeholder}
                            className={INP}
                          />
                        )}
                      </span>
                    )}
                  </label>
                );
              })}
            </>
          )}
        </Column>

        {/* 3 — actions, generated from column 1 */}
        <Column
          n={3}
          title="Actions"
          count={trigger ? `${draft.actions.length} of ${availableActions.length}` : undefined}
        >
          {!trigger ? (
            <Empty>Choose a trigger first — it decides which actions are available.</Empty>
          ) : (
            <>
              {allActions(trigger).map(({ id, available, reason }) => {
                const d = ACTION_BY_ID[id];
                const st = actOf(id);
                return (
                  <label
                    key={id}
                    title={reason}
                    className={`block px-4 py-2.5 border-b border-gray-100 transition-colors ${
                      !available
                        ? 'opacity-45 cursor-not-allowed'
                        : st.on ? 'bg-[#f8fdfe] cursor-pointer' : 'hover:bg-[#fafbfb] cursor-pointer'
                    }`}
                  >
                    <span className="flex items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={st.on}
                        disabled={!available}
                        onChange={e => setAct(id, { on: e.target.checked })}
                        className="mt-0.5 shrink-0 accent-[#2A96A8] disabled:cursor-not-allowed"
                      />
                      <span className="flex-1 min-w-0">
                        <span className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm text-[#092E3F]">{d.name}</span>
                          {/* Only once it is chosen: in the list it is a property of an
                              action nobody has picked, on a chosen one it is what the
                              flow will actually do. */}
                          {st.on && actionChangesCustomerSystems({ key: id, action: id, param: st.param }) && (
                            <span className="px-1.5 py-0.5 rounded-[4px] text-[10px] font-medium bg-[#eef1f3] text-[#5c707a]">
                              Changes {own ? 'your' : 'customer'} systems
                            </span>
                          )}
                        </span>
                      </span>
                    </span>
                    {st.on && available && d.param && (
                      <span className="block mt-2 ml-6" onClick={e => e.preventDefault()}>
                        {d.param.kind === 'playbook' ? (
                            <PlaybookPicker
                              value={st.param}
                              onChange={v => setAct(id, { param: v })}
                              selectClass={SEL}
                              dense
                            />
                          ) : d.param.kind === 'enum' ? (
                          <Dropdown
                            value={st.param}
                            onChange={v => setAct(id, { param: v })}
                            options={d.param.options!}
                            placeholder="Choose…"
                            className={SEL}
                          />
                        ) : (
                          <input
                            value={st.param}
                            onChange={e => setAct(id, { param: e.target.value })}
                            placeholder={d.param.placeholder}
                            className={`${INP} w-full`}
                          />
                        )}
                      </span>
                    )}

                    {st.on && available && d.param && !st.param.trim() && (
                      <FieldNote tone="todo" className="mt-1.5 ml-6">{missingParam(d.param)}</FieldNote>
                    )}
                    {/* The playbook it runs, checked against the chosen customers. */}
                    {st.on && available && playbookOf(id, st.param) && (
                      <ActionPlaybookNote flow={draft} playbook={playbookOf(id, st.param)!} className="mt-2 ml-6" />
                    )}
                  </label>
                );
              })}
            </>
          )}
        </Column>
      </div>

      {/* Readback, spanning all three — the columns read as one sentence */}
      <div className="shrink-0 px-6 py-3 mt-4">
      </div>

      {/* The third stage — what it has been doing, beside what it does. */}
      <FlowStatusDrawer
        flow={{ ...flow, name: name.trim() || flow.name }}
        open={status}
        onClose={() => setStatus(false)}
        onTurnOff={() => { setStatus(false); save(false); }}
        onAuditLog={onAuditLog ? () => { setStatus(false); onAuditLog(); } : undefined}
      />

      <AutomationGuide open={guide} onClose={() => setGuide(false)} />

      {/* The gate between a finished draft and a live automation. */}
      {review && (
        <FlowReview
          flow={{ ...draft, name: name.trim() || 'Untitled' }}
          alreadyLive={!!flow.isActive}
          confirmLabel={flow.isActive ? 'Save changes' : 'Turn on automation'}
          onConfirm={() => { setReview(false); save(true); }}
          onClose={() => setReview(false)}
        />
      )}
    </div>
  );
}
