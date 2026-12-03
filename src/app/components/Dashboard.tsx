import { useState } from 'react';
import { 
  Users, 
  AlertTriangle, 
  Activity, 
  Clock, 
  TrendingUp, 
  TrendingDown,
  Shield,
  Target,
  ChevronDown,
  ExternalLink,
  ArrowUpRight,
  ArrowDownRight,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Calendar,
  BarChart3,
  LineChart as LineChartIcon,
  Euro,
  Timer,
  Database,
  Zap
} from 'lucide-react';
import { LineChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis, BarChart, Bar, PieChart, Pie, Cell } from 'recharts';
import { toast } from 'sonner@2.0.3';
import { TABLE_HEAD, TABLE_TH, TABLE_ROW, TABLE_TD } from './tableStyles';
import { useWorkspace } from './WorkspaceContext';
import { TENANTS } from './tenants';

// A stable number per tenant, so a tenant outside the top five still gets the
// same mock figures every time it is opened rather than new ones per render.
const seedOf = (name: string) =>
  [...name].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);

// The detections that make up a tenant's alert volume in its own workspace.
// Shares sum below 1 on purpose — the long tail is not worth a row.
const TOP_DETECTIONS = [
  { rule: 'Suspicious PowerShell Execution', share: 0.28, criticalShare: 0.4 },
  { rule: 'Brute Force Attack against GitHub Account', share: 0.21, criticalShare: 0.3 },
  { rule: 'Impossible Travel Detection', share: 0.16, criticalShare: 0.2 },
  { rule: 'Unusual Network Connection', share: 0.12, criticalShare: 0.1 },
  { rule: 'Legacy TLS Protocol Usage Detected', share: 0.09, criticalShare: 0 },
];

