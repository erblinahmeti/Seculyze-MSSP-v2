// ─── Log sources ─────────────────────────────────────────────────────────────
//
// What Calibrate's Log Sources score has been scoring: whether a workspace
// collects the sources its detections depend on, and whether it pays for the
// ones nothing reads.
//
// Three values, as the product shows them. Only two ever need attention:
//
//   high   — detection-critical. Analytics rules and MITRE coverage depend on
//            it, so disabled is a gap → "Enable manually".
//   medium — useful context either way; never flagged.
//   low    — operational or verbose data with little or no detection use, so
//            enabled is money spent on nothing → "Disable manually".
//
// Prototype only: per-tenant state and volumes are derived deterministically
// from the tenant name, so the same tenant always shows the same picture.

export type Tier = 'high' | 'medium' | 'low';

/** What the workspace is actually doing with a source. */
export type SourceState = 'on' | 'off';

export interface LogSourceDef {
  id: string;
  /** The Sentinel data connector it arrives through. */
  connector: string;
  /** The Log Analytics table it lands in. */
  table: string;
  tier: Tier;
  /** Why it is in its tier — read before acting. */
  why: string;
  /** Typical 30-day volume in GB for a mid-size workspace. */
  gb: number;
  /** Ingestion that Sentinel does not bill for. */
  free?: boolean;
  /** Enabled analytics rules that query this table. */
  rules: number;
  /** MITRE ATT&CK techniques those rules cover. */
  techniques: number;
  tactics: string[];
  /** MITRE ATT&CK data sources the table maps to, e.g. "DS0028: Logon Session". */
  mitre: string[];
  /** The fix, in words, when this source needs attention. */
  remedy?: string;
}

/** Analytics-tier ingestion, € per GB. */
export const PRICE_PER_GB = 4.96;

/**
 * Points out of SCORE_MAX. High-value sources carry most of the weight —
 * a detection gap costs more than a line on the bill.
 */
export const SCORE_MAX = 80;

