import { useSyncExternalStore } from 'react';
import { type ActionId, type Flow } from './flowRegister';
import { PLAYBOOK_BY_ID } from './sentinelPlaybooks';
import { parseSelection, meansAll } from './MultiSelect';
import { TENANTS } from './tenants';

// ─── Which customers have which playbook ─────────────────────────────────────
//
// Every action that reaches into Sentinel runs a playbook, and a playbook runs
// in the customer's own workspace — so it has to be installed there first. Out
// of sixty workspaces some will be missing one: onboarded last week, cleaned
// up by their own admin, never had that connector. An automation that names
// those customers would be switched on and then quietly do nothing for them.
//
// So the builder and the review check the chosen customers against the
// playbooks the chosen actions need, and offer to install the missing ones
// from here, in one click, instead of sending someone to sixty Sentinel
// Content hubs.
//
// An automation cannot be turned on until every chosen customer has every
// playbook it needs. The other answer — turn it on and skip the customers
// still missing one, letting them join once installed — was built and
// presented, and turned down: an automation that is "on" but silently not
// running for some customers is the thing this check exists to prevent.
//
// A customer may already have a playbook of their own that does the job —
// their SOC built "Contoso-IsolateHost" years ago and wants it used. So each
// Seculyze action resolves, per customer, to one of three:
//
//   ours    — Seculyze's playbook, installed in their workspace
//   theirs  — mapped to one of the customer's own playbooks
//   none    — not set up; an automation using it cannot be turned on
//
// A mapping is per customer and per action, set once on the Playbooks tab,
// and every automation uses it. Run Sentinel playbook names one playbook
// outright, so it is install-only — there is nothing to map it to.
//
// The install state is mock: a stable hash decides who is missing what, about
// one workspace in five, so the same customers are missing the same playbook
// every time the page loads. Installs made here last for the session.

/**
 * The playbook behind each built-in action that runs in Sentinel. Run Sentinel
 * playbook names its own; the Seculyze actions need nothing installed. Names
 * follow the Microsoft Sentinel solutions — the ones in the dev workspace are
 * the same names as sentinelPlaybooks.ts.
 */
const ACTION_PLAYBOOK: Partial<Record<ActionId, string>> = {
  'revoke-session':   'Revoke-EntraIDSignInSessions-incident',
  'disable-user':     'Block-EntraIDUser-Incident',
  'reset-password':   'Reset-EntraIDPassword-IncidentTrigger',
  'isolate-device':   'Isolate-MDEMachine',
  'quarantine-file':  'Restrict-MDEFileHash',
  'quarantine-email': 'Quarantine-MDOEmail-Incident',
  'block-ip':         'Restrict-MDEIPAddress',
  'block-domain':     'Restrict-MDEDomain',
  'send-email':       'Send-basic-email',
};

export const MAPPABLE_ACTIONS = Object.keys(ACTION_PLAYBOOK) as ActionId[];

/** Seculyze's own playbook for an action that can be mapped. */
export const ourPlaybookOf = (action: ActionId) => ACTION_PLAYBOOK[action]!;

/**
 * The incidents table names its actions its own way ("Block user",
 * "Revoke sessions"); these are the Seculyze actions they run.
 */
export const TABLE_ACTION: Record<string, ActionId> = {
  isolate: 'isolate-device',
  'block-user': 'disable-user',
  disable: 'disable-user',
  revoke: 'revoke-session',
  'block-ip': 'block-ip',
};

/** The playbook one action needs, or null for one that needs none (or none picked yet). */
export function playbookOf(action: ActionId, param?: string): string | null {
  if (action === 'run-playbook') return param ? PLAYBOOK_BY_ID[param]?.name ?? null : null;
  return ACTION_PLAYBOOK[action] ?? null;
}

/** The customers an automation is scoped to. None chosen yet is none, not all. */
export function scopedTenants(f: Flow): string[] {
  const c = f.conditions.find(x => x.id === 'customers');
  if (!c || !c.value.trim()) return [];
  return meansAll(c.value) ? TENANTS : parseSelection(c.value);
}

// ─── the customers' own playbooks (mock) ─────────────────────────────────────
//
// What a customer's SOC might have built for each job, plus the unrelated ones
// every workspace collects. Each customer gets a stable handful, some prefixed
// with their own name the way in-house playbooks usually are.

