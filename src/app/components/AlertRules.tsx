import { useState, useMemo, useRef, useEffect, useCallback, Fragment } from 'react';
import { toast } from 'sonner@2.0.3';
import AlertRuleSidebar from './AlertRuleSidebar';
import ContentHubSidebar from './ContentHubSidebar';
import DismissRuleModal, { type DismissalEntry, type RuleDismissals, isGloballyDismissed, dismissedTenants } from './DismissRuleModal';
import DismissalLogPanel from './DismissalLogPanel';
import ClientMisalignmentSidebar from './ClientMisalignmentSidebar';
import DataRequiredSidebar from './DataRequiredSidebar';
import DataRequiredSidebarV2 from './DataRequiredSidebarV2';
import ValueMatrixModal from './ValueMatrixModal';
import RuleActionSidebar, { getLatestVersion } from './RuleActionSidebar';
import VersionAlignmentModal from './VersionAlignmentModal';
import ValueDistributeModal from './ValueDistributeModal';
import SzCommandCard from '../../imports/SzCommandCard2/SzCommandCard2';
import MitreCoverageCard from './MitreCoverageCard';
import { useWorkspace } from './WorkspaceContext';
import { TENANTS } from './tenants';
import {
  Search,
  Calendar,
  Filter,
  Columns3,
  Undo2,
  RotateCw,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ArrowRight,
  MoreHorizontal,
  Bell,
  Shield,
  Users,
  Eye,
  EyeOff,
  Edit,
  Trash2,
  Copy,
  Download,
  X,
  Check,
  CheckCircle,
  ChevronDown,
  ChevronUp,
  Upload,
  BellOff,
  RotateCcw,
  Clock,
  Loader2,
  Building2,
  AlertTriangle,
} from 'lucide-react';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from './ui/tooltip';
import { TABLE_SHELL, TABLE_HEAD, TABLE_TH, TABLE_TH_TYPE, TABLE_TH_INTERACTIVE, TABLE_ROW, TABLE_TD } from './tableStyles';
import Pagination from './Pagination';

interface AlertRule {
  id: string;
  name: string;
  description?: string;
  author: 'Microsoft' | 'Seculyze' | 'Custom';
  version: string;
  mitre: string[];
  logSources: string[];
  value: 'High' | 'Medium' | 'Low';
  state: 'Enabled' | 'Disabled';
  clientsApplied: number;
  clientNames?: string[];
  attention: 'High Value Alert' | 'Low Value Alert' | 'Medium Value Alert' | 'Update Available' | 'Version Misalignment' | 'Value Misalignment' | 'Disable Aligned' | 'New Rule' | 'Client Misalignment' | 'Prerequisites Required' | 'Alert rule requires configuration';
  action: 'Enable' | 'Disable' | 'Update' | 'Align' | 'Distribute' | 'Align Version' | 'Align Value' | 'Align Clients' | 'Set Value & Distribute' | 'Install & Enable' | 'Configure';
  isNewlyImported?: boolean;
  sourceTenantId?: string;
  valueExplanation?: string;
  kqlQuery?: string;
  requiredPackages?: { id: string; name: string; publisher: string; description: string; logSourcesProvided: string[]; version: string; sizeKb: number; }[];
  clientStates?: Record<string, { enabled: boolean; level: 'Level 1' | 'Level 2' | 'Level 3' | 'Level 4' }>;
  requiredData?: { id: string; name: string; sentinelWatchlist: string; description: string; columns: { name: string; required: boolean; example: string }[] }[];
  queryParams?: { id: string; name: string; paramName: string; description: string; type: 'string-array' | 'string'; example: string; required: boolean }[];
  targetClients?: string[];
  dataEntryMode?: 'fields' | 'query-editor';
  recommendedValue?: 'High' | 'Medium' | 'Low';
  // Additional attention/action pairs beyond the primary one — the displayed
  // primary is always the highest-priority pair from the full queue
  secondaryAttentions?: { attention: AlertRule['attention']; action: AlertRule['action'] }[];
}

// Resolution order when a rule has multiple attentions: blockers first (the rule
// can't run without them), then maintenance (updates change what you'd align),
// then alignment drift, then value recommendations.
const ATTENTION_PRIORITY: Record<AlertRule['attention'], number> = {
  'Prerequisites Required': 1,
  'Alert rule requires configuration': 2,
  'Update Available': 3,
  'Version Misalignment': 4,
  'Value Misalignment': 5,
  'Client Misalignment': 6,
  'New Rule': 7,
  'High Value Alert': 8,
  'Low Value Alert': 9,
  'Medium Value Alert': 10,
  'Disable Aligned': 11,
};

// Full attention queue for a rule, sorted by priority (index 0 = act on this first)
const getAttentionQueue = (rule: AlertRule): { attention: AlertRule['attention']; action: AlertRule['action'] }[] => {
  const all = [{ attention: rule.attention, action: rule.action }, ...(rule.secondaryAttentions ?? [])];
  return all.sort((a, b) => ATTENTION_PRIORITY[a.attention] - ATTENTION_PRIORITY[b.attention]);
};

// After the user resolves one attention/action pair (any of them, not just the
// primary), remove that pair and promote the rest of the queue; if the queue is
// empty, fall back to the provided resolved attention/action
const resolveAttentionPair = (
  rule: AlertRule,
  resolved: { attention: AlertRule['attention']; action: AlertRule['action'] },
  fallback: { attention: AlertRule['attention']; action: AlertRule['action'] },
): Pick<AlertRule, 'attention' | 'action' | 'secondaryAttentions'> => {
  const remaining = getAttentionQueue(rule).filter(q => !(q.attention === resolved.attention && q.action === resolved.action));
  if (remaining.length === 0) return { ...fallback, secondaryAttentions: undefined };
  return { attention: remaining[0].attention, action: remaining[0].action, secondaryAttentions: remaining.length > 1 ? remaining.slice(1) : undefined };
};

// Shared flat label styling for attention badges:
// teal = opportunity, amber = misalignment, slate = needs setup
const attentionBadgeClass = (att: AlertRule['attention']) =>
  att === 'High Value Alert' ||
  att === 'Medium Value Alert' ||
  att === 'Low Value Alert' ||
  att === 'New Rule' ||
  att === 'Disable Aligned'
    ? 'bg-[#e5f2f4] text-[#1e7d8f]'
    : att === 'Version Misalignment' ||
      att === 'Value Misalignment' ||
      att === 'Client Misalignment' ||
      att === 'Update Available'
    ? 'bg-amber-50 text-amber-700'
    : 'bg-[#eef1f3] text-[#5c707a]';

type SortField = 'name' | 'author' | 'version' | 'value' | 'state' | 'clientsApplied' | 'attention';
type SortDirection = 'asc' | 'desc';

