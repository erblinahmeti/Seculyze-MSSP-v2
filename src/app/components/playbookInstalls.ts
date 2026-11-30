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

// ─── the store ───────────────────────────────────────────────────────────────

const installed = new Set<string>();
const installing = new Map<string, { done: number; total: number }>();
let version = 0;
const listeners = new Set<() => void>();
const emit = () => { version++; listeners.forEach(l => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** Re-renders the caller whenever an install moves. */
export function usePlaybookInstalls() {
  useSyncExternalStore(subscribe, () => version);
  return { missingFor, progressOf, install };
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function isInstalled(tenant: string, playbook: string): boolean {
  return installed.has(`${tenant}::${playbook}`) || hash(`${tenant}::${playbook}`) % 5 !== 0;
}

export interface MissingPlaybook {
  playbook: string;
  /** The chosen customers that do not have it. */
  tenants: string[];
  /** How many customers the automation is scoped to, for "4 of 12". */
  of: number;
}

/** Every playbook the automation needs that some chosen customer lacks. */
function missingFor(f: Flow): MissingPlaybook[] {
  const scope = scopedTenants(f);
  if (!scope.length) return [];
  const needed = [...new Set(f.actions.map(a => playbookOf(a.action, a.param)).filter(Boolean) as string[])];
  return needed
    .map(playbook => ({ playbook, tenants: scope.filter(t => !isInstalled(t, playbook)), of: scope.length }))
    .filter(m => m.tenants.length > 0);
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
  emit();
  tenants.forEach((t, i) => {
    setTimeout(() => {
      installed.add(`${t}::${playbook}`);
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
