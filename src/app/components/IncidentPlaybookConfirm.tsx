import { createContext, useContext, useState } from 'react';
import { ArrowRight, Check, RotateCw } from 'lucide-react';
import Dropdown from './Dropdown';
import { type ActionId } from './flowRegister';
import { baseName, ourPlaybookOf, theirPlaybooksOf, usePlaybookInstalls } from './playbookInstalls';
import { TENANTS } from './tenants';

// ─── Which playbook a recommended action will run ────────────────────────────
//
// When the AI recommends "Block IP", Seculyze runs a playbook in the
// customer's own Sentinel — Seculyze's, or the one of theirs it was mapped to
// on the Playbooks tab. Every customer names theirs differently, and a wrong
// mapping would run the wrong thing in someone's environment, so before it
// runs the analyst sees which playbook it is and confirms it, or picks another.
//
// Picking another changes the customer's mapping, not just this run: if the
// mapping was wrong here it is wrong for every automation too, and fixing it
// in one place should fix it everywhere. The note under the menu says so.

const SEL =
  'h-8 px-2 bg-white border border-[var(--stroke)] rounded-[4px] text-xs text-[#092E3F] ' +
  'cursor-pointer transition-colors hover:border-[#2A96A8] focus:outline-none focus:border-[#2A96A8]';

/** Seculyze's playbook or one of the customer's, with install progress beside it. */
export function PlaybookMenu({ action, client }: { action: ActionId; client: string }) {
  const { statusOf, mapTo, switchToOurs, isPending } = usePlaybookInstalls();
  const r = statusOf(client, action);
  const ours = ourPlaybookOf(action);
  const theirs = theirPlaybooksOf(client);
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 min-w-0 max-w-[360px]">
        <Dropdown
          value={r.kind === 'ours' ? 'ours' : r.kind === 'theirs' ? `theirs:${r.playbook}` : ''}
          onChange={v => (v === 'ours' ? switchToOurs([client], action) : mapTo(client, action, v.slice(7)))}
          placeholder="Choose a playbook"
          className={SEL}
          options={[
            { label: 'Seculyze', options: [{ value: 'ours', label: `${ours} · Seculyze` }] },
            ...(theirs.length ? [{ label: `${client}’s own`, options: theirs.map(p => ({ value: `theirs:${p}`, label: p })) }] : []),
          ]}
        />
      </div>
      {isPending(client, ours) && (
        <span className="inline-flex items-center gap-1.5 text-xs text-[#092E3F]/60">
          <RotateCw className="w-3.5 h-3.5 animate-spin" /> Installing in {client}’s Sentinel…
        </span>
      )}
    </div>
  );
}

const MAPPING_NOTE = (client: string) => `Choosing another changes ${client}’s mapping, so automations use it too.`;

// ─── after a change: the other customers ─────────────────────────────────────
//
// In the MSSP view one analyst looks after every customer, and the playbook
// just fixed for Nike is often wrong the same way for others. So once it is
// changed, the panel offers to do the same for the rest — but only what can
// honestly be done: Seculyze's playbook can go anywhere, a customer's own only
// to customers that have one by the same name. Everyone else is a link to the
// Playbooks table, at this action.

interface Links {
  /** All-customers view — the only place "the other customers" means anything. */
  mssp: boolean;
  /** Opens the Playbooks table at an action. Absent where the page can't navigate. */
  openTable?: (action: ActionId) => void;
}
const LinksCtx = createContext<Links>({ mssp: false });
export const PlaybookLinksProvider = LinksCtx.Provider;

export const keyOf = (r: { kind: string; playbook?: string }) => `${r.kind}:${r.playbook ?? ''}`;

export function TableLink({ action }: { action: ActionId }) {
  const { mssp, openTable } = useContext(LinksCtx);
  if (!openTable) return null;
  return (
    <button onClick={() => openTable(action)}
      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1e7d8f] hover:text-[#092E3F]">
      {mssp ? 'Map other customers in the Playbooks table' : 'Open the Playbooks table'}
      <ArrowRight className="w-3 h-3" />
    </button>
  );
}