export const SOURCES: LogSourceDef[] = [
  // ── High value ──
  {
    id: 'signin', connector: 'Microsoft Entra ID', table: 'SigninLogs', tier: 'high',
    why: 'Every interactive sign-in. Password spray, impossible travel, MFA fatigue and most identity detections read this table.',
    gb: 140, rules: 38, techniques: 21,
    tactics: ['Initial Access', 'Credential Access', 'Defense Evasion', 'Persistence'], mitre: ['DS0028: Logon Session', 'DS0002: User Account'],
  },
  {
    id: 'audit', connector: 'Microsoft Entra ID', table: 'AuditLogs', tier: 'high',
    why: 'Directory changes: role assignments, app consent grants, Conditional Access edits. The trail an attacker leaves when they make themselves stay.',
    gb: 35, rules: 24, techniques: 14,
    tactics: ['Persistence', 'Privilege Escalation', 'Defense Evasion'], mitre: ['DS0002: User Account', 'DS0026: Active Directory', 'DS0036: Group', 'DS0025: Cloud Service'],
  },
  {
    id: 'noninteractive', connector: 'Microsoft Entra ID', table: 'AADNonInteractiveUserSignInLogs', tier: 'high',
    why: 'Token refreshes and sign-ins made by apps on a user\'s behalf. Token replay and stolen refresh tokens only show up here.',
    gb: 310, rules: 9, techniques: 6,
    tactics: ['Credential Access', 'Initial Access'], mitre: ['DS0028: Logon Session'],
  },
  {
    id: 'spsignin', connector: 'Microsoft Entra ID', table: 'AADServicePrincipalSignInLogs', tier: 'high',
    why: 'Sign-ins by service principals and workload identities, which have no MFA and are a favourite way back in.',
    gb: 22, rules: 7, techniques: 5,
    tactics: ['Persistence', 'Initial Access'], mitre: ['DS0028: Logon Session', 'DS0002: User Account'],
  },
  {
    id: 'office', connector: 'Microsoft 365', table: 'OfficeActivity', tier: 'high',
    why: 'Exchange, SharePoint and Teams activity. Inbox forwarding rules, mass downloads and mailbox access by other users.',
    gb: 120, rules: 31, techniques: 17,
    tactics: ['Collection', 'Exfiltration', 'Persistence'], mitre: ['DS0015: Application Log', 'DS0022: File', 'DS0010: Cloud Storage'],
  },
  {
    id: 'activity', connector: 'Azure Activity', table: 'AzureActivity', tier: 'high', free: true,
    why: 'Control-plane operations on every subscription: who deleted, created or opened up what. Free to ingest.',
    gb: 8, rules: 19, techniques: 11,
    tactics: ['Impact', 'Persistence', 'Defense Evasion'], mitre: ['DS0025: Cloud Service', 'DS0030: Instance', 'DS0010: Cloud Storage', 'DS0020: Snapshot'],
  },
  {
    id: 'secevent', connector: 'Windows Security Events via AMA', table: 'SecurityEvent', tier: 'high',
    why: 'Logons, process creation and privilege use on Windows servers. Lateral movement and credential theft detections depend on it.',
    gb: 1400, rules: 46, techniques: 29,
    tactics: ['Execution', 'Lateral Movement', 'Credential Access', 'Privilege Escalation'], mitre: ['DS0028: Logon Session', 'DS0009: Process', 'DS0002: User Account', 'DS0019: Service', 'DS0024: Windows Registry'],
  },
  {
    id: 'xdr', connector: 'Microsoft Defender XDR', table: 'DeviceProcessEvents', tier: 'high',
    why: 'Endpoint process telemetry from Defender for Endpoint. Hunting and custom detections on endpoints start here.',
    gb: 620, rules: 27, techniques: 24,
    tactics: ['Execution', 'Defense Evasion', 'Discovery'], mitre: ['DS0009: Process', 'DS0017: Command'],
  },
  {
    id: 'alerts', connector: 'Microsoft Defender for Cloud', table: 'SecurityAlert', tier: 'high', free: true,
    why: 'Alerts raised by Defender products. Without it, incidents from those products never reach Sentinel. Free to ingest.',
    gb: 2, rules: 12, techniques: 8,
    tactics: ['Multiple'], mitre: [],
  },
  {
    id: 'ti', connector: 'Threat Intelligence', table: 'ThreatIntelIndicators', tier: 'high',
    why: 'Indicators of compromise. Every "TI map" rule matches traffic and sign-ins against this table.',
    gb: 4, rules: 15, techniques: 9,
    tactics: ['Command and Control', 'Initial Access'], mitre: ['DS0038: Domain Name', 'DS0029: Network Traffic'],
  },
  {
    id: 'dns', connector: 'Windows DNS Events via AMA', table: 'ASimDnsActivityLogs', tier: 'high',
    why: 'DNS queries from your resolvers. Beaconing, DGA domains and DNS tunnelling are found here.',
    gb: 260, rules: 11, techniques: 7,
    tactics: ['Command and Control', 'Exfiltration'], mitre: ['DS0029: Network Traffic', 'DS0038: Domain Name'],
  },

  // ── Medium value ──
  {
    id: 'managedidentity', connector: 'Microsoft Entra ID', table: 'AADManagedIdentitySignInLogs', tier: 'medium',
    why: 'Sign-ins by managed identities. Rarely abused on their own, but useful context when an Azure resource is compromised.',
    gb: 6, rules: 5, techniques: 3,
    tactics: ['Persistence'], mitre: ['DS0028: Logon Session', 'DS0002: User Account'],
  },
  {
    id: 'alertevidence', connector: 'Microsoft Defender XDR', table: 'AlertEvidence', tier: 'medium',
    why: 'The files, processes and accounts attached to Defender alerts. Enriches investigations more than it drives detections.',
    gb: 12, rules: 3, techniques: 2,
    tactics: ['Multiple'], mitre: [],
  },
  {
    id: 'syslog', connector: 'Syslog via AMA', table: 'Syslog', tier: 'medium',
    why: 'Linux system and auth logs. Worth keeping where Linux servers hold sensitive workloads; noisy where they do not.',
    gb: 180, rules: 8, techniques: 6,
    tactics: ['Execution', 'Persistence'], mitre: ['DS0015: Application Log', 'DS0009: Process'],
  },

  // ── Low value ──
  {
    id: 'firewall', connector: 'Common Event Format (CEF) via AMA', table: 'CommonSecurityLog', tier: 'low',
    why: 'Firewall traffic logs. High volume, low detection value; the few rules that read it work just as well from the data lake tier.',
    gb: 900, rules: 6, techniques: 4,
    tactics: ['Command and Control'], mitre: ['DS0029: Network Traffic'],
    remedy: 'Move to data lake',
  },
  {
    id: 'perf', connector: 'Azure Monitor Agent', table: 'Perf', tier: 'low',
    why: 'Performance counters — CPU, memory, disk. Useful to operations, read by no security detection.',
    gb: 190, rules: 0, techniques: 0, tactics: [], mitre: ['DS0013: Sensor Health'],
  },
  {
    id: 'container', connector: 'Azure Kubernetes Service', table: 'ContainerLogV2', tier: 'low',
    why: 'Application stdout from containers. Verbose, unstructured, and outside the scope of any built-in detection.',
    gb: 340, rules: 0, techniques: 0, tactics: [], mitre: ['DS0032: Container', 'DS0015: Application Log'],
  },
  {
    id: 'apptraces', connector: 'Application Insights', table: 'AppTraces', tier: 'low',
    why: 'Developer trace logging. Belongs in the application\'s own workspace, not the security one.',
    gb: 210, rules: 0, techniques: 0, tactics: [], mitre: ['DS0015: Application Log'],
  },
  {
    id: 'metrics', connector: 'Azure Diagnostics', table: 'AzureMetrics', tier: 'low',
    why: 'Platform metrics for Azure resources. Already available in Azure Monitor at no ingestion cost.',
    gb: 60, rules: 0, techniques: 0, tactics: [], mitre: [],
  },
  {
    id: 'storage', connector: 'Azure Storage', table: 'StorageBlobLogs', tier: 'low',
    why: 'Every blob read and write. One rule reads it; the rest is noise at analytics-tier prices.',
    gb: 150, rules: 1, techniques: 1,
    tactics: ['Exfiltration'], mitre: ['DS0010: Cloud Storage'],
    remedy: 'Move to data lake',
  },
  {
    id: 'iis', connector: 'IIS logs via AMA', table: 'W3CIISLog', tier: 'low',
    why: 'Web server access logs. Mostly duplicated by WAF and Application Gateway logs where those are in place.',
    gb: 95, rules: 2, techniques: 2,
    tactics: ['Initial Access'], mitre: ['DS0015: Application Log'],
  },
];