function Dashboard() {
  // The page follows the workspace switch rather than keeping a client picker
  // of its own — a second picker could say Nike while the sidebar said Adidas.
  const ws = useWorkspace();
  const [timeRange, setTimeRange] = useState('Last 7 days');
  const [isTimeRangeOpen, setIsTimeRangeOpen] = useState(false);
  const [selectedClient, setSelectedClient] = useState<string | null>(null);

  // Tuning Impact states
  const [tuningTimeRange, setTuningTimeRange] = useState('Last 30 days');
  const [isTuningTimeRangeOpen, setIsTuningTimeRangeOpen] = useState(false);
  const [tuningChartType, setTuningChartType] = useState<'bar' | 'line'>('bar');

  // Microsoft Log Costs states
  const [logCostsTimeRange, setLogCostsTimeRange] = useState('Last 30 days');
  const [isLogCostsTimeRangeOpen, setIsLogCostsTimeRangeOpen] = useState(false);

  // Multi-client threat trend data (inspired by the attached image)
  const threatTrendData = [
    { date: 'Jan', nike: 45, adidas: 32, puma: 28, underArmour: 20, reebok: 18 },
    { date: 'Feb', nike: 52, adidas: 38, puma: 31, underArmour: 24, reebok: 22 },
    { date: 'Mar', nike: 48, adidas: 42, puma: 35, underArmour: 28, reebok: 25 },
    { date: 'Apr', nike: 61, adidas: 45, puma: 38, underArmour: 31, reebok: 28 },
    { date: 'May', nike: 55, adidas: 48, puma: 42, underArmour: 35, reebok: 31 },
    { date: 'Jun', nike: 67, adidas: 52, puma: 45, underArmour: 38, reebok: 35 }
  ];

  // Client data with logos and metrics
  const topClientsData: { name: string; key: 'nike' | 'adidas' | 'puma' | 'underArmour' | 'reebok'; logo: string; threats: number; critical: number; trend: string; status: string; color: string }[] = [
    { 
      name: 'Nike', 
      key: 'nike',
      logo: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=100&h=100&fit=crop',
      threats: 67,
      critical: 12,
      trend: '+8.2%',
      status: 'critical',
      color: '#ef4444'
    },
    { 
      name: 'Adidas', 
      key: 'adidas',
      logo: 'https://images.unsplash.com/photo-1556906781-9a412961c28c?w=100&h=100&fit=crop',
      threats: 52,
      critical: 8,
      trend: '+5.4%',
      status: 'warning',
      color: '#f59e0b'
    },
    { 
      name: 'Puma', 
      key: 'puma',
      logo: 'https://images.unsplash.com/photo-1608231387042-66d1773070a5?w=100&h=100&fit=crop',
      threats: 45,
      critical: 6,
      trend: '+3.1%',
      status: 'warning',
      color: '#3b82f6'
    },
    { 
      name: 'Under Armour', 
      key: 'underArmour',
      logo: 'https://images.unsplash.com/photo-1606107557195-0e29a4b5b4aa?w=100&h=100&fit=crop',
      threats: 38,
      critical: 4,
      trend: '-1.2%',
      status: 'stable',
      color: '#10b981'
    },
    { 
      name: 'Reebok', 
      key: 'reebok',
      logo: 'https://images.unsplash.com/photo-1523474253046-8cd2748b5fd2?w=100&h=100&fit=crop',
      threats: 35,
      critical: 3,
      trend: '-0.8%',
      status: 'stable',
      color: '#8b5cf6'
    }
  ];

  // Recent critical incidents
  const recentIncidents = [
    { client: 'Nike', type: 'Ransomware Detection', severity: 'Critical', time: '5 min ago', status: 'active' },
    { client: 'Adidas', type: 'Data Exfiltration', severity: 'Critical', time: '12 min ago', status: 'active' },
    { client: 'Puma', type: 'Unauthorized Access', severity: 'High', time: '28 min ago', status: 'investigating' },
    { client: 'Nike', type: 'Malware Activity', severity: 'High', time: '1 hour ago', status: 'investigating' }
  ];

  // Threat distribution data
  const threatDistributionData = [
    { name: 'Initial Access', value: 24, color: '#ef4444' },
    { name: 'Execution', value: 20, color: '#f59e0b' },
    { name: 'Defense Evasion', value: 18, color: '#3b82f6' },
    { name: 'Credential Access', value: 16, color: '#8b5cf6' },
    { name: 'Command & Control', value: 12, color: '#10b981' },
    { name: 'Exfiltration', value: 10, color: '#ec4899' }
  ];

  // SLA Compliance data
  const slaData = [
    { metric: 'Response Time', value: 94, target: 95, status: 'warning' },
    { metric: 'Resolution Rate', value: 98, target: 95, status: 'success' },
    { metric: 'Detection Time', value: 92, target: 90, status: 'success' },
    { metric: 'Client Satisfaction', value: 96, target: 95, status: 'success' }
  ];

  const handleClientClick = (clientName: string) => {
    if (selectedClient === clientName) {
      setSelectedClient(null);
      toast.success('Filter cleared');
    } else {
      setSelectedClient(clientName);
      toast.success(`Viewing details for ${clientName}`);
    }
  };

  // One tenant's own figures. The top five keep the numbers they have in the
  // fleet table; anyone else gets a smaller, seeded set, because a tenant
  // outside the top five has by definition fewer threats than Reebok.
  const tenantFigures = (name: string) => {
    const top = topClientsData.find(c => c.name === name);
    if (top) return { threats: top.threats, critical: top.critical, trend: top.trend, key: top.key as string | null };
    const seed = seedOf(name);
    const threats = 8 + (seed % 26);
    const change = ((seed % 70) / 10) - 3;
    return {
      threats,
      critical: seed % 4,
      trend: `${change >= 0 ? '+' : ''}${change.toFixed(1)}%`,
      key: null,
    };
  };

  const tenant = ws.single ? ws.tenant : null;
  const tenantFig = tenant ? tenantFigures(tenant) : null;

  // In a workspace the trend is that tenant against its own past months, not
  // against other customers. Outside the top five the shape follows Nike's,
  // scaled to the tenant's volume.
  const ownTrendData = tenantFig
    ? threatTrendData.map(d => ({
        date: d.date,
        threats: tenantFig.key
          ? d[tenantFig.key as keyof typeof d] as number
          : Math.round(d.nike * tenantFig.threats / 67),
      }))
    : [];

  const ownDetections = tenantFig
    ? TOP_DETECTIONS.map(d => ({
        rule: d.rule,
        alerts: Math.max(1, Math.round(tenantFig.threats * d.share)),
        critical: Math.round(tenantFig.critical * d.criticalShare),
      }))
    : [];

  const filteredIncidents = tenant
    ? recentIncidents.filter(i => i.client === tenant)
    : recentIncidents;

  const metrics = tenantFig
    ? {
        totalClients: 1,
        activeThreats: tenantFig.threats,
        criticalIncidents: tenantFig.critical,
        avgResponseTime: '3.8m',
        clientTrend: '+0%',
        threatTrend: tenantFig.trend,
        incidentTrend: tenantFig.trend,
        responseTrend: '-12%'
      }
    : {
        totalClients: TENANTS.length,
        activeThreats: 1834,
        criticalIncidents: 33,
        avgResponseTime: '4.2m',
        clientTrend: '+12%',
        threatTrend: '+8.2%',
        incidentTrend: '-3.1%',
        responseTrend: '-15%'
      };

  // All Tuning Impact data
  const allTuningImpactData = {
    'Last 7 days': [
      { month: 'Day 1', falsePositives: 12, closedWithSeculyze: 18, totalIncidents: 52 },
      { month: 'Day 2', falsePositives: 10, closedWithSeculyze: 17, totalIncidents: 48 },
      { month: 'Day 3', falsePositives: 11, closedWithSeculyze: 19, totalIncidents: 51 },
      { month: 'Day 4', falsePositives: 9, closedWithSeculyze: 20, totalIncidents: 46 },
      { month: 'Day 5', falsePositives: 13, closedWithSeculyze: 18, totalIncidents: 54 },
      { month: 'Day 6', falsePositives: 11, closedWithSeculyze: 21, totalIncidents: 47 },
      { month: 'Day 7', falsePositives: 10, closedWithSeculyze: 19, totalIncidents: 49 }
    ],
    'Last 30 days': [
      { month: 'Week 1', falsePositives: 42, closedWithSeculyze: 58, totalIncidents: 198 },
      { month: 'Week 2', falsePositives: 38, closedWithSeculyze: 62, totalIncidents: 185 },
      { month: 'Week 3', falsePositives: 35, closedWithSeculyze: 65, totalIncidents: 178 },
      { month: 'Week 4', falsePositives: 32, closedWithSeculyze: 68, totalIncidents: 172 }
    ],
    'Last 90 days': [
      { month: 'Month 1', falsePositives: 128, closedWithSeculyze: 185, totalIncidents: 542 },
      { month: 'Month 2', falsePositives: 105, closedWithSeculyze: 205, totalIncidents: 498 },
      { month: 'Month 3', falsePositives: 92, closedWithSeculyze: 224, totalIncidents: 456 }
    ],
    'Last 6 months': [
      { month: 'Jan', falsePositives: 142, closedWithSeculyze: 89, totalIncidents: 456 },
      { month: 'Feb', falsePositives: 128, closedWithSeculyze: 95, totalIncidents: 423 },
      { month: 'Mar', falsePositives: 118, closedWithSeculyze: 102, totalIncidents: 398 },
      { month: 'Apr', falsePositives: 105, closedWithSeculyze: 108, totalIncidents: 381 },
      { month: 'May', falsePositives: 92, closedWithSeculyze: 115, totalIncidents: 356 },
      { month: 'Jun', falsePositives: 78, closedWithSeculyze: 124, totalIncidents: 324 }
    ]
  };

  // All Microsoft Log Costs data
  const allLogCostsData = {
    'Last 7 days': [
      { month: 'Day 1', baselineCost: 2140, actualCost: 1680 },
      { month: 'Day 2', baselineCost: 2140, actualCost: 1720 },
      { month: 'Day 3', baselineCost: 2140, actualCost: 1650 },
      { month: 'Day 4', baselineCost: 2140, actualCost: 1690 },
      { month: 'Day 5', baselineCost: 2140, actualCost: 1630 },
      { month: 'Day 6', baselineCost: 2140, actualCost: 1670 },
      { month: 'Day 7', baselineCost: 2140, actualCost: 1620 }
    ],
    'Last 30 days': [
      { month: '1', baselineCost: 500, actualCost: 420 },
      { month: '2', baselineCost: 500, actualCost: 385 },
      { month: '3', baselineCost: 500, actualCost: 410 },
      { month: '4', baselineCost: 500, actualCost: 395 },
      { month: '5', baselineCost: 500, actualCost: 425 },
      { month: '6', baselineCost: 500, actualCost: 380 },
      { month: '7', baselineCost: 500, actualCost: 405 },
      { month: '8', baselineCost: 500, actualCost: 390 },
      { month: '9', baselineCost: 500, actualCost: 415 },
      { month: '10', baselineCost: 500, actualCost: 370 },
      { month: '11', baselineCost: 500, actualCost: 395 },
      { month: '12', baselineCost: 500, actualCost: 385 },
      { month: '13', baselineCost: 500, actualCost: 400 },
      { month: '14', baselineCost: 500, actualCost: 375 },
      { month: '15', baselineCost: 500, actualCost: 420 },
      { month: '16', baselineCost: 500, actualCost: 365 },
      { month: '17', baselineCost: 500, actualCost: 390 },
      { month: '18', baselineCost: 500, actualCost: 410 },
      { month: '19', baselineCost: 500, actualCost: 385 },
      { month: '20', baselineCost: 500, actualCost: 395 },
      { month: '21', baselineCost: 500, actualCost: 375 },
      { month: '22', baselineCost: 500, actualCost: 405 },
      { month: '23', baselineCost: 500, actualCost: 360 },
      { month: '24', baselineCost: 500, actualCost: 390 },
      { month: '25', baselineCost: 500, actualCost: 380 },
      { month: '26', baselineCost: 500, actualCost: 400 },
      { month: '27', baselineCost: 500, actualCost: 370 },
      { month: '28', baselineCost: 500, actualCost: 395 },
      { month: '29', baselineCost: 500, actualCost: 385 },
      { month: '30', baselineCost: 500, actualCost: 375 }
    ],
    'Last 90 days': [
      { month: 'Month 1', baselineCost: 15000, actualCost: 12800 },
      { month: 'Month 2', baselineCost: 15000, actualCost: 11800 },
      { month: 'Month 3', baselineCost: 15000, actualCost: 10800 }
    ],
    'Last 6 months': [
      { month: 'Jan', baselineCost: 15000, actualCost: 12800 },
      { month: 'Feb', baselineCost: 15000, actualCost: 12200 },
      { month: 'Mar', baselineCost: 15000, actualCost: 11800 },
      { month: 'Apr', baselineCost: 15000, actualCost: 11200 },
      { month: 'May', baselineCost: 15000, actualCost: 10800 },
      { month: 'Jun', baselineCost: 15000, actualCost: 10200 }
    ]
  };

  // Tuning and cost figures are sums across the whole book. Single-tenant view
  // is a separate product — one company, no book — so they are scaled to this
  // workspace's share of the threat volume rather than shown at fleet size.
  // The share is capped so even the busiest workspace stays clearly one
  // company's numbers; MSSP view keeps its figures exactly as they were.
  const share = tenantFig ? Math.min(0.3, Math.max(0.04, (tenantFig.threats / 67) * 0.3)) : 1;
  const sc = (n: number) => Math.round(n * share);
  const eurK = (n: number) => (n >= 1000 ? `€${(n / 1000).toFixed(1)}k` : `€${n}`);
  const shown = tenantFig
    ? {
        falsePositives: String(sc(78)),
        closed: String(sc(124)),
        total: String(sc(324)),
        savings: eurK(sc(48500)),
        hours: `${sc(1240).toLocaleString()}h`,
        costSavings: `€${sc(4800).toLocaleString()}`,
        actualCost: `€${sc(10200).toLocaleString()}`,
        baselineCost: `€${sc(15000).toLocaleString()}`,
        sinceOnboarding: eurK(sc(28800)),
      }
    : {
        falsePositives: '78',
        closed: '124',
        total: '324',
        savings: '€48.5k',
        hours: '1,240h',
        costSavings: '€4,800',
        actualCost: '€10,200',
        baselineCost: '€15,000',
        sinceOnboarding: '€28.8k',
      };

  const tuningImpactRows = allTuningImpactData[tuningTimeRange as keyof typeof allTuningImpactData];
  const logCostsRows = allLogCostsData[logCostsTimeRange as keyof typeof allLogCostsData];
  const tuningImpactData = tenantFig
    ? tuningImpactRows.map(r => ({ ...r, falsePositives: sc(r.falsePositives), closedWithSeculyze: sc(r.closedWithSeculyze), totalIncidents: sc(r.totalIncidents) }))
    : tuningImpactRows;
  const logCostsData = tenantFig
    ? logCostsRows.map(r => ({ ...r, baselineCost: sc(r.baselineCost), actualCost: sc(r.actualCost) }))
    : logCostsRows;
  // "Client Satisfaction" is the MSSP's promise to its customers; a company
  // running its own workspace has response targets, not clients.
  const shownSla = tenantFig ? slaData.filter(m => m.metric !== 'Client Satisfaction') : slaData;

  return (
    <div className="flex-1 bg-gradient-to-br from-gray-50 to-gray-100 overflow-auto">
      <div className="p-6">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-[#092E3F]">{tenant ? 'Security Overview' : 'MSSP Dashboard'}</h1>
            <p className="text-sm text-[#092E3F]/60">
              {tenant
                ? 'Real-time security operations in your workspace'
                : `Real-time security operations across all ${TENANTS.length} clients`}
            </p>
          </div>
          
          {/* Filters */}
          <div className="flex items-center gap-3">
            {/* Time Range Selector */}
            <div className="relative">
              <button
                onClick={() => setIsTimeRangeOpen(!isTimeRangeOpen)}
                className="flex items-center gap-2 px-4 py-2 bg-white border border-[var(--stroke)] rounded-[8px] hover:border-[#2A96A8] transition-all text-sm text-[#092E3F]"
              >
                <Clock className="w-4 h-4 text-[#092E3F]/60" />
                <span>{timeRange}</span>
                <ChevronDown className="w-4 h-4 text-[#092E3F]/60" />
              </button>
              {isTimeRangeOpen && (
                <div className="absolute right-0 mt-2 w-[180px] bg-white border border-[var(--stroke)] rounded-[8px] shadow-lg z-20 py-1">
                  {['Last 24 hours', 'Last 7 days', 'Last 30 days', 'Last 90 days'].map((option) => (
                    <button
                      key={option}
                      onClick={() => {
                        setTimeRange(option);
                        setIsTimeRangeOpen(false);
                        toast.success(`Time range set to ${option}`);
                      }}
                      className="w-full text-left px-4 py-2 text-sm text-[#092E3F] hover:bg-gray-50 transition-colors"
                    >
                      {option}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Overview Metric Cards */}
        <div className={`grid grid-cols-1 md:grid-cols-2 ${tenant ? 'lg:grid-cols-3' : 'lg:grid-cols-4'} gap-4 mb-4`}>
          {/* Total Clients — a count of one says nothing inside a workspace */}
          {!tenant && (
          <div className="bg-white border border-[var(--stroke)] rounded-[8px] p-5 hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between mb-3">
              <div className="w-10 h-10 bg-[#2A96A8]/10 rounded-[8px] flex items-center justify-center">
                <Users className="w-5 h-5 text-[#2A96A8]" />
              </div>
              <div className="flex items-center gap-1 text-xs px-2 py-1 bg-emerald-100 text-emerald-700 rounded-[8px]">
                <TrendingUp className="w-3 h-3" />
                <span>{metrics.clientTrend}</span>
              </div>
            </div>
            <div>
              <p className="text-xs text-[#092E3F]/60 mb-1">Total Clients</p>
              <p className="text-2xl text-[#092E3F]">{metrics.totalClients}</p>
            </div>
          </div>
          )}

          {/* Active Threats */}
          <div className="bg-white border border-[var(--stroke)] rounded-[8px] p-5 hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between mb-3">
              <div className="w-10 h-10 bg-red-500/10 rounded-[8px] flex items-center justify-center">
                <AlertTriangle className="w-5 h-5 text-red-500" />
              </div>
              <div className="flex items-center gap-1 text-xs px-2 py-1 bg-red-100 text-red-700 rounded-[8px]">
                <TrendingUp className="w-3 h-3" />
                <span>{metrics.threatTrend}</span>
              </div>
            </div>
            <div>
              <p className="text-xs text-[#092E3F]/60 mb-1">Active Threats</p>
              <p className="text-2xl text-[#092E3F]">{metrics.activeThreats}</p>
            </div>
          </div>

          {/* Critical Incidents */}
          <div className="bg-white border border-[var(--stroke)] rounded-[8px] p-5 hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between mb-3">
              <div className="w-10 h-10 bg-orange-500/10 rounded-[8px] flex items-center justify-center">
                <Shield className="w-5 h-5 text-orange-500" />
              </div>
              <div className="flex items-center gap-1 text-xs px-2 py-1 bg-orange-100 text-orange-700 rounded-[8px]">
                <TrendingDown className="w-3 h-3" />
                <span>{metrics.incidentTrend}</span>
              </div>
            </div>
            <div>
              <p className="text-xs text-[#092E3F]/60 mb-1">Critical Incidents</p>
              <p className="text-2xl text-[#092E3F]">{metrics.criticalIncidents}</p>
            </div>
          </div>

          {/* Avg Response Time */}
          <div className="bg-white border border-[var(--stroke)] rounded-[8px] p-5 hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between mb-3">
              <div className="w-10 h-10 bg-emerald-500/10 rounded-[8px] flex items-center justify-center">
                <Activity className="w-5 h-5 text-emerald-500" />
              </div>
              <div className="flex items-center gap-1 text-xs px-2 py-1 bg-emerald-100 text-emerald-700 rounded-[8px]">
                <TrendingDown className="w-3 h-3" />
                <span>{metrics.responseTrend}</span>
              </div>
            </div>
            <div>
              <p className="text-xs text-[#092E3F]/60 mb-1">Avg Response Time</p>
              <p className="text-2xl text-[#092E3F]">{metrics.avgResponseTime}</p>
            </div>
          </div>
        </div>

        {/* Main Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">
          {/* Multi-Client Threat Trends Chart - Takes 2 columns */}
          <div className="lg:col-span-2 bg-white border border-[var(--stroke)] rounded-[8px] p-6 hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h3 className="text-[#092E3F] mb-1">{tenant ? 'Threat Trend' : 'Client Threat Trends'}</h3>
                <p className="text-xs text-[#092E3F]/60">
                  {tenant ? 'Threat volume month by month' : 'Threat volume comparison across top clients'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Target className="w-4 h-4 text-[#092E3F]/40" />
              </div>
            </div>

            {/* Chart */}
            <div className="h-[280px] mb-4 w-full min-h-[280px]">
              <ResponsiveContainer key="threat-trends-container" width="100%" height={280}>
                <LineChart key="threat-trends-chart" data={tenant ? ownTrendData : threatTrendData}>
                  <XAxis 
                    key="threat-trends-xaxis"
                    dataKey="date" 
                    stroke="#092E3F40"
                    style={{ fontSize: '11px' }}
                  />
                  <YAxis 
                    key="threat-trends-yaxis"
                    stroke="#092E3F40"
                    style={{ fontSize: '11px' }}
                  />
                  <Tooltip 
                    key="threat-trends-tooltip"
                    contentStyle={{
                      backgroundColor: 'white',
                      border: '1px solid #ebedf0',
                      borderRadius: '8px',
                      fontSize: '12px'
                    }}
                  />
                  {tenant ? (
                    <Line 
                      key="threat-line-own"
                      type="monotone" 
                      dataKey="threats" 
                      stroke="#2A96A8" 
                      strokeWidth={2}
                      dot={{ fill: '#2A96A8', r: 3 }}
                      name="Threats"
                    />
                  ) : (
                    topClientsData.map(client => (
                      <Line 
                        key={`threat-line-${client.key}`}
                        type="monotone" 
                        dataKey={client.key} 
                        stroke={client.color} 
                        strokeWidth={2}
                        dot={{ fill: client.color, r: 3 }}
                        name={client.name}
                      />
                    ))
                  )}
                </LineChart>
              </ResponsiveContainer>
            </div>

            {/* Legend — one line needs no key */}
            {!tenant && (
            <div className="flex items-center justify-center gap-4 flex-wrap">
              {topClientsData.map((client) => (
                <button
                  key={client.name}
                  onClick={() => handleClientClick(client.name)}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-[8px] transition-all cursor-pointer ${
                    selectedClient === client.name
                      ? 'bg-gray-100 border-2 border-gray-300'
                      : 'hover:bg-gray-50 border-2 border-transparent'
                  }`}
                >
                  <div 
                    className="w-3 h-3 rounded-full" 
                    style={{ backgroundColor: client.color }}
                  />
                  <span className="text-xs text-[#092E3F]">{client.name}</span>
                </button>
              ))}
            </div>
            )}
          </div>

          {/* Threat Distribution Pie Chart */}
          <div className="bg-white border border-[var(--stroke)] rounded-[8px] p-6 hover:shadow-md transition-shadow">
            <div className="mb-4">
              <h3 className="text-[#092E3F] mb-1">MITRE ATT&CK Tactics</h3>
              <p className="text-xs text-[#092E3F]/60">Threat distribution by tactic</p>
            </div>

            {/* Chart */}
            <div className="flex items-center justify-center mb-4">
              <PieChart key="threat-distribution-piechart" width={180} height={180}>
                <Pie
                  key="threat-distribution-pie-chart"
                  data={threatDistributionData}
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={80}
                  paddingAngle={3}
                  dataKey="value"
                >
                  {threatDistributionData.map((entry, index) => (
                    <Cell key={`threat-dist-cell-${entry.name}-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'white',
                    border: '1px solid #ebedf0',
                    borderRadius: '8px',
                    fontSize: '12px'
                  }}
                />
              </PieChart>
            </div>

            {/* Legend */}
            <div className="space-y-2">
              {threatDistributionData.map((item) => (
                <div key={item.name} className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div 
                      className="w-3 h-3 rounded-full" 
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="text-xs text-[#092E3F]">{item.name}</span>
                  </div>
                  <span className="text-xs text-[#092E3F]">{item.value}%</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Tuning Impact & Microsoft Log Costs - Side by Side */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4 mb-4">
          {/* Tuning Impact Card */}
          <div className="bg-white border border-[var(--stroke)] rounded-[8px] p-5 hover:shadow-md transition-shadow">
            {/* Header */}
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 bg-[#2A96A8]/10 rounded-[8px] flex items-center justify-center">
                  <Target className="w-4 h-4 text-[#2A96A8]" />
                </div>
                <div>
                  <h3 className="text-[#092E3F] text-sm">Tuning Impact</h3>
                  <p className="text-[10px] text-[#092E3F]/60">False positive reduction</p>
                </div>
              </div>
              
              {/* Controls */}
              <div className="flex items-center gap-2">
                {/* Chart Type Toggle */}
                <div className="flex items-center gap-1 bg-gray-100 rounded-[8px] p-0.5">
                  <button
                    onClick={() => {
                      setTuningChartType('bar');
                      toast.success('Switched to bar chart');
                    }}
                    className={`p-1.5 rounded-[8px] transition-all ${
                      tuningChartType === 'bar'
                        ? 'bg-white text-[#092E3F] shadow-sm'
                        : 'text-[#092E3F]/60 hover:text-[#092E3F]'
                    }`}
                  >
                    <BarChart3 className="w-3 h-3" />
                  </button>
                  <button
                    onClick={() => {
                      setTuningChartType('line');
                      toast.success('Switched to line chart');
                    }}
                    className={`p-1.5 rounded-[8px] transition-all ${
                      tuningChartType === 'line'
                        ? 'bg-white text-[#092E3F] shadow-sm'
                        : 'text-[#092E3F]/60 hover:text-[#092E3F]'
                    }`}
                  >
                    <LineChartIcon className="w-3 h-3" />
                  </button>
                </div>

                {/* Time Range Dropdown */}
                <div className="relative">
                  <button
                    onClick={() => setIsTuningTimeRangeOpen(!isTuningTimeRangeOpen)}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 bg-white border border-[var(--stroke)] rounded-[8px] hover:border-[#2A96A8] transition-all text-xs text-[#092E3F]"
                  >
                    <Calendar className="w-3 h-3 text-[#092E3F]/60" />
                    <span className="text-[10px]">{tuningTimeRange}</span>
                    <ChevronDown className="w-3 h-3 text-[#092E3F]/60" />
                  </button>
                  {isTuningTimeRangeOpen && (
                    <div className="absolute right-0 mt-2 w-[140px] bg-white border border-[var(--stroke)] rounded-[8px] shadow-lg z-20 py-1">
                      {['Last 7 days', 'Last 30 days', 'Last 90 days', 'Last 6 months'].map((option) => (
                        <button
                          key={option}
                          onClick={() => {
                            setTuningTimeRange(option);
                            setIsTuningTimeRangeOpen(false);
                            toast.success(`Time range set to ${option}`);
                          }}
                          className="w-full text-left px-3 py-1.5 text-xs text-[#092E3F] hover:bg-gray-50 transition-colors"
                        >
                          {option}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Chart */}
            <div className="h-[200px] mb-4 w-full min-h-[200px]">
              <ResponsiveContainer width="100%" height={200}>
                {tuningChartType === 'bar' ? (
                  <BarChart key="tuning-impact-bar-chart" data={tuningImpactData}>
                    <XAxis 
                      key="tuning-bar-xaxis"
                      dataKey="month" 
                      stroke="#092E3F40"
                      style={{ fontSize: '10px' }}
                    />
                    <YAxis 
                      key="tuning-bar-yaxis"
                      stroke="#092E3F40"
                      style={{ fontSize: '10px' }}
                    />
                    <Tooltip 
                      key="tuning-bar-tooltip"
                      contentStyle={{
                        backgroundColor: 'white',
                        border: '1px solid #ebedf0',
                        borderRadius: '8px',
                        fontSize: '11px',
                        padding: '8px'
                      }}
                    />
                    <Bar key="bar-falsePositives" dataKey="falsePositives" fill="#2A96A8" name="False Positives" radius={[4, 4, 0, 0]} />
                    <Bar key="bar-closedWithSeculyze" dataKey="closedWithSeculyze" fill="#10b981" name="Closed with Seculyze" radius={[4, 4, 0, 0]} />
                    <Bar key="bar-totalIncidents" dataKey="totalIncidents" fill="#092E3F" name="Total Incidents" radius={[4, 4, 0, 0]} />
                  </BarChart>
                ) : (
                  <LineChart key="tuning-impact-line-chart" data={tuningImpactData}>
                    <XAxis 
                      key="tuning-line-xaxis"
                      dataKey="month" 
                      stroke="#092E3F40"
                      style={{ fontSize: '10px' }}
                    />
                    <YAxis 
                      key="tuning-line-yaxis"
                      stroke="#092E3F40"
                      style={{ fontSize: '10px' }}
                    />
                    <Tooltip 
                      key="tuning-line-tooltip"
                      contentStyle={{
                        backgroundColor: 'white',
                        border: '1px solid #ebedf0',
                        borderRadius: '8px',
                        fontSize: '11px',
                        padding: '8px'
                      }}
                    />
                    <Line 
                      key="tuning-line-falsePositives"
                      type="monotone" 
                      dataKey="falsePositives" 
                      stroke="#2A96A8" 
                      strokeWidth={2}
                      dot={{ fill: '#2A96A8', r: 3 }}
                      name="False Positives"
                    />
                    <Line 
                      key="tuning-line-closedWithSeculyze"
                      type="monotone" 
                      dataKey="closedWithSeculyze" 
                      stroke="#10b981" 
                      strokeWidth={2}
                      dot={{ fill: '#10b981', r: 3 }}
                      name="Closed with Seculyze"
                    />
                    <Line 
                      key="tuning-line-totalIncidents"
                      type="monotone" 
                      dataKey="totalIncidents" 
                      stroke="#092E3F" 
                      strokeWidth={2}
                      dot={{ fill: '#092E3F', r: 3 }}
                      name="Total Incidents"
                    />
                  </LineChart>
                )}
              </ResponsiveContainer>
            </div>

            {/* Legend with numbers */}
            <div className="flex items-center justify-center gap-4 mb-4 pb-4 border-b border-[var(--stroke)] flex-wrap">
              <div className="flex items-center gap-1.5">
                <div className="w-2.5 h-2.5 rounded-full bg-[#2A96A8]" />
                <span className="text-[10px] text-[#092E3F]/60">False Positives</span>
                <span className="text-xs text-[#092E3F]">{shown.falsePositives}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                <span className="text-[10px] text-[#092E3F]/60">Closed w/ Seculyze</span>
                <span className="text-xs text-[#092E3F]">{shown.closed}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="w-2.5 h-2.5 rounded-full bg-[#092E3F]" />
                <span className="text-[10px] text-[#092E3F]/60">Total Incidents</span>
                <span className="text-xs text-[#092E3F]">{shown.total}</span>
              </div>
            </div>

            {/* Bottom Metrics Row */}
            <div className="grid grid-cols-4 gap-3">
              <div className="text-center">
                <p className="text-xl text-[#092E3F] mb-0.5">24%</p>
                <p className="text-[10px] text-[#092E3F]/60 leading-tight">False Positive Rate</p>
              </div>
              <div className="text-center">
                <p className="text-xl text-[#092E3F] mb-0.5">38%</p>
                <p className="text-[10px] text-[#092E3F]/60 leading-tight">Seculyze Closing Rate</p>
              </div>
              <div className="text-center">
                <p className="text-xl text-[#092E3F] mb-0.5">{shown.savings}</p>
                <p className="text-[10px] text-[#092E3F]/60 leading-tight">Est. Savings</p>
              </div>
              <div className="text-center">
                <p className="text-xl text-[#092E3F] mb-0.5">{shown.hours}</p>
                <p className="text-[10px] text-[#092E3F]/60 leading-tight">Est. Time Saved</p>
              </div>
            </div>
          </div>

          {/* Microsoft Log Costs Card */}
          <div className="bg-white border border-[var(--stroke)] rounded-[8px] p-5 hover:shadow-md transition-shadow">
            {/* Header */}
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 bg-emerald-500/10 rounded-[8px] flex items-center justify-center">
                  <Database className="w-4 h-4 text-emerald-500" />
                </div>
                <div>
                  <h3 className="text-[#092E3F] text-sm">Microsoft Log Costs</h3>
                  <p className="text-[10px] text-[#092E3F]/60">Cost optimization</p>
                </div>
              </div>
              
              {/* Time Range Dropdown */}
              <div className="relative">
                <button
                  onClick={() => setIsLogCostsTimeRangeOpen(!isLogCostsTimeRangeOpen)}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 bg-white border border-[var(--stroke)] rounded-[8px] hover:border-[#2A96A8] transition-all text-xs text-[#092E3F]"
                >
                  <Calendar className="w-3 h-3 text-[#092E3F]/60" />
                  <span className="text-[10px]">{logCostsTimeRange}</span>
                  <ChevronDown className="w-3 h-3 text-[#092E3F]/60" />
                </button>
                {isLogCostsTimeRangeOpen && (
                  <div className="absolute right-0 mt-2 w-[140px] bg-white border border-[var(--stroke)] rounded-[8px] shadow-lg z-20 py-1">
                    {['Last 7 days', 'Last 30 days', 'Last 90 days', 'Last 6 months'].map((option) => (
                      <button
                        key={option}
                        onClick={() => {
                          setLogCostsTimeRange(option);
                          setIsLogCostsTimeRangeOpen(false);
                          toast.success(`Time range set to ${option}`);
                        }}
                        className="w-full text-left px-3 py-1.5 text-xs text-[#092E3F] hover:bg-gray-50 transition-colors"
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Chart */}
            <div className="h-[200px] mb-4 w-full min-h-[200px]">
              <ResponsiveContainer key="log-costs-container" width="100%" height={200}>
                <LineChart key="log-costs-line-chart" data={logCostsData}>
                  <XAxis 
                    key="log-costs-xaxis"
                    dataKey="month" 
                    stroke="#092E3F40"
                    style={{ fontSize: '10px' }}
                  />
                  <YAxis 
                    key="log-costs-yaxis"
                    stroke="#092E3F40"
                    style={{ fontSize: '10px' }}
                    tickFormatter={(value) => (tenant && value < 1000 ? `€${value}` : `€${value / 1000}k`)}
                  />
                  <Tooltip 
                    key="log-costs-tooltip"
                    contentStyle={{
                      backgroundColor: 'white',
                      border: '1px solid #ebedf0',
                      borderRadius: '8px',
                      fontSize: '11px',
                      padding: '8px'
                    }}
                    formatter={(value: any) => [`€${value.toLocaleString()}`, '']}
                    labelFormatter={(label) => `${label}`}
                  />
                  <Line 
                    key="logcost-line-baseline"
                    type="monotone" 
                    dataKey="baselineCost" 
                    stroke="#94a3b8" 
                    strokeWidth={2}
                    strokeDasharray="6 6"
                    dot={{ fill: '#94a3b8', r: 3 }}
                    name="Baseline Cost"
                  />
                  <Line 
                    key="logcost-line-actual"
                    type="monotone" 
                    dataKey="actualCost" 
                    stroke="#2A96A8" 
                    strokeWidth={2}
                    dot={{ fill: '#2A96A8', r: 4 }}
                    name="Actual Cost"
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>

            {/* Legend with numbers */}
            <div className="flex items-center justify-center gap-4 mb-4 pb-4 border-b border-[var(--stroke)] flex-wrap">
              <div className="flex items-center gap-1.5">
                <div className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                <span className="text-[10px] text-[#092E3F]/60">Est. Savings</span>
                <span className="text-xs text-[#092E3F]">{shown.costSavings}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="w-2.5 h-2.5 rounded-full bg-[#2A96A8]" />
                <span className="text-[10px] text-[#092E3F]/60">Actual Cost</span>
                <span className="text-xs text-[#092E3F]">{shown.actualCost}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="w-2.5 h-2.5 rounded-full bg-gray-400" />
                <span className="text-[10px] text-[#092E3F]/60">Baseline Cost</span>
                <span className="text-xs text-[#092E3F]">{shown.baselineCost}</span>
              </div>
            </div>

            {/* Bottom Metrics Row */}
            <div className="grid grid-cols-2 gap-6">
              <div className="text-center">
                <p className="text-xl text-[#092E3F] mb-0.5">32%</p>
                <p className="text-[10px] text-[#092E3F]/60 leading-tight">Est. Savings as %</p>
              </div>
              <div className="text-center">
                <p className="text-xl text-[#092E3F] mb-0.5">{shown.sinceOnboarding}</p>
                <p className="text-[10px] text-[#092E3F]/60 leading-tight">Savings since Onboarding</p>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Inside one workspace there is no other client to rank against, so
              the ranking becomes the tenant's own: which detections raise its
              threat volume. */}
          {tenant ? (
          <div className="lg:col-span-2 bg-white border border-[var(--stroke)] rounded-[8px] p-6 hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-[#092E3F] mb-1">Top Detections</h3>
                <p className="text-xs text-[#092E3F]/60">Alert rules raising the most threats in your workspace</p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className={TABLE_HEAD}>
                  <tr>
                    <th className={TABLE_TH}>Rank</th>
                    <th className={TABLE_TH}>Alert Rule</th>
                    <th className={TABLE_TH}>Threats</th>
                    <th className={TABLE_TH}>Critical</th>
                  </tr>
                </thead>
                <tbody>
                  {ownDetections.map((d, index) => (
                    <tr key={d.rule} className={`${TABLE_ROW} border-b border-gray-100`}>
                      <td className={TABLE_TD}>
                        <span className="text-sm text-[#092E3F]">#{index + 1}</span>
                      </td>
                      <td className={TABLE_TD}>
                        <span className="text-sm text-[#092E3F]">{d.rule}</span>
                      </td>
                      <td className={TABLE_TD}>
                        <span className="text-sm text-[#092E3F]">{d.alerts}</span>
                      </td>
                      <td className={TABLE_TD}>
                        {d.critical > 0 ? (
                          <span className="px-2 py-1 bg-red-100 text-red-700 text-sm rounded-[4px]">{d.critical}</span>
                        ) : (
                          <span className="text-sm text-[#092E3F]/40">0</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          ) : (
          <div className="lg:col-span-2 bg-white border border-[var(--stroke)] rounded-[8px] p-6 hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-[#092E3F] mb-1">Clients with Most Threats</h3>
                <p className="text-xs text-[#092E3F]/60">Ranked by threat volume and severity</p>
              </div>
            </div>

            {/* Table */}
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className={TABLE_HEAD}>
                  <tr>
                    <th className={TABLE_TH}>Rank</th>
                    <th className={TABLE_TH}>Client</th>
                    <th className={TABLE_TH}>Total Threats</th>
                    <th className={TABLE_TH}>Critical</th>
                    <th className={TABLE_TH}>Trend</th>
                    <th className={TABLE_TH}>Status</th>
                    <th className={`${TABLE_TH} text-right`}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {topClientsData.map((client, index) => (
                    <tr 
                      key={client.name}
                      className={`${TABLE_ROW} border-b border-gray-100 cursor-pointer ${
                        selectedClient === client.name ? 'bg-blue-50' : ''
                      }`}
                      onClick={() => handleClientClick(client.name)}
                    >
                      <td className={TABLE_TD}>
                        <span className="text-sm text-[#092E3F]">#{index + 1}</span>
                      </td>
                      <td className={TABLE_TD}>
                        <div className="flex items-center gap-2">
                          <img 
                            src={client.logo} 
                            alt={client.name}
                            className="w-8 h-8 rounded-full object-cover border border-[var(--stroke)]"
                          />
                          <span className="text-sm text-[#092E3F]">{client.name}</span>
                        </div>
                      </td>
                      <td className={TABLE_TD}>
                        <span className="text-sm text-[#092E3F]">{client.threats}</span>
                      </td>
                      <td className={TABLE_TD}>
                        <span className="px-2 py-1 bg-red-100 text-red-700 text-sm rounded-[8px]">
                          {client.critical}
                        </span>
                      </td>
                      <td className={TABLE_TD}>
                        <div className={`flex items-center gap-1 text-sm ${
                          client.trend.startsWith('+') ? 'text-red-600' : 'text-emerald-600'
                        }`}>
                          {client.trend.startsWith('+') ? (
                            <ArrowUpRight className="w-3 h-3" />
                          ) : (
                            <ArrowDownRight className="w-3 h-3" />
                          )}
                          <span>{client.trend}</span>
                        </div>
                      </td>
                      <td className={TABLE_TD}>
                        <span className={`px-2 py-1 text-sm rounded-[8px] ${
                          client.status === 'critical' 
                            ? 'bg-red-100 text-red-700'
                            : client.status === 'warning'
                            ? 'bg-orange-100 text-orange-700'
                            : 'bg-emerald-100 text-emerald-700'
                        }`}>
                          {client.status === 'critical' ? 'Critical' : client.status === 'warning' ? 'Warning' : 'Stable'}
                        </span>
                      </td>
                      <td className={`${TABLE_TD} text-right`}>
                        <button className="text-[#2A96A8] hover:text-[#1d7080] transition-colors">
                          <ExternalLink className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          )}

          {/* Recent Critical Incidents & SLA */}
          <div className="space-y-4">
            {/* Recent Critical Incidents */}
            <div className="bg-white border border-[var(--stroke)] rounded-[8px] p-6 hover:shadow-md transition-shadow">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-[#092E3F] mb-1">Recent Critical</h3>
                  <p className="text-xs text-[#092E3F]/60">Last hour activity</p>
                </div>
              </div>

              <div className="space-y-3">
                {filteredIncidents.length === 0 && (
                  <p className="text-xs text-[#092E3F]/60">No critical incidents in the last hour.</p>
                )}
                {filteredIncidents.map((incident, index) => (
                  <div key={index} className="p-3 bg-gray-50 rounded-[8px] hover:bg-gray-100 transition-colors cursor-pointer">
                    {/* In a workspace every row is the same client — lead with what happened */}
                    <div className="flex items-start justify-between mb-2">
                      <span className="text-xs text-[#092E3F]">{tenant ? incident.type : incident.client}</span>
                      <span className="text-xs text-[#092E3F]/60">{incident.time}</span>
                    </div>
                    {!tenant && <p className="text-xs text-[#092E3F]/80 mb-2">{incident.type}</p>}
                    <div className="flex items-center justify-between">
                      <span className={`text-xs px-2 py-0.5 rounded-[8px] ${
                        incident.severity === 'Critical' 
                          ? 'bg-red-100 text-red-700'
                          : 'bg-orange-100 text-orange-700'
                      }`}>
                        {incident.severity}
                      </span>
                      <span className="text-xs text-[#092E3F]/60 capitalize">{incident.status}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* SLA Compliance */}
            <div className="bg-white border border-[var(--stroke)] rounded-[8px] p-6 hover:shadow-md transition-shadow">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-[#092E3F] mb-1">{tenant ? 'Response Targets' : 'SLA Compliance'}</h3>
                  <p className="text-xs text-[#092E3F]/60">Current period performance</p>
                </div>
              </div>

              <div className="space-y-4">
                {shownSla.map((item) => (
                  <div key={item.metric}>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs text-[#092E3F]">{item.metric}</span>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-[#092E3F]">{item.value}%</span>
                        {item.status === 'success' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                        ) : (
                          <AlertCircle className="w-4 h-4 text-orange-500" />
                        )}
                      </div>
                    </div>
                    <div className="w-full bg-gray-200 rounded-full h-2 overflow-hidden">
                      <div 
                        className={`h-full rounded-full transition-all ${
                          item.status === 'success' ? 'bg-emerald-500' : 'bg-orange-500'
                        }`}
                        style={{ width: `${item.value}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Dashboard;