/** Shown once the playbook differs from what it was when the menu opened. */
export function ApplyToOthers({ action, client, since }: { action: ActionId; client: string; since: string }) {
  const { mssp } = useContext(LinksCtx);
  const { statusOf, switchToOurs, sameNameElsewhere, mapEach } = usePlaybookInstalls();
  const [applied, setApplied] = useState<number | null>(null);
  const r = statusOf(client, action);
  if (!mssp || keyOf(r) === since || r.kind === 'none') return null;

  if (applied !== null) {
    return (
      <p className="flex items-center gap-1.5 text-[11px] text-[#2f7d52]">
        <Check className="w-3 h-3" /> Now used for {applied} more {applied === 1 ? 'customer' : 'customers'}.
      </p>
    );
  }

  const others = TENANTS.filter(t => t !== client);
  if (r.kind === 'ours') {
    const change = others.filter(t => statusOf(t, action).kind !== 'ours');
    if (!change.length) return null;
    const replacing = change.filter(t => statusOf(t, action).kind === 'theirs').length;
    return (
      <Ask
        text={`Use Seculyze’s playbook for the other ${change.length} customers too?${replacing ? ` ${replacing} of them use their own today — this replaces it.` : ''}`}
        button={`Apply to ${change.length} customers`}
        onApply={() => { switchToOurs(change, action); setApplied(change.length); }}
      />
    );
  }

  // Named without the customer's prefix — Puma's copy is "Puma-Revoke-UserSessions".
  const name = baseName(client, r.playbook);
  const same = sameNameElsewhere(action, client, r.playbook, others);
  if (!same.length) {
    return <p className="text-[11px] text-[#092E3F]/60">No other customer has their own {name} playbook.</p>;
  }
  return (
    <Ask
      text={`${same.length} other ${same.length === 1 ? 'customer has their' : 'customers have their'} own ${name} playbook. Use it for ${same.length === 1 ? 'them' : 'all of them'} too?`}
      button={`Apply to ${same.length} ${same.length === 1 ? 'customer' : 'customers'}`}
      onApply={() => { mapEach(action, same); setApplied(same.length); }}
    />
  );
}