const HIGH = SOURCES.filter(s => s.tier === 'high');
const LOW = SOURCES.filter(s => s.tier === 'low');
// Everything sums to SCORE_MAX: 11 × 6 + 7 × 2 = 80. Medium is never wrong,
// so it carries no points.
const WEIGHT: Record<Tier, number> = {
  high: 6,
  medium: 0,
  low: (SCORE_MAX - HIGH.length * 6) / LOW.length,
};

/** A small stable hash, so a tenant's picture never changes between loads. */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export interface TenantSource extends LogSourceDef {
  state: SourceState;
  /** This workspace's 30-day volume, or what it would be when on. */
  tenantGb: number;
  /** $ per month at that volume. Zero for free tables. */
  monthly: number;
  /** "24 Nov 2026". */
  lastReceived: string;
  /** Nothing has arrived for a long time — a disabled source's last data. */
  stale: boolean;
}

const fmtDate = (d: Date) =>
  d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return fmtDate(d);
};

/** What a re-check stamps on a source that has just started receiving data. */
export const today = () => fmtDate(new Date());

/** True when the source is where it should be — no attention needed. */
export const healthy = (s: { tier: Tier; state: SourceState }) =>
  s.tier === 'high' ? s.state === 'on' : s.tier === 'low' ? s.state === 'off' : true;

export function sourcesFor(tenant: string): TenantSource[] {
  // Workspaces differ in size; this keeps a small tenant's bill small.
  const scale = 0.55 + (hash(tenant) % 100) / 95;
  return SOURCES.map(s => {
    const h = hash(`${tenant}:${s.id}`) % 100;
    const state: SourceState =
      s.tier === 'high' ? (h < 20 ? 'off' : 'on')
      : s.tier === 'medium' ? (h < 70 ? 'on' : 'off')
      : (h < 45 ? 'on' : 'off');
    const tenantGb = Math.max(1, Math.round(s.gb * scale));
    // Enabled tables received data today or in the last few days; disabled
    // ones stopped months ago.
    const lastReceived = state === 'on'
      ? daysAgo(h % 4 === 0 ? h % 6 : 0)
      : daysAgo(60 + (h * 7) % 300);
    return {
      ...s,
      state,
      tenantGb,
      monthly: s.free ? 0 : Math.round(tenantGb * PRICE_PER_GB),
      lastReceived,
      stale: state === 'off',
    };
  });
}

export function scoreOf(list: { tier: Tier; state: SourceState }[]): number {
  return list.reduce((n, s) => n + (healthy(s) ? WEIGHT[s.tier] : 0), 0);
}

export const scoreTone = (score: number): 'good' | 'warn' | 'bad' =>
  score >= SCORE_MAX * 0.85 ? 'good' : score >= SCORE_MAX * 0.7 ? 'warn' : 'bad';