const mockAlertRules: AlertRule[] = [
  {
    id: 'data-1',
    name: 'Privileged Identity Monitoring',
    description: 'Detects anomalous activity by privileged accounts — lateral movement, after-hours access, mass permission changes. Requires a per-tenant list of privileged user IDs and high-value asset hostnames to scope alerting accurately.',
    author: 'Seculyze',
    version: '2.0.0',
    mitre: ['Privilege Escalation', 'Persistence', 'Lateral Movement'],
    logSources: ['SigninLogs', 'AuditLogs', 'SecurityEvent'],
    value: 'High',
    state: 'Disabled',
    clientsApplied: 0,
    clientNames: [],
    attention: 'Alert rule requires configuration',
    action: 'Configure',
    dataEntryMode: 'fields',
    targetClients: ['Nike', 'Adidas', 'Puma', 'Under Armour', 'Reebok'],
    kqlQuery: `// List the AAD Object IDs of privileged accounts to monitor (Global Admins, Service Accounts, etc.)
let privileged_ids = dynamic([]);
// List hostnames of high-value assets - alerts are escalated when these are accessed
let hv_assets = dynamic([]);
// Lookback window in hours
let lookback = 24h;
SigninLogs
| where TimeGenerated > ago(lookback)
| where UserId in (privileged_ids) or DeviceDetail.displayName in (hv_assets)
| where RiskLevelDuringSignIn in ('medium', 'high') or ResultType != 0
| project TimeGenerated, UserPrincipalName, UserId, AppDisplayName, IPAddress, Location, RiskLevelDuringSignIn, ResultType, ResultDescription
| extend timestamp = TimeGenerated, AccountName = tostring(split(UserPrincipalName, "@")[0])`,
    queryParams: [
      {
        id: 'privileged_ids',
        name: 'Privileged Account IDs',
        paramName: 'privileged_ids',
        description: 'AAD Object IDs of privileged accounts to monitor (Global Admins, Service Accounts, break-glass accounts). Use Object IDs rather than UPNs so renames do not break the rule.',
        type: 'string-array',
        example: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
        required: true,
      },
      {
        id: 'hv_assets',
        name: 'High-Value Asset Hostnames',
        paramName: 'hv_assets',
        description: 'Hostnames of critical servers and devices. Sign-ins touching any of these assets are escalated regardless of risk score.',
        type: 'string-array',
        example: 'DC01-PROD',
        required: true,
      },
    ],
  },
  {
    id: 'data-2',
    name: 'VIP User Activity Monitoring',
    description: 'Detects when queries referencing VIP user identities are run in Log Analytics, surfacing potential insider threats or reconnaissance against high-value accounts. Requires a per-tenant list of VIP emails and optionally an allowlist of SOC members permitted to run such queries.',
    author: 'Seculyze',
    version: '1.0.0',
    mitre: ['Discovery', 'Collection', 'Exfiltration'],
    logSources: ['LAQueryLogs'],
    value: 'High',
    state: 'Disabled',
    clientsApplied: 0,
    clientNames: [],
    attention: 'Alert rule requires configuration',
    action: 'Configure',
    dataEntryMode: 'query-editor',
    targetClients: ['Nike', 'Adidas', 'Puma', 'Under Armour', 'Reebok'],
    kqlQuery: `// Replace these with the username or emails of your VIP users you wish to monitor for.
let vips = dynamic([]);
// Add users who are allowed to conduct these searches - this could be specific SOC team members
let allowed_users = dynamic([]);
LAQueryLogs
| where QueryText has_any (vips) or QueryText has_any ('_GetWatchlist("VIPUsers")', "_GetWatchlist('VIPUsers')")
| where AADEmail !in (allowed_users)
| project TimeGenerated, AADEmail, RequestClientApp, QueryText, ResponseRowCount, RequestTarget
| extend timestamp = TimeGenerated, AccountName = tostring(split(AADEmail, "@")[0]), AccountUPNSuffix = tostring(split(AADEmail, "@")[1])`,
    queryParams: [
      {
        id: 'vips',
        name: 'VIP Users',
        paramName: 'vips',
        description: 'Email addresses of VIP users to monitor. Queries containing any of these identities will trigger an alert.',
        type: 'string-array',
        example: 'ceo@company.com',
        required: true,
      },
      {
        id: 'allowed_users',
        name: 'Allowed SOC Users',
        paramName: 'allowed_users',
        description: 'SOC team members permitted to run queries referencing VIP identities. Alerts are suppressed for these accounts.',
        type: 'string-array',
        example: 'analyst@soc.com',
        required: false,
      },
    ],
  },
  {
    id: 'pkg-1',
    name: 'Threat Intelligence Matching Analytics',
    description: 'Matches threat intelligence indicators (IPs, domains, file hashes) against network and endpoint activity logs to surface known malicious activity in your environment. Requires the Threat Intelligence solution from Content Hub.',
    author: 'Microsoft',
    version: '1.0.0',
    mitre: ['Reconnaissance', 'Command and Control', 'Exfiltration'],
    logSources: ['ThreatIntelligenceIndicator', 'CommonSecurityLog', 'DnsEvents'],
    value: 'High',
    state: 'Disabled',
    clientsApplied: 0,
    clientNames: [],
    attention: 'Prerequisites Required',
    action: 'Install & Enable',
    requiredPackages: [
      {
        id: 'ti-solution',
        name: 'Microsoft Sentinel Threat Intelligence',
        publisher: 'Microsoft',
        description: 'Brings threat intelligence feeds into Microsoft Sentinel, enabling automatic indicator matching against your log data. Includes ThreatIntelligenceIndicator table and prebuilt workbooks.',
        logSourcesProvided: ['ThreatIntelligenceIndicator'],
        version: '3.1.2',
        sizeKb: 2048,
      },
      {
        id: 'cef-solution',
        name: 'Common Event Format (CEF) via AMA',
        publisher: 'Microsoft',
        description: 'Collects CEF-formatted syslog messages from security appliances such as firewalls and proxies via the Azure Monitor Agent, populating the CommonSecurityLog table used for threat indicator correlation.',
        logSourcesProvided: ['CommonSecurityLog'],
        version: '2.0.0',
        sizeKb: 512,
      },
      {
        id: 'dns-solution',
        name: 'DNS (Preview)',
        publisher: 'Microsoft',
        description: 'Enables collection of DNS query and response logs from Windows DNS servers, populating the DnsEvents table for domain-based threat indicator matching.',
        logSourcesProvided: ['DnsEvents'],
        version: '1.4.1',
        sizeKb: 384,
      },
    ],
  },
  {
    id: '0',
    name: 'Suspicious PowerShell Download and Execute',
    description: 'Detects PowerShell commands that download and execute files from the internet, which may indicate malware installation or command-and-control communication. This rule monitors for common download cmdlets and execution patterns.',
    author: 'Microsoft',
    version: '1.2.0',
    mitre: ['Execution', 'Command and Control'],
    logSources: ['SecurityEvent', 'WindowsEvent'],
    value: 'Medium',
    state: 'Enabled',
    clientsApplied: 14,
    clientNames: ['Nike', 'Adidas', 'Puma', 'Under Armour', 'Reebok', 'New Balance', 'Asics', 'Converse', 'Vans', 'Fila', 'Umbro', 'Kappa', 'Mizuno', 'Diadora'],
    attention: 'Value Misalignment',
    action: 'Align Value',
    sourceTenantId: '5',
    recommendedValue: 'High',
    valueExplanation: 'Medium value due to moderate gain in detecting PowerShell-based attacks balanced against medium operational cost from analyzing all PowerShell commands.',
    kqlQuery: `// Detect suspicious PowerShell downloads
SecurityEvent
| where EventID == 4688
| where CommandLine has_any ("Invoke-WebRequest", "wget", "curl", "DownloadString", "DownloadFile")
| where CommandLine has_any ("IEX", "Invoke-Expression", "Start-Process")
| summarize Count = count() by Computer, Account, CommandLine, TimeGenerated
| where Count > 2
| project TimeGenerated, Computer, Account, CommandLine`
  },
  {
    id: 'low-1',
    name: 'Legacy TLS Protocol Usage Detected',
    description: 'Flags connections that negotiate deprecated TLS 1.0/1.1 protocols. Generates a high volume of informational alerts with little actionable detection value in modern, patched environments.',
    author: 'Microsoft',
    version: '1.0.2',
    mitre: ['Defense Evasion'],
    logSources: ['AzureDiagnostics'],
    value: 'Low',
    state: 'Enabled',
    clientsApplied: 9,
    clientNames: ['Nike', 'Adidas', 'Puma', 'Under Armour', 'Reebok', 'Asics', 'Vans', 'Umbro', 'Mizuno'],
    attention: 'Low Value Alert',
    action: 'Disable',
  },
  {
    id: 'update-1',
    name: 'Impossible Travel Detection',
    description: 'Detects sign-ins from geographically distant locations within an impossibly short time window. A newer version with improved geo-resolution and lower false-positive rates is available.',
    author: 'Microsoft',
    version: '1.4.0',
    mitre: ['Initial Access', 'Credential Access'],
    logSources: ['SigninLogs'],
    value: 'High',
    state: 'Enabled',
    clientsApplied: 11,
    clientNames: ['Nike', 'Adidas', 'Puma', 'Under Armour', 'Reebok', 'New Balance', 'Asics', 'Converse', 'Vans', 'Umbro', 'Mizuno'],
    attention: 'Update Available',
    action: 'Update',
  },
  {
    id: '1',
    name: 'Microsoft Entra ID Hybrid Health AD FS Suspicious Activity',
    description: 'This alert detects suspicious activity in Microsoft Entra ID Hybrid Health AD FS environments. It monitors for anomalous authentication patterns, unusual credential access attempts, and potential privilege escalation activities that could indicate a security breach.',
    author: 'Microsoft',
    version: '2.0.1',
    mitre: ['Credential Access', 'Defense Evasion'],
    logSources: ['AzureActivity', 'SecurityEvent'],
    value: 'High',
    state: 'Disabled',
    clientsApplied: 12,
    clientNames: ['Nike', 'Adidas', 'Puma', 'Under Armour', 'Reebok', 'New Balance', 'Asics', 'Converse', 'Vans', 'Fila', 'Umbro', 'Kappa'],
    attention: 'High Value Alert',
    action: 'Enable',
    sourceTenantId: '1', // Nike
    valueExplanation: 'This rule provides exceptional value by detecting critical authentication threats with high accuracy. The medium cost is justified by the computational resources needed for real-time analysis of hybrid identity systems, but the potential to prevent credential compromise makes it a high-priority rule.',
    kqlQuery: `// Detect suspicious AD FS activity
AzureActivity
| where OperationName has "ADFS"
| where ActivityStatus == "Failed"
| summarize FailedAttempts = count() by CallerIpAddress, Caller, bin(TimeGenerated, 5m)
| where FailedAttempts > 10
| join kind=inner (
    SecurityEvent
    | where EventID in (4625, 4771)
    | summarize FailedLogins = count() by IpAddress, Account
) on $left.CallerIpAddress == $right.IpAddress
| project TimeGenerated, CallerIpAddress, Caller, Account, FailedAttempts, FailedLogins
| order by FailedAttempts desc`
  },
  {
    id: '2',
    name: 'Azure Alert Suppression Rule',
    author: 'Custom',
    version: '1.0.0',
    mitre: ['Defense Evasion'],
    logSources: ['AzureActivity'],
    value: 'High',
    state: 'Disabled',
    clientsApplied: 1,
    clientNames: ['Nike'],
    attention: 'New Rule',
    action: 'Set Value & Distribute',
    sourceTenantId: '1' // Nike - NEW, not distributed yet
  },
  {
    id: '3',
    name: 'Base64 encoded Windows process command-lines',
    author: 'Microsoft',
    version: '1.1.4',
    mitre: ['Execution', 'Defense Evasion'],
    logSources: ['Syslog', 'WindowsEvent', 'SecurityEvent', 'CommonSecurityLog', 'AzureActivity'],
    value: 'High',
    state: 'Disabled',
    clientsApplied: 1,
    clientNames: ['Nike'],
    attention: 'New Rule',
    action: 'Set Value & Distribute',
    sourceTenantId: '1' // Nike - NEW, not distributed yet
  },
  {
    id: '3c',
    name: 'Malicious PowerShell Cmdlets',
    description: 'Detects execution of known malicious PowerShell cmdlets often used in attacks.',
    author: 'Seculyze',
    version: '1.0.5',
    mitre: ['Execution'],
    logSources: ['SecurityEvent'],
    value: 'High',
    state: 'Enabled',
    clientsApplied: 10,
    clientNames: ['Nike', 'Adidas', 'Under Armour', 'Reebok', 'Asics', 'Vans', 'Umbro', 'Mizuno', 'Diadora', 'Lotto'],
    attention: 'Value Misalignment',
    action: 'Align Value',
    secondaryAttentions: [
      { attention: 'Client Misalignment', action: 'Align Clients' },
    ],
    clientStates: {
      Nike: { enabled: true,  level: 'Level 1' },
      Adidas: { enabled: true,  level: 'Level 1' },
      'Under Armour': { enabled: false, level: 'Level 2' },
      Reebok: { enabled: true,  level: 'Level 1' },
      Asics: { enabled: false, level: 'Level 2' },
      Vans: { enabled: true,  level: 'Level 1' },
      Umbro: { enabled: true,  level: 'Level 2' },
      Mizuno: { enabled: true,  level: 'Level 1' },
      Diadora: { enabled: false, level: 'Level 2' },
      Lotto: { enabled: true,  level: 'Level 4' },
    },
    sourceTenantId: '1',
    recommendedValue: 'High',
    valueExplanation: 'High value alert with strong detection capabilities for malicious PowerShell activity. Low false positive rate justifies the high classification.',
    kqlQuery: `// Detect malicious PowerShell cmdlets
SecurityEvent
| where EventID == 4688
| where CommandLine has_any ("Invoke-Mimikatz", "Invoke-ReflectivePEInjection", "Invoke-Shellcode")
| project TimeGenerated, Computer, Account, CommandLine`
  },
  {
    id: '4',
    name: 'Brute Force Attack against GitHub Account',
    description: 'Monitors for multiple failed sign-in attempts followed by a successful login, which may indicate a brute force attack against user accounts. This rule correlates sign-in logs with audit logs to identify potential credential stuffing or password spraying attacks.',
    author: 'Microsoft',
    version: '2.0.0',
    mitre: ['Credential Access'],
    logSources: ['SigninLogs', 'AuditLogs'],
    value: 'High',
    state: 'Enabled',
    clientsApplied: 8,
    clientNames: ['Nike', 'Adidas', 'Puma', 'Reebok', 'Asics', 'Vans', 'Under Armour', 'New Balance'],
    attention: 'Client Misalignment',
    action: 'Align Clients',
    secondaryAttentions: [
      { attention: 'Update Available', action: 'Update' },
    ],
    sourceTenantId: '1',
    clientStates: {
      Nike: { enabled: true,  level: 'Level 1' },
      Adidas: { enabled: true,  level: 'Level 1' },
      Puma: { enabled: false, level: 'Level 2' },
      Reebok: { enabled: true,  level: 'Level 1' },
      Asics: { enabled: false, level: 'Level 2' },
      Vans: { enabled: true,  level: 'Level 1' },
      'Under Armour': { enabled: false, level: 'Level 2' },
      'New Balance': { enabled: true,  level: 'Level 3' },
    },
    valueExplanation: 'High gain alert that effectively detects brute force attacks with minimal false positives. Low operational cost due to efficient log correlation. Essential for protecting against credential-based attacks.',
    kqlQuery: `// Detect brute force attacks
SigninLogs
| where ResultType != 0
| where UserPrincipalName !contains "#EXT#"
| summarize
    FailedAttempts = count(),
    StartTime = min(TimeGenerated),
    EndTime = max(TimeGenerated),
    IPAddresses = make_set(IPAddress)
    by UserPrincipalName, AppDisplayName
| where FailedAttempts >= 5
| join kind=inner (
    SigninLogs
    | where ResultType == 0
    | project UserPrincipalName, SuccessTime = TimeGenerated
) on UserPrincipalName
| where SuccessTime between (StartTime .. EndTime + 1h)
| project UserPrincipalName, FailedAttempts, IPAddresses, StartTime, EndTime, SuccessTime`
  },
  {
    id: '5',
    name: 'Creation of expensive computes in Azure',
    author: 'Microsoft',
    version: '1.0.0',
    mitre: ['Defense Evasion'],
    logSources: ['AzureActivity'],
    value: 'High',
    state: 'Disabled',
    clientsApplied: 10,
    clientNames: ['Nike', 'Adidas', 'Puma', 'Under Armour', 'Reebok', 'New Balance', 'Asics', 'Converse', 'Vans', 'Fila'],
    attention: 'Version Misalignment',
    action: 'Align Version',
    sourceTenantId: '1' // Nike
  },
  {
    id: '6',
    name: 'Dev-0228 File Path Hashes November 2021',
    author: 'Microsoft',
    version: '1.2.3',
    mitre: ['Credential Access', 'Persistence'],
    logSources: ['Syslog', 'WindowsEvent', 'SecurityEvent', 'CommonSecurityLog', 'AzureActivity'],
    value: 'High',
    state: 'Disabled',
    clientsApplied: 7,
    clientNames: ['Under Armour', 'Reebok', 'New Balance', 'Asics', 'Converse', 'Vans', 'Fila'],
    attention: 'Disable Aligned',
    action: 'Disable',
    sourceTenantId: '3' // Puma
  },
  {
    id: '7',
    name: 'Dev-0270 Registry IOC - September 2022',
    author: 'Microsoft',
    version: '1.0.3',
    mitre: ['Impact'],
    logSources: ['SecurityEvent', 'WindowsEvent'],
    value: 'High',
    state: 'Disabled',
    clientsApplied: 11,
    clientNames: ['Nike', 'Adidas', 'Puma', 'Under Armour', 'Reebok', 'New Balance', 'Asics', 'Converse', 'Vans', 'Fila', 'Umbro'],
    attention: 'Version Misalignment',
    action: 'Align Version',
    sourceTenantId: '2' // Adidas
  },
  {
    id: '8',
    name: 'Suspicious PowerShell Execution',
    author: 'Seculyze',
    version: '2.1.0',
    mitre: ['Execution', 'Privilege Escalation'],
    logSources: ['WindowsEvent', 'SecurityEvent'],
    value: 'High',
    state: 'Enabled',
    clientsApplied: 14,
    clientNames: ['Nike', 'Adidas', 'Puma', 'Under Armour', 'Reebok', 'New Balance', 'Asics', 'Converse', 'Vans', 'Fila', 'Umbro', 'Kappa', 'Mizuno', 'Diadora'],
    attention: 'High Value Alert',
    action: 'Disable'
  },
  {
    id: '9',
    name: 'Unusual Network Connection',
    author: 'Microsoft',
    version: '1.5.2',
    mitre: ['Command and Control'],
    logSources: ['CommonSecurityLog', 'AzureActivity'],
    value: 'High',
    state: 'Enabled',
    clientsApplied: 6,
    clientNames: ['Nike', 'Puma', 'Reebok', 'New Balance', 'Asics', 'Vans'],
    attention: 'Client Misalignment',
    action: 'Align Clients',
    clientStates: {
      Nike: { enabled: true,  level: 'Level 1' },
      Puma: { enabled: false, level: 'Level 2' },
      Reebok: { enabled: true,  level: 'Level 1' },
      'New Balance': { enabled: false, level: 'Level 3' },
      Asics: { enabled: true,  level: 'Level 2' },
      Vans: { enabled: false, level: 'Level 1' },
    },
  },
  {
    id: '10',
    name: 'Lateral Movement Detection',
    author: 'Seculyze',
    version: '3.0.0',
    mitre: ['Lateral Movement', 'Credential Access'],
    logSources: ['SecurityEvent', 'WindowsEvent', 'AzureActivity'],
    value: 'High',
    state: 'Enabled',
    clientsApplied: 9,
    clientNames: ['Adidas', 'Puma', 'Under Armour', 'Reebok', 'New Balance', 'Converse', 'Vans', 'Umbro', 'Kappa'],
    attention: 'High Value Alert',
    action: 'Disable'
  },
  {
    id: '11',
    name: 'Data Exfiltration Attempt',
    author: 'Microsoft',
    version: '1.8.0',
    mitre: ['Exfiltration'],
    logSources: ['AzureActivity', 'CommonSecurityLog'],
    value: 'High',
    state: 'Disabled',
    clientsApplied: 13,
    clientNames: ['Nike', 'Adidas', 'Puma', 'Under Armour', 'Reebok', 'New Balance', 'Asics', 'Converse', 'Vans', 'Fila', 'Umbro', 'Kappa', 'Mizuno'],
    attention: 'High Value Alert',
    action: 'Enable'
  },
  {
    id: '12',
    name: 'Malicious File Download',
    author: 'Seculyze',
    version: '2.2.1',
    mitre: ['Initial Access', 'Execution'],
    logSources: ['CommonSecurityLog', 'WindowsEvent'],
    value: 'Medium',
    state: 'Enabled',
    clientsApplied: 4,
    clientNames: ['Nike', 'Reebok', 'Asics', 'Vans'],
    attention: 'Medium Value Alert',
    action: 'Disable'
  }
];

// Mock Sentinel Alert Rules (simulating rules from Microsoft Sentinel)
const mockSentinelRules: AlertRule[] = [
  {
    id: 'sentinel-1',
    name: 'TI map Domain entity to DnsEvents',
    author: 'Microsoft',
    version: '1.4.2',
    mitre: ['Command and Control'],
    logSources: ['DnsEvents', 'ThreatIntelligenceIndicator'],
    value: 'High',
    state: 'Enabled',
    clientsApplied: 0,
    attention: 'High Value Alert',
    action: 'Enable'
  },
  {
    id: 'sentinel-2',
    name: 'Anomalous sign-in location by user account',
    author: 'Microsoft',
    version: '2.0.5',
    mitre: ['Initial Access'],
    logSources: ['SigninLogs', 'AuditLogs'],
    value: 'High',
    state: 'Enabled',
    clientsApplied: 0,
    attention: 'High Value Alert',
    action: 'Enable'
  },
  {
    id: 'sentinel-3',
    name: 'Mail redirect via ExO transport rule',
    author: 'Microsoft',
    version: '1.0.8',
    mitre: ['Collection', 'Exfiltration'],
    logSources: ['OfficeActivity', 'AuditLogs'],
    value: 'Medium',
    state: 'Disabled',
    clientsApplied: 0,
    attention: 'Medium Value Alert',
    action: 'Enable'
  },
  {
    id: 'sentinel-4',
    name: 'Rare subscription-level operations in Azure',
    author: 'Microsoft',
    version: '1.2.0',
    mitre: ['Impact'],
    logSources: ['AzureActivity'],
    value: 'High',
    state: 'Enabled',
    clientsApplied: 0,
    attention: 'High Value Alert',
    action: 'Enable'
  },
  {
    id: 'sentinel-5',
    name: 'NRT User added to Azure AD Privileged Groups',
    author: 'Microsoft',
    version: '1.1.0',
    mitre: ['Persistence', 'Privilege Escalation'],
    logSources: ['AuditLogs', 'AzureActivity'],
    value: 'High',
    state: 'Enabled',
    clientsApplied: 0,
    attention: 'High Value Alert',
    action: 'Enable'
  },
  {
    id: 'sentinel-6',
    name: 'Malicious Inbox Rule',
    author: 'Microsoft',
    version: '2.1.3',
    mitre: ['Persistence', 'Defense Evasion'],
    logSources: ['OfficeActivity', 'CloudAppEvents'],
    value: 'Medium',
    state: 'Enabled',
    clientsApplied: 0,
    attention: 'Medium Value Alert',
    action: 'Enable'
  },
  {
    id: 'sentinel-7',
    name: 'Mass Cloud resource deletions Time Series Anomaly',
    author: 'Microsoft',
    version: '1.0.1',
    mitre: ['Impact'],
    logSources: ['AzureActivity'],
    value: 'High',
    state: 'Disabled',
    clientsApplied: 0,
    attention: 'High Value Alert',
    action: 'Enable'
  },
  {
    id: 'sentinel-8',
    name: 'Failed AzureAD logons but success logon to AWS Console',
    author: 'Microsoft',
    version: '1.3.0',
    mitre: ['Defense Evasion', 'Persistence', 'Privilege Escalation'],
    logSources: ['SigninLogs', 'AWSCloudTrail'],
    value: 'High',
    state: 'Enabled',
    clientsApplied: 0,
    attention: 'High Value Alert',
    action: 'Enable'
  },
  {
    id: 'sentinel-9',
    name: 'Rare client observed with high reverse DNS lookup count',
    author: 'Microsoft',
    version: '1.0.0',
    mitre: ['Discovery'],
    logSources: ['DnsEvents'],
    value: 'Medium',
    state: 'Disabled',
    clientsApplied: 0,
    attention: 'Medium Value Alert',
    action: 'Enable'
  },
  {
    id: 'sentinel-10',
    name: 'Multiple Password Reset by user',
    author: 'Microsoft',
    version: '1.0.4',
    mitre: ['Credential Access'],
    logSources: ['AuditLogs', 'SigninLogs'],
    value: 'High',
    state: 'Enabled',
    clientsApplied: 0,
    attention: 'High Value Alert',
    action: 'Enable'
  },
  {
    id: 'sentinel-11',
    name: 'Known IRIDIUM IP',
    author: 'Microsoft',
    version: '2.0.0',
    mitre: ['Command and Control'],
    logSources: ['CommonSecurityLog', 'AzureActivity'],
    value: 'High',
    state: 'Enabled',
    clientsApplied: 0,
    attention: 'High Value Alert',
    action: 'Enable'
  },
  {
    id: 'sentinel-12',
    name: 'Azure DevOps Personal Access Token (PAT) misuse',
    author: 'Microsoft',
    version: '1.0.2',
    mitre: ['Credential Access'],
    logSources: ['AzureDevOpsAuditing'],
    value: 'Medium',
    state: 'Disabled',
    clientsApplied: 0,
    attention: 'Medium Value Alert',
    action: 'Enable'
  }
];

// Mock clients data for applying rules. Built from the one tenant list so the
// baseline picker and the apply modal offer the same sixty customers as the
// sidebar; ids follow list order, which is what sourceTenantId refers to.
const mockClients = TENANTS.map((name, i) => ({ id: String(i + 1), name }));

// ─── Single-tenant view ──────────────────────────────────────────────────────
//
// Single-tenant view is a separate product: a company running Seculyze on its
// own workspace, with no other tenants and no idea any exist. The switch only
// lets both be designed in one prototype. So a row here is simply "your rule"
// — the tenant's own state where the data has one, the rule's state otherwise
// — and everything that only means something across tenants (baselines,
// distribution, drift between workspaces) is gone rather than reworded.

type AttentionPair = { attention: AlertRule['attention']; action: AlertRule['action'] };

const CROSS_TENANT_ATTENTIONS = new Set<string>([
  'Client Misalignment', 'Disable Aligned', 'New Rule', 'Version Misalignment', 'Value Misalignment',
]);
const CROSS_TENANT_ACTIONS = new Set<string>([
  'Align', 'Distribute', 'Align Version', 'Align Value', 'Align Clients', 'Set Value & Distribute',
]);

const valueAttention = (value: AlertRule['value']): AlertRule['attention'] =>
  value === 'High' ? 'High Value Alert' : value === 'Medium' ? 'Medium Value Alert' : 'Low Value Alert';

