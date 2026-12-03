import { useSyncExternalStore } from 'react';

// ─── Feature versions ────────────────────────────────────────────────────────
//
// Work that is designed and built but held back from the first release, so
// the first version ships simple and the next one is ready and waiting. Every
// switch is off by default — that is v1. The Backlog page (Backlog.tsx, with
// its content in backlogData.ts) turns them on and says what each one changes.
//
// Kept in the browser, so a switch stays where it was left across a refresh —
// a review can be set up once and presented. Nothing is shared between people.

export type FeatureKey = 'playbookOnIncident';

const DEFAULTS: Record<FeatureKey, boolean> = {
  /**
   * Choosing and confirming the playbook from the incident itself: the inline
   * Change menu on the incident panel, "Is this the right playbook?" before a
   * containment runs, the first-run pop-up on the incidents table, "apply to
   * the other customers" in the all-clients view, and "To confirm" on
   * Playbook Mapping.
   *
   * Off (v1): the incident panel only names the playbook, and Change opens
   * the Playbook Mapping page at that action.
   */
  playbookOnIncident: false,
};

interface State {
  flags: Record<FeatureKey, boolean>;
  /** Tag every v2 part of the interface, so a viewer can see what is new. */
  markers: boolean;
}

const STORAGE = 'seculyze.prototype.features';

function load(): State {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE) ?? 'null');
    if (saved) return { flags: { ...DEFAULTS, ...saved.flags }, markers: !!saved.markers };
  } catch { /* private window or blocked storage: start from v1 */ }
  return { flags: { ...DEFAULTS }, markers: false };
}

let state: State = load();
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const set = (next: State) => {
  state = next;
  try { localStorage.setItem(STORAGE, JSON.stringify(state)); } catch { /* keeps working, just not across a refresh */ }
  listeners.forEach(l => l());
};

/** Which v2 switches are on. Re-renders when one is flipped. */
export function useV2(): Record<FeatureKey, boolean> {
  return useSyncExternalStore(subscribe, () => state).flags;
}

export function useV2Markers(): boolean {
  return useSyncExternalStore(subscribe, () => state).markers;
}

export function setFeature(key: FeatureKey, on: boolean) {
  set({ ...state, flags: { ...state.flags, [key]: on } });
}

export function setV2Markers(on: boolean) {
  set({ ...state, markers: on });
}

/** Back to v1 everywhere. */
export function resetFeatures() {
  set({ flags: { ...DEFAULTS }, markers: state.markers });
}
