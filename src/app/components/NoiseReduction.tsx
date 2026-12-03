import { useState, useMemo, useEffect } from 'react';
import { toast } from 'sonner@2.0.3';
import NoiseReductionConfigPanel from './NoiseReductionConfigPanel';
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
  ChevronDown,
  ChevronUp,
  Play,
  X,
  Pause,
  Check,
  User,
  Monitor,
  Globe,
  Mail,
  Terminal,
  FileText,
  ExternalLink,
  TrendingUp
} from 'lucide-react';
import { TABLE_SHELL, TABLE_HEAD, TABLE_TH, TABLE_TH_INTERACTIVE, TABLE_BODY, TABLE_ROW, TABLE_TD } from './tableStyles';
import Pagination from './Pagination';
import { someTenants } from './tenants';
import { useWorkspace } from './WorkspaceContext';

interface NoiseReductionRule {
  id: string;
  /** Tenants whose workspace runs this rule. */
  clientNames: string[];
  alertType: string;
  totalFalsePositives: number;
  falsePositiveRate: number;
  last30Days: number;
  totalUniqueEntities: number;
  sourceProduct: string;
  autoclosedIncidents: number;
  /**
   * Tenants with noise reduction on for this rule. The state is per tenant,
   * not per rule: a single boolean is what let a toggle in one tenant's
   * workspace switch it on for tenants nobody was looking at.
   */
  enabledFor: string[];
}

/**
 * On for this tenant, or — across the book — on for anyone. "Partial" in the
 * fleet view is worked out from enabledFor against clientNames.
 */
function isOnFor(rule: NoiseReductionRule, tenant: string | null): boolean {
  return tenant ? rule.enabledFor.includes(tenant) : rule.enabledFor.length > 0;
}

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

/** Which tenants a mock rule reaches, and how many of them have it on. */
function reach(count: number, offset: number, enabled: number) {
  const clientNames = someTenants(count, offset);
  return { clientNames, enabledFor: clientNames.slice(0, enabled) };
}

/**
 * One tenant's slice of a rule. The mock figures are fleet totals, and showing
 * Nike the false positives of forty-odd workspaces as if they were its own
 * would be the same mistake as showing it their toggles. The share is seeded
 * so a tenant's numbers hold still between visits, and the shares of every
 * tenant on a rule add back up to roughly the fleet figure.
 */
function forTenant(rule: NoiseReductionRule, tenant: string): NoiseReductionRule {
  const weight = (name: string) => 3 + (hash(name + rule.id) % 5);
  const total = rule.clientNames.reduce((sum, name) => sum + weight(name), 0);
  const share = weight(tenant) / total;
  const drift = (hash(tenant + rule.alertType) % 11) - 5;
  return {
    ...rule,
    totalFalsePositives: Math.max(1, Math.round(rule.totalFalsePositives * share)),
    falsePositiveRate: Math.min(99, Math.max(1, Math.round((rule.falsePositiveRate + drift) * 10) / 10)),
    last30Days: Math.round(rule.last30Days * share * 100) / 100,
    totalUniqueEntities: Math.max(1, Math.round(rule.totalUniqueEntities * share)),
    autoclosedIncidents: Math.round(rule.autoclosedIncidents * share),
  };
}

/**
 * Quality Score — how much of a rule's output was worth an analyst's time,
 * out of 100.
 *
 * Precision is the dominant term: the share of firings that were not false
 * positives. Two adjustments make it say something the False Positive Rate
 * column does not already say:
 *
 *  · Auto-closed incidents no longer reach a human, so they stop counting
 *    against the rule. Turning noise reduction on visibly lifts the score,
 *    which is the action this page exists to prompt.
 *  · A rule that fires constantly costs more to live with than a quiet one at
 *    the same precision, so sustained daily volume takes a capped bite.
 *
 * The weighting is a first pass and deliberately lives in one function.
 */
const VOLUME_PENALTY_CAP = 15;

function qualityScore(rule: NoiseReductionRule): number {
  // Back out total firings from the two figures the rule carries.
  const firings = rule.falsePositiveRate > 0
    ? rule.totalFalsePositives / (rule.falsePositiveRate / 100)
    : rule.totalFalsePositives;
  const reaching = Math.max(0, rule.totalFalsePositives - rule.autoclosedIncidents);
  const precision = firings > 0 ? (1 - reaching / firings) * 100 : 100;
  const volumePenalty = Math.min(VOLUME_PENALTY_CAP, rule.last30Days * 4);
  return Math.max(0, Math.min(100, Math.round(precision - volumePenalty)));
}

/** Same bands the Calibrate scores use, so a score reads the same app-wide. */
function qualityBand(score: number): 'good' | 'warning' | 'bad' {
  if (score >= 70) return 'good';
  if (score >= 40) return 'warning';
  return 'bad';
}

const QUALITY_CHIP: Record<'good' | 'warning' | 'bad', string> = {
  good:    'text-emerald-600 bg-emerald-50',
  warning: 'text-amber-600 bg-amber-50',
  bad:     'text-red-600 bg-red-50',
};

const QUALITY_TIP =
  'Share of this rule\'s firings that reached an analyst and were worth their time, '
  + 'out of 100. Auto-closed incidents no longer count against the rule, and sustained '
  + 'daily volume takes a capped penalty.';

interface NoiseReductionConfig {
  autoCloseTag: string;
  severity: string;
  duration: string | number;
  incidentScope: string;
  clientScope: string[];
}

type IncidentStatus = 'New' | 'Active' | 'Closed';
type SeverityLevel = 'Low' | 'Medium' | 'High';
type AttentionType = 'True Positive Detected' | 'Threat Intel: High Risk' | 'Threat Intel: Medium Risk' | 'Threat Intel: Low Risk' | 'Tuning: False Positive' | 'No Attention';
type EntityType = 'Account' | 'FileHash' | 'Host' | 'IP' | 'Mailbox' | 'Process';

interface Entity {
  name: string;
  type: EntityType;
}

interface Incident {
  id: string;
  client: {
    name: string;
  };
  incidentNumber: string;
  status: IncidentStatus;
  type: string;
  created: string;
  entities: Entity[];
  logs: number;
  sentinelSeverity: SeverityLevel;
  attention: AttentionType;
  owner: {
    name: string;
    role: string;
  } | null;
}

const mockRules: NoiseReductionRule[] = [
  {
    id: '1',
    ...reach(42, 0, 0),
    alertType: 'User login from different countries within 3 hours',
    totalFalsePositives: 1247,
    falsePositiveRate: 78.5,
    last30Days: 1.4,
    totalUniqueEntities: 342,
    sourceProduct: 'Microsoft Sentinel',
    autoclosedIncidents: 0
  },
  {
    id: '2',
    ...reach(18, 11, 18),
    alertType: 'Multiple failed login attempts (VPN users)',
    totalFalsePositives: 892,
    falsePositiveRate: 65.2,
    last30Days: 2.1,
    totalUniqueEntities: 187,
    sourceProduct: 'Microsoft Sentinel',
    autoclosedIncidents: 234
  },
  {
    id: '3',
    ...reach(51, 3, 29),
    alertType: 'Unusual number of authentication errors',
    totalFalsePositives: 1534,
    falsePositiveRate: 82.1,
    last30Days: 3.2,
    totalUniqueEntities: 456,
    sourceProduct: 'Microsoft Sentinel',
    autoclosedIncidents: 567
  },
  {
    id: '4',
    ...reach(12, 23, 0),
    alertType: 'Suspicious email forwarding rule detected',
    totalFalsePositives: 423,
    falsePositiveRate: 45.7,
    last30Days: 0.8,
    totalUniqueEntities: 89,
    sourceProduct: 'Microsoft Sentinel',
    autoclosedIncidents: 0
  },
  {
    id: '5',
    ...reach(30, 37, 30),
    alertType: 'Office 365 inbox rule with suspicious keywords',
    totalFalsePositives: 678,
    falsePositiveRate: 71.3,
    last30Days: 1.9,
    totalUniqueEntities: 234,
    sourceProduct: 'Microsoft Sentinel',
    autoclosedIncidents: 156
  },
  {
    id: '6',
    ...reach(38, 5, 0),
    alertType: 'Potential privilege escalation via role assignment',
    totalFalsePositives: 956,
    falsePositiveRate: 68.9,
    last30Days: 2.7,
    totalUniqueEntities: 178,
    sourceProduct: 'Microsoft Sentinel',
    autoclosedIncidents: 89
  },
  {
    id: '7',
    ...reach(20, 29, 0),
    alertType: 'Mass download activity detected',
    totalFalsePositives: 534,
    falsePositiveRate: 52.4,
    last30Days: 1.2,
    totalUniqueEntities: 145,
    sourceProduct: 'Microsoft Sentinel',
    autoclosedIncidents: 0
  },
  {
    id: '8',
    ...reach(36, 17, 36),
    alertType: 'Suspicious PowerShell execution pattern',
    totalFalsePositives: 1123,
    falsePositiveRate: 74.6,
    last30Days: 3.1,
    totalUniqueEntities: 267,
    sourceProduct: 'Microsoft Sentinel',
    autoclosedIncidents: 445
  },
  {
    id: '9',
    ...reach(27, 44, 0),
    alertType: 'Unusual file share access pattern',
    totalFalsePositives: 789,
    falsePositiveRate: 61.3,
    last30Days: 2.4,
    totalUniqueEntities: 201,
    sourceProduct: 'Microsoft Sentinel',
    autoclosedIncidents: 123
  },
  {
    id: '10',
    ...reach(14, 52, 0),
    alertType: 'Anomalous Azure AD sign-in properties',
    totalFalsePositives: 345,
    falsePositiveRate: 58.7,
    last30Days: 1.6,
    totalUniqueEntities: 98,
    sourceProduct: 'Microsoft Sentinel',
    autoclosedIncidents: 0
  }
];

