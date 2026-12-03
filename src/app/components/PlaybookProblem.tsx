import { AlertTriangle, ExternalLink, RefreshCw, RotateCw } from 'lucide-react';
import { toast } from 'sonner@2.0.3';
import { type ActionId } from './flowRegister';
import { connectionOf, playbookUrl, usePlaybookInstalls, type Problem } from './playbookInstalls';
import { useWorkspace } from './WorkspaceContext';

// ─── A playbook that is set up but can't run ─────────────────────────────────
//
// Why, in a line, what to change, and a link straight to the playbook in
// Sentinel. Used wherever a playbook would be run or relied on: the Playbook
// Mapping page, an automation's actions and its review, and a containment on
// an incident.
//
// Seculyze can't fix any of these itself — the playbook lives in the
// customer's own Azure and is changed there. So the row takes you to it, and
// "Check again" looks once you're back. The problems are in playbookInstalls.ts.

export const PROBLEM_LABEL: Record<Problem, string> = {
  permissions: 'Missing permissions',
  connection: 'Invalid connection',
  disabled: 'Turned off',
};

/** "3 missing permissions, 1 invalid connection" — what the problems are, counted. */
export function problemSummary(ps: Problem[]): string {
  return (['permissions', 'connection', 'disabled'] as Problem[])
    .map(k => [k, ps.filter(p => p === k).length] as const)
    .filter(([, n]) => n)
    .map(([k, n]) => `${n} ${k === 'connection' && n > 1 ? 'invalid connections' : PROBLEM_LABEL[k].toLowerCase()}`)
    .join(', ');
}

/** What to change in Sentinel, in one sentence. */
function whatToDo(p: Problem, rg: string, conn: string) {
  return p === 'permissions'
    ? <>Sentinel isn’t allowed to run playbooks in {rg}. Give it access under Settings → Playbook permissions.</>
    : p === 'connection'
      ? <>Its {conn} connection isn’t authorised any more. Open the playbook and sign the connection in again.</>
      : <>The Logic App is turned off. Open the playbook and enable it.</>;
}

const AMBER = 'text-[#9a6212]';
const SMALL_BTN = 'inline-flex items-center gap-1 h-6 px-2 rounded-[4px] border border-[#e8d3ad] bg-white ' +
  'text-[11px] font-medium text-[#9a6212] hover:border-[#c07d1e] transition-colors';

/** "Nike’s" or, in the single-tenant app, "your". */
const useWhere = (tenant: string, single?: boolean) => {
  const ws = useWorkspace();
  return (single ?? ws.single) ? 'your' : `${tenant}’s`;
};

/** Why a mapped playbook can't run, and the way to it. Renders nothing when it can. */
export function PlaybookProblem({ tenant, action, playbook, single }: {
  tenant: string; action: ActionId; playbook: string;
  /** The single-tenant app: "your Sentinel", never the tenant's name. Defaults to the workspace. */
  single?: boolean;
}) {
  const { problemOf, isChecking, markOpened, recheck } = usePlaybookInstalls();
  const where = useWhere(tenant, single);
  const p = problemOf(tenant, playbook);
  if (!p) return null;
  const busy = isChecking(tenant, playbook);
  const rg = `rg-sentinel-${tenant.replace(/[^A-Za-z0-9]/g, '').toLowerCase()}`;

  return (
    // Wraps: where it's narrow (the incident panel) the buttons go under the
    // text rather than squeezing it to a word a line.
    <div className="flex flex-wrap items-start gap-x-2 gap-y-1.5 px-2.5 py-1.5 rounded-[4px] bg-[#fdf6e9] text-[11px] leading-4"
      onClick={e => e.stopPropagation()}>
      <span className="flex-1 min-w-[220px] flex items-start gap-2">
        <AlertTriangle className="w-3.5 h-3.5 mt-[1px] shrink-0 text-[#c07d1e]" />
        <p className="flex-1 min-w-0 text-[#5c4a2a]">
          <span className={`font-semibold ${AMBER}`}>{PROBLEM_LABEL[p]}.</span> {whatToDo(p, rg, connectionOf(action))}
        </p>
      </span>
      <span className="shrink-0 ml-auto flex items-center gap-1.5">
        <a
          href={playbookUrl(tenant, playbook)}
          target="_blank"
          rel="noreferrer"
          onClick={() => markOpened(tenant, playbook)}
          title={`Open ${playbook} in ${where} Sentinel to fix it`}
          className={SMALL_BTN}
        >
          Open in Sentinel <ExternalLink className="w-3 h-3" />
        </a>
        {busy ? (
          <span className="inline-flex items-center gap-1 h-6 px-1 text-[#5c707a]">
            <RotateCw className="w-3 h-3 animate-spin" /> Checking…
          </span>
        ) : (
          <button
            type="button"
            className={SMALL_BTN}
            title="Look at the playbook again, once it's been fixed in Sentinel"
            onClick={async () => {
              const { fixed } = await recheck([{ tenant, playbook }]);
              if (fixed) toast.success(`${playbook} can run now`);
              else toast.error('Still can’t run', { description: `Fix it in ${where} Sentinel, then check again.` });
            }}
          >
            Check again
          </button>
        )}
      </span>
    </div>
  );
}

/**
 * Checks every playbook in the list again — for after a batch was fixed in
 * Sentinel. Renders nothing when none of them has a problem.
 */
export function CheckAgainButton({ items, size = 'md', plain = false }: {
  items: { tenant: string; playbook: string }[];
  /** 'sm' matches the builder's and review's h-7 buttons. */
  size?: 'sm' | 'md';
  /**
   * Teal like the builder's Install, not amber: in the automation builder
   * amber is kept for changes to customer systems with nobody approving.
   */
  plain?: boolean;
}) {
  const { problemOf, isChecking, recheck } = usePlaybookInstalls();
  const todo = items.filter(i => problemOf(i.tenant, i.playbook));
  if (!todo.length) return null;
  const busy = todo.every(i => isChecking(i.tenant, i.playbook));
  const sizing = size === 'sm' ? 'h-7 px-2.5 rounded-[4px]' : 'h-8 px-3 rounded-[8px]';
  if (busy) {
    return (
      <span className={`inline-flex items-center gap-1.5 ${sizing} shrink-0 text-xs text-[#5c707a]`}>
        <RotateCw className="w-3.5 h-3.5 animate-spin" /> Checking…
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={async e => {
        e.preventDefault(); e.stopPropagation();
        const { fixed, still } = await recheck(todo);
        if (!fixed) toast.error(`${still === 1 ? 'It still can’t' : `All ${still} still can’t`} run`, { description: 'Fix them in Sentinel, then check again.' });
        else if (still) toast(`${fixed} can run now · ${still} still can’t`);
        else toast.success(`All ${fixed} can run now`);
      }}
      title="Look at these playbooks again, once they've been fixed in Sentinel"
      className={`inline-flex items-center gap-1.5 shrink-0 bg-white border text-xs font-medium transition-colors ${
        plain
          ? 'border-[var(--stroke)] text-[#1e7d8f] hover:bg-[#f1f8f9] hover:border-[#2A96A8]/40'
          : 'border-[#e8d3ad] text-[#9a6212] hover:border-[#c07d1e]'} ${sizing}`}
    >
      <RefreshCw className="w-3.5 h-3.5" /> Check {todo.length === 1 ? 'again' : `all ${todo.length} again`}
    </button>
  );
}
