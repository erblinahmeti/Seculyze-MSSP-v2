import { useEffect, useRef, useState } from 'react';
import { Check, Download, Info, RotateCw } from 'lucide-react';
import { type Flow } from './flowRegister';
import { usePlaybookInstalls, namesOf, scopedTenants } from './playbookInstalls';

// ─── "Not installed for 4 customers — Install" ───────────────────────────────
//
// The suggestion to install a missing playbook, in the two places it can be
// acted on: under the action that needs it in the builder, and in the review
// before turning on. Both read the same store, so an install started in one
// shows its progress in the other.
//
// Grey, not amber. A missing playbook is something still to do, not a risk —
// amber stays kept for changes to customer systems with nobody approving.

/** The install button, its progress, and a short "Installed" once it is done. */
function InstallButton({ playbook, tenants }: { playbook: string; tenants: string[] }) {
  const { progressOf, install } = usePlaybookInstalls();
  const progress = progressOf(playbook);
  if (progress) {
    return (
      <span className="inline-flex items-center gap-1.5 h-7 px-2.5 text-xs text-[#5c707a] shrink-0">
        <RotateCw className="w-3.5 h-3.5 animate-spin" />
        Installing… {progress.done} of {progress.total}
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={e => { e.preventDefault(); e.stopPropagation(); install(playbook, tenants); }}
      className="inline-flex items-center gap-1.5 h-7 px-2.5 shrink-0 bg-white border border-[var(--stroke)] rounded-[4px]
                 text-xs font-medium text-[#1e7d8f] hover:bg-[#f1f8f9] hover:border-[#2A96A8]/40 transition-colors"
    >
      <Download className="w-3.5 h-3.5" />
      Install on {tenants.length} {tenants.length === 1 ? 'customer' : 'customers'}
    </button>
  );
}

/**
 * Keeps "Installed on 4 customers" on screen for a moment after the last one
 * finishes, so the note does not just vanish under the cursor.
 */
function useJustInstalled(playbook: string, missing: number) {
  const { progressOf } = usePlaybookInstalls();
  const running = !!progressOf(playbook);
  const total = useRef(0);
  const [done, setDone] = useState(0);
  useEffect(() => {
    if (running) { total.current = progressOf(playbook)!.total; return; }
    if (total.current && missing === 0) {
      setDone(total.current);
      total.current = 0;
      const t = setTimeout(() => setDone(0), 3000);
      return () => clearTimeout(t);
    }
  }, [running, missing]); // eslint-disable-line react-hooks/exhaustive-deps
  return done;
}

function Installed({ count }: { count: number }) {
  return (
    <span className="flex items-center gap-1.5 text-[11px] leading-4 text-[#2f7d52]">
      <Check className="w-3 h-3 shrink-0" />
      Installed on {count} {count === 1 ? 'customer' : 'customers'}
    </span>
  );
}

/** Under one action in the builder. Renders nothing when every customer has it. */
export function ActionPlaybookNote({ flow, playbook, className = '' }: {
  flow: Flow; playbook: string; className?: string;
}) {
  const { missingFor } = usePlaybookInstalls();
  const m = missingFor(flow).find(x => x.playbook === playbook);
  const justDone = useJustInstalled(playbook, m?.tenants.length ?? 0);

  if (!m) return justDone ? <span className={`block ${className}`}><Installed count={justDone} /></span> : null;

  return (
    <span className={`block ${className}`} onClick={e => e.preventDefault()}>
      <span className="flex items-start gap-1.5 text-[11px] leading-4 text-[#6b828c]">
        <Info className="w-3 h-3 shrink-0 mt-px" />
        <span>
          {playbook} isn’t installed for {m.tenants.length} of {m.of} customers — {namesOf(m.tenants)}.
          Install it before this can be turned on.
        </span>
      </span>
      <span className="block mt-1.5 ml-[18px]">
        <InstallButton playbook={playbook} tenants={m.tenants} />
      </span>
    </span>
  );
}

/**
 * The review's list of missing playbooks, one row each. Rows installed while
 * the review is open stay, ticked, so the list does not jump under the click.
 */
export function ReviewPlaybooks({ flow, label }: { flow: Flow; label: string }) {
  const { missingFor } = usePlaybookInstalls();
  const missing = missingFor(flow);
  const [seen, setSeen] = useState<Record<string, number>>({});
  useEffect(() => {
    setSeen(s => {
      const next = { ...s };
      missing.forEach(m => { next[m.playbook] = Math.max(next[m.playbook] ?? 0, m.tenants.length); });
      return next;
    });
  }, [missing.map(m => `${m.playbook}:${m.tenants.length}`).join('|')]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = Object.keys(seen);
  if (!rows.length) return null;

  const waiting = new Set(missing.flatMap(m => m.tenants)).size;
  return (
    <section>
      <p className={`${label} mb-2`}>
        {waiting === 0 ? 'Playbooks' : 'Playbooks to install first'}
      </p>
      <div className="border border-[var(--stroke)] rounded-[8px] divide-y divide-[var(--stroke)]">
        {rows.map(playbook => {
          const m = missing.find(x => x.playbook === playbook);
          return (
            <div key={playbook} className="flex items-center gap-3 px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-[#092E3F] truncate">{playbook}</p>
                <p className="text-xs text-[#6b828c] truncate">
                  {m ? `Not installed for ${namesOf(m.tenants)}` : `Installed for all ${scopedTenants(flow).length} customers`}
                </p>
              </div>
              {m ? <InstallButton playbook={playbook} tenants={m.tenants} /> : (
                <span className="inline-flex items-center gap-1 text-xs text-[#2f7d52] shrink-0">
                  <Check className="w-3.5 h-3.5" />Installed
                </span>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