// Mock incidents data for detail modal
const mockIncidentsForRules: Incident[] = [
  {
    id: 'inc-1',
    client: { name: 'Nike' },
    incidentNumber: '4152',
    status: 'New',
    type: 'User login from different countries within 3 hours',
    created: '1h 13m ago',
    entities: [
      { name: 'john.doe@nike.com', type: 'Account' },
      { name: '192.168.1.105', type: 'IP' }
    ],
    logs: 45,
    sentinelSeverity: 'Medium',
    attention: 'Tuning: False Positive',
    owner: null
  },
  {
    id: 'inc-2',
    client: { name: 'Puma' },
    incidentNumber: '4198',
    status: 'Closed',
    type: 'User login from different countries within 3 hours',
    created: '3h 45m ago',
    entities: [
      { name: 'sarah.wilson@puma.com', type: 'Account' },
      { name: '10.0.0.25', type: 'IP' }
    ],
    logs: 32,
    sentinelSeverity: 'Low',
    attention: 'Tuning: False Positive',
    owner: { name: 'Emily Rodriguez', role: 'L1 Analyst' }
  },
  {
    id: 'inc-3',
    client: { name: 'Under Armour' },
    incidentNumber: '4210',
    status: 'Active',
    type: 'Multiple failed login attempts (VPN users)',
    created: '25m ago',
    entities: [
      { name: 'vpn-user@underarmour.com', type: 'Account' }
    ],
    logs: 78,
    sentinelSeverity: 'Medium',
    attention: 'Tuning: False Positive',
    owner: { name: 'Sarah Johnson', role: 'L1 Analyst' }
  },
  {
    id: 'inc-4',
    client: { name: 'Reebok' },
    incidentNumber: '4215',
    status: 'New',
    type: 'Multiple failed login attempts (VPN users)',
    created: '45m ago',
    entities: [
      { name: 'contractor@reebok.com', type: 'Account' },
      { name: '172.16.0.10', type: 'IP' }
    ],
    logs: 112,
    sentinelSeverity: 'High',
    attention: 'Tuning: False Positive',
    owner: null
  },
  {
    id: 'inc-5',
    client: { name: 'Adidas' },
    incidentNumber: '4220',
    status: 'Closed',
    type: 'Unusual number of authentication errors',
    created: '2h ago',
    entities: [
      { name: 'admin@adidas.com', type: 'Account' },
      { name: 'AUTH-SERVER-01', type: 'Host' }
    ],
    logs: 203,
    sentinelSeverity: 'Medium',
    attention: 'Tuning: False Positive',
    owner: { name: 'Robert Williams', role: 'SOC Manager' }
  },
  {
    id: 'inc-6',
    client: { name: 'New Balance' },
    incidentNumber: '4225',
    status: 'New',
    type: 'Office 365 inbox rule with suspicious keywords',
    created: '1h 30m ago',
    entities: [
      { name: 'user@newbalance.com', type: 'Mailbox' }
    ],
    logs: 12,
    sentinelSeverity: 'Low',
    attention: 'Tuning: False Positive',
    owner: null
  },
  {
    id: 'inc-7',
    client: { name: 'Asics' },
    incidentNumber: '4230',
    status: 'Active',
    type: 'Office 365 inbox rule with suspicious keywords',
    created: '50m ago',
    entities: [
      { name: 'employee@asics.com', type: 'Mailbox' },
      { name: 'spam-filter.exe', type: 'Process' }
    ],
    logs: 8,
    sentinelSeverity: 'Medium',
    attention: 'Tuning: False Positive',
    owner: { name: 'Michael Chen', role: 'L2 Analyst' }
  }
];

const ITEMS_PER_PAGE = 10;

// The config panel's row for one tenant. Level, FP rate and score are mock
// figures, but seeded from the tenant's name so a tenant reads the same on
// every rule and in both scopes.
function panelClient(name: string, enabled: boolean) {
  const h = hash(name);
  const falsePositiveRate = Math.round((1.5 + (h % 100) / 10) * 10) / 10;
  return {
    id: name,
    name,
    enabled,
    level: 1 + (h % 4),
    falsePositiveRate,
    score: Math.max(50, Math.round(98 - falsePositiveRate * 4)),
  };
}