const THEIR_OWN: Partial<Record<ActionId, string[]>> = {
  'revoke-session':   ['Revoke-UserSessions', 'Kill-AllSessions'],
  'disable-user':     ['Disable-ADAccount', 'Block-UserSignIn'],
  'reset-password':   ['Force-PasswordReset'],
  'isolate-device':   ['IsolateHost', 'Contain-Endpoint'],
  'quarantine-file':  ['Block-FileHash'],
  'quarantine-email': ['Purge-PhishingMail', 'Quarantine-Message'],
  'block-ip':         ['Block-IP-Firewall', 'Add-IPToBlocklist'],
  'block-domain':     ['Block-DomainProxy'],
  'send-email':       ['Notify-SOC-Mail'],
};
const UNRELATED = ['Enrich-IP-VirusTotal', 'Create-ServiceNowTicket', 'Post-To-Teams', 'Tag-VIPUser', 'Get-UserManager'];

const slug = (t: string) => t.replace(/[^A-Za-z0-9]/g, '');

/** The playbooks a customer has in their own workspace that a flow could call. */
export function theirPlaybooksOf(tenant: string): string[] {
  const own = Object.entries(THEIR_OWN).flatMap(([a, names]) =>
    names!.filter((_, i) => hash(`${tenant}:${a}:${i}`) % 3 === 0)
      .map(n => (hash(`${tenant}:${n}`) % 2 ? `${slug(tenant)}-${n}` : n)));
  const other = UNRELATED.filter(n => hash(`${tenant}:${n}`) % 2 === 0);
  return [...new Set([...own, ...other])].sort((a, b) => a.localeCompare(b));
}

/**
 * Where a customer missing ours already pointed the action at their own — the
 * starting state, so the page opens with all three kinds in it. About half of
 * the customers without ours have one mapped; the rest are not set up.
 */
function initialTheirs(tenant: string, action: ActionId): string | null {
  if (hash(`${tenant}:${action}:mapped`) % 2) return null;
  const names = THEIR_OWN[action] ?? [];
  const theirs = theirPlaybooksOf(tenant);
  return theirs.find(n => names.some(x => n.endsWith(x))) ?? theirs[0] ?? null;
}

// ─── opening the Playbooks tab from somewhere else ───────────────────────────
//
// An incident links to the Playbooks table at one action. The page lives on
// another route, so the link leaves a note here and the flows page picks it
// up when it mounts — rather than threading a new parameter through the app's
// router for one link.

let wantedAction: ActionId | null = null;
export function requestPlaybooks(action: ActionId) { wantedAction = action; }
/** Read once: the action the Playbooks tab should open at, if one was asked for. */
export function takeRequestedPlaybooks(): ActionId | null {
  const a = wantedAction;
  wantedAction = null;
  return a;
}

// ─── the store ───────────────────────────────────────────────────────────────

const installed = new Set<string>();
const installing = new Map<string, { done: number; total: number }>();
/** Each customer still waiting in a running install, for its own row. */
const pending = new Set<string>();
/** Customers pointed at their own playbook on the page this session. */
const mapped = new Map<string, string>();
/** Customers moved off their starting mapping, so it does not come back. */
const cleared = new Set<string>();
/**
 * Mappings a person has looked at and accepted — on the Playbooks page, in the
 * first-run pop-up on the incidents table, or by choosing a playbook anywhere.
 * Until then an action asks which playbook it should run the first time it is
 * used for that customer. Seculyze's default and the starting mappings are
 * unconfirmed: nobody chose them.
 */