function Ask({ text, button, onApply }: { text: string; button: string; onApply: () => void }) {
  return (
    <div className="flex items-center gap-3 px-2.5 py-2 rounded-[4px] bg-[#2A96A8]/[0.06] border border-[#2A96A8]/20">
      <p className="flex-1 text-[11px] leading-4 text-[#092E3F]">{text}</p>
      <button onClick={onApply}
        className="shrink-0 h-7 px-2.5 bg-white border border-[var(--stroke)] rounded-[4px] text-xs font-medium text-[#1e7d8f]
                   hover:bg-[#f1f8f9] hover:border-[#2A96A8]/40 transition-colors">
        {button}
      </button>
    </div>
  );
}

/**
 * The line on the card before anything is clicked: which playbook it would
 * run, and a Change beside it — so it is plain from the card itself that the
 * playbook can be swapped, without having to press Run to find out.
 */
export function PlaybookLine({ action, client, editable, onReviewed }: {
  action: ActionId; client: string;
  /** Only while the card is open — the confirm step has its own menu. */
  editable: boolean;
  /**
   * Told when Change is opened. Having seen the menu is the confirmation —
   * the card then runs on Run without asking "is this the right one?" again.
   */
  onReviewed?: () => void;
}) {
  const { statusOf } = usePlaybookInstalls();
  const r = statusOf(client, action);
  // What it was when Change was clicked, so the apply-to-others prompt only
  // appears once something actually changed.
  const [editingFrom, setEditingFrom] = useState<string | null>(null);

  if (editingFrom !== null && editable) {
    return (
      <div className="mt-1.5 space-y-1.5">
        <div className="flex items-center gap-3">
          <div className="w-[360px] max-w-full min-w-0"><PlaybookMenu action={action} client={client} /></div>
          <button onClick={() => setEditingFrom(null)} className="text-xs font-medium text-[#1e7d8f] hover:text-[#092E3F] shrink-0">
            Done
          </button>
        </div>
        <p className="text-[11px] text-[#092E3F]/60">{MAPPING_NOTE(client)}</p>
        <ApplyToOthers action={action} client={client} since={editingFrom} />
        <TableLink action={action} />
      </div>
    );
  }

  return (
    <p className="mt-0.5 text-xs text-[#092E3F]/60">
      Playbook{' '}
      {r.kind === 'none' ? (
        <span className="text-[#c2453d]">not set up for {client}</span>
      ) : (
        <>
          <span className="text-[#092E3F]">{r.playbook}</span>
          {' · '}{r.kind === 'ours' ? 'Seculyze' : `${client}’s own`}
        </>
      )}
      {editable && (
        <>
          {' · '}
          <button onClick={() => { setEditingFrom(keyOf(r)); onReviewed?.(); }} className="font-medium text-[#1e7d8f] hover:text-[#092E3F] hover:underline">
            {r.kind === 'none' ? 'Choose' : 'Change'}
          </button>
        </>
      )}
    </p>
  );
}

/** The confirm step, in place of the close confirmation, for a contain action. */
export function PlaybookConfirm({ action, title, client, onCancel, onConfirm, Btn }: {
  action: ActionId;
  title: string;
  client: string;
  onCancel: () => void;
  onConfirm: () => void;
  /** The panel's own button, so this matches the cards around it. */
  Btn: (p: { primary?: boolean; onClick: () => void; children: React.ReactNode; disabled?: boolean }) => JSX.Element;
}) {
  const { statusOf } = usePlaybookInstalls();
  const r = statusOf(client, action);
  const [since] = useState(() => keyOf(r));

  return (
    <div className="mx-4 mb-2 px-3 py-2.5 rounded-[4px] border border-[var(--stroke)] bg-[#fafbfb] space-y-2">
      <p className="text-xs text-[#092E3F] leading-5">
        {r.kind === 'theirs' ? (
          <>{title} is mapped to {client}’s own playbook <span className="font-bold">{r.playbook}</span>. Is that the right one to run?</>
        ) : r.kind === 'ours' ? (
          <>{title} runs Seculyze’s playbook <span className="font-bold">{r.playbook}</span> in {client}’s Sentinel. Is that right?</>
        ) : (
          <>{title} isn’t set up for {client} yet. Choose the playbook to run it with.</>
        )}
      </p>
      <PlaybookMenu action={action} client={client} />
      <p className="text-[11px] text-[#092E3F]/60">{MAPPING_NOTE(client)}</p>
      <ApplyToOthers action={action} client={client} since={since} />
      <div className="flex items-center justify-end gap-2">
        <span className="flex-1"><TableLink action={action} /></span>
        <Btn onClick={onCancel}>Cancel</Btn>
        <Btn primary onClick={onConfirm} disabled={r.kind === 'none'}>Confirm and run</Btn>
      </div>
    </div>
  );
}

/**
 * What to say once it ran. Seculyze's playbook is ours, so its result can be
 * stated; a customer's own only reports that its run succeeded, so that is all
 * that is claimed for it.
 */
export function containDone(title: string, action: ActionId, client: string, statusOf: ReturnType<typeof usePlaybookInstalls>['statusOf']): string {
  const r = statusOf(client, action);
  if (r.kind === 'theirs') return `Approved · ran ${r.playbook} in Sentinel`;
  return `Approved · ${DONE[action] ?? `${title} done`}`;
}

const DONE: Partial<Record<ActionId, string>> = {
  'revoke-session': 'sessions revoked',
  'disable-user': 'user disabled',
  'reset-password': 'password reset',
  'isolate-device': 'device isolated',
  'quarantine-file': 'file quarantined',
  'quarantine-email': 'e-mail quarantined',
  'block-ip': 'IP blocked',
  'block-domain': 'domain blocked',
};