function ConfirmationModal({ 
  isOpen, 
  onClose, 
  rule, 
  isBulkAction = false,
  bulkCount = 0,
  selectedRulesData = [],
  tenant = null,
  onConfirm 
}: { 
  isOpen: boolean; 
  onClose: () => void; 
  rule: NoiseReductionRule | null; 
  isBulkAction?: boolean;
  bulkCount?: number;
  selectedRulesData?: NoiseReductionRule[];
  /**
   * Set in the single-tenant product: the change lands on that workspace
   * alone, and the modal never mentions it — that customer has no other
   * clients to tell it apart from.
   */
  tenant?: string | null;
  onConfirm: (config: NoiseReductionConfig) => void;
}) {
  const [autoCloseTag, setAutoCloseTag] = useState('Autoclosed by Seculyze');
  const [customTag, setCustomTag] = useState('');
  const [severity, setSeverity] = useState('maintain');
  const [duration, setDuration] = useState<string | number>('indefinitely');
  const [customDuration, setCustomDuration] = useState('');
  const [incidentScope, setIncidentScope] = useState('future_and_open');
  const [clientScope, setClientScope] = useState<string[]>([]);
  const [isAllClients, setIsAllClients] = useState(true);

  if (!isOpen || (!rule && !isBulkAction)) return null;

  // Get all unique clients from selected rules or single rule
  const availableClients = isBulkAction 
    ? Array.from(new Set(selectedRulesData.flatMap(r => r.clientNames))).sort()
    : rule?.clientNames || [];
  
  const totalClients = availableClients.length;

  const handleConfirm = () => {
    onConfirm({
      autoCloseTag: autoCloseTag === 'custom' ? customTag : autoCloseTag,
      severity: severity === 'maintain' ? 'maintain' : severity,
      duration: duration === 'custom' ? parseInt(customDuration) : duration,
      incidentScope,
      clientScope: tenant ? [tenant] : isAllClients ? ['all'] : clientScope
    });
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[100]" onClick={onClose}>
      <div 
        className="bg-white rounded-[8px] max-w-3xl w-full mx-4 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 bg-white border-b border-[var(--stroke)] p-6 flex items-start justify-between z-10">
          <div>
            <h2 className="text-lg text-[#092E3F] mb-2">
              {isBulkAction ? `Enable Noise Reduction for ${bulkCount} Rule${bulkCount !== 1 ? 's' : ''}` : 'Enable Noise Reduction Rule'}
            </h2>
            {rule && <p className="text-gray-600 text-sm mb-1">{rule.alertType}</p>}
            {isBulkAction && <p className="text-gray-600 text-sm mb-1">Configure settings for {bulkCount} selected rule{bulkCount !== 1 ? 's' : ''}</p>}
            {!isBulkAction && <p className="text-gray-400 text-xs">(Uses Authentication Normalization)</p>}
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* Auto-close Tag */}
          <div>
            <label className="block text-sm text-[#092E3F] mb-3">Incident Tag</label>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex items-center gap-3 p-3 bg-gray-50 border border-[var(--stroke)] rounded-[8px] cursor-pointer hover:border-[#2A96A8] transition-colors">
                <input
                  type="radio"
                  name="tag"
                  value="Autoclosed by Seculyze"
                  checked={autoCloseTag === 'Autoclosed by Seculyze'}
                  onChange={(e) => setAutoCloseTag(e.target.value)}
                />
                <span className="text-gray-700">Autoclosed by Seculyze</span>
              </label>
              <label className="flex items-center gap-3 p-3 bg-gray-50 border border-[var(--stroke)] rounded-[8px] cursor-pointer hover:border-[#2A96A8] transition-colors">
                <input
                  type="radio"
                  name="tag"
                  value="custom"
                  checked={autoCloseTag === 'custom'}
                  onChange={(e) => setAutoCloseTag(e.target.value)}
                />
                <input
                  type="text"
                  placeholder="Enter custom tag"
                  value={customTag}
                  onChange={(e) => setCustomTag(e.target.value)}
                  onClick={() => setAutoCloseTag('custom')}
                  className="flex-1 bg-white border border-[var(--stroke)] rounded-[8px] px-3 py-1.5 text-gray-700 placeholder-gray-400 focus:outline-none focus:border-[#2A96A8]"
                />
              </label>
            </div>
          </div>

          {/* Severity */}
          <div>
            <label className="block text-sm text-[#092E3F] mb-3">Incident Severity</label>
            <div className="grid grid-cols-2 gap-3">
              {['maintain', 'informational', 'low', 'medium'].map((sev) => (
                <label 
                  key={sev}
                  className="flex items-center gap-3 p-3 bg-gray-50 border border-[var(--stroke)] rounded-[8px] cursor-pointer hover:border-[#2A96A8] transition-colors"
                >
                  <input
                    type="radio"
                    name="severity"
                    value={sev}
                    checked={severity === sev}
                    onChange={(e) => setSeverity(e.target.value)}
                  />
                  <span className="text-gray-700 capitalize">{sev === 'maintain' ? 'Maintain Current' : sev}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Duration */}
          <div>
            <label className="block text-sm text-[#092E3F] mb-3">Duration</label>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex items-center gap-3 p-3 bg-gray-50 border border-[var(--stroke)] rounded-[8px] cursor-pointer hover:border-[#2A96A8] transition-colors">
                <input
                  type="radio"
                  name="duration"
                  value="indefinitely"
                  checked={duration === 'indefinitely'}
                  onChange={(e) => setDuration(e.target.value)}
                />
                <span className="text-gray-700">Run indefinitely</span>
              </label>
              <label className="flex items-center gap-3 p-3 bg-gray-50 border border-[var(--stroke)] rounded-[8px] cursor-pointer hover:border-[#2A96A8] transition-colors">
                <input
                  type="radio"
                  name="duration"
                  value="custom"
                  checked={duration === 'custom'}
                  onChange={(e) => setDuration(e.target.value)}
                />
                <div className="flex items-center gap-2">
                  <span className="text-gray-700">Run for</span>
                  <input
                    type="number"
                    placeholder="30"
                    value={customDuration}
                    onChange={(e) => setCustomDuration(e.target.value)}
                    onClick={() => setDuration('custom')}
                    className="w-20 bg-white border border-[var(--stroke)] rounded-[8px] px-3 py-1.5 text-gray-700 placeholder-gray-400 focus:outline-none focus:border-[#2A96A8]"
                  />
                  <span className="text-gray-700">days</span>
                </div>
              </label>
            </div>
          </div>

          {/* Incident Scope */}
          <div>
            <label className="block text-sm text-[#092E3F] mb-3">Apply To</label>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex items-center gap-3 p-3 bg-gray-50 border border-[var(--stroke)] rounded-[8px] cursor-pointer hover:border-[#2A96A8] transition-colors">
                <input
                  type="radio"
                  name="incidentScope"
                  value="future_and_open"
                  checked={incidentScope === 'future_and_open'}
                  onChange={(e) => setIncidentScope(e.target.value)}
                />
                <span className="text-gray-700">Future incidents and currently open ones</span>
              </label>
              <label className="flex items-center gap-3 p-3 bg-gray-50 border border-[var(--stroke)] rounded-[8px] cursor-pointer hover:border-[#2A96A8] transition-colors">
                <input
                  type="radio"
                  name="incidentScope"
                  value="future_only"
                  checked={incidentScope === 'future_only'}
                  onChange={(e) => setIncidentScope(e.target.value)}
                />
                <span className="text-gray-700">Future incidents only</span>
              </label>
            </div>
          </div>

          {/* Client Scope — MSSP only. The single-tenant product has one
              workspace and no notion of clients, so there is nothing to pick. */}
          {!tenant && (
          <div>
            <label className="block text-sm text-[#092E3F] mb-3">Client Selection</label>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex items-center gap-3 p-3 bg-gray-50 border border-[var(--stroke)] rounded-[8px] cursor-pointer hover:border-[#2A96A8] transition-colors">
                <input
                  type="radio"
                  name="clientScope"
                  checked={isAllClients}
                  onChange={() => setIsAllClients(true)}
                />
                <span className="text-gray-700">Apply to all clients ({totalClients} clients)</span>
              </label>
              <div className="flex items-start gap-3 p-3 bg-gray-50 border border-[var(--stroke)] rounded-[8px] hover:border-[#2A96A8] transition-colors">
                <label className="cursor-pointer">
                  <input
                    type="radio"
                    name="clientScope"
                    checked={!isAllClients}
                    onChange={() => setIsAllClients(false)}
                    className="mt-0.5"
                  />
                </label>
                <div className="flex-1">
                  <div 
                    className="text-gray-700 mb-2 cursor-pointer"
                    onClick={() => setIsAllClients(false)}
                  >
                    Select specific clients
                  </div>
                  {!isAllClients && availableClients.length > 0 && (
                    <div className="space-y-1.5 mt-3">
                      {availableClients.map((client) => (
                        <label 
                          key={client} 
                          className="flex items-center gap-2 p-2 bg-white border border-[var(--stroke)] rounded-[8px] hover:border-[#2A96A8] transition-colors cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={clientScope.includes(client)}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setClientScope([...clientScope, client]);
                              } else {
                                setClientScope(clientScope.filter(c => c !== client));
                              }
                            }}
                          />
                          <span className="text-sm text-gray-600">{client}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
          )}
        </div>

        <div className="sticky bottom-0 bg-white border-t border-[var(--stroke)] p-6 flex gap-3 justify-end z-10">
          <button
            onClick={onClose}
            className="px-6 py-2 border border-[var(--stroke)] text-gray-700 rounded-[8px] hover:bg-gray-50 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleConfirm}
            className="px-6 py-2 bg-[#2A96A8] text-white rounded-[8px] hover:bg-[#2A96A8]/90 transition-colors"
          >
            Confirm & Enable
          </button>
        </div>
      </div>
    </div>
  );
}

// Helper functions for the detail modal
function StatusBadge({ status }: { status: IncidentStatus }) {
  const styles = {
    New: 'bg-blue-100/80 text-blue-500',
    Active: 'bg-emerald-100/70 text-emerald-600',
    Closed: 'bg-gray-100/80 text-gray-500'
  };

  return (
    <span className={`px-3 py-1 rounded-[8px] text-xs ${styles[status]}`}>
      {status}
    </span>
  );
}

function SeverityBadge({ severity }: { severity: SeverityLevel }) {
  const styles = {
    Low: 'bg-[#2A96A8]/10 text-[#2A96A8]/60',
    Medium: 'bg-[#2A96A8]/30 text-[#2A96A8]',
    High: 'bg-[#2A96A8] text-white'
  };

  return (
    <span className={`px-3 py-1 rounded-[8px] text-xs ${styles[severity]}`}>
      {severity}
    </span>
  );
}

function EntityIcon({ type }: { type: EntityType }) {
  const iconProps = { className: "w-3.5 h-3.5 text-[#092E3F]/60" };
  
  switch (type) {
    case 'Account':
      return <User {...iconProps} />;
    case 'FileHash':
      return <FileText {...iconProps} />;
    case 'Host':
      return <Monitor {...iconProps} />;
    case 'IP':
      return <Globe {...iconProps} />;
    case 'Mailbox':
      return <Mail {...iconProps} />;
    case 'Process':
      return <Terminal {...iconProps} />;
    default:
      return <User {...iconProps} />;
  }
}

function RuleDetailModal({
  isOpen,
  onClose,
  rule,
  tenant,
  onToggle
}: {
  isOpen: boolean;
  onClose: () => void;
  rule: NoiseReductionRule | null;
  /** The tenant in view, or null across the book. */
  tenant: string | null;
  onToggle: (rule: NoiseReductionRule) => void;
}) {
  if (!isOpen || !rule) return null;

  // Filter incidents by alert type — and in a workspace, to that tenant's own.
  const relatedIncidents = mockIncidentsForRules.filter(
    incident => incident.type === rule.alertType && (!tenant || incident.client.name === tenant)
  );
  const isOn = isOnFor(rule, tenant);

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-[8px] w-full max-w-6xl max-h-[90vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-6 py-5 border-b border-[var(--stroke)] flex items-start justify-between">
          <div className="flex-1">
            <h2 className="text-[#092E3F] mb-2">{rule.alertType}</h2>
            <p className="text-sm text-[#092E3F]/60">
              Noise Reduction Rule Details
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-gray-100 rounded-[8px] transition-colors"
          >
            <X className="w-5 h-5 text-[#092E3F]/60" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-auto p-6">
          {/* Compact Metadata Section */}
          <div className="bg-gradient-to-br from-[#2A96A8]/5 to-white border border-[var(--stroke)] rounded-[8px] p-4 mb-4">
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4 mb-3">
              {/* Key Metrics */}
              <div>
                <div className="text-xs text-[#092E3F]/60 mb-0.5">Total FPs</div>
                <div className="text-lg text-[#092E3F]">{rule.totalFalsePositives.toLocaleString()}</div>
              </div>
              <div>
                <div className="text-xs text-[#092E3F]/60 mb-0.5">FP Rate</div>
                <div className="text-lg text-[#092E3F]">{rule.falsePositiveRate}%</div>
              </div>
              <div>
                <div className="text-xs text-[#092E3F]/60 mb-0.5">Last 30 Days</div>
                <div className="text-lg text-[#092E3F]">{rule.last30Days} FP/day</div>
              </div>
              <div>
                <div className="text-xs text-[#092E3F]/60 mb-0.5">Entities</div>
                <div className="text-lg text-[#092E3F]">{rule.totalUniqueEntities}</div>
              </div>
              <div>
                <div className="text-xs text-[#092E3F]/60 mb-0.5">Autoclosed</div>
                <div className="text-lg text-[#092E3F]">{rule.autoclosedIncidents}</div>
              </div>
              <div>
                <div className="text-xs text-[#092E3F]/60 mb-0.5">Status</div>
                <div className="flex items-center gap-2">
                  <span className={`text-sm ${isOn ? 'text-[#2A96A8]' : 'text-gray-400'}`}>
                    {isOn ? 'Enabled' : 'Disabled'}
                  </span>
                  <button
                    onClick={() => onToggle(rule)}
                    className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-[#2A96A8] focus:ring-offset-2 ${
                      isOn ? 'bg-[#2A96A8]' : 'bg-gray-200'
                    }`}
                    role="switch"
                    aria-checked={isOn}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                        isOn ? 'translate-x-5' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>
            
            {/* Secondary Info */}
            <div className="flex items-center gap-6 pt-3 border-t border-[var(--stroke)]/60 text-sm">
              <div className="flex items-center gap-2">
                <span className="text-xs text-[#092E3F]/60">Source:</span>
                <span className="text-[#092E3F]">{rule.sourceProduct}</span>
              </div>
              {!tenant && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-[#092E3F]/60">Clients ({rule.clientNames.length}):</span>
                <div className="flex flex-wrap gap-1">
                  {rule.clientNames.slice(0, 3).map((client, idx) => (
                    <span key={idx} className="px-1.5 py-0.5 bg-white text-[#092E3F] text-xs rounded-[8px] border border-[var(--stroke)]">
                      {client}
                    </span>
                  ))}
                  {rule.clientNames.length > 3 && (
                    <span className="px-1.5 py-0.5 bg-white text-[#092E3F]/60 text-xs rounded-[8px] border border-[var(--stroke)]">
                      +{rule.clientNames.length - 3} more
                    </span>
                  )}
                </div>
              </div>
              )}
            </div>
          </div>

          {/* Related Incidents Section */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-[#092E3F]">Related Incidents ({relatedIncidents.length})</h3>
                <p className="text-xs text-[#092E3F]/60 mt-0.5">
                  Incidents tagged as false positives for this alert type
                </p>
              </div>
            </div>

            {/* Incidents Table */}
            {relatedIncidents.length > 0 ? (
              <div className={TABLE_SHELL}>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead className={TABLE_HEAD}>
                      <tr>
                        {!tenant && <th className={TABLE_TH}>Client</th>}
                        <th className={TABLE_TH}>Incident #</th>
                        <th className={TABLE_TH}>Status</th>
                        <th className={TABLE_TH}>Created</th>
                        <th className={TABLE_TH}>Entities</th>
                        <th className={TABLE_TH}>Logs</th>
                        <th className={TABLE_TH}>Severity</th>
                        <th className={TABLE_TH}>Owner</th>
                      </tr>
                    </thead>
                    <tbody className={TABLE_BODY}>
                      {relatedIncidents.map((incident) => (
                        <tr key={incident.id} className={TABLE_ROW}>
                          {!tenant && (
                          <td className={TABLE_TD}>
                            <div className="flex items-center gap-2">
                              <span className="w-6 h-6 rounded-[4px] bg-[#092E3F]/5 text-[#092E3F]/70 text-xs flex items-center justify-center">
                                {incident.client.name[0]}
                              </span>
                              <span className="text-sm text-[#092E3F]">{incident.client.name}</span>
                            </div>
                          </td>
                          )}
                          <td className={TABLE_TD}>
                            <span className="text-sm text-[#2A96A8]">#{incident.incidentNumber}</span>
                          </td>
                          <td className={TABLE_TD}>
                            <StatusBadge status={incident.status} />
                          </td>
                          <td className={TABLE_TD}>
                            <span className="text-sm text-[#092E3F]/60">{incident.created}</span>
                          </td>
                          <td className={TABLE_TD}>
                            <div className="flex items-center gap-2">
                              <div className="flex items-center gap-1.5">
                                <EntityIcon type={incident.entities[0].type} />
                                <span className="text-sm text-[#092E3F]">{incident.entities[0].name}</span>
                              </div>
                              {incident.entities.length > 1 && (
                                <span className="px-2 py-0.5 bg-[#2A96A8]/10 text-[#2A96A8] text-sm rounded-[8px]">
                                  +{incident.entities.length - 1}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className={TABLE_TD}>
                            <span className="text-sm text-[#092E3F]">{incident.logs}</span>
                          </td>
                          <td className={TABLE_TD}>
                            <SeverityBadge severity={incident.sentinelSeverity} />
                          </td>
                          <td className={TABLE_TD}>
                            {incident.owner ? (
                              <div className="flex items-center gap-2">
                                <div className="w-7 h-7 rounded-full bg-[#2A96A8]/10 flex items-center justify-center">
                                  <span className="text-sm text-[#2A96A8]">
                                    {incident.owner.name.split(' ').map(n => n[0]).join('')}
                                  </span>
                                </div>
                                <div>
                                  <div className="text-sm text-[#092E3F]">{incident.owner.name}</div>
                                  <div className="text-sm text-[#092E3F]/50">{incident.owner.role}</div>
                                </div>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2">
                                <div className="w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center">
                                  <User className="w-3.5 h-3.5 text-gray-400" />
                                </div>
                                <div>
                                  <span className="text-sm text-gray-400">Unassigned</span>
                                </div>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="bg-gray-50 rounded-[8px] p-8 text-center">
                <p className="text-sm text-[#092E3F]/60">No related incidents found</p>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[var(--stroke)] flex justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-gray-100 text-[#092E3F] rounded-[8px] hover:bg-gray-200 transition-colors text-sm"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export default function NoiseReduction() {
  // Single tenant is a separate product: a company running Seculyze on its own
  // workspace, with no other tenants and no idea there could be any. So: the
  // rules that run there, its own figures and on/off state, no client column,
  // filter or picker, and no copy that names it as one of many. Every write
  // is narrowed to that workspace (see setEnabled).
  const ws = useWorkspace();
  const viewTenant = ws.single ? ws.tenant : null;
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDate, setSelectedDate] = useState('Last 7 days');
  const [isDateDropdownOpen, setIsDateDropdownOpen] = useState(false);
  const [columnWidths, setColumnWidths] = useState({
    clients: 100,
    alertType: 350,
    totalFalsePositives: 180,
    falsePositiveRate: 150,
    qualityScore: 140,
    last30Days: 150,
    uniqueEntities: 140,
    sourceProduct: 180,
    autoclosed: 130,
    action: 150
  });
  const [resizing, setResizing] = useState<string | null>(null);
  const [sortColumn, setSortColumn] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [rules, setRules] = useState<NoiseReductionRule[]>(mockRules);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(ITEMS_PER_PAGE);
  const [isColumnsDropdownOpen, setIsColumnsDropdownOpen] = useState(false);
  const [visibleColumns, setVisibleColumns] = useState({
    clients: true,
    alertType: true,
    totalFalsePositives: true,
    falsePositiveRate: true,
    qualityScore: true,
    last30Days: true,
    uniqueEntities: true,
    sourceProduct: true,
    autoclosed: true,
    action: true
  });
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState<Date>(new Date());
  const [isFiltersDropdownOpen, setIsFiltersDropdownOpen] = useState(false);
  const [expandedFilterSection, setExpandedFilterSection] = useState<string | null>(null);
  const [selectedFilters, setSelectedFilters] = useState({
    clients: [] as string[],
    sourceProducts: [] as string[],
    status: [] as string[]
  });
  const [selectedRules, setSelectedRules] = useState<string[]>([]);
  const [hoveredClientId, setHoveredClientId] = useState<string | null>(null);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [selectedRule, setSelectedRule] = useState<NoiseReductionRule | null>(null);
  const [isBulkAction, setIsBulkAction] = useState(false);
  const [bulkActionType, setBulkActionType] = useState<'on' | 'off' | null>(null);
  const [isOverviewExpanded, setIsOverviewExpanded] = useState(true);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [selectedRuleDetail, setSelectedRuleDetail] = useState<NoiseReductionRule | null>(null);
  const [isConfigPanelOpen, setIsConfigPanelOpen] = useState(false);
  const [configRuleId, setConfigRuleId] = useState<string | null>(null);

  // The rows on screen. Across the book, every rule at fleet totals; in a
  // workspace, only the rules that run there, at that tenant's share.
  const viewRules = useMemo(
    () => (viewTenant
      ? rules.filter(r => r.clientNames.includes(viewTenant)).map(r => forTenant(r, viewTenant))
      : rules),
    [rules, viewTenant],
  );

  // A selection or client filter made for one tenant means nothing for the
  // next, so switching workspace starts the table clean.
  useEffect(() => {
    setSelectedRules([]);
    setCurrentPage(1);
    setSelectedFilters(prev => ({ ...prev, clients: [] }));
  }, [viewTenant]);

  // Sync selectedRuleDetail when rules change
  useEffect(() => {
    if (selectedRuleDetail) {
      const updatedRule = viewRules.find(r => r.id === selectedRuleDetail.id);
      if (updatedRule && JSON.stringify(updatedRule) !== JSON.stringify(selectedRuleDetail)) {
        setSelectedRuleDetail(updatedRule);
      }
    }
  }, [viewRules]);

  // The panel lists the tenants a save will write to — the rule's clients
  // across the book, the one tenant in a workspace — so it can never change
  // someone the user could not see. Memoised because the panel resets its
  // edits whenever this list changes identity.
  const configRule = rules.find(r => r.id === configRuleId) ?? null;
  const configClients = useMemo(() => {
    if (!configRule) return [];
    const names = viewTenant ? [viewTenant] : configRule.clientNames;
    return names.map(name => panelClient(name, configRule.enabledFor.includes(name)));
  }, [configRule, viewTenant]);

  const dateFilterOptions = [
    'Last 24 hours',
    'Last 48 hours',
    'Last 7 days',
    'Last 30 days',
    'This Month',
    'This Quarter',
    'Last Quarter',
    'This Year',
    'Last Year',
    'All time',
    'Custom Range'
  ];

  const columnOptions = [
    ...(viewTenant ? [] : [{ key: 'clients', label: 'Clients' }]),
    { key: 'alertType', label: 'Alert Type' },
    { key: 'totalFalsePositives', label: 'Total False Positives' },
    { key: 'falsePositiveRate', label: 'False Positive Rate' },
    { key: 'qualityScore', label: 'Quality Score' },
    { key: 'last30Days', label: 'Last 30 Days' },
    { key: 'uniqueEntities', label: 'Unique Entities' },
    { key: 'sourceProduct', label: 'Source Product' },
    { key: 'autoclosed', label: 'Autoclosed' },
    { key: 'action', label: 'Noise Reduction' }
  ];

  const toggleColumn = (columnKey: string) => {
    setVisibleColumns(prev => ({
      ...prev,
      [columnKey]: !prev[columnKey as keyof typeof prev]
    }));
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    setSelectedDate('Last 7 days');
    setSortColumn(null);
    setSortDirection('asc');
    setCurrentPage(1);
    setSelectedFilters({
      clients: [],
      sourceProducts: [],
      status: []
    });
  };

  const handleRefreshTable = async () => {
    setIsRefreshing(true);
    await new Promise(resolve => setTimeout(resolve, 1500));
    setLastRefreshed(new Date());
    setIsRefreshing(false);
    toast.success('Table refreshed successfully');
  };

  const getTimeSinceRefresh = () => {
    const now = new Date();
    const diff = now.getTime() - lastRefreshed.getTime();
    const seconds = Math.floor(diff / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    
    if (hours > 0) return `${hours}h ago`;
    if (minutes > 0) return `${minutes}m ago`;
    return 'Just now';
  };

  const handleMouseDown = (column: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setResizing(column);
    
    const startX = e.clientX;
    const startWidth = columnWidths[column as keyof typeof columnWidths];
    
    const handleMouseMove = (moveEvent: MouseEvent) => {
      moveEvent.preventDefault();
      const diff = moveEvent.clientX - startX;
      const newWidth = Math.max(60, startWidth + diff);
      setColumnWidths(prev => ({
        ...prev,
        [column]: newWidth
      }));
    };
    
    const handleMouseUp = () => {
      setResizing(null);
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
    
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  const handleSort = (column: string) => {
    if (sortColumn === column) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortColumn(column);
      setSortDirection('asc');
    }
  };

  const handleSelectAll = () => {
    if (selectedRules.length === filteredRules.length && filteredRules.length > 0) {
      setSelectedRules([]);
    } else {
      setSelectedRules(filteredRules.map(r => r.id));
    }
  };

  const handleSelectRule = (id: string) => {
    if (selectedRules.includes(id)) {
      setSelectedRules(selectedRules.filter(rId => rId !== id));
    } else {
      setSelectedRules([...selectedRules, id]);
    }
  };

  // Every on/off write goes through here. `scope` names the tenants to touch
  // ('all' = every client on the rule). In a workspace it is narrowed to the
  // tenant in view whatever the caller asked for, so a toggle made while
  // looking at Nike cannot reach Adidas.
  const setEnabled = (ids: string[], on: boolean, scope: string[] | 'all') => {
    const tenants = viewTenant
      ? (scope === 'all' || scope.includes(viewTenant) ? [viewTenant] : [])
      : scope;
    setRules(prev => prev.map(r => {
      if (!ids.includes(r.id)) return r;
      const targets = tenants === 'all' ? r.clientNames : r.clientNames.filter(n => tenants.includes(n));
      const enabledFor = on
        ? Array.from(new Set([...r.enabledFor, ...targets]))
        : r.enabledFor.filter(n => !targets.includes(n));
      return { ...r, enabledFor };
    }));
  };

  const handleToggleRule = (rule: NoiseReductionRule) => {
    if (isOnFor(rule, viewTenant)) {
      setEnabled([rule.id], false, 'all');
      toast.success(`Noise reduction disabled for "${rule.alertType}"`);
    } else {
      setSelectedRule(rule);
      setShowConfirmModal(true);
    }
  };

  const handleConfirmNoiseReduction = (config: NoiseReductionConfig) => {
    const scope = config.clientScope.includes('all') ? 'all' : config.clientScope;
    if (isBulkAction) {
      // Handle bulk action
      if (bulkActionType === 'on') {
        const inactiveRules = viewRules.filter(r => selectedRules.includes(r.id) && !isOnFor(r, viewTenant));
        setEnabled(inactiveRules.map(r => r.id), true, scope);
        toast.success(`Noise reduction enabled for ${inactiveRules.length} rule${inactiveRules.length !== 1 ? 's' : ''}`);
      }
      setSelectedRules([]);
      setIsBulkAction(false);
      setBulkActionType(null);
    } else if (selectedRule) {
      // Handle single rule action
      setEnabled([selectedRule.id], true, scope);
      toast.success(`Noise reduction enabled for "${selectedRule.alertType}"`);
      setSelectedRule(null);
    }
    setShowConfirmModal(false);
  };

  const handleBulkTurnOn = () => {
    const selectedRulesData = viewRules.filter(r => selectedRules.includes(r.id));
    const inactiveCount = selectedRulesData.filter(r => !isOnFor(r, viewTenant)).length;
    
    if (inactiveCount === 0) {
      toast.error('All selected rules are already active');
      return;
    }
    
    // Show confirmation modal for bulk turn on
    setIsBulkAction(true);
    setBulkActionType('on');
    setShowConfirmModal(true);
  };

  const handleBulkTurnOff = () => {
    const selectedRulesData = viewRules.filter(r => selectedRules.includes(r.id));
    const activeRules = selectedRulesData.filter(r => isOnFor(r, viewTenant));
    const activeCount = activeRules.length;
    
    if (activeCount === 0) {
      toast.error('All selected rules are already inactive');
      return;
    }
    
    // Turn off doesn't need confirmation - just disable them
    setEnabled(activeRules.map(r => r.id), false, 'all');
    
    toast.success(`Noise reduction disabled for ${activeCount} rule${activeCount !== 1 ? 's' : ''}`);
    setSelectedRules([]);
  };

  const handleClearSelection = () => {
    setSelectedRules([]);
  };

  // Get unique filter options
  const uniqueClients = useMemo(() => {
    return Array.from(new Set(mockRules.flatMap(r => r.clientNames))).sort((a, b) => a.localeCompare(b));
  }, []);

  const uniqueSourceProducts = useMemo(() => {
    return Array.from(new Set(mockRules.map(r => r.sourceProduct))).sort();
  }, []);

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

  // Filter and sort logic
  const filteredRules = useMemo(() => {
    let filtered = [...viewRules];

    // Search filter — client names only count across the book; in a
    // workspace they would match every row or none.
    if (searchQuery) {
      filtered = filtered.filter(rule =>
        rule.alertType.toLowerCase().includes(searchQuery.toLowerCase()) ||
        rule.sourceProduct.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (!viewTenant && rule.clientNames.some(name => name.toLowerCase().includes(searchQuery.toLowerCase())))
      );
    }

    // Apply filters
    if (!viewTenant && selectedFilters.clients.length > 0) {
      filtered = filtered.filter(rule =>
        rule.clientNames.some(name => selectedFilters.clients.includes(name))
      );
    }

    if (selectedFilters.sourceProducts.length > 0) {
      filtered = filtered.filter(rule =>
        selectedFilters.sourceProducts.includes(rule.sourceProduct)
      );
    }

    if (selectedFilters.status.length > 0) {
      filtered = filtered.filter(rule => {
        if (selectedFilters.status.includes('active') && isOnFor(rule, viewTenant)) return true;
        if (selectedFilters.status.includes('inactive') && !isOnFor(rule, viewTenant)) return true;
        return false;
      });
    }

    // Sort
    if (sortColumn) {
      const sortValue = (r: NoiseReductionRule): any =>
        sortColumn === 'qualityScore' ? qualityScore(r)
          : sortColumn === 'clients' ? r.clientNames.length
          : r[sortColumn as keyof NoiseReductionRule];
      filtered.sort((a, b) => {
        let aValue: any = sortValue(a);
        let bValue: any = sortValue(b);

        if (typeof aValue === 'number' && typeof bValue === 'number') {
          return sortDirection === 'asc' ? aValue - bValue : bValue - aValue;
        }

        if (typeof aValue === 'string' && typeof bValue === 'string') {
          return sortDirection === 'asc' 
            ? aValue.localeCompare(bValue) 
            : bValue.localeCompare(aValue);
        }

        return 0;
      });
    }

    return filtered;
  }, [viewRules, viewTenant, searchQuery, selectedFilters, sortColumn, sortDirection]);

  // Pagination
  const totalPages = Math.ceil(filteredRules.length / pageSize);
  const paginatedRules = filteredRules.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  const isAllSelected = selectedRules.length === filteredRules.length && filteredRules.length > 0;
  const isSomeSelected = selectedRules.length > 0 && selectedRules.length < filteredRules.length;

  // The client filter is hidden in a workspace, so it does not count there.
  const clientFilterCount = viewTenant ? 0 : selectedFilters.clients.length;

  const hasActiveFilters = 
    clientFilterCount > 0 ||
    selectedFilters.sourceProducts.length > 0 ||
    selectedFilters.status.length > 0 ||
    searchQuery !== '' ||
    selectedDate !== 'Last 7 days' ||
    sortColumn !== null;

  return (
    <div className="flex-1 bg-gradient-to-br from-gray-50 to-gray-100 overflow-auto bg-[rgba(0,0,0,0)]">
      <div className="max-w-full h-full flex flex-col p-6">
        {/* Header Section */}
        <div className="mb-3">
          {/* Overview Accordion */}
          <div className="mb-6">
          <button
            onClick={() => setIsOverviewExpanded(!isOverviewExpanded)}
            className="flex items-center gap-2 mb-4 hover:opacity-70 transition-opacity"
          >
            <h2 className="text-lg text-[#092E3F]">Noise Reduction Overview</h2>
            {isOverviewExpanded ? (
              <ChevronUp className="w-5 h-5 text-[#092E3F]/60" />
            ) : (
              <ChevronDown className="w-5 h-5 text-[#092E3F]/60" />
            )}
          </button>

          {/* Metric Cards - Will be added later */}
          {isOverviewExpanded && (
            <div className="mb-4">
              <p className="text-sm text-gray-500">Metrics will be displayed here</p>
            </div>
          )}
        </div>

        {/* Alerts Title with Count */}
        <div className="flex items-center gap-2 mb-4">
          <h1 className="text-[#092E3F]">Rules <span className="text-[#092E3F]/50">({filteredRules.length})</span></h1>
        </div>

        {/* Filters Bar - Clean Design */}
        <div className="flex items-center gap-3 flex-wrap">
          {/* Search */}
          <div className="relative flex-1 min-w-[280px]">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[#092E3F]/40" />
            <input
              type="text"
              placeholder={viewTenant ? 'Search by alert type or source product...' : 'Search by alert type, source product, or client...'}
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

            {/* Date Dropdown Menu */}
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
              {(clientFilterCount > 0 || selectedFilters.sourceProducts.length > 0 || selectedFilters.status.length > 0) && (
                <span className="ml-1 px-1.5 py-0.5 bg-[#2A96A8] text-white text-xs rounded-[8px]">
                  {clientFilterCount + selectedFilters.sourceProducts.length + selectedFilters.status.length}
                </span>
              )}
            </button>

            {/* Filters Dropdown Menu */}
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
                    {/* Clients Filter — across the book only */}
                    {!viewTenant && (
                    <div className="border-b border-gray-100">
                      <button
                        className="w-full px-4 py-3 flex items-center justify-between hover:bg-gray-50 transition-colors"
                        onClick={() => toggleFilterSection('clients')}
                      >
                        <span className="text-sm text-[#092E3F]">Clients</span>
                        <div className="flex items-center gap-2">
                          {selectedFilters.clients.length > 0 && (
                            <span className="px-1.5 py-0.5 bg-[#2A96A8] text-white text-xs rounded-[8px]">
                              {selectedFilters.clients.length}
                            </span>
                          )}
                          {expandedFilterSection === 'clients' ? (
                            <ChevronUp className="w-4 h-4 text-[#092E3F]/60" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-[#092E3F]/60" />
                          )}
                        </div>
                      </button>
                      {expandedFilterSection === 'clients' && (
                        <div className="px-4 pb-2 space-y-1">
                          {uniqueClients.map((client) => (
                            <label
                              key={client}
                              className="flex items-center gap-3 px-2 py-2 hover:bg-gray-50 rounded-[8px] cursor-pointer transition-colors"
                            >
                              <div className="relative flex items-center">
                                <input
                                  type="checkbox"
                                  checked={selectedFilters.clients.includes(client)}
                                  onChange={() => toggleFilterValue('clients', client)}
                                  className="peer sr-only"
                                />
                                <div className="w-4 h-4 rounded-[4px] border-2 border-gray-300 peer-checked:bg-[#2A96A8] peer-checked:border-[#2A96A8] transition-all duration-200 flex items-center justify-center">
                                  <svg 
                                    className={`w-2.5 h-2.5 text-white transition-all duration-200 ${
                                      selectedFilters.clients.includes(client) 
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
                              <span className="text-sm text-[#092E3F]">{client}</span>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>
                    )}

                    {/* Source Products Filter */}
                    <div className="border-b border-gray-100">
                      <button
                        className="w-full px-4 py-3 flex items-center justify-between hover:bg-gray-50 transition-colors"
                        onClick={() => toggleFilterSection('sourceProducts')}
                      >
                        <span className="text-sm text-[#092E3F]">Source Product</span>
                        <div className="flex items-center gap-2">
                          {selectedFilters.sourceProducts.length > 0 && (
                            <span className="px-1.5 py-0.5 bg-[#2A96A8] text-white text-xs rounded-[8px]">
                              {selectedFilters.sourceProducts.length}
                            </span>
                          )}
                          {expandedFilterSection === 'sourceProducts' ? (
                            <ChevronUp className="w-4 h-4 text-[#092E3F]/60" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-[#092E3F]/60" />
                          )}
                        </div>
                      </button>
                      {expandedFilterSection === 'sourceProducts' && (
                        <div className="px-4 pb-2 space-y-1">
                          {uniqueSourceProducts.map((product) => (
                            <label
                              key={product}
                              className="flex items-center gap-3 px-2 py-2 hover:bg-gray-50 rounded-[8px] cursor-pointer transition-colors"
                            >
                              <div className="relative flex items-center">
                                <input
                                  type="checkbox"
                                  checked={selectedFilters.sourceProducts.includes(product)}
                                  onChange={() => toggleFilterValue('sourceProducts', product)}
                                  className="peer sr-only"
                                />
                                <div className="w-4 h-4 rounded-[4px] border-2 border-gray-300 peer-checked:bg-[#2A96A8] peer-checked:border-[#2A96A8] transition-all duration-200 flex items-center justify-center">
                                  <svg 
                                    className={`w-2.5 h-2.5 text-white transition-all duration-200 ${
                                      selectedFilters.sourceProducts.includes(product) 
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
                              <span className="text-sm text-[#092E3F]">{product}</span>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Status Filter */}
                    <div>
                      <button
                        className="w-full px-4 py-3 flex items-center justify-between hover:bg-gray-50 transition-colors"
                        onClick={() => toggleFilterSection('status')}
                      >
                        <span className="text-sm text-[#092E3F]">Status</span>
                        <div className="flex items-center gap-2">
                          {selectedFilters.status.length > 0 && (
                            <span className="px-1.5 py-0.5 bg-[#2A96A8] text-white text-xs rounded-[8px]">
                              {selectedFilters.status.length}
                            </span>
                          )}
                          {expandedFilterSection === 'status' ? (
                            <ChevronUp className="w-4 h-4 text-[#092E3F]/60" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-[#092E3F]/60" />
                          )}
                        </div>
                      </button>
                      {expandedFilterSection === 'status' && (
                        <div className="px-4 pb-2 space-y-1">
                          <label className="flex items-center gap-3 px-2 py-2 hover:bg-gray-50 rounded-[8px] cursor-pointer transition-colors">
                            <div className="relative flex items-center">
                              <input
                                type="checkbox"
                                checked={selectedFilters.status.includes('active')}
                                onChange={() => toggleFilterValue('status', 'active')}
                                className="peer sr-only"
                              />
                              <div className="w-4 h-4 rounded-[4px] border-2 border-gray-300 peer-checked:bg-[#2A96A8] peer-checked:border-[#2A96A8] transition-all duration-200 flex items-center justify-center">
                                <svg 
                                  className={`w-2.5 h-2.5 text-white transition-all duration-200 ${
                                    selectedFilters.status.includes('active') 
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
                            <span className="text-sm text-[#092E3F]">Active</span>
                          </label>
                          <label className="flex items-center gap-3 px-2 py-2 hover:bg-gray-50 rounded-[8px] cursor-pointer transition-colors">
                            <div className="relative flex items-center">
                              <input
                                type="checkbox"
                                checked={selectedFilters.status.includes('inactive')}
                                onChange={() => toggleFilterValue('status', 'inactive')}
                                className="peer sr-only"
                              />
                              <div className="w-4 h-4 rounded-[4px] border-2 border-gray-300 peer-checked:bg-[#2A96A8] peer-checked:border-[#2A96A8] transition-all duration-200 flex items-center justify-center">
                                <svg 
                                  className={`w-2.5 h-2.5 text-white transition-all duration-200 ${
                                    selectedFilters.status.includes('inactive') 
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
                            <span className="text-sm text-[#092E3F]">Inactive</span>
                          </label>
                        </div>
                      )}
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

              {/* Columns Dropdown Menu */}
              {isColumnsDropdownOpen && (
                <>
                  <div 
                    className="fixed inset-0 z-40" 
                    onClick={() => setIsColumnsDropdownOpen(false)}
                  />
                  <div className="absolute right-0 top-full mt-2 w-56 bg-white rounded-[8px] shadow-xl border border-[var(--stroke)] py-2 z-50 max-h-96 overflow-y-auto scrollbar-thin scrollbar-thumb-gray-300 scrollbar-track-transparent">
                    <div className="px-4 py-2 border-b border-gray-100">
                      <p className="text-xs uppercase tracking-wider text-[#092E3F]/50">Toggle Columns</p>
                    </div>
                    {columnOptions.map((column) => (
                      <label
                        key={column.key}
                        className="w-full px-4 py-2.5 text-left text-sm text-[#092E3F] hover:bg-gray-50 transition-colors flex items-center gap-3 cursor-pointer"
                      >
                        <div className="relative flex items-center">
                          <input
                            type="checkbox"
                            checked={visibleColumns[column.key as keyof typeof visibleColumns]}
                            onChange={() => toggleColumn(column.key)}
                            className="peer sr-only"
                          />
                          <div className="w-4 h-4 rounded-[4px] border-2 border-gray-300 peer-checked:bg-[#2A96A8] peer-checked:border-[#2A96A8] transition-all duration-200 flex items-center justify-center">
                            <svg 
                              className={`w-2.5 h-2.5 text-white transition-all duration-200 ${
                                visibleColumns[column.key as keyof typeof visibleColumns] 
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
                        <span>{column.label}</span>
                      </label>
                    ))}
                  </div>
                </>
              )}
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2 ml-auto">
              <div className="relative group">
                <button 
                  onClick={handleResetFilters}
                  className="p-[10px] rounded-[8px] bg-white border border-[var(--stroke)] hover:border-[#2A96A8] hover:text-[#2A96A8] text-[#092E3F]/70 transition-all"
                >
                  <Undo2 className="w-4 h-4" />
                </button>
                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2.5 py-1.5 bg-[#092E3F] text-white text-xs rounded-[8px] opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap">
                  Reset Filters
                </div>
              </div>
              <div className="relative group">
                <button 
                  onClick={handleRefreshTable}
                  disabled={isRefreshing}
                  className="p-[10px] rounded-[8px] bg-white border border-[var(--stroke)] hover:border-[#2A96A8] hover:text-[#2A96A8] text-[#092E3F]/70 transition-all disabled:opacity-50"
                >
                  <RotateCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
                </button>
                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2.5 py-1.5 bg-[#092E3F] text-white text-xs rounded-[8px] opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap">
                  Last refreshed {getTimeSinceRefresh()}
                </div>
              </div>
          </div>
        </div>
      </div>

      {/* Table Section - Modern Design */}
      <div className="flex-1 overflow-hidden">
        <div className={`${TABLE_SHELL} h-full flex flex-col relative`}>
          {/* Loading Overlay */}
          {isRefreshing && (
            <div className="absolute inset-0 bg-white/80 backdrop-blur-sm z-50 flex items-center justify-center">
              <div className="flex flex-col items-center gap-3">
                <RotateCw className="w-8 h-8 text-[#2A96A8] animate-spin" />
                <p className="text-sm text-[#092E3F]/70">Refreshing table...</p>
              </div>
            </div>
          )}
          <div className="overflow-auto flex-1 scrollbar-thin scrollbar-thumb-gray-300 scrollbar-track-transparent">
            <table className="w-full">
              <thead className={`${TABLE_HEAD} sticky top-0 z-10`}>
                <tr>
                  {/* Bulk Selection Checkbox */}
                  <th className={`${TABLE_TH} w-12`}>
                    <div className="relative flex items-center">
                      <input
                        type="checkbox"
                        checked={isAllSelected}
                        ref={(input) => {
                          if (input) {
                            input.indeterminate = isSomeSelected;
                          }
                        }}
                        onChange={handleSelectAll}
                        className="peer sr-only"
                      />
                      <div 
                        onClick={handleSelectAll}
                        className={`w-4 h-4 rounded-[4px] border-2 transition-all duration-200 flex items-center justify-center cursor-pointer ${
                          isAllSelected || isSomeSelected
                            ? 'bg-[#2A96A8] border-[#2A96A8]'
                            : 'border-gray-300 hover:border-[#2A96A8]'
                        }`}
                      >
                        {isAllSelected && (
                          <svg 
                            className="w-2.5 h-2.5 text-white"
                            fill="none" 
                            viewBox="0 0 24 24" 
                            stroke="currentColor" 
                            strokeWidth="3"
                          >
                            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                          </svg>
                        )}
                        {isSomeSelected && !isAllSelected && (
                          <div className="w-2.5 h-0.5 bg-white rounded-[8px]" />
                        )}
                      </div>
                    </div>
                  </th>
                  {visibleColumns.alertType && (
                  <th 
                    className={`${TABLE_TH} ${TABLE_TH_INTERACTIVE}`}
                    style={{ width: `${columnWidths.alertType}px`, minWidth: `${columnWidths.alertType}px`, maxWidth: `${columnWidths.alertType}px` }}
                    onClick={() => handleSort('alertType')}
                  >
                    <div className="flex items-center gap-2">
                      Alert Type
                      {sortColumn === 'alertType' ? (
                        sortDirection === 'asc' ? (
                          <ArrowUp className="w-3.5 h-3.5 text-[#2A96A8]" />
                        ) : (
                          <ArrowDown className="w-3.5 h-3.5 text-[#2A96A8]" />
                        )
                      ) : (
                        <ArrowUpDown className="w-3.5 h-3.5 text-[#092E3F]/30 opacity-0 group-hover:opacity-100 transition-opacity" />
                      )}
                    </div>
                    <div 
                      className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-[#2A96A8] transition-colors flex items-center justify-center"
                      onMouseDown={handleMouseDown('alertType')}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="w-0.5 h-4 bg-gray-300 group-hover:bg-[#2A96A8]" />
                    </div>
                  </th>
                  )}
                  {visibleColumns.totalFalsePositives && (
                  <th 
                    className={`${TABLE_TH} ${TABLE_TH_INTERACTIVE}`}
                    style={{ width: `${columnWidths.totalFalsePositives}px`, minWidth: `${columnWidths.totalFalsePositives}px`, maxWidth: `${columnWidths.totalFalsePositives}px` }}
                    onClick={() => handleSort('totalFalsePositives')}
                  >
                    <div className="flex items-center gap-2">
                      Total False Positives
                      {sortColumn === 'totalFalsePositives' ? (
                        sortDirection === 'asc' ? (
                          <ArrowUp className="w-3.5 h-3.5 text-[#2A96A8]" />
                        ) : (
                          <ArrowDown className="w-3.5 h-3.5 text-[#2A96A8]" />
                        )
                      ) : (
                        <ArrowUpDown className="w-3.5 h-3.5 text-[#092E3F]/30 opacity-0 group-hover:opacity-100 transition-opacity" />
                      )}
                    </div>
                    <div 
                      className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-[#2A96A8] transition-colors flex items-center justify-center"
                      onMouseDown={handleMouseDown('totalFalsePositives')}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="w-0.5 h-4 bg-gray-300 group-hover:bg-[#2A96A8]" />
                    </div>
                  </th>
                  )}
                  {visibleColumns.falsePositiveRate && (
                  <th 
                    className={`${TABLE_TH} ${TABLE_TH_INTERACTIVE}`}
                    style={{ width: `${columnWidths.falsePositiveRate}px`, minWidth: `${columnWidths.falsePositiveRate}px`, maxWidth: `${columnWidths.falsePositiveRate}px` }}
                    onClick={() => handleSort('falsePositiveRate')}
                  >
                    <div className="flex items-center gap-2">
                      False Positive Rate
                      {sortColumn === 'falsePositiveRate' ? (
                        sortDirection === 'asc' ? (
                          <ArrowUp className="w-3.5 h-3.5 text-[#2A96A8]" />
                        ) : (
                          <ArrowDown className="w-3.5 h-3.5 text-[#2A96A8]" />
                        )
                      ) : (
                        <ArrowUpDown className="w-3.5 h-3.5 text-[#092E3F]/30 opacity-0 group-hover:opacity-100 transition-opacity" />
                      )}
                    </div>
                    <div 
                      className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-[#2A96A8] transition-colors flex items-center justify-center"
                      onMouseDown={handleMouseDown('falsePositiveRate')}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="w-0.5 h-4 bg-gray-300 group-hover:bg-[#2A96A8]" />
                    </div>
                  </th>
                  )}
                  {visibleColumns.qualityScore && (
                  <th 
                    className={`${TABLE_TH} ${TABLE_TH_INTERACTIVE}`}
                    style={{ width: `${columnWidths.qualityScore}px`, minWidth: `${columnWidths.qualityScore}px`, maxWidth: `${columnWidths.qualityScore}px` }}
                    onClick={() => handleSort('qualityScore')}
                    title={QUALITY_TIP}
                  >
                    <div className="flex items-center gap-2">
                      Quality Score
                      {sortColumn === 'qualityScore' ? (
                        sortDirection === 'asc' ? (
                          <ArrowUp className="w-3.5 h-3.5 text-[#2A96A8]" />
                        ) : (
                          <ArrowDown className="w-3.5 h-3.5 text-[#2A96A8]" />
                        )
                      ) : (
                        <ArrowUpDown className="w-3.5 h-3.5 text-[#092E3F]/30 opacity-0 group-hover:opacity-100 transition-opacity" />
                      )}
                    </div>
                    <div 
                      className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-[#2A96A8] transition-colors flex items-center justify-center"
                      onMouseDown={handleMouseDown('qualityScore')}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="w-0.5 h-4 bg-gray-300 group-hover:bg-[#2A96A8]" />
                    </div>
                  </th>
                  )}
                  {visibleColumns.last30Days && (
                  <th 
                    className={`${TABLE_TH} ${TABLE_TH_INTERACTIVE}`}
                    style={{ width: `${columnWidths.last30Days}px`, minWidth: `${columnWidths.last30Days}px`, maxWidth: `${columnWidths.last30Days}px` }}
                    onClick={() => handleSort('last30Days')}
                  >
                    <div className="flex items-center gap-2">
                      Last 30 Days
                      {sortColumn === 'last30Days' ? (
                        sortDirection === 'asc' ? (
                          <ArrowUp className="w-3.5 h-3.5 text-[#2A96A8]" />
                        ) : (
                          <ArrowDown className="w-3.5 h-3.5 text-[#2A96A8]" />
                        )
                      ) : (
                        <ArrowUpDown className="w-3.5 h-3.5 text-[#092E3F]/30 opacity-0 group-hover:opacity-100 transition-opacity" />
                      )}
                    </div>
                    <div 
                      className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-[#2A96A8] transition-colors flex items-center justify-center"
                      onMouseDown={handleMouseDown('last30Days')}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="w-0.5 h-4 bg-gray-300 group-hover:bg-[#2A96A8]" />
                    </div>
                  </th>
                  )}
                  {visibleColumns.uniqueEntities && (
                  <th 
                    className={`${TABLE_TH} ${TABLE_TH_INTERACTIVE}`}
                    style={{ width: `${columnWidths.uniqueEntities}px`, minWidth: `${columnWidths.uniqueEntities}px`, maxWidth: `${columnWidths.uniqueEntities}px` }}
                    onClick={() => handleSort('totalUniqueEntities')}
                  >
                    <div className="flex items-center gap-2">
                      Unique Entities
                      {sortColumn === 'totalUniqueEntities' ? (
                        sortDirection === 'asc' ? (
                          <ArrowUp className="w-3.5 h-3.5 text-[#2A96A8]" />
                        ) : (
                          <ArrowDown className="w-3.5 h-3.5 text-[#2A96A8]" />
                        )
                      ) : (
                        <ArrowUpDown className="w-3.5 h-3.5 text-[#092E3F]/30 opacity-0 group-hover:opacity-100 transition-opacity" />
                      )}
                    </div>
                    <div 
                      className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-[#2A96A8] transition-colors flex items-center justify-center"
                      onMouseDown={handleMouseDown('uniqueEntities')}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="w-0.5 h-4 bg-gray-300 group-hover:bg-[#2A96A8]" />
                    </div>
                  </th>
                  )}
                  {visibleColumns.sourceProduct && (
                  <th 
                    className={`${TABLE_TH} relative group select-none`}
                    style={{ width: `${columnWidths.sourceProduct}px`, minWidth: `${columnWidths.sourceProduct}px`, maxWidth: `${columnWidths.sourceProduct}px` }}
                  >
                    <div className="flex items-center gap-2">
                      Source Product
                    </div>
                    <div 
                      className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-[#2A96A8] transition-colors flex items-center justify-center"
                      onMouseDown={handleMouseDown('sourceProduct')}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="w-0.5 h-4 bg-gray-300 group-hover:bg-[#2A96A8]" />
                    </div>
                  </th>
                  )}
                  {visibleColumns.autoclosed && (
                  <th 
                    className={`${TABLE_TH} ${TABLE_TH_INTERACTIVE}`}
                    style={{ width: `${columnWidths.autoclosed}px`, minWidth: `${columnWidths.autoclosed}px`, maxWidth: `${columnWidths.autoclosed}px` }}
                    onClick={() => handleSort('autoclosedIncidents')}
                  >
                    <div className="flex items-center gap-2">
                      Autoclosed
                      {sortColumn === 'autoclosedIncidents' ? (
                        sortDirection === 'asc' ? (
                          <ArrowUp className="w-3.5 h-3.5 text-[#2A96A8]" />
                        ) : (
                          <ArrowDown className="w-3.5 h-3.5 text-[#2A96A8]" />
                        )
                      ) : (
                        <ArrowUpDown className="w-3.5 h-3.5 text-[#092E3F]/30 opacity-0 group-hover:opacity-100 transition-opacity" />
                      )}
                    </div>
                    <div 
                      className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-[#2A96A8] transition-colors flex items-center justify-center"
                      onMouseDown={handleMouseDown('autoclosed')}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="w-0.5 h-4 bg-gray-300 group-hover:bg-[#2A96A8]" />
                    </div>
                  </th>
                  )}
                  {visibleColumns.clients && !viewTenant && (
                  <th 
                    className={`${TABLE_TH} ${TABLE_TH_INTERACTIVE}`}
                    style={{ width: `${columnWidths.clients}px`, minWidth: `${columnWidths.clients}px`, maxWidth: `${columnWidths.clients}px` }}
                    onClick={() => handleSort('clients')}
                  >
                    <div className="flex items-center gap-2">
                      Clients
                      {sortColumn === 'clients' ? (
                        sortDirection === 'asc' ? (
                          <ArrowUp className="w-3.5 h-3.5 text-[#2A96A8]" />
                        ) : (
                          <ArrowDown className="w-3.5 h-3.5 text-[#2A96A8]" />
                        )
                      ) : (
                        <ArrowUpDown className="w-3.5 h-3.5 text-[#092E3F]/30 opacity-0 group-hover:opacity-100 transition-opacity" />
                      )}
                    </div>
                    <div 
                      className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-[#2A96A8] transition-colors flex items-center justify-center"
                      onMouseDown={handleMouseDown('clients')}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="w-0.5 h-4 bg-gray-300 group-hover:bg-[#2A96A8]" />
                    </div>
                  </th>
                  )}
                  {visibleColumns.action && (
                  <th 
                    className={`${TABLE_TH} relative group select-none`}
                    style={{ width: `${columnWidths.action}px`, minWidth: `${columnWidths.action}px`, maxWidth: `${columnWidths.action}px` }}
                  >
                    <div className="flex items-center gap-2">
                      Noise Reduction Action
                    </div>
                    <div 
                      className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-[#2A96A8] transition-colors flex items-center justify-center"
                      onMouseDown={handleMouseDown('action')}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="w-0.5 h-4 bg-gray-300 group-hover:bg-[#2A96A8]" />
                    </div>
                  </th>
                  )}
                </tr>
              </thead>
              <tbody className={TABLE_BODY}>
                {paginatedRules.map((rule) => (
                  <tr
                    key={rule.id}
                    onClick={() => {
                      setSelectedRuleDetail(rule);
                      setConfigRuleId(rule.id);
                      setIsConfigPanelOpen(true);
                    }}
                    className={`border-b border-gray-100 transition-colors group cursor-pointer ${
                      selectedRules.includes(rule.id)
                        ? 'bg-[#2A96A8]/5 hover:bg-[#2A96A8]/10'
                        : 'hover:bg-[#fafbfb]'
                    }`}
                  >
                    <td className={TABLE_TD}>
                      <div className="relative flex items-center">
                        <input
                          type="checkbox"
                          checked={selectedRules.includes(rule.id)}
                          onChange={() => handleSelectRule(rule.id)}
                          className="peer sr-only"
                        />
                        <div 
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectRule(rule.id);
                          }}
                          className={`w-4 h-4 rounded-[4px] border-2 transition-all duration-200 flex items-center justify-center cursor-pointer ${
                            selectedRules.includes(rule.id)
                              ? 'bg-[#2A96A8] border-[#2A96A8]'
                              : 'border-gray-300 hover:border-[#2A96A8]'
                          }`}
                        >
                          {selectedRules.includes(rule.id) && (
                            <svg 
                              className="w-2.5 h-2.5 text-white"
                              fill="none" 
                              viewBox="0 0 24 24" 
                              stroke="currentColor" 
                              strokeWidth="3"
                            >
                              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                            </svg>
                          )}
                        </div>
                      </div>
                    </td>
                    {visibleColumns.alertType && (
                      <td className={TABLE_TD}>
                        <div 
                          className="text-[#092E3F] text-sm hover:text-[#2A96A8] cursor-pointer hover:underline transition-colors"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfigRuleId(rule.id);
                            setIsConfigPanelOpen(true);
                          }}
                        >
                          {rule.alertType}
                        </div>
                      </td>
                    )}
                    {visibleColumns.totalFalsePositives && (
                      <td className={TABLE_TD}>
                        <span className="text-[#092E3F] text-sm">{rule.totalFalsePositives.toLocaleString()}</span>
                      </td>
                    )}
                    {visibleColumns.falsePositiveRate && (
                      <td className={TABLE_TD}>
                        <span className="px-3 py-1 rounded-[8px] text-sm bg-blue-100/80 text-blue-500">{rule.falsePositiveRate}%</span>
                      </td>
                    )}
                    {visibleColumns.qualityScore && (() => {
                      const score = qualityScore(rule);
                      return (
                        <td className={TABLE_TD}>
                          <span className={`px-2 py-0.5 rounded-[8px] text-sm ${QUALITY_CHIP[qualityBand(score)]}`}>
                            {score}/100
                          </span>
                        </td>
                      );
                    })()}
                    {visibleColumns.last30Days && (
                      <td className={TABLE_TD}>
                        <span className="text-[#092E3F]/60 text-sm">{rule.last30Days} FP/day</span>
                      </td>
                    )}
                    {visibleColumns.uniqueEntities && (
                      <td className={TABLE_TD}>
                        <span className="text-[#092E3F] text-sm">{rule.totalUniqueEntities}</span>
                      </td>
                    )}
                    {visibleColumns.sourceProduct && (
                      <td className={TABLE_TD}>
                        <span className="text-[#092E3F]/60 text-sm">{rule.sourceProduct}</span>
                      </td>
                    )}
                    {visibleColumns.autoclosed && (
                      <td className={TABLE_TD}>
                        <span className="text-[#2A96A8] text-sm">{rule.autoclosedIncidents}</span>
                      </td>
                    )}
                    {visibleColumns.clients && !viewTenant && (
                      <td className={TABLE_TD}>
                        <div 
                          className="relative group/clients cursor-help"
                          onMouseEnter={() => setHoveredClientId(rule.id)}
                          onMouseLeave={() => setHoveredClientId(null)}
                        >
                          <span className="text-[#092E3F] text-sm">{rule.clientNames.length}</span>
                          {hoveredClientId === rule.id && (
                            <div className="absolute left-0 top-full mt-2 bg-white border border-[var(--stroke)] rounded-[8px] p-3 shadow-xl z-10 min-w-[200px]">
                              <div className="text-sm text-gray-500 mb-2">Affected Clients:</div>
                              {rule.clientNames.map((client, idx) => (
                                <div key={idx} className="text-sm text-[#092E3F] py-0.5">
                                  {client}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </td>
                    )}
                    {visibleColumns.action && (
                      <td className={TABLE_TD}>
                        <div className="flex items-center gap-3">
                          {(() => {
                            // In a workspace this is the tenant's own switch: one
                            // client, on or off, never "Partial" and no n/m.
                            const enabledClients = viewTenant
                              ? (isOnFor(rule, viewTenant) ? 1 : 0)
                              : rule.enabledFor.length;
                            const totalClients = viewTenant ? 1 : rule.clientNames.length;
                            const isPartial = enabledClients > 0 && enabledClients < totalClients;
                            const isFullyEnabled = enabledClients === totalClients && totalClients > 0;
                            const isDisabled = enabledClients === 0;
                            
                            return (
                              <>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleToggleRule(rule);
                                  }}
                                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 ${
                                    isFullyEnabled 
                                      ? 'bg-[#2A96A8] focus:ring-[#2A96A8]' 
                                      : isPartial 
                                      ? 'bg-[#F5A623] focus:ring-[#F5A623]' 
                                      : 'bg-gray-200 focus:ring-gray-300'
                                  }`}
                                  role="switch"
                                  aria-checked={isFullyEnabled || isPartial}
                                >
                                  <span
                                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                                      isFullyEnabled 
                                        ? 'translate-x-6' 
                                        : isPartial 
                                        ? 'translate-x-[14px]' 
                                        : 'translate-x-1'
                                    }`}
                                  />
                                </button>
                                <div className="flex flex-col">
                                  <span className={`text-sm font-medium ${
                                    isFullyEnabled 
                                      ? 'text-[#2A96A8]' 
                                      : isPartial 
                                      ? 'text-[#F5A623]' 
                                      : 'text-gray-400'
                                  }`}>
                                    {isFullyEnabled ? 'Enabled' : isPartial ? 'Partial' : 'Disabled'}
                                    {!viewTenant && (isFullyEnabled || isPartial) && (
                                      <span className="ml-1.5 text-[#092E3F]/60">
                                        {enabledClients}/{totalClients}
                                      </span>
                                    )}
                                  </span>
                                  {isPartial && (
                                    <span className="text-[10px] text-[#092E3F]/50 italic">
                                      Click settings to view details
                                    </span>
                                  )}
                                </div>
                              </>
                            );
                          })()}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Pagination
            page={currentPage}
            pageSize={pageSize}
            total={filteredRules.length}
            onPageChange={setCurrentPage}
            onPageSizeChange={setPageSize}
          />
        </div>
      </div>

      <ConfirmationModal
        isOpen={showConfirmModal}
        onClose={() => {
          setShowConfirmModal(false);
          setSelectedRule(null);
          setIsBulkAction(false);
          setBulkActionType(null);
        }}
        rule={selectedRule}
        isBulkAction={isBulkAction}
        bulkCount={isBulkAction ? viewRules.filter(r => selectedRules.includes(r.id) && !isOnFor(r, viewTenant)).length : 0}
        selectedRulesData={isBulkAction ? viewRules.filter(r => selectedRules.includes(r.id) && !isOnFor(r, viewTenant)) : []}
        tenant={viewTenant}
        onConfirm={handleConfirmNoiseReduction}
      />

      {/* Bulk Actions Panel */}
      {selectedRules.length > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-50 animate-in slide-in-from-bottom-5 duration-300">
          <div className="bg-white border-t border-[var(--stroke)] shadow-2xl">
            <div className="max-w-[1400px] mx-auto px-6 py-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-[#2A96A8] text-white flex items-center justify-center">
                      <span className="text-sm">{selectedRules.length}</span>
                    </div>
                    <div>
                      <p className="text-sm text-[#092E3F]">
                        <span className="font-medium">{selectedRules.length}</span> rule{selectedRules.length !== 1 ? 's' : ''} selected
                      </p>
                      <button
                        onClick={handleClearSelection}
                        className="text-xs text-[#092E3F]/60 hover:text-[#2A96A8] transition-colors"
                      >
                        Clear selection
                      </button>
                    </div>
                  </div>

                  <div className="h-8 w-px bg-gray-200" />

                  {/* Bulk Action Buttons */}
                  <div className="flex items-center gap-2">
                    <button
                      className="flex items-center gap-2 px-4 py-2 bg-[#2A96A8] text-white rounded-[8px] hover:bg-[#2A96A8]/90 transition-all text-sm"
                      onClick={handleBulkTurnOn}
                    >
                      <Play className="w-4 h-4" />
                      Turn On Selected
                    </button>

                    <button
                      className="flex items-center gap-2 px-4 py-2 bg-white border border-[var(--stroke)] text-[#092E3F] rounded-[8px] hover:border-[#2A96A8] hover:text-[#2A96A8] transition-all text-sm"
                      onClick={handleBulkTurnOff}
                    >
                      <Pause className="w-4 h-4" />
                      Turn Off Selected
                    </button>
                  </div>
                </div>

                <button
                  onClick={handleClearSelection}
                  className="p-2 rounded-[8px] hover:bg-gray-100 transition-colors"
                  title="Close"
                >
                  <X className="w-5 h-5 text-[#092E3F]/60" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      
      {/* Rule Detail Modal */}
      <RuleDetailModal
        isOpen={showDetailModal}
        onClose={() => {
          setShowDetailModal(false);
          setSelectedRuleDetail(null);
        }}
        rule={selectedRuleDetail}
        tenant={viewTenant}
        onToggle={handleToggleRule}
      />

      {/* Noise Reduction Config Panel */}
      <NoiseReductionConfigPanel
        isOpen={isConfigPanelOpen}
        onClose={() => setIsConfigPanelOpen(false)}
        alertType={configRule?.alertType ?? ''}
        clients={configClients}
        onSave={(clients) => {
          if (!configRule) return;
          // Single tenant: the panel is one switch. Turning it on goes through
          // the same confirm modal as the table toggle, so the options are
          // asked the same way; turning it off is immediate, as in the table.
          if (viewTenant) {
            const want = clients.some(c => c.enabled);
            const view = viewRules.find(r => r.id === configRule.id);
            if (!view || want === isOnFor(view, viewTenant)) return;
            handleToggleRule(view);
            return;
          }
          // Write back exactly the tenants the panel listed, on or off.
          setEnabled([configRule.id], true, clients.filter(c => c.enabled).map(c => c.name));
          setEnabled([configRule.id], false, clients.filter(c => !c.enabled).map(c => c.name));
        }}
      />
      </div>
    </div>
  );
}
