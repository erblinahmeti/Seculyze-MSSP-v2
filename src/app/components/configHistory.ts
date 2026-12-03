import { ITEMS, CLIENTS } from './configData';

// ─── Configuration change history ────────────────────────────────────────────
//
// Who turned which setting on or off, on which tenant, and when. Settings are
// changed in each tenant's own Sentinel workspace, not here, so in the product
// these come from that workspace's Azure activity log — the caller and the
// time of every write to the setting.
//
// Prototype data, generated from the settings themselves so the log always
// agrees with the table: every tenant a setting is missing on has a "turned
// off" as its latest change, and a share of the healthy ones were switched
// back on recently. Deterministic, so the same rows show on every load.

export interface ConfigChange {
  setting: string;
  tenant: string;
  /** The state it was changed to. */
  on: boolean;
  by: string; // email
  at: string; // ISO
}

// A small stable hash → [0, 1), so the mock is the same on every load.
const rand = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 100000) / 100000;
};

const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, '');

const MSSP_ANALYSTS = [
  'kristian@seculyze.com', 'lena.hoff@seculyze.com', 'sam.ortiz@seculyze.com', 'mia.schulz@seculyze.com',
];

const actor = (seed: string, tenant: string) => {
  const r = rand(`${seed}:who`);
  if (r < 0.55) return MSSP_ANALYSTS[Math.floor(rand(`${seed}:a`) * MSSP_ANALYSTS.length)];
  return r < 0.8 ? `it-admin@${slug(tenant)}.com` : `secops@${slug(tenant)}.com`;
};

// Fixed "now" so generated dates do not drift between loads.
const NOW = Date.parse('2026-11-25T17:30:00');
const minutesAgo = (m: number) => new Date(NOW - Math.round(m) * 60_000).toISOString().slice(0, 19);

function build(): ConfigChange[] {
  const out: ConfigChange[] = [];
  for (const item of ITEMS) {
    for (const tenant of CLIENTS) {
      const seed = `${item.key}:${tenant}`;
      const off = item.missing.includes(tenant);
      // Missing: always a latest "turned off". Healthy: ~1 in 8 was turned
      // back on recently; the rest have been on since onboarding.
      if (!off && rand(seed) > 0.12) continue;
      const latestAgo = 60 * 6 + rand(`${seed}:t`) * 60 * 24 * 55; // 6 h – 55 d
      out.push({ setting: item.key, tenant, on: !off, by: actor(`${seed}:1`, tenant), at: minutesAgo(latestAgo) });
      // About a third have an earlier change the other way.
      if (rand(`${seed}:prev`) < 0.35) {
        const prevAgo = latestAgo + 60 + rand(`${seed}:t2`) * 60 * 24 * 20;
        out.push({ setting: item.key, tenant, on: off, by: actor(`${seed}:2`, tenant), at: minutesAgo(prevAgo) });
      }
    }
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

/** Every change, newest first. */
export const CONFIG_CHANGES: ConfigChange[] = build();

/** Changes in scope — one setting, or all — newest first. */
export const changesFor = (tenants: string[], setting?: string) =>
  CONFIG_CHANGES.filter(c => tenants.includes(c.tenant) && (!setting || c.setting === setting));
