import { useState } from 'react';
import { ArrowRight, X } from 'lucide-react';
import { ACTION_BY_ID, type ActionId } from './flowRegister';
import { usePlaybookInstalls, ourPlaybookOf } from './playbookInstalls';
import { ApplyToOthers, PlaybookLinksProvider, PlaybookMenu, keyOf } from './IncidentPlaybookConfirm';
import { useWorkspace } from './WorkspaceContext';
import V2Tag from './V2Tag';
import { PlaybookProblem } from './PlaybookProblem';

// ─── First run: which playbook should this run? ──────────────────────────────
//
// The incidents table runs an action in one click — "Isolate device" on the
// row. The first time an action runs for a customer whose mapping nobody has
// confirmed, that one click would run a playbook nobody has looked at, in the
// customer's own environment. So it stops once, shows the playbook, and lets
// the analyst change it, confirm it, or go and sort the whole table out.
//
// Once confirmed — here, on the Playbook Mapping page, or by running it from the
// incident panel — it is never asked again for that customer and action.

export interface FirstRunItem {
  action: ActionId;
  /** The table's own words for it — "Block user". */
  label: string;
  target?: string;
}

const STATUS = (kind: string, client: string) =>
  kind === 'ours' ? 'Seculyze’s playbook' : kind === 'theirs' ? `${client}’s own playbook` : 'Not set up';

export default function FirstRunPlaybook({ client, items, confirmLabel, onConfirm, onCancel, onOpenTable }: {
  client: string;
  items: FirstRunItem[];
  /** Names the act — "Confirm and isolate". */
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  onOpenTable?: (action: ActionId) => void;
}) {
  const workspace = useWorkspace();
  const { statusOf, confirm, isPending, problemFor } = usePlaybookInstalls();
  // Each item's playbook when the pop-up opened, so "apply to the others"
  // only appears for one that was actually changed here.
  const [since] = useState(() => Object.fromEntries(items.map(i => [i.action, keyOf(statusOf(client, i.action))])));

  // Not set up, still installing, or set up but its playbook can't run.
  const blocked = items.some(i => statusOf(client, i.action).kind === 'none'
    || isPending(client, ourPlaybookOf(i.action)) || !!problemFor(client, i.action));
  const one = items.length === 1 ? items[0] : null;

  const go = () => {
    items.forEach(i => confirm([client], i.action));
    onConfirm();
  };

  return (
    <PlaybookLinksProvider value={{ mssp: workspace.scope === 'mssp', openTable: onOpenTable }}>
      <div className="fixed inset-0 z-[60] flex items-center justify-center p-6" onClick={e => e.stopPropagation()}>
        <div className="absolute inset-0 bg-[#092E3F]/40" onClick={onCancel} />
        <div className="relative w-full max-w-[560px] max-h-full flex flex-col bg-white rounded-[8px] shadow-2xl overflow-hidden">

          <div className="shrink-0 flex items-start justify-between gap-4 px-6 pt-5 pb-4 border-b border-[var(--stroke)]">
            <div className="min-w-0">
              <h2 className="text-lg text-[#092E3F] flex items-center gap-2">Which playbook should run? <V2Tag feature="playbookOnIncident" /></h2>
              <p className="text-sm text-[#6b828c] mt-0.5">
                {one ? `${one.label} for ${client}` : `${items.length} actions for ${client}`} · first time
              </p>
            </div>
            <button onClick={onCancel} title="Cancel"
              className="w-8 h-8 shrink-0 flex items-center justify-center rounded-[8px] text-[#87999f] hover:bg-[#f1f4f5] hover:text-[#092E3F] transition-colors">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="min-h-0 overflow-y-auto px-6 py-5 space-y-4">
            <p className="text-sm text-[#5c707a] leading-6">
              {one && statusOf(client, one.action).kind === 'none' ? (
                <>{one.label} runs a playbook in {client}’s own Sentinel, and none is set up for {client} yet.
                  Choose the one it should run. You’ll only be asked once.</>
              ) : (
                <>{one ? `${one.label} runs` : 'These run'} a playbook in {client}’s own Sentinel. Nobody has confirmed
                  which one for {client} yet, so check {one ? 'it' : 'them'} before {one ? 'it runs' : 'they run'}.
                  You’ll only be asked once.</>
              )}
            </p>

            {items.map(i => {
              const r = statusOf(client, i.action);
              return (
                <div key={i.action} className="rounded-[8px] border border-[var(--stroke)] px-4 py-3 space-y-2">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-sm text-[#092E3F] min-w-0 truncate">
                      <span className="font-bold">{ACTION_BY_ID[i.action].name}</span>
                      {i.target && <span className="text-[#6b828c]"> · {i.target}</span>}
                    </p>
                    <span className={`text-[11px] shrink-0 ${r.kind === 'none' ? 'text-[#c2453d] font-medium' : 'text-[#6b828c]'}`}>
                      {STATUS(r.kind, client)}
                    </span>
                  </div>
                  <PlaybookMenu action={i.action} client={client} />
                  {r.kind !== 'none' && <PlaybookProblem tenant={client} action={i.action} playbook={r.playbook} />}
                  <ApplyToOthers action={i.action} client={client} since={since[i.action]} />
                </div>
              );
            })}

            <p className="text-[11px] text-[#092E3F]/60">
              What you confirm is saved as {client}’s mapping, so automations and the incident panel use it too.
            </p>
          </div>

          <div className="shrink-0 flex items-center gap-3 px-6 py-4 border-t border-[var(--stroke)]">
            {onOpenTable && (
              <button onClick={() => onOpenTable(items[0].action)}
                className="inline-flex items-center gap-1 text-sm text-[#1e7d8f] hover:text-[#092E3F] mr-auto">
                Open Playbook Mapping <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
            <span className={onOpenTable ? '' : 'mr-auto'} />
            <button onClick={onCancel}
              className="h-9 px-5 bg-white border border-[var(--stroke)] rounded-[8px] text-sm text-[#092E3F] hover:bg-gray-50 transition-colors">
              Cancel
            </button>
            <button onClick={go} disabled={blocked}
              className="h-9 px-5 bg-[#2A96A8] text-white rounded-[8px] text-sm font-medium hover:bg-[#1e7d8f] transition-colors
                         disabled:opacity-40 disabled:pointer-events-none">
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </PlaybookLinksProvider>
  );
}
