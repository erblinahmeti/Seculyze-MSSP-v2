import type { FeatureKey } from './features';

// ─── Backlog: what each version holds back, and what is next ─────────────────
//
// The content of the Backlog page. Every feature that gets cut down for a
// release gets a section here, so nothing designed is lost and anyone can see
// what the next version adds.
//
// An item is one of:
//   built  — designed and working, held back behind a version switch
//   idea   — agreed as worth doing, not built yet
//   parked — on hold until a decision is made
//
// A switch is a FeatureKey in features.ts. Add the key there, describe it in
// BACKLOG_SWITCHES, and list it on its feature's section.

export type Status = 'built' | 'idea' | 'parked';

export interface BacklogSwitch {
  title: string;
  /** One sentence: what turning it on adds. */
  summary: string;
  /** How it works with the switch off — the version shipping now. */
  v1: string[];
  /** What changes with it on. */
  v2: string[];
  /** Where to go to see the difference. Page keys as App.tsx routes them. */
  seeIt: { label: string; page: string }[];
}

export interface BacklogItem {
  title: string;
  status: Status;
  detail: string;
  /** Why it isn't in the current version. */
  held?: string;
  /** The switch that turns it on, for a built item. */
  flag?: FeatureKey;
}

export interface BacklogSection {
  feature: string;
  /** The current version, in a sentence or two. */
  now: string;
  switches: FeatureKey[];
  items: BacklogItem[];
}

export const BACKLOG_SWITCHES: Record<FeatureKey, BacklogSwitch> = {
  playbookOnIncident: {
    title: 'Choose the playbook on the incident',
    summary: 'Change and confirm the playbook from the incident itself, instead of on Playbook Mapping.',
    v1: [
      'The incident card names the playbook a containment runs.',
      'Change opens Playbook Mapping at that action.',
      'Run runs straight away. Not set up can’t run, and links to Playbook Mapping.',
      'The incidents table runs an action in one click, with no pop-up.',
      'Playbook Mapping has no “To confirm” column, filter or Confirm buttons.',
    ],
    v2: [
      'Change opens a menu on the card: Seculyze’s playbook or one of the customer’s own.',
      'Before a containment runs, the card asks “Is that the right one to run?”',
      'The first click on an action in the table asks “Which playbook should run?”, once per customer and action.',
      'In the all-clients view, a changed playbook can be applied to the other customers.',
      'Playbook Mapping counts the mappings nobody has confirmed, with Confirm buttons.',
    ],
    seeIt: [
      { label: 'Incidents (A)', page: 'incidents' },
      { label: 'Playbook Mapping', page: 'playbooks' },
    ],
  },
};

export const BACKLOG: BacklogSection[] = [
  {
    feature: 'Playbook Mapping',
    now: 'Each customer’s playbooks are mapped on one page, Playbook Mapping. Incidents only name the playbook an action runs, and link to that page to change it.',
    switches: ['playbookOnIncident'],
    items: [
      {
        title: 'Change the playbook from the incident',
        status: 'built',
        flag: 'playbookOnIncident',
        detail: 'Change opens a menu on the incident card, with Seculyze’s playbook and the customer’s own. Picking one updates the customer’s mapping, so automations use it too.',
        held: 'The first version keeps all mapping on one page, so there is one place to learn and to trust.',
      },
      {
        title: 'Confirm the playbook before a containment runs',
        status: 'built',
        flag: 'playbookOnIncident',
        detail: 'Before Run, the card asks whether the mapped playbook is the right one, with Confirm and run. It isn’t asked again once the analyst has opened Change on that card, or the mapping is confirmed.',
      },
      {
        title: 'First-run pop-up on the incidents table',
        status: 'built',
        flag: 'playbookOnIncident',
        detail: 'The first time an action is clicked in the table for a customer whose mapping nobody has confirmed, a pop-up asks which playbook should run. The analyst can change it, confirm it, or go to Playbook Mapping.',
      },
      {
        title: 'Apply a playbook choice to the other customers',
        status: 'built',
        flag: 'playbookOnIncident',
        detail: 'In the all-clients view, after a playbook is changed on an incident, the same choice is offered for the other customers: Seculyze’s playbook for all of them, or a customer’s own for the customers that have one with the same name.',
      },
      {
        title: '“To confirm” on Playbook Mapping',
        status: 'built',
        flag: 'playbookOnIncident',
        detail: 'Counts the mappings nobody has confirmed, with Confirm buttons for one customer or for all of them at once. A confirmed mapping doesn’t get the first-run pop-up or the confirm step.',
        held: 'With no pop-up or confirm step in v1, confirming would do nothing.',
      },
    ],
  },
];