const asTenantRule = (rule: AlertRule, tenant: string): AlertRule | null => {
  const deployed = rule.clientNames?.includes(tenant) ?? false;
  const targeted = rule.targetClients?.includes(tenant) ?? false;
  // On no workspace yet (a prerequisite or catalog rule) — as much this
  // workspace's to act on as any.
  const unassigned = rule.clientsApplied === 0 && !rule.targetClients;
  if (!deployed && !targeted && !unassigned && !rule.isNewlyImported) return null;

  const own = rule.clientStates?.[tenant];
  const state: AlertRule['state'] = own ? (own.enabled ? 'Enabled' : 'Disabled') : rule.state;
  const flip: AlertRule['action'] = state === 'Enabled' ? 'Disable' : 'Enable';

  const queue = getAttentionQueue(rule)
    .filter(pair => !CROSS_TENANT_ATTENTIONS.has(pair.attention) && !CROSS_TENANT_ACTIONS.has(pair.action))
    // An enable/disable recommendation follows this workspace's own state,
    // which can differ from the rule's state across the book.
    .map<AttentionPair>(pair => own && (pair.action === 'Enable' || pair.action === 'Disable')
      ? { attention: pair.attention, action: flip }
      : pair);
  if (queue.length === 0) queue.push({ attention: valueAttention(rule.value), action: flip });

  return {
    ...rule,
    state,
    attention: queue[0].attention,
    action: queue[0].action,
    secondaryAttentions: queue.length > 1 ? queue.slice(1) : undefined,
  };
};

// Dismissals live in one store for both views. In single view only the entries
// that cover this workspace exist, and each simply reads as "dismissed" — the
// scope (all tenants vs. some) is an MSSP idea.
const dismissalsForTenant = (rd: RuleDismissals | undefined, tenant: string): RuleDismissals | undefined => {
  if (!rd) return rd;
  return {
    entries: rd.entries
      .filter(e => e.scope === 'global' || (e.tenants ?? []).includes(tenant))
      .map(e => ({ ...e, scope: 'global' as const, tenants: undefined })),
  };
};

const ITEMS_PER_PAGE = 10;

const DIST_SOURCE_KEY = 'seculyze-distribution-source-v1';