const confirmed = new Set<string>();
let version = 0;
const listeners = new Set<() => void>();
const emit = () => { version++; listeners.forEach(l => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** Re-renders the caller whenever an install moves or a mapping changes. */
export function usePlaybookInstalls() {
  useSyncExternalStore(subscribe, () => version);
  return {
    missingFor, progressOf, install, statusOf, mapTo, switchToOurs, isPending, sameNameElsewhere, mapEach,
    isConfirmed, confirm,
  };
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function isInstalled(tenant: string, playbook: string): boolean {
  return installed.has(`${tenant}::${playbook}`) || hash(`${tenant}::${playbook}`) % 5 !== 0;
}

export type Resolution =
  | { kind: 'ours'; playbook: string }
  | { kind: 'theirs'; playbook: string }
  | { kind: 'none' };

/** What an action runs for one customer. */
function statusOf(tenant: string, action: ActionId): Resolution {
  const key = `${tenant}::${action}`;
  const ours = ourPlaybookOf(action);
  const choice = mapped.get(key);
  if (choice) return { kind: 'theirs', playbook: choice };
  if (isInstalled(tenant, ours)) return { kind: 'ours', playbook: ours };
  if (!cleared.has(key)) {
    const theirs = initialTheirs(tenant, action);
    if (theirs) return { kind: 'theirs', playbook: theirs };
  }
  return { kind: 'none' };
}

function mapTo(tenant: string, action: ActionId, playbook: string) {
  mapped.set(`${tenant}::${action}`, playbook);
  confirmed.add(`${tenant}::${action}`);
  emit();
}

function isConfirmed(tenant: string, action: ActionId) {
  return confirmed.has(`${tenant}::${action}`);
}

/** Accept what the action resolves to now, for these customers. */
function confirm(tenants: string[], action: ActionId) {
  tenants.forEach(t => confirmed.add(`${t}::${action}`));
  emit();
}

/** Several customers at once, each to its own playbook — "apply to all". */
function mapEach(action: ActionId, pairs: { tenant: string; playbook: string }[]) {
  pairs.forEach(p => { mapped.set(`${p.tenant}::${action}`, p.playbook); confirmed.add(`${p.tenant}::${action}`); });
  emit();
}

/**
 * The name a playbook has without the customer's prefix — "Nike-IsolateHost"
 * and "IsolateHost" are the same playbook deployed two ways.
 */
export const baseName = (tenant: string, playbook: string) =>
  playbook.startsWith(`${slug(tenant)}-`) ? playbook.slice(slug(tenant).length + 1) : playbook;

/**
 * Other customers with a playbook of the same name, prefixed or not, that the
 * action is not already pointed at. What "apply to all" can honestly offer
 * for a customer's own playbook: the rest have nothing by that name.
 */
function sameNameElsewhere(action: ActionId, fromTenant: string, playbook: string, among: string[]) {
  const base = baseName(fromTenant, playbook);
  return among
    .filter(t => t !== fromTenant)
    .map(t => ({ tenant: t, playbook: theirPlaybooksOf(t).find(p => baseName(t, p) === base) }))
    .filter((x): x is { tenant: string; playbook: string } => !!x.playbook)
    .filter(x => { const r = statusOf(x.tenant, action); return !(r.kind === 'theirs' && r.playbook === x.playbook); });
}

/** Back to Seculyze's — installing it first where it is not there yet. */
function switchToOurs(tenants: string[], action: ActionId) {
  tenants.forEach(t => { mapped.delete(`${t}::${action}`); cleared.add(`${t}::${action}`); confirmed.add(`${t}::${action}`); });
  const ours = ourPlaybookOf(action);
  const need = tenants.filter(t => !isInstalled(t, ours));
  emit();
  install(ours, need);
}

export interface MissingPlaybook {
  /** The action, when it is one that can be mapped to the customer's own. */
  action?: ActionId;
  /** Seculyze's playbook for it — or, for Run Sentinel playbook, the one picked. */
  playbook: string;
  /** The chosen customers it is not set up for. */
  tenants: string[];
  /** How many customers the automation is scoped to, for "4 of 12". */
  of: number;
}

/** Every action the automation has that is not set up for some chosen customer. */
function missingFor(f: Flow): MissingPlaybook[] {
  const scope = scopedTenants(f);
  if (!scope.length) return [];
  const out: MissingPlaybook[] = [];
  const seen = new Set<string>();
  for (const a of f.actions) {
    const playbook = playbookOf(a.action, a.param);
    if (!playbook || seen.has(playbook)) continue;
    seen.add(playbook);
    const mappable = a.action !== 'run-playbook';
    const tenants = mappable
      ? scope.filter(t => statusOf(t, a.action).kind === 'none')
      : scope.filter(t => !isInstalled(t, playbook));
    if (tenants.length) out.push({ action: mappable ? a.action : undefined, playbook, tenants, of: scope.length });
  }
  return out;
}

function isPending(tenant: string, playbook: string) {
  return pending.has(`${tenant}::${playbook}`);
}

function progressOf(playbook: string) {
  return installing.get(playbook);
}

/**
 * Installs a playbook on the given customers' workspaces. Mock: one workspace
 * every few hundred milliseconds, capped so a long list still finishes in
 * about three seconds.
 */
function install(playbook: string, tenants: string[]) {
  if (installing.has(playbook) || !tenants.length) return;
  const step = Math.min(450, 3000 / tenants.length);
  installing.set(playbook, { done: 0, total: tenants.length });
  tenants.forEach(t => pending.add(`${t}::${playbook}`));
  emit();
  tenants.forEach((t, i) => {
    setTimeout(() => {
      installed.add(`${t}::${playbook}`);
      pending.delete(`${t}::${playbook}`);
      const done = i + 1;
      if (done === tenants.length) installing.delete(playbook);
      else installing.set(playbook, { done, total: tenants.length });
      emit();
    }, step * (i + 1));
  });
}

/** "Nike, Puma and 3 more" — names enough to recognise, not a paragraph. */
export function namesOf(tenants: string[], show = 3): string {
  if (tenants.length <= show) {
    return tenants.length <= 1 ? tenants.join('')
      : `${tenants.slice(0, -1).join(', ')} and ${tenants[tenants.length - 1]}`;
  }
  return `${tenants.slice(0, show).join(', ')} and ${tenants.length - show} more`;
}