export default function AlertRules() {
  const ws = useWorkspace();
  // Distribution source — persisted to localStorage. A name saved before the
  // tenant list changed (Apple, Google…) is no longer a workspace, so it reads
  // as "none chosen" instead of a baseline nobody can find.
  const [distributionSource, setDistributionSource] = useState<string | null>(() => {
    try {
      const saved = localStorage.getItem(DIST_SOURCE_KEY);
      return saved && TENANTS.includes(saved) ? saved : null;
    } catch { return null; }
  });
  const [pendingSourceChange, setPendingSourceChange] = useState<string | null>(null);
  const [isSourceDropdownOpen, setIsSourceDropdownOpen] = useState(false);
  const [sourceSearchQuery, setSourceSearchQuery] = useState('');
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncingTenant, setSyncingTenant] = useState<string | null>(null);
  const [syncSteps, setSyncSteps] = useState<{ label: string; status: 'pending' | 'active' | 'done' }[]>([]);
  const [syncProgress, setSyncProgress] = useState(0);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRules, setSelectedRules] = useState<string[]>([]);
  const [sortColumn, setSortColumn] = useState<SortField | null>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(ITEMS_PER_PAGE);
  const [selectedRule, setSelectedRule] = useState<AlertRule | null>(null);
  const [alertRules, setAlertRules] = useState<AlertRule[]>(mockAlertRules);
  // What the page shows and counts: every rule across the book, or only the
  // rules in this tenant's workspace as that tenant's copy. Writes still go to
  // alertRules by id.
  const rules = useMemo(
    () => ws.single && ws.tenant
      ? alertRules
          .map(r => asTenantRule(r, ws.tenant!))
          .filter((r): r is AlertRule => r !== null)
      : alertRules,
    [alertRules, ws.single, ws.tenant],
  );
  // Async work (the baseline sync) reads this, so a sync that finishes after
  // the switch to single view doesn't toast an MSSP-only message there.
  const singleRef = useRef(ws.single);
  singleRef.current = ws.single;
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Distribution workflow
  const [isDistributeModalOpen, setIsDistributeModalOpen] = useState(false);
  const [selectedRulesForDistribution, setSelectedRulesForDistribution] = useState<string[]>([]);
  const [selectedTargetClients, setSelectedTargetClients] = useState<string[]>([]);

  // New modals for different actions
  const [valueMatrixModalRule, setValueMatrixModalRule] = useState<AlertRule | null>(null);
  const [versionAlignmentModalRule, setVersionAlignmentModalRule] = useState<AlertRule | null>(null);
  const [valueDistributeModalRule, setValueDistributeModalRule] = useState<AlertRule | null>(null);
  const [contentHubRule, setContentHubRule] = useState<AlertRule | null>(null);
  const [clientMisalignmentRule, setClientMisalignmentRule] = useState<AlertRule | null>(null);
  const [dataRequiredRule, setDataRequiredRule] = useState<AlertRule | null>(null);
  const [actionSidebarRule, setActionSidebarRule] = useState<AlertRule | null>(null);
  // Rows expanded via the "+N" attention chip to show all queued attention/action pairs
  const [expandedAttentionRows, setExpandedAttentionRows] = useState<Set<string>>(new Set());

  const toggleAttentionRow = (ruleId: string) => {
    setExpandedAttentionRows(prev => {
      const next = new Set(prev);
      if (next.has(ruleId)) next.delete(ruleId); else next.add(ruleId);
      return next;
    });
  };

  // Return from an action panel to the rule overview panel (breadcrumb-style
  // "Rule Overview" link in every action panel header)
  const backToOverview = (ruleId: string, closePanel: () => void) => {
    closePanel();
    const original = rules.find(r => r.id === ruleId);
    if (original) setSelectedRule(original);
  };

  // Route any attention/action pair to its flow — used by the main action button
  // and by the expanded per-pair buttons
  const openActionFlow = (rule: AlertRule, pair: { attention: AlertRule['attention']; action: AlertRule['action'] }) => {
    const effective = { ...rule, attention: pair.attention, action: pair.action };
    if (pair.action === 'Configure') {
      setDataRequiredRule(effective);
    } else if (pair.attention === 'Prerequisites Required') {
      setContentHubRule(effective);
    } else if (pair.action === 'Align Value') {
      setValueMatrixModalRule(effective);
    } else if (pair.action === 'Align Version') {
      setVersionAlignmentModalRule(effective);
    } else if (pair.action === 'Set Value & Distribute') {
      setValueDistributeModalRule(effective);
    } else if (pair.attention === 'Client Misalignment' && !ws.single) {
      setClientMisalignmentRule(effective);
    } else if (pair.action === 'Enable' || pair.action === 'Disable' || pair.action === 'Update') {
      setActionSidebarRule(effective);
    } else {
      toast.success(`${pair.action}${pair.action === 'Align' || pair.action === 'Distribute' ? 'ed' : 'd'} rule: ${rule.name}`);
    }
  };

  // Dismissal state — persisted to localStorage
  const STORAGE_KEY = 'seculyze-dismissals-v1';
  const [allDismissals, setAllDismissals] = useState<Record<string, RuleDismissals>>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const dismissalsFor = (ruleId: string) =>
    ws.single && ws.tenant ? dismissalsForTenant(allDismissals[ruleId], ws.tenant) : allDismissals[ruleId];
  const visibleDismissals: Record<string, RuleDismissals> = ws.single && ws.tenant
    ? Object.fromEntries(Object.entries(allDismissals).map(([id, rd]) => [id, dismissalsForTenant(rd, ws.tenant!)!]))
    : allDismissals;
  const [showDismissed, setShowDismissed] = useState(false);
  const [dismissModalRule, setDismissModalRule] = useState<AlertRule | null>(null);
  const [dismissModalInitialTab, setDismissModalInitialTab] = useState<'dismiss' | 'restore' | 'history'>('dismiss');
  const [openOverflowMenu, setOpenOverflowMenu] = useState<string | null>(null);
  const [isDismissalLogOpen, setIsDismissalLogOpen] = useState(false);

  const activateSource = async (tenantName: string) => {
    const steps = [
      { label: 'Authenticating with Sentinel', duration: 850 },
      { label: 'Fetching alert rules', duration: 1100 },
      { label: 'Loading configurations', duration: 900 },
      { label: 'Ready', duration: 450 },
    ];
    const total = steps.reduce((s, x) => s + x.duration, 0);

    setSyncingTenant(tenantName);
    setSyncSteps(steps.map(s => ({ label: s.label, status: 'pending' })));
    setSyncProgress(0);
    setIsSyncing(true);

    let elapsed = 0;
    for (let i = 0; i < steps.length; i++) {
      setSyncProgress(Math.round((elapsed / total) * 100));
      setSyncSteps(steps.map((s, idx) => ({
        label: s.label,
        status: (idx < i ? 'done' : idx === i ? 'active' : 'pending') as 'pending' | 'active' | 'done',
      })));
      await new Promise(res => setTimeout(res, steps[i].duration));
      elapsed += steps[i].duration;
    }

    setSyncSteps(steps.map(s => ({ label: s.label, status: 'done' })));
    setSyncProgress(100);
    await new Promise(res => setTimeout(res, 350));

    setDistributionSource(tenantName);
    try { localStorage.setItem(DIST_SOURCE_KEY, tenantName); } catch {}
    if (!singleRef.current) toast.success(`${tenantName} synced — ${mockAlertRules.length} alert rules loaded`);
    setIsSyncing(false);
    setSyncingTenant(null);
  };

  const saveDismissals = (next: Record<string, RuleDismissals>) => {
    setAllDismissals(next);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch {}
  };

  const handleDismissRule = (ruleId: string, entry: DismissalEntry) => {
    // Single view dismisses for this workspace only, so it never hides a
    // recommendation in the MSSP view of the same prototype.
    if (ws.single && ws.tenant) {
      const existing = allDismissals[ruleId] ?? { entries: [] };
      saveDismissals({ ...allDismissals, [ruleId]: { entries: [...existing.entries, { ...entry, scope: 'per-tenant', tenants: [ws.tenant] }] } });
      toast.success('Recommendation dismissed');
      return;
    }
    const existing = allDismissals[ruleId] ?? { entries: [] };
    saveDismissals({ ...allDismissals, [ruleId]: { entries: [...existing.entries, entry] } });
    const scopeLabel = entry.scope === 'global' ? 'all tenants' : `${entry.tenants?.length} tenant(s)`;
    toast.success(`Recommendation dismissed for ${scopeLabel}`);
  };

  const handleRestoreRule = (ruleId: string, scope: 'global' | 'per-tenant', tenants?: string[]) => {
    const existing = allDismissals[ruleId];
    if (!existing) return;
    const now = new Date().toISOString();
    // Single view restores whatever covers this workspace, whatever the scope
    // the modal reports — it only ever sees those entries as plain dismissals.
    if (ws.single && ws.tenant) {
      const t = ws.tenant;
      const updated = existing.entries.map(e => {
        if (e.restoredBy) return e;
        if (e.scope === 'global') return { ...e, restoredBy: 'John Doe', restoredAt: now };
        if (!(e.tenants ?? []).includes(t)) return e;
        const rest = (e.tenants ?? []).filter(x => x !== t);
        return rest.length === 0 ? { ...e, restoredBy: 'John Doe', restoredAt: now } : { ...e, tenants: rest };
      });
      saveDismissals({ ...allDismissals, [ruleId]: { entries: updated } });
      toast.success('Recommendation restored');
      return;
    }
    const updated = existing.entries.map(e => {
      if (e.restoredBy) return e;
      if (scope === 'global' && e.scope === 'global') return { ...e, restoredBy: 'John Doe', restoredAt: now };
      if (scope === 'per-tenant' && e.scope === 'per-tenant') {
        const matchedTenants = tenants ?? [];
        const newTenants = (e.tenants ?? []).filter(t => !matchedTenants.includes(t));
        if (newTenants.length === 0) return { ...e, restoredBy: 'John Doe', restoredAt: now };
        return { ...e, tenants: newTenants };
      }
      return e;
    });
    saveDismissals({ ...allDismissals, [ruleId]: { entries: updated } });
    toast.success('Recommendation restored');
  };

  // Filter states
  const [selectedDate, setSelectedDate] = useState('All time');
  const [isDateDropdownOpen, setIsDateDropdownOpen] = useState(false);
  const [isFiltersDropdownOpen, setIsFiltersDropdownOpen] = useState(false);
  const [isColumnsDropdownOpen, setIsColumnsDropdownOpen] = useState(false);
  const [expandedFilterSection, setExpandedFilterSection] = useState<string | null>(null);
  
  const [selectedFilters, setSelectedFilters] = useState<{
    state: string[];
    value: string[];
    author: string[];
    attention: string[];
    newlyImported: boolean;
  }>({
    state: [],
    value: [],
    author: [],
    attention: [],
    newlyImported: false
  });

  // Card filter state
  const [cardFilter, setCardFilter] = useState<'update' | 'enable' | 'disable' | null>(null);
  const [mitreFilter, setMitreFilter] = useState<string | null>(null);
  
  // Client application modal states
  const [isApplyToClientsModalOpen, setIsApplyToClientsModalOpen] = useState(false);
  const [selectedClientsForApplication, setSelectedClientsForApplication] = useState<string[]>([]);

  // Column widths and visibility
  const [columnWidths, setColumnWidths] = useState({
    name: 350,
    author: 120,
    version: 100,
    mitre: 180,
    logSources: 180,
    value: 100,
    state: 100,
    clientsApplied: 140,
    attention: 180,
    action: 120
  });

  const [visibleColumns, setVisibleColumns] = useState({
    name: true,
    author: true,
    version: true,
    mitre: true,
    logSources: true,
    value: true,
    state: true,
    clientsApplied: true,
    attention: true,
    action: true
  });

  const [isResizing, setIsResizing] = useState(false);
  const resizingColumn = useRef<string | null>(null);
  const startX = useRef(0);
  const startWidth = useRef(0);

  // Resizing handlers
  const handleMouseDown = (column: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsResizing(true);
    resizingColumn.current = column;
    startX.current = e.clientX;
    startWidth.current = columnWidths[column as keyof typeof columnWidths];
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizing || !resizingColumn.current) return;

      const diff = e.clientX - startX.current;
      const newWidth = Math.max(80, startWidth.current + diff);

      setColumnWidths(prev => ({
        ...prev,
        [resizingColumn.current!]: newWidth
      }));
    };

    const handleMouseUp = () => {
      setIsResizing(false);
      resizingColumn.current = null;
    };

    if (isResizing) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
    }

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
  }, [isResizing]);

  // Calculate attention count — a rule counts if ANY of its queued attentions matches
  const ATTENTION_FILTER_SET = ['High Value Alert', 'Low Value Alert', 'Update Available', 'Version Misalignment', 'Disable Aligned', 'New Rule', 'Client Misalignment'];
  const attentionCount = useMemo(() => {
    return rules.filter(rule =>
      getAttentionQueue(rule).some(q => ATTENTION_FILTER_SET.includes(q.attention))
    ).length;
  }, [rules]);

  const totalAttentionItems = useMemo(() => {
    return rules.filter(rule => rule.attention === 'High Value Alert').length;
  }, [rules]);
  
  const newlyImportedCount = useMemo(() => {
    return alertRules.filter(rule => rule.isNewlyImported === true).length;
  }, [alertRules]);

  // Filter data
  const filteredRules = useMemo(() => {
    return rules.filter(rule => {
      // Hide globally dismissed rules unless user toggled "show dismissed" —
      // in a workspace, a dismissal for this tenant hides it the same way
      if (!showDismissed && isGloballyDismissed(dismissalsFor(rule.id))) return false;

      const matchesSearch = rule.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          rule.author.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          rule.mitre.some(m => m.toLowerCase().includes(searchQuery.toLowerCase()));

      const matchesState = selectedFilters.state.length === 0 || selectedFilters.state.includes(rule.state);
      const matchesValue = selectedFilters.value.length === 0 || selectedFilters.value.includes(rule.value);
      const matchesAuthor = selectedFilters.author.length === 0 || selectedFilters.author.includes(rule.author);
      const matchesAttention = selectedFilters.attention.length === 0 || getAttentionQueue(rule).some(q => selectedFilters.attention.includes(q.attention));
      const matchesNewlyImported = !selectedFilters.newlyImported || rule.isNewlyImported === true;

      // Filter by card action
      const matchesCardFilter = !cardFilter ||
        (cardFilter === 'update' && getAttentionQueue(rule).some(q => q.action === 'Update')) ||
        (cardFilter === 'enable' && rule.state === 'Disabled' && getAttentionQueue(rule).some(q => q.action === 'Enable')) ||
        (cardFilter === 'disable' && getAttentionQueue(rule).some(q => q.action === 'Disable'));

      // Filter by MITRE tactic
      const matchesMitreFilter = !mitreFilter || rule.mitre.some(m => m.toLowerCase() === mitreFilter.toLowerCase());

      return matchesSearch && matchesState && matchesValue && matchesAuthor && matchesAttention && matchesNewlyImported && matchesCardFilter && matchesMitreFilter;
    });
  }, [rules, searchQuery, selectedFilters, cardFilter, mitreFilter, allDismissals, showDismissed, ws.single, ws.tenant]);

  // Sort data
  const sortedRules = useMemo(() => {
    if (!sortColumn) return filteredRules;

    const sorted = [...filteredRules].sort((a, b) => {
      let aVal: any = a[sortColumn];
      let bVal: any = b[sortColumn];

      if (typeof aVal === 'string') {
        return sortDirection === 'asc' 
          ? aVal.localeCompare(bVal)
          : bVal.localeCompare(aVal);
      }
      
      return sortDirection === 'asc' ? aVal - bVal : bVal - aVal;
    });

    return sorted;
  }, [filteredRules, sortColumn, sortDirection]);

  // Pagination
  const totalPages = Math.ceil(sortedRules.length / pageSize);
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = startIndex + pageSize;
  const currentRules = sortedRules.slice(startIndex, endIndex);

  // Handlers
  const handleSort = (field: SortField) => {
    if (sortColumn === field) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortColumn(field);
      setSortDirection('asc');
    }
  };

  const getSortIcon = (field: SortField) => {
    if (sortColumn !== field) {
      return <ArrowUpDown className="w-3.5 h-3.5 text-[#092E3F]/30 opacity-0 group-hover:opacity-100 transition-opacity" />;
    }
    return sortDirection === 'asc' 
      ? <ArrowUp className="w-3.5 h-3.5 text-[#2A96A8]" />
      : <ArrowDown className="w-3.5 h-3.5 text-[#2A96A8]" />;
  };

  const handleSelectAll = () => {
    if (selectedRules.length === currentRules.length) {
      setSelectedRules([]);
    } else {
      setSelectedRules(currentRules.map(rule => rule.id));
    }
  };

  const handleSelectRule = (ruleId: string) => {
    setSelectedRules(prev => {
      if (prev.includes(ruleId)) {
        return prev.filter(id => id !== ruleId);
      } else {
        return [...prev, ruleId];
      }
    });
  };

  const toggleFilterSection = (section: string) => {
    setExpandedFilterSection(expandedFilterSection === section ? null : section);
  };

  const toggleFilterValue = (category: keyof typeof selectedFilters, value: string) => {
    setSelectedFilters(prev => ({
      ...prev,
      [category]: prev[category].includes(value)
        ? prev[category].filter(v => v !== value)
        : [...prev[category], value]
    }));
  };

  const clearFilters = () => {
    setSelectedFilters({
      state: [],
      value: [],
      author: [],
      attention: [],
      newlyImported: false
    });
  };

  const handleImportRules = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const content = e.target?.result as string;
        const importedData = JSON.parse(content);
        
        // Validate the imported data
        if (!Array.isArray(importedData)) {
          toast.error('Invalid file format. Expected an array of alert rules.');
          return;
        }

        // Validate each rule has required fields
        const isValid = importedData.every(rule => 
          rule.id && rule.name && rule.author && rule.version && 
          rule.mitre && rule.logSources && rule.value && rule.state && 
          typeof rule.clientsApplied === 'number' && rule.attention && rule.action
        );

        if (!isValid) {
          toast.error('Invalid alert rule format. Please check the JSON structure.');
          return;
        }

        // Merge imported rules with existing ones (avoid duplicates by id)
        setAlertRules(prevRules => {
          const existingIds = new Set(prevRules.map(rule => rule.id));
          const newRules = importedData
            .filter((rule: AlertRule) => !existingIds.has(rule.id))
            .map((rule: AlertRule) => ({ ...rule, isNewlyImported: true }));
          
          if (newRules.length === 0) {
            toast.info('No new rules to import. All rules already exist.');
            return prevRules;
          }
          
          toast.success(`Successfully imported ${newRules.length} alert rule${newRules.length > 1 ? 's' : ''}`);
          
          // Auto-filter to show newly imported rules
          setSelectedFilters(prev => ({ ...prev, newlyImported: true }));
          setCurrentPage(1);
          
          return [...prevRules, ...newRules];
        });

      } catch (error) {
        toast.error('Failed to parse JSON file. Please check the file format.');
        console.error('Import error:', error);
      }
    };

    reader.readAsText(file);
    
    // Reset the input so the same file can be imported again
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const uniqueStates = ['Enabled', 'Disabled'];
  const uniqueValues = ['High', 'Medium', 'Low'];
  const uniqueAuthors = ['Microsoft', 'Seculyze', 'Custom'];
  const uniqueAttention = [
    'High Value Alert',
    'Medium Value Alert',
    'Low Value Alert',
    'Update Available',
    'New Rule',
    'Client Misalignment',
    'Version Misalignment',
    'Disable Aligned'
  ].filter(a => !(ws.single && CROSS_TENANT_ATTENTIONS.has(a)));

  const dateFilterOptions = ['All time', 'Last 24 hours', 'Last 7 days', 'Last 30 days', 'Last 90 days', 'Last 6 months', 'Last year'];

  const handlePreviousPage = () => {
    setCurrentPage(prev => Math.max(1, prev - 1));
  };

  const handleNextPage = () => {
    setCurrentPage(prev => Math.min(totalPages, prev + 1));
  };

  const handlePageClick = (page: number) => {
    setCurrentPage(page);
  };
  
  // Handle applying newly imported rules to clients
  const handleApplyToClients = () => {
    // Get all newly imported rule IDs
    const newlyImportedRuleIds = alertRules
      .filter(rule => rule.isNewlyImported)
      .map(rule => rule.id);
    
    setSelectedRules(newlyImportedRuleIds);
    setIsApplyToClientsModalOpen(true);
  };
  
  const handleConfirmApplyToClients = () => {
    if (selectedClientsForApplication.length === 0) {
      toast.error('Please select at least one client');
      return;
    }
    
    // Apply rules to selected clients
    setAlertRules(prevRules => 
      prevRules.map(rule => {
        if (rule.isNewlyImported) {
          return {
            ...rule,
            isNewlyImported: false,
            clientsApplied: selectedClientsForApplication.length,
            clientNames: mockClients
              .filter(c => selectedClientsForApplication.includes(c.id))
              .map(c => c.name)
          };
        }
        return rule;
      })
    );
    
    toast.success(`Successfully applied ${alertRules.filter(r => r.isNewlyImported).length} rules to ${selectedClientsForApplication.length} client${selectedClientsForApplication.length > 1 ? 's' : ''}`);
    
    // Clear newly imported filter
    setSelectedFilters(prev => ({ ...prev, newlyImported: false }));
    setSelectedClientsForApplication([]);
    setIsApplyToClientsModalOpen(false);
    setSelectedRules([]);
  };
  
  // Single view has one workspace, so there is nothing to pick — Apply puts
  // the imported rules straight into it.
  const handleApplyToTenant = () => {
    if (!ws.tenant) return;
    const t = ws.tenant;
    const count = alertRules.filter(r => r.isNewlyImported).length;
    setAlertRules(prevRules =>
      prevRules.map(rule => {
        if (!rule.isNewlyImported) return rule;
        const names = rule.clientNames?.includes(t) ? rule.clientNames : [...(rule.clientNames ?? []), t];
        return { ...rule, isNewlyImported: false, clientNames: names, clientsApplied: names.length };
      })
    );
    toast.success(`Applied ${count} rule${count !== 1 ? 's' : ''}`);
    setSelectedFilters(prev => ({ ...prev, newlyImported: false }));
  };

  const handleDismissNewlyImported = () => {
    // Remove the newly imported flag from all rules
    setAlertRules(prevRules => 
      prevRules.map(rule => ({ ...rule, isNewlyImported: false }))
    );
    
    // Clear the filter
    setSelectedFilters(prev => ({ ...prev, newlyImported: false }));
    
    toast.info('Newly imported rules moved to general list');
  };

  const getPageNumbers = () => {
    const pages = [];
    const maxVisible = 5;
    
    if (totalPages <= maxVisible) {
      for (let i = 1; i <= totalPages; i++) {
        pages.push(i);
      }
    } else {
      if (currentPage <= 3) {
        for (let i = 1; i <= 4; i++) {
          pages.push(i);
        }
        pages.push(-1);
        pages.push(totalPages);
      } else if (currentPage >= totalPages - 2) {
        pages.push(1);
        pages.push(-1);
        for (let i = totalPages - 3; i <= totalPages; i++) {
          pages.push(i);
        }
      } else {
        pages.push(1);
        pages.push(-1);
        for (let i = currentPage - 1; i <= currentPage + 1; i++) {
          pages.push(i);
        }
        pages.push(-1);
        pages.push(totalPages);
      }
    }
    
    return pages;
  };

  return (
    <div className="flex-1 overflow-auto bg-gradient-to-br from-gray-50 to-gray-100">
      <div className="p-6">
        {/* Header */}
        <div className="mb-6">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-3">
              <Bell className="w-6 h-6 text-[#092E3F]" />
              <h1 className="text-[#092E3F]">
                ALERT RULES
              </h1>
            </div>

            <div className="flex items-center gap-4">
              <div className="text-xs text-[#092E3F]/60 flex items-center gap-2">
                <RotateCw className="w-3.5 h-3.5" />
                {ws.single ? 'Auto-synced from Microsoft Sentinel' : 'Auto-synced from Sentinel workspaces'}
              </div>

              {/* Distribution Source Dropdown — choosing what every tenant is
                  aligned to is a fleet decision, so it lives in All clients */}
              {distributionSource && !ws.single && (
                <div className="relative">
                  <button
                    onClick={() => setIsSourceDropdownOpen(v => !v)}
                    className="flex items-center gap-2 px-3 py-2 bg-white border border-[var(--stroke)] rounded-[8px] hover:border-[#2A96A8] transition-all text-sm"
                  >
                    <div className="w-5 h-5 rounded-full bg-[#2A96A8]/20 flex items-center justify-center shrink-0">
                      <Building2 className="w-3 h-3 text-[#2A96A8]" />
                    </div>
                    <div className="text-left">
                      <p className="text-[10px] text-[#092E3F]/50 uppercase tracking-wider leading-none mb-0.5">Baseline Tenant</p>
                      <p className="text-xs font-semibold text-[#092E3F] leading-none">{distributionSource}</p>
                    </div>
                    <ChevronDown className="w-3.5 h-3.5 text-[#092E3F]/40 ml-1" />
                  </button>

                  {isSourceDropdownOpen && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => setIsSourceDropdownOpen(false)} />
                      <div className="absolute right-0 top-full mt-2 w-64 bg-white rounded-[8px] shadow-xl border border-[var(--stroke)] z-50 overflow-hidden">
                        <div className="px-4 py-3 border-b border-gray-100 bg-[#f8fdfe]">
                          <p className="text-[10px] uppercase tracking-widest text-[#2A96A8] font-medium mb-0.5">Change Baseline Tenant</p>
                          <p className="text-[11px] text-[#092E3F]/60">Select the master workspace to sync rules from</p>
                        </div>
                        <div className="px-3 pt-2 pb-1">
                          <div className="relative">
                            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3 h-3 text-[#6b828c]" />
                            <input
                              autoFocus
                              type="text"
                              value={sourceSearchQuery}
                              onChange={e => setSourceSearchQuery(e.target.value)}
                              placeholder="Search tenant…"
                              className="w-full pl-7 pr-3 py-1.5 text-xs bg-gray-50 border border-[var(--stroke)] rounded-[8px] text-[#092E3F] placeholder:text-[#d6d6d6] focus:outline-none focus:border-[#2A96A8]"
                            />
                          </div>
                        </div>
                        <div className="max-h-52 overflow-y-auto py-1">
                          {mockClients.filter(c => c.name.toLowerCase().includes(sourceSearchQuery.toLowerCase())).map(client => (
                            <button
                              key={client.id}
                              onClick={() => {
                                if (client.name !== distributionSource) {
                                  setPendingSourceChange(client.name);
                                }
                                setIsSourceDropdownOpen(false);
                                setSourceSearchQuery('');
                              }}
                              className={`w-full flex items-center gap-3 px-4 py-2.5 text-left text-sm transition-colors ${
                                client.name === distributionSource
                                  ? 'bg-[#2A96A8]/10 text-[#2A96A8]'
                                  : 'text-[#092E3F] hover:bg-gray-50'
                              }`}
                            >
                              <div className="w-6 h-6 rounded-full bg-gradient-to-br from-[#2A96A8]/30 to-[#092E3F]/20 flex items-center justify-center text-[10px] font-bold text-[#092E3F] shrink-0">
                                {client.name[0]}
                              </div>
                              <span className="flex-1">{client.name}</span>
                              {client.name === distributionSource && <Check className="w-3.5 h-3.5" />}
                            </button>
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Workflow breadcrumb */}
          {!ws.single && distributionSource && (
            <p className="text-xs text-[#092E3F]/40">
              <span className="font-medium text-[#092E3F]/60">Workflow:</span>
              {' '}Set a baseline tenant → Review deviations from the baseline → Align tenants back to the baseline
            </p>
          )}
        </div>

        {/* Empty state — no distribution source selected */}
        {!distributionSource && !isSyncing && !ws.single && (
          <div className="flex flex-col items-center justify-center min-h-[60vh] text-center">
            <div className="w-20 h-20 rounded-[8px] bg-[#2A96A8]/10 flex items-center justify-center mb-6">
              <Building2 className="w-10 h-10 text-[#2A96A8]" />
            </div>
            <h2 className="text-xl font-semibold text-[#092E3F] mb-2">Select a Baseline Tenant</h2>
            <p className="text-sm text-[#092E3F]/50 max-w-sm mb-8">
              Choose the tenant workspace that serves as your source of truth. When other tenants deviate from it, we'll recommend aligning them back to the baseline.
            </p>
            <div className="w-full max-w-sm mb-4">
              <div className="relative mb-3">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#6b828c]" />
                <input
                  type="text"
                  value={sourceSearchQuery}
                  onChange={e => setSourceSearchQuery(e.target.value)}
                  placeholder="Search tenant workspaces…"
                  className="w-full pl-9 pr-4 py-2.5 text-sm bg-white border border-[var(--stroke)] rounded-[8px] text-[#092E3F] placeholder:text-[#d6d6d6] focus:outline-none focus:border-[#2A96A8] shadow-sm"
                />
              </div>
              <div className="bg-white border border-[var(--stroke)] rounded-[8px] shadow-sm overflow-hidden max-h-64 overflow-y-auto">
                {mockClients.filter(c => c.name.toLowerCase().includes(sourceSearchQuery.toLowerCase())).map((client, i, arr) => (
                  <button
                    key={client.id}
                    onClick={() => {
                      setSourceSearchQuery('');
                      activateSource(client.name);
                    }}
                    className={`w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-[#f8fdfe] transition-colors ${i < arr.length - 1 ? 'border-b border-gray-100' : ''}`}
                  >
                    <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#2A96A8]/30 to-[#092E3F]/20 flex items-center justify-center text-sm font-bold text-[#092E3F] shrink-0">
                      {client.name[0]}
                    </div>
                    <div className="flex-1 text-left">
                      <p className="text-sm font-medium text-[#092E3F]">{client.name}</p>
                      <p className="text-[11px] text-[#092E3F]/40">Microsoft Sentinel workspace</p>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[#2A96A8] opacity-0 group-hover:opacity-100" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Syncing loading screen */}
        {isSyncing && syncingTenant && !ws.single && (
          <div className="flex flex-col items-center justify-center min-h-[60vh] text-center select-none">
            <div className="relative w-20 h-20 mb-8">
              <div className="absolute inset-0 rounded-[8px] bg-[#2A96A8]/20 animate-ping" style={{ animationDuration: '1.4s' }} />
              <div className="relative w-20 h-20 rounded-[8px] bg-[#2A96A8]/10 flex items-center justify-center">
                <Building2 className="w-10 h-10 text-[#2A96A8]" />
              </div>
            </div>
            <h2 className="text-xl font-semibold text-[#092E3F] mb-1">Syncing {syncingTenant}</h2>
            <p className="text-sm text-[#092E3F]/50 mb-8">Connecting to Microsoft Sentinel workspace…</p>
            <div className="w-72 h-1.5 bg-[#e5f2f4] rounded-full overflow-hidden mb-8">
              <div
                className="h-full bg-[#2A96A8] rounded-full transition-all duration-500 ease-out"
                style={{ width: `${syncProgress}%` }}
              />
            </div>
            <div className="space-y-3 w-72 text-left">
              {syncSteps.map((step, i) => (
                <div key={i} className="flex items-center gap-3">
                  {step.status === 'done'
                    ? <CheckCircle className="w-4 h-4 text-green-500 shrink-0" />
                    : step.status === 'active'
                      ? <Loader2 className="w-4 h-4 text-[#2A96A8] shrink-0 animate-spin" />
                      : <div className="w-4 h-4 rounded-full border-2 border-gray-300 shrink-0" />
                  }
                  <span className={`text-sm transition-colors ${
                    step.status === 'done' ? 'text-[#092E3F]' :
                    step.status === 'active' ? 'text-[#2A96A8] font-medium' :
                    'text-[#6b828c]/40'
                  }`}>{step.label}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Confirmation modal for changing distribution source */}
        {pendingSourceChange && !ws.single && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
            <div className="bg-white rounded-[8px] shadow-2xl w-full max-w-md mx-4 overflow-hidden">
              <div className="bg-amber-50 border-b border-amber-100 px-6 py-5">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-full bg-amber-100 flex items-center justify-center shrink-0 mt-0.5">
                    <AlertTriangle className="w-5 h-5 text-amber-600" />
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-[#092E3F]">Change Baseline Tenant?</h3>
                    <p className="text-sm text-[#092E3F]/60 mt-0.5">This will replace your current source of truth</p>
                  </div>
                </div>
              </div>
              <div className="px-6 py-5">
                <p className="text-sm text-[#092E3F]/70 mb-4">
                  You are about to switch the baseline tenant from{' '}
                  <span className="font-semibold text-[#092E3F]">{distributionSource}</span> to{' '}
                  <span className="font-semibold text-[#092E3F]">{pendingSourceChange}</span>.
                </p>
                <ul className="space-y-2 mb-5">
                  {[
                    'Alert rules will be re-synced from the new workspace',
                    'All recommendations will be recalculated against the new baseline',
                    'Your current filters and view settings will reset',
                    'Dismissal history will be preserved',
                  ].map((item, i) => (
                    <li key={i} className="flex items-start gap-2 text-xs text-[#092E3F]/60">
                      <div className="w-1.5 h-1.5 rounded-full bg-amber-400 mt-1.5 shrink-0" />
                      {item}
                    </li>
                  ))}
                </ul>
                <div className="flex gap-3">
                  <button
                    onClick={() => setPendingSourceChange(null)}
                    className="flex-1 px-4 py-2.5 border border-[var(--stroke)] rounded-[8px] text-sm text-[#092E3F] hover:bg-gray-50 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => {
                      const next = pendingSourceChange;
                      setPendingSourceChange(null);
                      setDistributionSource(null);
                      setSearchQuery('');
                      clearFilters();
                      activateSource(next!);
                    }}
                    className="flex-1 px-4 py-2.5 bg-[#092E3F] text-white rounded-[8px] text-sm font-medium hover:bg-[#092E3F]/90 transition-colors"
                  >
                    Yes, Switch Source
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Main content — only shown when a distribution source is selected.
            A workspace shows its own rules whether or not a baseline is set. */}
        {(distributionSource || ws.single) && (<>

        {/* Stats Cards */}
        <div className="flex gap-4 mb-6 items-stretch">
          {/* Alert Rules Score */}
          <div className="shrink-0">
            <SzCommandCard
              enabled={rules.filter(r => r.state === 'Enabled').length}
              total={rules.length}
              updateCount={rules.filter(r => getAttentionQueue(r).some(q => q.action === 'Update')).length}
              enableCount={rules.filter(r => r.state === 'Disabled' && getAttentionQueue(r).some(q => q.action === 'Enable')).length}
              disableCount={rules.filter(r => getAttentionQueue(r).some(q => q.action === 'Disable')).length}
              onUpdateClick={() => {
                if (cardFilter === 'update') {
                  setCardFilter(null);
                  toast.info('Update filter cleared');
                } else {
                  setCardFilter('update');
                  toast.success('Showing rules that need updates');
                }
              }}
              onEnableClick={() => {
                if (cardFilter === 'enable') {
                  setCardFilter(null);
                  toast.info('Enable filter cleared');
                } else {
                  setCardFilter('enable');
                  toast.success('Showing rules to enable');
                }
              }}
              onDisableClick={() => {
                if (cardFilter === 'disable') {
                  setCardFilter(null);
                  toast.info('Disable filter cleared');
                } else {
                  setCardFilter('disable');
                  toast.success('Showing rules to disable');
                }
              }}
              activeFilter={cardFilter}
            />
          </div>

          {/* Needs Attention */}
          <div className="shrink-0 min-w-[200px]">
            <button
              onClick={() => {
                if (selectedFilters.attention.length > 0) {
                  setSelectedFilters(prev => ({
                    ...prev,
                    attention: []
                  }));
                  toast.info('Attention filter cleared');
                } else {
                  setSelectedFilters(prev => ({
                    ...prev,
                    attention: ATTENTION_FILTER_SET.filter(a => !(ws.single && CROSS_TENANT_ATTENTIONS.has(a)))
                  }));
                  toast.success('Showing all items needing attention');
                }
              }}
              className={`bg-white rounded-[8px] border border-[var(--stroke)] p-6 hover:bg-gray-50 transition-colors cursor-pointer text-left h-full flex flex-col ${
                selectedFilters.attention.length > 0 ? 'ring-2 ring-[#2A96A8]' : ''
              }`}
            >
              <div className="content-stretch flex items-start justify-center relative shrink-0 w-full">
                <div className="[word-break:break-word] flex flex-col font-['Lato:Black',sans-serif] justify-center leading-[0] not-italic relative shrink-0 text-[#092e3f] text-[14px] text-center tracking-[1.25px] uppercase whitespace-nowrap">
                  <p className="leading-[20px]">NEEDS ATTENTION</p>
                </div>
              </div>
              <div className="flex flex-col items-center justify-center flex-1 gap-2">
                <div className="text-center">
                  <div className="text-5xl font-bold text-[#092E3F]">{attentionCount}</div>
                </div>
                <div className="text-xs text-[#092E3F]/40 uppercase tracking-wider">Click to filter</div>
              </div>
            </button>
          </div>

          {/* MITRE Coverage */}
          <div className="flex-1 min-w-0">
            <MitreCoverageCard
              rules={rules}
              activeMitre={mitreFilter}
              onMitreClick={(mitre) => {
                if (mitreFilter === mitre) {
                  setMitreFilter(null);
                  toast.info('MITRE filter cleared');
                } else {
                  setMitreFilter(mitre);
                  toast.success(`Showing rules for ${mitre}`);
                }
              }}
            />
          </div>
        </div>

        {/* Active Card Filters Banner */}
        {(cardFilter || mitreFilter || selectedFilters.attention.length > 0) && (
          <div className="mb-6 bg-[#2A96A8]/10 border border-[#2A96A8]/30 rounded-[8px] p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3 flex-wrap">
                <span className="text-sm font-medium text-[#092E3F]">Active Filters:</span>
                {cardFilter && (
                  <span className="px-3 py-1.5 bg-white rounded-[8px] text-sm text-[#092E3F] flex items-center gap-2">
                    {cardFilter === 'update' ? 'Update Rules' : cardFilter === 'enable' ? 'Enable Rules' : 'Disable Rules'}
                    <button
                      onClick={() => setCardFilter(null)}
                      className="hover:bg-gray-100 rounded-[8px] p-0.5"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}
                {mitreFilter && (
                  <span className="px-3 py-1.5 bg-white rounded-[8px] text-sm text-[#092E3F] flex items-center gap-2">
                    MITRE: {mitreFilter}
                    <button
                      onClick={() => setMitreFilter(null)}
                      className="hover:bg-gray-100 rounded-[8px] p-0.5"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}
                {selectedFilters.attention.length > 0 && (
                  <span className="px-3 py-1.5 bg-white rounded-[8px] text-sm text-[#092E3F] flex items-center gap-2">
                    Needs Attention ({selectedFilters.attention.length} type{selectedFilters.attention.length > 1 ? 's' : ''})
                    <button
                      onClick={() => setSelectedFilters(prev => ({ ...prev, attention: [] }))}
                      className="hover:bg-gray-100 rounded-[8px] p-0.5"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}
              </div>
              <button
                onClick={() => {
                  setCardFilter(null);
                  setMitreFilter(null);
                  setSelectedFilters(prev => ({ ...prev, attention: [] }));
                  toast.info('All card filters cleared');
                }}
                className="px-4 py-2 text-sm text-[#092E3F]/70 hover:text-[#092E3F] hover:bg-white/50 rounded-[8px] transition-all"
              >
                Clear All
              </button>
            </div>
          </div>
        )}

        {/* Newly Imported Banner */}
        {selectedFilters.newlyImported && newlyImportedCount > 0 && (
          <div className="mb-6 bg-[#2A96A8]/10 border border-[#2A96A8]/30 rounded-[8px] p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-[#2A96A8]/20 flex items-center justify-center">
                  <Bell className="w-5 h-5 text-[#2A96A8]" />
                </div>
                <div>
                  <h3 className="text-sm font-medium text-[#092E3F]">
                    {newlyImportedCount} Newly Imported Rule{newlyImportedCount > 1 ? 's' : ''}
                  </h3>
                  <p className="text-xs text-[#092E3F]/60 mt-0.5">
                    {ws.single
                      ? 'Review and apply these rules, or dismiss to move them to the general list'
                      : 'Review and apply these rules to your clients, or dismiss to move them to the general list'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleDismissNewlyImported}
                  className="px-4 py-2 text-sm text-[#092E3F]/70 hover:text-[#092E3F] hover:bg-white/50 rounded-[8px] transition-all"
                >
                  Dismiss
                </button>
                <button
                  onClick={ws.single ? handleApplyToTenant : handleApplyToClients}
                  className="px-4 py-2 bg-[#2A96A8] text-white text-sm font-medium rounded-[8px] hover:bg-[#2A96A8]/90 transition-all"
                >
                  {ws.single ? 'Apply' : 'Apply to Clients'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Distribution Action Bar — distributing is from one tenant to the
            others, which has no meaning inside a single workspace */}
        {selectedRules.length > 0 && !ws.single && (
          <div className="mb-6 bg-gradient-to-r from-[#2A96A8]/10 to-blue-50 border border-[#2A96A8]/30 rounded-[8px] p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-[#2A96A8]/20 flex items-center justify-center">
                  <ArrowRight className="w-5 h-5 text-[#2A96A8]" />
                </div>
                <div>
                  <h3 className="text-sm font-medium text-[#092E3F]">
                    {selectedRules.length} Rule{selectedRules.length > 1 ? 's' : ''} Selected
                  </h3>
                  <p className="text-xs text-[#092E3F]/60 mt-0.5">
                    Ready to distribute to other tenant workspaces
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setSelectedRules([])}
                  className="px-4 py-2 text-sm text-[#092E3F]/70 hover:text-[#092E3F] hover:bg-white/50 rounded-[8px] transition-all"
                >
                  Clear Selection
                </button>
                <button
                  onClick={() => setIsDistributeModalOpen(true)}
                  className="flex items-center gap-2 px-4 py-2 bg-[#2A96A8] text-white text-sm font-medium rounded-[8px] hover:bg-[#2A96A8]/90 transition-all"
                >
                  <Users className="w-4 h-4" />
                  Distribute to Clients
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Controls Bar */}
        <div className="mb-6">
          <div className="flex items-center gap-3 flex-wrap mb-4">
            {/* Search */}
            <div className="relative flex-1 min-w-[280px]">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[#092E3F]/40" />
              <input
                type="text"
                placeholder="Search alert rules..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full pl-[48px] pr-[16px] py-3.5 bg-white border border-[var(--stroke)] rounded-[8px] text-sm text-[#092E3F] placeholder:text-[#092E3F]/40 focus:outline-none focus:ring-2 focus:ring-[#2A96A8]/20 focus:border-[#2A96A8] transition-all pt-[10px] pb-[8px]"
              />
            </div>

            {/* Date Filter */}
            <div className="relative">
              <button 
                className="flex items-center gap-2 px-[20px] py-[10px] bg-white border border-[var(--stroke)] rounded-[8px] hover:border-[#2A96A8] transition-all text-sm text-[#092E3F]"
                onClick={() => setIsDateDropdownOpen(!isDateDropdownOpen)}
              >
                <Calendar className="w-4 h-4 text-[#092E3F]/60" />
                <span>{selectedDate}</span>
              </button>

              {isDateDropdownOpen && (
                <>
                  <div 
                    className="fixed inset-0 z-40" 
                    onClick={() => setIsDateDropdownOpen(false)}
                  />
                  <div className="absolute left-0 top-full mt-2 w-56 bg-white rounded-[8px] shadow-xl border border-[var(--stroke)] py-2 z-50 max-h-96 overflow-y-auto scrollbar-thin scrollbar-thumb-gray-300 scrollbar-track-transparent">
                    {dateFilterOptions.map((option) => (
                      <button
                        key={option}
                        className={`w-full px-4 py-2.5 text-left text-sm transition-colors flex items-center justify-between ${
                          selectedDate === option
                            ? 'bg-[#2A96A8]/10 text-[#2A96A8]'
                            : 'text-[#092E3F] hover:bg-gray-50'
                        }`}
                        onClick={() => {
                          setSelectedDate(option);
                          setIsDateDropdownOpen(false);
                        }}
                      >
                        <span>{option}</span>
                        {selectedDate === option && (
                          <Check className="w-4 h-4" />
                        )}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Filters */}
            <div className="relative">
              <button 
                className="flex items-center gap-2 px-[20px] py-[10px] bg-white border border-[var(--stroke)] rounded-[8px] hover:border-[#2A96A8] transition-all text-sm text-[#092E3F]"
                onClick={() => setIsFiltersDropdownOpen(!isFiltersDropdownOpen)}
              >
                <Filter className="w-4 h-4 text-[#092E3F]/60" />
                <span>Filters</span>
                {(selectedFilters.state.length > 0 || selectedFilters.value.length > 0 || selectedFilters.author.length > 0 || selectedFilters.attention.length > 0) && (
                  <span className="ml-1 px-1.5 py-0.5 bg-[#2A96A8] text-white text-xs rounded-[8px]">
                    {selectedFilters.state.length + selectedFilters.value.length + selectedFilters.author.length + selectedFilters.attention.length}
                  </span>
                )}
              </button>

              {isFiltersDropdownOpen && (
                <>
                  <div 
                    className="fixed inset-0 z-40" 
                    onClick={() => setIsFiltersDropdownOpen(false)}
                  />
                  <div className="absolute left-0 top-full mt-2 w-72 bg-white rounded-[8px] shadow-xl border border-[var(--stroke)] z-50 max-h-96 overflow-y-auto scrollbar-thin scrollbar-thumb-gray-300 scrollbar-track-transparent">
                    <div className="px-4 py-3 border-b border-gray-100">
                      <p className="text-xs uppercase tracking-wider text-[#092E3F]/50">Advanced Filters</p>
                    </div>

                    {/* State Filter */}
                    <div className="border-b border-gray-100">
                      <button
                        className="w-full px-4 py-3 flex items-center justify-between hover:bg-gray-50 transition-colors"
                        onClick={() => toggleFilterSection('state')}
                      >
                        <span className="text-sm text-[#092E3F]">State</span>
                        <div className="flex items-center gap-2">
                          {selectedFilters.state.length > 0 && (
                            <span className="px-1.5 py-0.5 bg-[#2A96A8] text-white text-xs rounded-[8px]">
                              {selectedFilters.state.length}
                            </span>
                          )}
                          {expandedFilterSection === 'state' ? (
                            <ChevronUp className="w-4 h-4 text-[#092E3F]/60" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-[#092E3F]/60" />
                          )}
                        </div>
                      </button>
                      {expandedFilterSection === 'state' && (
                        <div className="px-4 pb-2 space-y-1">
                          {uniqueStates.map((state) => (
                            <label
                              key={state}
                              className="flex items-center gap-3 px-2 py-2 hover:bg-gray-50 rounded-[8px] cursor-pointer transition-colors"
                            >
                              <div className="relative flex items-center">
                                <input
                                  type="checkbox"
                                  checked={selectedFilters.state.includes(state)}
                                  onChange={() => toggleFilterValue('state', state)}
                                  className="peer sr-only"
                                />
                                <div className="w-4 h-4 rounded-[4px] border-2 border-gray-300 peer-checked:bg-[#2A96A8] peer-checked:border-[#2A96A8] transition-all duration-200 flex items-center justify-center">
                                  <svg 
                                    className={`w-2.5 h-2.5 text-white transition-all duration-200 ${
                                      selectedFilters.state.includes(state) 
                                        ? 'opacity-100 scale-100' 
                                        : 'opacity-0 scale-50'
                                    }`}
                                    fill="none" 
                                    viewBox="0 0 24 24" 
                                    stroke="currentColor" 
                                    strokeWidth="3"
                                  >
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                  </svg>
                                </div>
                              </div>
                              <span className="text-sm text-[#092E3F]">{state}</span>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Value Filter */}
                    <div className="border-b border-gray-100">
                      <button
                        className="w-full px-4 py-3 flex items-center justify-between hover:bg-gray-50 transition-colors"
                        onClick={() => toggleFilterSection('value')}
                      >
                        <span className="text-sm text-[#092E3F]">Value</span>
                        <div className="flex items-center gap-2">
                          {selectedFilters.value.length > 0 && (
                            <span className="px-1.5 py-0.5 bg-[#2A96A8] text-white text-xs rounded-[8px]">
                              {selectedFilters.value.length}
                            </span>
                          )}
                          {expandedFilterSection === 'value' ? (
                            <ChevronUp className="w-4 h-4 text-[#092E3F]/60" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-[#092E3F]/60" />
                          )}
                        </div>
                      </button>
                      {expandedFilterSection === 'value' && (
                        <div className="px-4 pb-2 space-y-1">
                          {uniqueValues.map((value) => (
                            <label
                              key={value}
                              className="flex items-center gap-3 px-2 py-2 hover:bg-gray-50 rounded-[8px] cursor-pointer transition-colors"
                            >
                              <div className="relative flex items-center">
                                <input
                                  type="checkbox"
                                  checked={selectedFilters.value.includes(value)}
                                  onChange={() => toggleFilterValue('value', value)}
                                  className="peer sr-only"
                                />
                                <div className="w-4 h-4 rounded-[4px] border-2 border-gray-300 peer-checked:bg-[#2A96A8] peer-checked:border-[#2A96A8] transition-all duration-200 flex items-center justify-center">
                                  <svg 
                                    className={`w-2.5 h-2.5 text-white transition-all duration-200 ${
                                      selectedFilters.value.includes(value) 
                                        ? 'opacity-100 scale-100' 
                                        : 'opacity-0 scale-50'
                                    }`}
                                    fill="none" 
                                    viewBox="0 0 24 24" 
                                    stroke="currentColor" 
                                    strokeWidth="3"
                                  >
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                  </svg>
                                </div>
                              </div>
                              <span className="text-sm text-[#092E3F]">{value}</span>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Author Filter */}
                    <div className="border-b border-gray-100">
                      <button
                        className="w-full px-4 py-3 flex items-center justify-between hover:bg-gray-50 transition-colors"
                        onClick={() => toggleFilterSection('author')}
                      >
                        <span className="text-sm text-[#092E3F]">Author</span>
                        <div className="flex items-center gap-2">
                          {selectedFilters.author.length > 0 && (
                            <span className="px-1.5 py-0.5 bg-[#2A96A8] text-white text-xs rounded-[8px]">
                              {selectedFilters.author.length}
                            </span>
                          )}
                          {expandedFilterSection === 'author' ? (
                            <ChevronUp className="w-4 h-4 text-[#092E3F]/60" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-[#092E3F]/60" />
                          )}
                        </div>
                      </button>
                      {expandedFilterSection === 'author' && (
                        <div className="px-4 pb-2 space-y-1">
                          {uniqueAuthors.map((author) => (
                            <label
                              key={author}
                              className="flex items-center gap-3 px-2 py-2 hover:bg-gray-50 rounded-[8px] cursor-pointer transition-colors"
                            >
                              <div className="relative flex items-center">
                                <input
                                  type="checkbox"
                                  checked={selectedFilters.author.includes(author)}
                                  onChange={() => toggleFilterValue('author', author)}
                                  className="peer sr-only"
                                />
                                <div className="w-4 h-4 rounded-[4px] border-2 border-gray-300 peer-checked:bg-[#2A96A8] peer-checked:border-[#2A96A8] transition-all duration-200 flex items-center justify-center">
                                  <svg 
                                    className={`w-2.5 h-2.5 text-white transition-all duration-200 ${
                                      selectedFilters.author.includes(author) 
                                        ? 'opacity-100 scale-100' 
                                        : 'opacity-0 scale-50'
                                    }`}
                                    fill="none" 
                                    viewBox="0 0 24 24" 
                                    stroke="currentColor" 
                                    strokeWidth="3"
                                  >
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                  </svg>
                                </div>
                              </div>
                              <span className="text-sm text-[#092E3F]">{author === 'Custom' ? 'Company Name' : author}</span>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Attention Filter */}
                    <div className="border-b border-gray-100">
                      <button
                        className="w-full px-4 py-3 flex items-center justify-between hover:bg-gray-50 transition-colors"
                        onClick={() => toggleFilterSection('attention')}
                      >
                        <span className="text-sm text-[#092E3F]">Attention</span>
                        <div className="flex items-center gap-2">
                          {selectedFilters.attention.length > 0 && (
                            <span className="px-1.5 py-0.5 bg-[#2A96A8] text-white text-xs rounded-[8px]">
                              {selectedFilters.attention.length}
                            </span>
                          )}
                          {expandedFilterSection === 'attention' ? (
                            <ChevronUp className="w-4 h-4 text-[#092E3F]/60" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-[#092E3F]/60" />
                          )}
                        </div>
                      </button>
                      {expandedFilterSection === 'attention' && (
                        <div className="px-4 pb-2 space-y-1">
                          {uniqueAttention.map((attention) => (
                            <label
                              key={attention}
                              className="flex items-center gap-3 px-2 py-2 hover:bg-gray-50 rounded-[8px] cursor-pointer transition-colors"
                            >
                              <div className="relative flex items-center">
                                <input
                                  type="checkbox"
                                  checked={selectedFilters.attention.includes(attention)}
                                  onChange={() => toggleFilterValue('attention', attention)}
                                  className="peer sr-only"
                                />
                                <div className="w-4 h-4 rounded-[4px] border-2 border-gray-300 peer-checked:bg-[#2A96A8] peer-checked:border-[#2A96A8] transition-all duration-200 flex items-center justify-center">
                                  <svg 
                                    className={`w-2.5 h-2.5 text-white transition-all duration-200 ${
                                      selectedFilters.attention.includes(attention) 
                                        ? 'opacity-100 scale-100' 
                                        : 'opacity-0 scale-50'
                                    }`}
                                    fill="none" 
                                    viewBox="0 0 24 24" 
                                    stroke="currentColor" 
                                    strokeWidth="3"
                                  >
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                  </svg>
                                </div>
                              </div>
                              <span className="text-sm text-[#092E3F]">{attention}</span>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Show dismissed toggle */}
                    <div className="border-b border-gray-100">
                      <label className="flex items-center justify-between px-4 py-3 cursor-pointer hover:bg-gray-50 transition-colors">
                        <div className="flex items-center gap-2">
                          <EyeOff className="w-3.5 h-3.5 text-[#6b828c]" />
                          <span className="text-sm text-[#092E3F]">Show dismissed</span>
                        </div>
                        <div
                          className={`w-9 h-5 rounded-full transition-colors relative ${showDismissed ? 'bg-[#2A96A8]' : 'bg-gray-200'}`}
                          onClick={() => setShowDismissed(v => !v)}
                        >
                          <div className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${showDismissed ? 'translate-x-4' : 'translate-x-0.5'}`} />
                        </div>
                      </label>
                    </div>

                    {/* Clear Filters */}
                    <div className="p-4">
                      <button
                        onClick={() => {
                          clearFilters();
                          setIsFiltersDropdownOpen(false);
                        }}
                        className="w-full px-4 py-2 bg-gray-100 hover:bg-gray-200 text-[#092E3F] rounded-[8px] text-sm transition-colors"
                      >
                        Clear All Filters
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Columns */}
            <div className="relative">
              <button 
                className="flex items-center gap-2 px-[20px] py-[10px] bg-white border border-[var(--stroke)] rounded-[8px] hover:border-[#2A96A8] transition-all text-sm text-[#092E3F]"
                onClick={() => setIsColumnsDropdownOpen(!isColumnsDropdownOpen)}
              >
                <Columns3 className="w-4 h-4 text-[#092E3F]/60" />
                <span>Columns</span>
              </button>

              {isColumnsDropdownOpen && (
                <>
                  <div 
                    className="fixed inset-0 z-40" 
                    onClick={() => setIsColumnsDropdownOpen(false)}
                  />
                  <div className="absolute left-0 top-full mt-2 w-64 bg-white rounded-[8px] shadow-xl border border-[var(--stroke)] py-2 z-50 max-h-96 overflow-y-auto scrollbar-thin scrollbar-thumb-gray-300 scrollbar-track-transparent">
                    <div className="px-4 py-3 border-b border-gray-100">
                      <p className="text-xs uppercase tracking-wider text-[#092E3F]/50">Toggle Columns</p>
                    </div>
                    <div className="p-2 space-y-1">
                      {Object.entries(visibleColumns).filter(([key]) => !(ws.single && key === 'clientsApplied')).map(([key, value]) => (
                        <label
                          key={key}
                          className="flex items-center gap-3 px-2 py-2 hover:bg-gray-50 rounded-[8px] cursor-pointer transition-colors"
                        >
                          <div className="relative flex items-center">
                            <input
                              type="checkbox"
                              checked={value}
                              onChange={(e) => 
                                setVisibleColumns(prev => ({ ...prev, [key]: e.target.checked }))
                              }
                              className="peer sr-only"
                            />
                            <div className="w-4 h-4 rounded-[4px] border-2 border-gray-300 peer-checked:bg-[#2A96A8] peer-checked:border-[#2A96A8] transition-all duration-200 flex items-center justify-center">
                              <svg 
                                className={`w-2.5 h-2.5 text-white transition-all duration-200 ${
                                  value 
                                    ? 'opacity-100 scale-100' 
                                    : 'opacity-0 scale-50'
                                }`}
                                fill="none" 
                                viewBox="0 0 24 24" 
                                stroke="currentColor" 
                                strokeWidth="3"
                              >
                                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                              </svg>
                            </div>
                          </div>
                          <span className="text-sm text-[#092E3F] capitalize">
                            {key.replace(/([A-Z])/g, ' $1').trim()}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Action Buttons */}
            <div className="ml-auto flex items-center gap-2">
              {/* Dismissal log button — shows badge when active dismissals exist */}
              {Object.values(visibleDismissals).some(rd => rd.entries.some(e => !e.restoredBy)) && (
                <button
                  onClick={() => setIsDismissalLogOpen(true)}
                  className="flex items-center gap-1.5 px-3 py-[10px] bg-white hover:border-[#2A96A8] border border-[var(--stroke)] rounded-[8px] transition-all text-xs text-[#092E3F]"
                  title="View dismissal log"
                >
                  <BellOff className="w-3.5 h-3.5 text-[#6b828c]" />
                  <span>Dismissal Log</span>
                  <span className="px-1.5 py-0.5 bg-amber-400 text-[#092E3F] text-[10px] font-bold rounded-[8px]">
                    {Object.values(visibleDismissals).reduce((sum, rd) => sum + rd.entries.filter(e => !e.restoredBy).length, 0)}
                  </span>
                </button>
              )}
              <button
                onClick={() => toast.info('Undo functionality')}
                className="p-[10px] hover:bg-white rounded-[8px] transition-colors"
                title="Undo"
              >
                <Undo2 className="w-4 h-4 text-[#092E3F]/60" />
              </button>
              <button
                onClick={() => {
                  setSearchQuery('');
                  clearFilters();
                  setSelectedDate('All time');
                  toast.success('Filters reset');
                }}
                className="p-[10px] hover:bg-white rounded-[8px] transition-colors"
                title="Reset"
              >
                <RotateCw className="w-4 h-4 text-[#092E3F]/60" />
              </button>
            </div>
          </div>

          {/* The row count moved into the pagination bar; only the selection
              count still belongs above the table. */}
          {selectedRules.length > 0 && !ws.single && (
            <p className="text-xs text-[#2A96A8] text-right">{selectedRules.length} selected</p>
          )}
        </div>

        {/* Table */}
        <div className={TABLE_SHELL}>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead className={TABLE_HEAD}>
                <tr>
                  {/* Selection only feeds distribution, so a workspace has no use for it */}
                  {!ws.single && (
                  <th className={`${TABLE_TH} w-12`}>
                    <input
                      type="checkbox"
                      checked={selectedRules.length === currentRules.length && currentRules.length > 0}
                      onChange={handleSelectAll}
                      className="w-4 h-4 rounded-[4px] border-2 border-gray-300 text-[#2A96A8] focus:ring-[#2A96A8] focus:ring-offset-0 cursor-pointer"
                    />
                  </th>
                  )}
                  {visibleColumns.name && (
                    <th 
                      className={`${TABLE_TH} ${TABLE_TH_INTERACTIVE}`}
                      style={{ width: `${columnWidths.name}px`, minWidth: `${columnWidths.name}px`, maxWidth: `${columnWidths.name}px` }}
                      onClick={() => handleSort('name')}
                    >
                      <div className="flex items-center gap-2">
                        Name
                        {getSortIcon('name')}
                      </div>
                      <div 
                        className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-[#2A96A8] transition-colors flex items-center justify-center"
                        onMouseDown={handleMouseDown('name')}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="w-0.5 h-4 bg-gray-300 group-hover:bg-[#2A96A8]" />
                      </div>
                    </th>
                  )}
                  {visibleColumns.author && (
                    <th 
                      className={`${TABLE_TH} ${TABLE_TH_INTERACTIVE}`}
                      style={{ width: `${columnWidths.author}px`, minWidth: `${columnWidths.author}px`, maxWidth: `${columnWidths.author}px` }}
                      onClick={() => handleSort('author')}
                    >
                      <div className="flex items-center gap-2">
                        Author
                        {getSortIcon('author')}
                      </div>
                      <div 
                        className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-[#2A96A8] transition-colors flex items-center justify-center"
                        onMouseDown={handleMouseDown('author')}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="w-0.5 h-4 bg-gray-300 group-hover:bg-[#2A96A8]" />
                      </div>
                    </th>
                  )}
                  {visibleColumns.version && (
                    <th 
                      className={`${TABLE_TH} ${TABLE_TH_INTERACTIVE}`}
                      style={{ width: `${columnWidths.version}px`, minWidth: `${columnWidths.version}px`, maxWidth: `${columnWidths.version}px` }}
                      onClick={() => handleSort('version')}
                    >
                      <div className="flex items-center gap-2">
                        Version
                        {getSortIcon('version')}
                      </div>
                      <div 
                        className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-[#2A96A8] transition-colors flex items-center justify-center"
                        onMouseDown={handleMouseDown('version')}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="w-0.5 h-4 bg-gray-300 group-hover:bg-[#2A96A8]" />
                      </div>
                    </th>
                  )}
                  {visibleColumns.mitre && (
                    <th 
                      className={`${TABLE_TH} relative group select-none`}
                      style={{ width: `${columnWidths.mitre}px`, minWidth: `${columnWidths.mitre}px`, maxWidth: `${columnWidths.mitre}px` }}
                    >
                      <div className="flex items-center gap-2">
                        MITRE
                      </div>
                      <div 
                        className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-[#2A96A8] transition-colors flex items-center justify-center"
                        onMouseDown={handleMouseDown('mitre')}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="w-0.5 h-4 bg-gray-300 group-hover:bg-[#2A96A8]" />
                      </div>
                    </th>
                  )}
                  {visibleColumns.logSources && (
                    <th 
                      className={`${TABLE_TH} relative group select-none`}
                      style={{ width: `${columnWidths.logSources}px`, minWidth: `${columnWidths.logSources}px`, maxWidth: `${columnWidths.logSources}px` }}
                    >
                      <div className="flex items-center gap-2">
                        Log Sources
                      </div>
                      <div 
                        className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-[#2A96A8] transition-colors flex items-center justify-center"
                        onMouseDown={handleMouseDown('logSources')}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="w-0.5 h-4 bg-gray-300 group-hover:bg-[#2A96A8]" />
                      </div>
                    </th>
                  )}
                  {visibleColumns.value && (
                    <th 
                      className={`${TABLE_TH} ${TABLE_TH_INTERACTIVE}`}
                      style={{ width: `${columnWidths.value}px`, minWidth: `${columnWidths.value}px`, maxWidth: `${columnWidths.value}px` }}
                      onClick={() => handleSort('value')}
                    >
                      <div className="flex items-center gap-2">
                        Value
                        {getSortIcon('value')}
                      </div>
                      <div 
                        className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-[#2A96A8] transition-colors flex items-center justify-center"
                        onMouseDown={handleMouseDown('value')}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="w-0.5 h-4 bg-gray-300 group-hover:bg-[#2A96A8]" />
                      </div>
                    </th>
                  )}
                  {visibleColumns.state && (
                    <th 
                      className={`${TABLE_TH} ${TABLE_TH_INTERACTIVE}`}
                      style={{ width: `${columnWidths.state}px`, minWidth: `${columnWidths.state}px`, maxWidth: `${columnWidths.state}px` }}
                      onClick={() => handleSort('state')}
                    >
                      <div className="flex items-center gap-2">
                        State
                        {getSortIcon('state')}
                      </div>
                      <div 
                        className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-[#2A96A8] transition-colors flex items-center justify-center"
                        onMouseDown={handleMouseDown('state')}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="w-0.5 h-4 bg-gray-300 group-hover:bg-[#2A96A8]" />
                      </div>
                    </th>
                  )}
                  {visibleColumns.clientsApplied && !ws.single && (
                    <th 
                      className={`${TABLE_TH} ${TABLE_TH_INTERACTIVE}`}
                      style={{ width: `${columnWidths.clientsApplied}px`, minWidth: `${columnWidths.clientsApplied}px`, maxWidth: `${columnWidths.clientsApplied}px` }}
                      onClick={() => handleSort('clientsApplied')}
                    >
                      <div className="flex items-center gap-2">
                        Clients Applied
                        {getSortIcon('clientsApplied')}
                      </div>
                      <div 
                        className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-[#2A96A8] transition-colors flex items-center justify-center"
                        onMouseDown={handleMouseDown('clientsApplied')}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="w-0.5 h-4 bg-gray-300 group-hover:bg-[#2A96A8]" />
                      </div>
                    </th>
                  )}
                  {visibleColumns.attention && (
                    <th 
                      className={`${TABLE_TH_TYPE} bg-[#e5f2f4] text-[#1e7d8f] text-right relative group select-none cursor-pointer hover:bg-[#d0e8ec] transition-colors`}
                      style={{ width: `${columnWidths.attention}px`, minWidth: `${columnWidths.attention}px`, maxWidth: `${columnWidths.attention}px` }}
                      onClick={() => handleSort('attention')}
                    >
                      <div className="flex items-center justify-end gap-2">
                        Attention
                        {getSortIcon('attention')}
                      </div>
                      <div 
                        className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-[#2A96A8] transition-colors flex items-center justify-center"
                        onMouseDown={handleMouseDown('attention')}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="w-0.5 h-4 bg-gray-300 group-hover:bg-[#2A96A8]" />
                      </div>
                    </th>
                  )}
                  {visibleColumns.action && (
                    <th 
                      className={`${TABLE_TH_TYPE} bg-[#e5f2f4] text-[#1e7d8f] text-center select-none`}
                      style={{ width: `${columnWidths.action}px`, minWidth: `${columnWidths.action}px`, maxWidth: `${columnWidths.action}px` }}
                    >
                      Action
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {currentRules.map((rule) => (
                  <tr
                    key={rule.id}
                    className={`${TABLE_ROW} border-b border-gray-100 group cursor-pointer align-top`}
                    onClick={() => {
                      // Open alert rule detail sidebar
                      setSelectedRule(rule);
                    }}
                  >
                    {!ws.single && (
                    <td className={TABLE_TD} onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={selectedRules.includes(rule.id)}
                        onChange={() => handleSelectRule(rule.id)}
                        className="w-4 h-4 rounded-[4px] border-2 border-gray-300 text-[#2A96A8] focus:ring-[#2A96A8] focus:ring-offset-0 cursor-pointer"
                      />
                    </td>
                    )}
                    {visibleColumns.name && (
                      <td className={TABLE_TD}>
                        <div className="flex flex-col gap-1.5">
                          <TooltipProvider>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <div className="text-sm text-[#092E3F] cursor-pointer hover:text-[#2A96A8] transition-colors truncate">
                                  {rule.name}
                                </div>
                              </TooltipTrigger>
                              <TooltipContent side="top" className="max-w-sm">
                                <p>{rule.name}</p>
                              </TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                          <div className="flex items-center gap-2">
                            
                          </div>
                        </div>
                      </td>
                    )}
                    {visibleColumns.author && (
                      <td className={TABLE_TD}>
                        <div className="flex items-center gap-2">
                          {rule.author === 'Microsoft' ? (
                            <Shield className="w-4 h-4 text-blue-600" />
                          ) : rule.author === 'Seculyze' ? (
                            <div className="w-4 h-4 rounded-full bg-[#2A96A8] flex items-center justify-center">
                              <span className="text-white text-[10px] font-bold">S</span>
                            </div>
                          ) : (
                            <div className="w-4 h-4 rounded-full bg-orange-500 flex items-center justify-center">
                              <span className="text-white text-[10px] font-bold">C</span>
                            </div>
                          )}
                          <span className="text-sm text-[#092E3F]">{rule.author === 'Custom' ? 'Company Name' : rule.author}</span>
                        </div>
                      </td>
                    )}
                    {visibleColumns.version && (
                      <td className={TABLE_TD}>
                        <span className="text-sm text-[#092E3F]">{rule.version}</span>
                      </td>
                    )}
                    {visibleColumns.mitre && (
                      <td className={TABLE_TD}>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="px-3 py-1 rounded-[8px] bg-[#eef1f3] text-[#495565] text-sm whitespace-nowrap">
                            {rule.mitre[0]}
                          </span>
                          {rule.mitre.length > 1 && (
                            <TooltipProvider>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <span className="px-3 py-1 rounded-[8px] bg-[#eef1f3] text-[#495565] text-sm cursor-pointer hover:bg-[#e2e7e9] transition-colors">
                                    + {rule.mitre.length - 1}
                                  </span>
                                </TooltipTrigger>
                                <TooltipContent>
                                  <div className="flex flex-col gap-1">
                                    {rule.mitre.slice(1).map((mitre, idx) => (
                                      <span key={idx} className="text-sm">{mitre}</span>
                                    ))}
                                  </div>
                                </TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                          )}
                        </div>
                      </td>
                    )}
                    {visibleColumns.logSources && (
                      <td className={TABLE_TD}>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="px-3 py-1 rounded-[8px] bg-[#eef1f3] text-[#495565] text-sm whitespace-nowrap">
                            {rule.logSources[0]}
                          </span>
                          {rule.logSources.length > 1 && (
                            <TooltipProvider>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <span className="px-3 py-1 rounded-[8px] bg-[#eef1f3] text-[#495565] text-sm cursor-pointer hover:bg-[#e2e7e9] transition-colors">
                                    + {rule.logSources.length - 1}
                                  </span>
                                </TooltipTrigger>
                                <TooltipContent>
                                  <div className="flex flex-col gap-1">
                                    {rule.logSources.slice(1).map((source, idx) => (
                                      <span key={idx} className="text-sm">{source}</span>
                                    ))}
                                  </div>
                                </TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                          )}
                        </div>
                      </td>
                    )}
                    {visibleColumns.value && (
                      <td className={TABLE_TD}>
                        <span className={`px-3 py-1 rounded-[8px] text-sm ${
                          rule.value === 'High' 
                            ? 'bg-[#2A96A8] text-white'
                            : rule.value === 'Medium'
                            ? 'bg-[#2A96A8]/30 text-[#2A96A8]'
                            : 'bg-[#2A96A8]/10 text-[#2A96A8]/60'
                        }`}>
                          {rule.value}
                        </span>
                      </td>
                    )}
                    {visibleColumns.state && (
                      <td className={TABLE_TD}>
                        <span className={`px-3 py-1 rounded-[8px] text-sm ${
                          rule.state === 'Enabled'
                            ? 'bg-blue-100/80 text-blue-500'
                            : 'bg-gray-100/80 text-gray-500'
                        }`}>
                          {rule.state}
                        </span>
                      </td>
                    )}
                    {visibleColumns.clientsApplied && !ws.single && (
                      <td className={TABLE_TD}>
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <div className="flex items-center gap-2 cursor-pointer hover:text-[#2A96A8] transition-colors">
                                <Users className="w-4 h-4 text-[#092E3F]/60" />
                                <span className="text-sm text-[#092E3F]">
                                  {rule.clientsApplied}
                                </span>
                              </div>
                            </TooltipTrigger>
                            <TooltipContent side="top" className="max-w-xs">
                              <div>
                                <p className="mb-1">Applied to {rule.clientsApplied} clients:</p>
                                <div className="text-sm space-y-0.5">
                                  {rule.clientNames?.slice(0, 10).map((name, idx) => (
                                    <div key={idx}>• {name}</div>
                                  ))}
                                  {rule.clientNames && rule.clientNames.length > 10 && (
                                    <div className="text-gray-400 mt-1">
                                      +{rule.clientNames.length - 10} more
                                    </div>
                                  )}
                                </div>
                              </div>
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      </td>
                    )}
                    {visibleColumns.attention && (
                      <td className="px-4 py-3 bg-[#f8fdfe]">
                        <div className="flex flex-col items-end gap-1">
                          {(() => {
                            const rd = dismissalsFor(rule.id);
                            const globallyDismissed = isGloballyDismissed(rd);
                            const partialTenants = dismissedTenants(rd);
                            return (
                              <>
                                {(() => {
                                  // Find the most recent active dismissal entry for inline note
                                  const activeEntries = rd?.entries.filter(e => !e.restoredBy) ?? [];
                                  const latest = activeEntries.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())[0];
                                  if (!latest) return null;
                                  const when = new Date(latest.at);
                                  const diffMins = Math.floor((Date.now() - when.getTime()) / 60000);
                                  const ago = diffMins < 1 ? 'just now' : diffMins < 60 ? `${diffMins}m ago` : diffMins < 1440 ? `${Math.floor(diffMins/60)}h ago` : `${Math.floor(diffMins/1440)}d ago`;
                                  return (
                                    <span className="flex items-center gap-1 text-[10px] text-[#6b828c]">
                                      <BellOff className="w-2.5 h-2.5 shrink-0" />
                                      <span>
                                        {!ws.single && <>{latest.scope === 'global' ? 'All tenants' : `${latest.tenants?.length} tenant${(latest.tenants?.length ?? 0) !== 1 ? 's' : ''}`}{' · '}</>}
                                        {latest.by}{' · '}{ago}
                                      </span>
                                    </span>
                                  );
                                })()}
                                {globallyDismissed && (
                                  <span className="flex items-center gap-1 text-[10px] text-[#6b828c] px-2 py-0.5 rounded-[8px] bg-gray-100">
                                    <BellOff className="w-2.5 h-2.5" /> Dismissed
                                  </span>
                                )}
                                {!globallyDismissed && partialTenants.length > 0 && (
                                  <span className="flex items-center gap-1 text-[10px] text-amber-600 px-2 py-0.5 rounded-[8px] bg-amber-50 border border-amber-200">
                                    <BellOff className="w-2.5 h-2.5" /> {partialTenants.length} tenant{partialTenants.length !== 1 ? 's' : ''} dismissed
                                  </span>
                                )}
                              </>
                            );
                          })()}
                          {(() => {
                            const queue = getAttentionQueue(rule);
                            const primary = queue[0];
                            const extras = queue.slice(1);
                            const isExpanded = expandedAttentionRows.has(rule.id);
                            const tooltipFor = (att: AlertRule['attention']) => ({
                              'High Value Alert': 'High-value rule is currently disabled. Enable it to strengthen detection coverage.',
                              'Medium Value Alert': 'Review this rule\'s value classification — it may need tuning based on recent performance.',
                              'Low Value Alert': 'This low-value rule is enabled and generates noise with little detection return. Disable it to reduce alert fatigue.',
                              'Update Available': 'A newer version of this rule is available. Update to get the latest detection logic and fixes.',
                              'Version Misalignment': `Some tenants run a different rule version than your baseline tenant${distributionSource ? ` (${distributionSource})` : ''}. We recommend aligning them to the baseline version.`,
                              'Value Misalignment': `A tenant changed this rule's value${rule.recommendedValue ? ` to ${rule.recommendedValue}` : ''}. Your baseline tenant${distributionSource ? ` (${distributionSource})` : ''} has it ${rule.value} — we recommend restoring the baseline value.`,
                              'Disable Aligned': 'All clients agree this rule should be disabled. Apply the disable across all tenants.',
                              'New Rule': 'Newly imported rule — not yet distributed to clients. Set value and distribute to begin protecting tenants.',
                              'Client Misalignment': `Rule enablement differs across tenants. We recommend matching your baseline tenant${distributionSource ? ` (${distributionSource})` : ''}.`,
                              'Prerequisites Required': 'Required Content Hub packages must be installed in the Sentinel workspace before this rule can be enabled.',
                              'Alert rule requires configuration': 'This alert rule needs configuration before it can run — provide the required values / watchlist data first.',
                            }[att] ?? att);
                            return (
                              <TooltipProvider>
                                <div className="flex items-center gap-1">
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <span className={`inline-flex items-center px-2 py-1 rounded-[8px] text-[11px] font-medium whitespace-nowrap cursor-help ${attentionBadgeClass(primary.attention)}`}>
                                        {primary.attention}
                                      </span>
                                    </TooltipTrigger>
                                    <TooltipContent side="left" className="max-w-[220px] text-sm leading-relaxed">
                                      {tooltipFor(primary.attention)}
                                    </TooltipContent>
                                  </Tooltip>
                                  {extras.length > 0 && (
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <button
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            toggleAttentionRow(rule.id);
                                          }}
                                          className={`inline-flex items-center gap-0.5 px-1.5 py-1 rounded-[8px] text-[11px] font-semibold whitespace-nowrap transition-colors ${
                                            isExpanded
                                              ? 'bg-[#092E3F] text-white'
                                              : 'bg-[#eef1f3] text-[#5c707a] hover:bg-[#092E3F] hover:text-white'
                                          }`}
                                        >
                                          +{extras.length}
                                          <ChevronDown className={`w-3 h-3 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                                        </button>
                                      </TooltipTrigger>
                                      <TooltipContent side="left" className="max-w-[240px] text-sm leading-relaxed">
                                        This rule needs {queue.length} actions — click to {isExpanded ? 'collapse' : 'show all and choose'}
                                      </TooltipContent>
                                    </Tooltip>
                                  )}
                                </div>
                                {isExpanded && extras.map((pair, i) => (
                                  <Tooltip key={i}>
                                    <TooltipTrigger asChild>
                                      <span className={`inline-flex items-center px-2 py-1 rounded-[8px] text-[11px] font-medium whitespace-nowrap cursor-help ${attentionBadgeClass(pair.attention)}`}>
                                        {pair.attention}
                                      </span>
                                    </TooltipTrigger>
                                    <TooltipContent side="left" className="max-w-[220px] text-sm leading-relaxed">
                                      {tooltipFor(pair.attention)}
                                    </TooltipContent>
                                  </Tooltip>
                                ))}
                              </TooltipProvider>
                            );
                          })()}
                        </div>
                      </td>
                    )}
                    {visibleColumns.action && (
                      <td className="px-4 py-3 bg-[#f8fdfe]" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-center gap-2">
                          {(() => {
                            const queue = getAttentionQueue(rule);
                            const primary = queue[0];
                            const extras = queue.slice(1);
                            const isExpanded = expandedAttentionRows.has(rule.id);
                            return (
                              <div className="flex flex-col items-center gap-1.5">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openActionFlow(rule, primary);
                                  }}
                                  className="w-[170px] px-3 py-2 rounded-[8px] text-sm font-medium whitespace-nowrap text-center transition-colors bg-white border border-[var(--stroke)] text-[#092E3F] shadow-[0_1px_1px_rgba(9,46,63,0.05)] hover:bg-[#092E3F] hover:border-[#092E3F] hover:text-white"
                                >
                                  {primary.action}
                                </button>
                                {isExpanded && extras.map((pair, i) => (
                                  <button
                                    key={i}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openActionFlow(rule, pair);
                                    }}
                                    className="w-[170px] px-3 py-2 rounded-[8px] text-sm font-medium whitespace-nowrap text-center transition-colors bg-white border border-[var(--stroke)] text-[#092E3F] shadow-[0_1px_1px_rgba(9,46,63,0.05)] hover:bg-[#092E3F] hover:border-[#092E3F] hover:text-white"
                                  >
                                    {pair.action}
                                  </button>
                                ))}
                                {extras.length > 0 && (
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      toggleAttentionRow(rule.id);
                                    }}
                                    className="text-[10px] text-[#6b828c] hover:text-[#092E3F] transition-colors"
                                  >
                                    {isExpanded ? 'Hide options' : `+${extras.length} more — choose`}
                                  </button>
                                )}
                              </div>
                            );
                          })()}
                          {/* Overflow menu */}
                          <div className="relative">
                            <button
                              className="p-1 hover:bg-gray-200 rounded-[8px] transition-colors opacity-0 group-hover:opacity-100"
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenOverflowMenu(openOverflowMenu === rule.id ? null : rule.id);
                              }}
                            >
                              <MoreHorizontal className="w-4 h-4 text-[#092E3F]/60" />
                            </button>

                            {openOverflowMenu === rule.id && (
                              <>
                                <div
                                  className="fixed inset-0 z-40"
                                  onClick={(e) => { e.stopPropagation(); setOpenOverflowMenu(null); }}
                                />
                                <div className="absolute right-0 top-full mt-1 w-48 bg-white rounded-[8px] shadow-xl border border-[var(--stroke)] py-1 z-50">
                                  {!isGloballyDismissed(dismissalsFor(rule.id)) && (
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setOpenOverflowMenu(null);
                                        setDismissModalInitialTab('dismiss');
                                        setDismissModalRule(rule);
                                      }}
                                      className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-red-600 hover:bg-red-50 transition-colors"
                                    >
                                      <BellOff className="w-3.5 h-3.5" />
                                      Dismiss recommendation
                                    </button>
                                  )}
                                  {(isGloballyDismissed(dismissalsFor(rule.id)) || dismissedTenants(dismissalsFor(rule.id)).length > 0) && (
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setOpenOverflowMenu(null);
                                        setDismissModalInitialTab('restore');
                                        setDismissModalRule(rule);
                                      }}
                                      className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-green-700 hover:bg-green-50 transition-colors"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5" />
                                      Restore recommendation
                                    </button>
                                  )}
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setOpenOverflowMenu(null);
                                      setDismissModalInitialTab('history');
                                      setDismissModalRule(rule);
                                    }}
                                    className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-[#6b828c] hover:bg-gray-50 transition-colors"
                                  >
                                    <Clock className="w-3.5 h-3.5" />
                                    View dismissal history
                                  </button>
                                  <div className="border-t border-gray-100 my-1" />
                                  <button
                                    onClick={(e) => { e.stopPropagation(); setOpenOverflowMenu(null); toast.info('Copy rule'); }}
                                    className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-[#092E3F] hover:bg-gray-50 transition-colors"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                    Copy rule
                                  </button>
                                  <button
                                    onClick={(e) => { e.stopPropagation(); setOpenOverflowMenu(null); toast.info('Export rule'); }}
                                    className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-[#092E3F] hover:bg-gray-50 transition-colors"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    Export
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Empty State */}
          {currentRules.length === 0 && (
            <div className="text-center py-12">
              <Bell className="w-12 h-12 text-gray-300 mx-auto mb-4" />
              <p className="text-gray-500">No alert rules found</p>
              <p className="text-sm text-gray-400 mt-1">Try adjusting your filters</p>
            </div>
          )}
          <Pagination
            page={currentPage}
            pageSize={pageSize}
            total={sortedRules.length}
            onPageChange={setCurrentPage}
            onPageSizeChange={setPageSize}
          />
        </div>

        </>)}
      </div>

      {/* Alert Rule Sidebar */}
      {selectedRule && (
        <AlertRuleSidebar
          rule={selectedRule}
          onClose={() => setSelectedRule(null)}
          onAction={(pair) => {
            const r = selectedRule;
            setSelectedRule(null);
            openActionFlow(r, pair);
          }}
        />
      )}

      {/* Global dismissal log panel */}
      {isDismissalLogOpen && (
        <DismissalLogPanel
          allDismissals={visibleDismissals}
          ruleNames={Object.fromEntries(alertRules.map(r => [r.id, r.name]))}
          onRestore={(ruleId, scope, tenants) => handleRestoreRule(ruleId, scope, tenants)}
          onClose={() => setIsDismissalLogOpen(false)}
        />
      )}

      {/* Dismiss / Restore / Audit modal */}
      {dismissModalRule && (
        <DismissRuleModal
          ruleName={dismissModalRule.name}
          tenants={ws.single ? [] : (dismissModalRule.targetClients ?? dismissModalRule.clientNames ?? [])}
          dismissals={dismissalsFor(dismissModalRule.id)}
          currentUser="John Doe"
          initialTab={dismissModalInitialTab}
          onDismiss={(entry) => handleDismissRule(dismissModalRule.id, entry)}
          onRestore={(scope, tenants) => handleRestoreRule(dismissModalRule.id, scope, tenants)}
          onClose={() => setDismissModalRule(null)}
        />
      )}

      {/* Content Hub Install Sidebar */}
      {contentHubRule && (
        <ContentHubSidebar
          rule={contentHubRule}
          onClose={() => setContentHubRule(null)}
          onBack={() => backToOverview(contentHubRule.id, () => setContentHubRule(null))}
          onEnabled={() => {
            setAlertRules(prev =>
              prev.map(r => r.id === contentHubRule.id ? { ...r, state: 'Enabled' as const, attention: 'High Value Alert' as const, action: 'Disable' as const } : r)
            );
          }}
        />
      )}

      {/* Data Required Sidebar — V1: per-field inputs */}
      {dataRequiredRule && dataRequiredRule.dataEntryMode === 'fields' && (
        <DataRequiredSidebar
          rule={dataRequiredRule}
          onClose={() => setDataRequiredRule(null)}
          onBack={() => backToOverview(dataRequiredRule.id, () => setDataRequiredRule(null))}
          onEnabled={() => {
            setAlertRules(prev =>
              prev.map(r => r.id === dataRequiredRule.id
                ? { ...r, state: 'Enabled' as const, attention: 'High Value Alert' as const, action: 'Disable' as const }
                : r
              )
            );
          }}
        />
      )}

      {/* Data Required Sidebar — V2: inline query editor */}
      {dataRequiredRule && dataRequiredRule.dataEntryMode === 'query-editor' && (
        <DataRequiredSidebarV2
          rule={dataRequiredRule}
          onClose={() => setDataRequiredRule(null)}
          onBack={() => backToOverview(dataRequiredRule.id, () => setDataRequiredRule(null))}
          onEnabled={() => {
            setAlertRules(prev =>
              prev.map(r => r.id === dataRequiredRule.id
                ? { ...r, state: 'Enabled' as const, attention: 'High Value Alert' as const, action: 'Disable' as const }
                : r
              )
            );
          }}
        />
      )}

      {/* Client Misalignment Sidebar */}
      {clientMisalignmentRule && (
        <ClientMisalignmentSidebar
          rule={clientMisalignmentRule}
          baselineTenant={distributionSource ?? undefined}
          onClose={() => setClientMisalignmentRule(null)}
          onBack={() => backToOverview(clientMisalignmentRule.id, () => setClientMisalignmentRule(null))}
          onAligned={(enabledAll) => {
            setAlertRules(prev =>
              prev.map(r => r.id === clientMisalignmentRule.id
                ? {
                    ...r,
                    state: (enabledAll ? 'Enabled' : 'Disabled') as 'Enabled' | 'Disabled',
                    ...resolveAttentionPair(r, { attention: clientMisalignmentRule.attention, action: clientMisalignmentRule.action }, {
                      attention: (enabledAll ? 'High Value Alert' : 'Disable Aligned') as AlertRule['attention'],
                      action: (enabledAll ? 'Disable' : 'Enable') as AlertRule['action'],
                    }),
                  }
                : r
              )
            );
          }}
        />
      )}

      {/* Enable / Disable / Update preview sidebar */}
      {actionSidebarRule && (
        <RuleActionSidebar
          rule={actionSidebarRule}
          baselineTenant={distributionSource ?? undefined}
          onClose={() => setActionSidebarRule(null)}
          onBack={() => backToOverview(actionSidebarRule.id, () => setActionSidebarRule(null))}
          onConfirm={() => {
            const r = actionSidebarRule;
            setAlertRules(prev => prev.map(rule => {
              if (rule.id !== r.id) return rule;
              // In single view, Enable/Disable changes this workspace's own
              // state only; the row's recommendation is re-derived from it.
              if (ws.single && ws.tenant && (r.action === 'Enable' || r.action === 'Disable')) {
                const prevOwn = rule.clientStates?.[ws.tenant];
                return {
                  ...rule,
                  clientStates: {
                    ...rule.clientStates,
                    [ws.tenant]: { level: prevOwn?.level ?? 'Level 1', enabled: r.action === 'Enable' },
                  },
                };
              }
              // The pair that was acted on (r carries the chosen attention/action)
              const acted = { attention: r.attention, action: r.action };
              if (r.action === 'Enable') {
                return {
                  ...rule,
                  state: 'Enabled' as const,
                  ...resolveAttentionPair(rule, acted, { attention: r.attention, action: 'Disable' }),
                };
              }
              if (r.action === 'Disable') {
                return {
                  ...rule,
                  state: 'Disabled' as const,
                  ...resolveAttentionPair(rule, acted, { attention: r.attention, action: 'Enable' }),
                };
              }
              // Update: bump to the latest version; the rule keeps state and value,
              // and attention resolves to the next queued pair (or its value classification)
              const resolvedAttention = (rule.value === 'High'
                ? 'High Value Alert'
                : rule.value === 'Medium'
                ? 'Medium Value Alert'
                : 'Low Value Alert') as AlertRule['attention'];
              return {
                ...rule,
                version: getLatestVersion(rule.version),
                ...resolveAttentionPair(rule, acted, {
                  attention: resolvedAttention,
                  action: (rule.state === 'Enabled' ? 'Disable' : 'Enable') as AlertRule['action'],
                }),
              };
            }));
            const label = r.action === 'Enable'
              ? `Enabled rule: ${r.name}`
              : r.action === 'Disable'
              ? `Disabled rule: ${r.name}`
              : `Updated ${r.name} to v${getLatestVersion(r.version)}`;
            toast.success(label);
            setActionSidebarRule(null);
          }}
        />
      )}

      {/* Value Matrix Modal */}
      {valueMatrixModalRule && (
        <ValueMatrixModal
          rule={valueMatrixModalRule}
          baselineTenant={distributionSource ?? undefined}
          onClose={() => setValueMatrixModalRule(null)}
          onBack={() => backToOverview(valueMatrixModalRule.id, () => setValueMatrixModalRule(null))}
          onApply={(value, explanation) => {
            const r = valueMatrixModalRule;
            setAlertRules(prev => prev.map(rule => {
              if (rule.id !== r.id) return rule;
              const resolvedAttention = (value === 'High'
                ? 'High Value Alert'
                : value === 'Medium'
                ? 'Medium Value Alert'
                : 'Low Value Alert') as AlertRule['attention'];
              return {
                ...rule,
                value,
                valueExplanation: explanation || rule.valueExplanation,
                recommendedValue: undefined,
                ...resolveAttentionPair(rule, { attention: r.attention, action: r.action }, {
                  attention: resolvedAttention,
                  action: (rule.state === 'Enabled' ? 'Disable' : 'Enable') as AlertRule['action'],
                }),
              };
            }));
            setValueMatrixModalRule(null);
          }}
          showKQL={valueMatrixModalRule.attention === 'Value Misalignment'}
        />
      )}

      {/* Version Alignment Modal */}
      {versionAlignmentModalRule && (
        <VersionAlignmentModal
          rule={versionAlignmentModalRule}
          baselineTenant={distributionSource ?? undefined}
          onClose={() => setVersionAlignmentModalRule(null)}
          onBack={() => backToOverview(versionAlignmentModalRule.id, () => setVersionAlignmentModalRule(null))}
          onAlign={(selectedVersion) => {
            console.log('Aligning to version:', selectedVersion);
            setVersionAlignmentModalRule(null);
          }}
        />
      )}

      {/* Set Value & Distribute Modal */}
      {valueDistributeModalRule && (
        <ValueDistributeModal
          rule={valueDistributeModalRule}
          sourceTenantId={valueDistributeModalRule.sourceTenantId}
          onClose={() => setValueDistributeModalRule(null)}
          onBack={() => backToOverview(valueDistributeModalRule.id, () => setValueDistributeModalRule(null))}
          onDistribute={(value, explanation, targetClientIds) => {
            console.log('Distributing with value:', value, 'to clients:', targetClientIds);
            setValueDistributeModalRule(null);
          }}
        />
      )}

      {/* Distribution Sidebar */}
      {isDistributeModalOpen && (
        <AlertRuleSidebar
          mode="distribution"
          rules={alertRules.filter(r => selectedRules.includes(r.id))}
          onClose={() => {
            setIsDistributeModalOpen(false);
          }}
          onDistribute={(targetClientIds) => {
            setIsDistributeModalOpen(false);
            setSelectedRules([]);
          }}
        />
      )}

      {/* Apply to Clients Modal */}
      {isApplyToClientsModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-[8px] w-full max-w-2xl max-h-[85vh] flex flex-col shadow-2xl">
            {/* Modal Header */}
            <div className="flex items-center justify-between p-6 border-b border-[var(--stroke)]">
              <div>
                <h2 className="text-xl font-semibold text-[#092E3F]">Apply Rules to Clients</h2>
                <p className="text-sm text-[#092E3F]/60 mt-1">
                  Select which clients to apply {newlyImportedCount} newly imported rule{newlyImportedCount > 1 ? 's' : ''} to
                </p>
              </div>
              <button
                onClick={() => {
                  setIsApplyToClientsModalOpen(false);
                  setSelectedClientsForApplication([]);
                }}
                className="p-2 hover:bg-gray-100 rounded-[8px] transition-colors"
              >
                <X className="w-5 h-5 text-[#092E3F]/60" />
              </button>
            </div>

            {/* Modal Content */}
            <div className="flex-1 overflow-auto p-6">
              {/* Select All Clients */}
              <div className="flex items-center justify-between py-3 px-4 bg-gray-50 rounded-[8px] mb-4">
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedClientsForApplication.length === mockClients.length}
                    onChange={() => {
                      if (selectedClientsForApplication.length === mockClients.length) {
                        setSelectedClientsForApplication([]);
                      } else {
                        setSelectedClientsForApplication(mockClients.map(c => c.id));
                      }
                    }}
                    className="w-4 h-4 rounded-[4px] border-gray-300 text-[#2A96A8] focus:ring-[#2A96A8] cursor-pointer"
                  />
                  <span className="text-sm font-medium text-[#092E3F]">
                    Select All Clients
                  </span>
                </label>
                {selectedClientsForApplication.length > 0 && (
                  <span className="text-sm text-[#2A96A8] font-medium">
                    {selectedClientsForApplication.length} selected
                  </span>
                )}
              </div>

              {/* Clients Grid */}
              <div className="grid grid-cols-2 gap-3">
                {mockClients.map((client) => (
                  <label
                    key={client.id}
                    className="flex items-center gap-3 p-4 bg-white border border-[var(--stroke)] rounded-[8px] hover:border-[#2A96A8] hover:bg-[#2A96A8]/5 transition-all cursor-pointer group"
                  >
                    <input
                      type="checkbox"
                      checked={selectedClientsForApplication.includes(client.id)}
                      onChange={() => {
                        setSelectedClientsForApplication(prev => {
                          if (prev.includes(client.id)) {
                            return prev.filter(id => id !== client.id);
                          } else {
                            return [...prev, client.id];
                          }
                        });
                      }}
                      className="w-4 h-4 rounded-[4px] border-gray-300 text-[#2A96A8] focus:ring-[#2A96A8] cursor-pointer"
                    />
                    <div className="flex items-center gap-2 min-w-0">
                      <Users className="w-4 h-4 text-[#092E3F]/60 group-hover:text-[#2A96A8] transition-colors flex-shrink-0" />
                      <span className="text-sm font-medium text-[#092E3F] group-hover:text-[#2A96A8] transition-colors truncate">
                        {client.name}
                      </span>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between p-6 border-t border-[var(--stroke)]">
              <button
                onClick={() => {
                  setIsApplyToClientsModalOpen(false);
                  setSelectedClientsForApplication([]);
                }}
                className="px-4 py-2 text-sm text-[#092E3F]/60 hover:text-[#092E3F] transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmApplyToClients}
                disabled={selectedClientsForApplication.length === 0}
                className="px-6 py-2 bg-[#2A96A8] text-white rounded-[8px] hover:bg-[#2A96A8]/90 transition-all text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Apply to {selectedClientsForApplication.length > 0 ? `${selectedClientsForApplication.length} ` : ''}Client{selectedClientsForApplication.length !== 1 ? 's' : ''}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Apply to Clients Modal */}
      {isApplyToClientsModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-[8px] w-full max-w-2xl max-h-[85vh] flex flex-col shadow-2xl">
            {/* Modal Header */}
            <div className="flex items-center justify-between p-6 border-b border-[var(--stroke)]">
              <div>
                <h2 className="text-xl font-semibold text-[#092E3F]">Apply Rules to Clients</h2>
                <p className="text-sm text-[#092E3F]/60 mt-1">
                  Select which clients to apply {newlyImportedCount} newly imported rule{newlyImportedCount > 1 ? 's' : ''} to
                </p>
              </div>
              <button
                onClick={() => {
                  setIsApplyToClientsModalOpen(false);
                  setSelectedClientsForApplication([]);
                }}
                className="p-2 hover:bg-gray-100 rounded-[8px] transition-colors"
              >
                <X className="w-5 h-5 text-[#092E3F]/60" />
              </button>
            </div>

            {/* Modal Content */}
            <div className="flex-1 overflow-auto p-6">
              {/* Select All Clients */}
              <div className="flex items-center justify-between py-3 px-4 bg-gray-50 rounded-[8px] mb-4">
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedClientsForApplication.length === mockClients.length}
                    onChange={() => {
                      if (selectedClientsForApplication.length === mockClients.length) {
                        setSelectedClientsForApplication([]);
                      } else {
                        setSelectedClientsForApplication(mockClients.map(c => c.id));
                      }
                    }}
                    className="w-4 h-4 rounded-[4px] border-gray-300 text-[#2A96A8] focus:ring-[#2A96A8] cursor-pointer"
                  />
                  <span className="text-sm font-medium text-[#092E3F]">
                    Select All Clients
                  </span>
                </label>
                {selectedClientsForApplication.length > 0 && (
                  <span className="text-sm text-[#2A96A8] font-medium">
                    {selectedClientsForApplication.length} selected
                  </span>
                )}
              </div>

              {/* Clients Grid */}
              <div className="grid grid-cols-2 gap-3">
                {mockClients.map((client) => (
                  <label
                    key={client.id}
                    className="flex items-center gap-3 p-4 bg-white border border-[var(--stroke)] rounded-[8px] hover:border-[#2A96A8] hover:bg-[#2A96A8]/5 transition-all cursor-pointer group"
                  >
                    <input
                      type="checkbox"
                      checked={selectedClientsForApplication.includes(client.id)}
                      onChange={() => {
                        setSelectedClientsForApplication(prev => {
                          if (prev.includes(client.id)) {
                            return prev.filter(id => id !== client.id);
                          } else {
                            return [...prev, client.id];
                          }
                        });
                      }}
                      className="w-4 h-4 rounded-[4px] border-gray-300 text-[#2A96A8] focus:ring-[#2A96A8] cursor-pointer"
                    />
                    <div className="flex items-center gap-2 min-w-0">
                      <Users className="w-4 h-4 text-[#092E3F]/60 group-hover:text-[#2A96A8] transition-colors flex-shrink-0" />
                      <span className="text-sm font-medium text-[#092E3F] group-hover:text-[#2A96A8] transition-colors truncate">
                        {client.name}
                      </span>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between p-6 border-t border-[var(--stroke)]">
              <button
                onClick={() => {
                  setIsApplyToClientsModalOpen(false);
                  setSelectedClientsForApplication([]);
                }}
                className="px-4 py-2 text-sm text-[#092E3F]/60 hover:text-[#092E3F] transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmApplyToClients}
                disabled={selectedClientsForApplication.length === 0}
                className="px-6 py-2 bg-[#2A96A8] text-white rounded-[8px] hover:bg-[#2A96A8]/90 transition-all text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Apply to {selectedClientsForApplication.length > 0 ? `${selectedClientsForApplication.length} ` : ''}Client{selectedClientsForApplication.length !== 1 ? 's' : ''}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
