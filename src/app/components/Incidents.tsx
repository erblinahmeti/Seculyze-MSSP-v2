import React, { useState, useMemo, useEffect } from 'react';
import { toast } from 'sonner@2.0.3';
import IncidentDetail from './IncidentDetail';
import IncidentTriageSidebarV2 from './IncidentTriageSidebarV2';
import { playbookUrl, requestPlaybooks, usePlaybookInstalls, TABLE_ACTION } from './playbookInstalls';
import { PROBLEM_LABEL } from './PlaybookProblem';
import { useV2 } from './features';
import FirstRunPlaybook, { type FirstRunItem } from './FirstRunPlaybook';
import type { ActionId } from './flowRegister';
import { toPanelIncident } from './mainIncidentPanel';
import { contain, ticket, type DecisionAction } from './triageRedesignData';
import MultiIncidentAnalysisSidebar from './MultiIncidentAnalysisSidebar';
import IncidentMetricCards from './IncidentMetricCards';
import { useWorkspace, useScoped } from './WorkspaceContext';
import Switch from './Switch';
import { ATTENTION_BADGE } from './attention';
import { STATUS_DOT } from './status';
import { formatDateTime } from './dates';
import {
  ChevronRight,
  Search,
  Calendar,
  Filter, 
  Columns3, 
  Undo2,
  RotateCw,
  RefreshCw,
  MoreHorizontal,
  ExternalLink,
  GripVertical,
  Copy,
  Check,
  User,
  Monitor,
  Globe,
  Mail,
  Terminal,
  FileText,
  Edit,
  Trash2,
  AlertCircle,
  FileCheck,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ChevronDown,
  ChevronUp,
  Inbox,
  UserPlus,
  Bell,
  Ticket,
  Play,
  Sparkles,
  HelpCircle,
  X,
  Zap,
  Users,
  PieChart,
  Settings,
  ArrowUpCircle,
  Clock,
  Tag,
  Plus,
  MessageSquare
} from 'lucide-react';
import svgPaths from "../imports/svg-bvyv8g5cz7";
import imgSentinelPng from "figma:asset/a3774409e98c46ca03515e5bba6f515d1b11173c.png";
import imgAutotaskPng from "figma:asset/da8b49536731a0deeacc8c8a6cd1a32815de7120.png";
import { PieChart as RechartsPie, Pie, Cell, ResponsiveContainer, Legend } from 'recharts';
import { TABLE_SHELL, TABLE_HEAD, TABLE_TH, TABLE_TH_TYPE, TABLE_TH_INTERACTIVE, TABLE_BODY, TABLE_TD, GRID_HEAD } from './tableStyles';
import Pagination from './Pagination';

type IncidentStatus = 'New' | 'Active' | 'Closed';
type SeverityLevel = 'Low' | 'Medium' | 'High';
type AttentionType = 'True Positive Detected' | 'Threat Intel: High Risk' | 'Threat Intel: Medium Risk' | 'Threat Intel: Low Risk' | 'Tuning: False Positive' | 'No Attention';

// Which classification wins the badge when an incident carries more than one.
const ATTENTION_RANK: Record<AttentionType, number> = {
  'True Positive Detected': 0,
  'Threat Intel: High Risk': 1,
  'Threat Intel: Medium Risk': 2,
  'Threat Intel: Low Risk': 3,
  'Tuning: False Positive': 4,
  'No Attention': 5,
};

// Every classification on an incident, highest priority first. Derived rather
// than trusted, so the badge is the most important one even if the data is
// authored the other way round.
function allAttentions(i: { attention: AttentionType; also?: AttentionType[] }): AttentionType[] {
  const set = new Set<AttentionType>([i.attention, ...(i.also ?? [])]);
  set.delete('No Attention'); // never sits alongside a real classification
  const list = Array.from(set).sort((a, b) => ATTENTION_RANK[a] - ATTENTION_RANK[b]);
  return list.length > 0 ? list : ['No Attention'];
}
type EntityType = 'Account' | 'FileHash' | 'Host' | 'IP' | 'Mailbox' | 'Process';

interface Entity {
  name: string;
  type: EntityType;
}

interface Incident {
  id: string;
  client: {
    name: string;
    logo: string;
  };
  incidentNumber: string;
  status: IncidentStatus;
  type: string;
  created: string;
  entities: Entity[];
  logs: number;
  sentinelSeverity: SeverityLevel;
  attention: AttentionType;
  // Verdict (true/false positive) and threat-intel level are independent
  // dimensions — an incident can be a confirmed true positive AND carry a
  // low-risk intel match. The table shows the highest-priority one and marks
  // that there are others.
  also?: AttentionType[];
  owner: {
    name: string;
    role: string;
  } | null;
  tags: string[];
  // Which Response Flow (SOAR) handles this incident, if any. When set, the
  // Action column is owned by the flow rather than the manual AI-Analysis path.
  flowId?: string;
  // Closed by Noise Reduction without an analyst ever seeing it. Hidden from
  // the table by default; the toolbar switch brings them back.
  autoClosed?: boolean;
}

const mockIncidents: Incident[] = [
  {
    id: '1',
    client: { 
      name: 'Nike', 
      logo: 'https://images.unsplash.com/photo-1706879349357-f17b91de99a5?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxOaWtlJTIwbG9nb3xlbnwxfHx8fDE3NjY0ODU4MzV8MA&ixlib=rb-4.1.0&q=80&w=1080&utm_source=figma&utm_medium=referral'
    },
    incidentNumber: '4152',
    status: 'New',
    type: 'Guest Users Invited to Tenant by New Inviters',
    created: '2026-11-17T08:29:00',
    entities: [
      { name: 'john.doe@nike.com', type: 'Account' },
      { name: '192.168.1.105', type: 'IP' },
      { name: 'malware_hash_a3f2', type: 'FileHash' }
    ],
    logs: 12,
    sentinelSeverity: 'High',
    attention: 'True Positive Detected',
    also: ['Threat Intel: Low Risk'],
    owner: { name: 'Sarah Chen', role: 'L1 Analyst' },
    tags: ['Phishing', 'Urgent']
  },
  {
    id: '2',
    client: { 
      name: 'Adidas', 
      logo: 'https://images.unsplash.com/photo-1555274175-75f4056dfd05?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxBZGlkYXMlMjBsb2dvfGVufDF8fHx8MTc2NjQ4NTgzNXww&ixlib=rb-4.1.0&q=80&w=1080&utm_source=figma&utm_medium=referral'
    },
    incidentNumber: '11875',
    status: 'Active',
    type: 'Distributed Password cracking attempts in AzureAD',
    created: '2026-11-17T08:56:00',
    entities: [
      { name: 'admin@adidas.com', type: 'Account' },
      { name: 'Server-DB-01', type: 'Host' },
      { name: 'powershell.exe', type: 'Process' },
      { name: 'admin.mailbox@adidas.com', type: 'Mailbox' },
      { name: '10.0.0.45', type: 'IP' }
    ],
    logs: 5,
    sentinelSeverity: 'Low',
    attention: 'True Positive Detected',
    also: ['Threat Intel: Medium Risk'],
    owner: { name: 'David Martinez', role: 'L2 Analyst' },
    tags: ['Brute Force', 'Investigation'],
    flowId: 'FL-01'
  },
  {
    id: '3',
    client: { 
      name: 'Apple', 
      logo: 'https://images.unsplash.com/photo-1609538106201-e0dc68873410?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxBcHBsZSUyMGxvZ298ZW58MXx8fHwxNzY2NDQwNzI2fDA&ixlib=rb-4.1.0&q=80&w=1080&utm_source=figma&utm_medium=referral'
    },
    incidentNumber: '2344',
    status: 'New',
    type: 'New access credential added to Application or Service Principal',
    created: '2026-11-17T08:42:00',
    entities: [
      { name: 'service@apple.com', type: 'Account' },
      { name: 'DESKTOP-APPLE-42', type: 'Host' }
    ],
    logs: 15,
    sentinelSeverity: 'Medium',
    attention: 'Threat Intel: Medium Risk',
    owner: null,
    tags: [],
    flowId: 'FL-01'
  },
  {
    id: '4',
    client: { 
      name: 'Microsoft', 
      logo: 'https://images.unsplash.com/photo-1662947036644-ecfde1221ac7?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxNaWNyb3NvZnQlMjBsb2dvfGVufDF8fHx8MTc2NjQyOTcwNHww&ixlib=rb-4.1.0&q=80&w=1080&utm_source=figma&utm_medium=referral'
    },
    incidentNumber: '2345',
    status: 'New',
    type: 'New access credential added to Application or Service Principal',
    created: '2026-11-17T08:42:00',
    entities: [
      { name: 'svc_azure@microsoft.com', type: 'Account' },
      { name: 'cmd.exe', type: 'Process' }
    ],
    logs: 8,
    sentinelSeverity: 'Medium',
    attention: 'True Positive Detected',
    also: ['Threat Intel: High Risk'],
    owner: { name: 'Mike Johnson', role: 'L1 Analyst' },
    tags: ['Malware', 'Escalated'],
    flowId: 'FL-01'
  },
  {
    id: '5',
    client: { 
      name: 'Google', 
      logo: 'https://images.unsplash.com/photo-1662947190722-5d272f82a526?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxHb29nbGUlMjBsb2dvfGVufDF8fHx8MTc2NjQ4NTgzNXww&ixlib=rb-4.1.0&q=80&w=1080&utm_source=figma&utm_medium=referral'
    },
    incidentNumber: '1252',
    status: 'New',
    type: 'New access credential added to Application or Service Principal',
    created: '2026-11-17T08:42:00',
    entities: [{ name: 'user@google.com', type: 'Account' }],
    logs: 15,
    sentinelSeverity: 'Medium',
    attention: 'Threat Intel: Low Risk',
    owner: { name: 'Jessica Park', role: 'L3 Specialist' },
    tags: ['Review']
  },
  {
    id: '6',
    client: { 
      name: 'Nike', 
      logo: 'https://images.unsplash.com/photo-1706879349357-f17b91de99a5?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxOaWtlJTIwbG9nb3xlbnwxfHx8fDE3NjY0ODU4MzV8MA&ixlib=rb-4.1.0&q=80&w=1080&utm_source=figma&utm_medium=referral'
    },
    incidentNumber: '11856',
    status: 'New',
    type: 'New access credential added to Application or Service Principal',
    created: '2026-11-17T08:50:00',
    entities: [{ name: 'webapp@nike.com', type: 'Mailbox' }],
    logs: 15,
    sentinelSeverity: 'Medium',
    attention: 'No Attention',
    owner: { name: 'Emily Rodriguez', role: 'L1 Analyst' },
    tags: []
  },
  {
    id: '7',
    client: { 
      name: 'Adidas', 
      logo: 'https://images.unsplash.com/photo-1555274175-75f4056dfd05?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxBZGlkYXMlMjBsb2dvfGVufDF8fHx8MTc2NjQ4NTgzNXww&ixlib=rb-4.1.0&q=80&w=1080&utm_source=figma&utm_medium=referral'
    },
    incidentNumber: '11857',
    status: 'Closed',
    autoClosed: true,
    type: 'New access credential added to Application or Service Principal',
    created: '2026-11-17T08:50:00',
    entities: [
      { name: '172.16.0.99', type: 'IP' },
      { name: 'WEB-SERVER-03', type: 'Host' }
    ],
    logs: 15,
    sentinelSeverity: 'Medium',
    attention: 'No Attention',
    owner: null,
    tags: ['False Positive']
  },
  {
    id: '8',
    client: { 
      name: 'Apple', 
      logo: 'https://images.unsplash.com/photo-1609538106201-e0dc68873410?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxBcHBsZSUyMGxvZ298ZW58MXx8fHwxNzY2NDQwNzI2fDA&ixlib=rb-4.1.0&q=80&w=1080&utm_source=figma&utm_medium=referral'
    },
    incidentNumber: '11858',
    status: 'New',
    type: 'New access credential added to Application or Service Principal',
    created: '2026-11-17T08:50:00',
    entities: [{ name: 'hash_f8a92bc', type: 'FileHash' }],
    logs: 15,
    sentinelSeverity: 'Medium',
    attention: 'No Attention',
    owner: { name: 'Robert Williams', role: 'SOC Manager' },
    tags: ['Monitoring']
  },
  {
    id: '9',
    client: { 
      name: 'Microsoft', 
      logo: 'https://images.unsplash.com/photo-1662947036644-ecfde1221ac7?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxNaWNyb3NvZnQlMjBsb2dvfGVufDF8fHx8MTc2NjQyOTcwNHww&ixlib=rb-4.1.0&q=80&w=1080&utm_source=figma&utm_medium=referral'
    },
    incidentNumber: '9234',
    status: 'Active',
    type: 'Suspicious Resource deployment',
    created: '2026-11-17T07:42:00',
    entities: [
      { name: 'svc_deployment@microsoft.com', type: 'Account' },
      { name: 'az-server-prod-01', type: 'Host' }
    ],
    logs: 22,
    sentinelSeverity: 'High',
    attention: 'True Positive Detected',
    owner: { name: 'Jessica Park', role: 'L3 Specialist' },
    tags: ['Cloud', 'Investigation']
  },
  {
    id: '10',
    client: { 
      name: 'Google', 
      logo: 'https://images.unsplash.com/photo-1662947190722-5d272f82a526?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxHb29nbGUlMjBsb2dvfGVufDF8fHx8MTc2NjQ4NTgzNXww&ixlib=rb-4.1.0&q=80&w=1080&utm_source=figma&utm_medium=referral'
    },
    incidentNumber: '7821',
    status: 'New',
    type: 'Multiple failed login attempts',
    created: '2026-11-17T06:42:00',
    entities: [
      { name: 'admin@google.com', type: 'Account' },
      { name: '203.45.67.89', type: 'IP' }
    ],
    logs: 45,
    sentinelSeverity: 'Medium',
    attention: 'Tuning: False Positive',
    also: ['Threat Intel: Low Risk'],
    owner: { name: 'Sarah Chen', role: 'L1 Analyst' },
    tags: ['False Positive', 'Closed']
  },
  {
    id: '11',
    client: { 
      name: 'Nike', 
      logo: 'https://images.unsplash.com/photo-1706879349357-f17b91de99a5?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxOaWtlJTIwbG9nb3xlbnwxfHx8fDE3NjY0ODU4MzV8MA&ixlib=rb-4.1.0&q=80&w=1080&utm_source=figma&utm_medium=referral'
    },
    incidentNumber: '5512',
    status: 'Closed',
    type: 'Unusual volume of file deletion',
    created: '2026-11-17T04:42:00',
    entities: [
      { name: 'fileserver@nike.com', type: 'Account' },
      { name: 'FS-NIKE-02', type: 'Host' },
      { name: 'explorer.exe', type: 'Process' }
    ],
    logs: 120,
    sentinelSeverity: 'Low',
    attention: 'No Attention',
    owner: { name: 'David Martinez', role: 'L2 Analyst' },
    tags: ['Data Loss']
  },
  {
    id: '12',
    client: { 
      name: 'Adidas', 
      logo: 'https://images.unsplash.com/photo-1555274175-75f4056dfd05?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxBZGlkYXMlMjBsb2dvfGVufDF8fHx8MTc2NjQ4NTgzNXww&ixlib=rb-4.1.0&q=80&w=1080&utm_source=figma&utm_medium=referral'
    },
    incidentNumber: '3345',
    status: 'Active',
    type: 'Malware detected on endpoint',
    created: '2026-11-17T09:12:00',
    entities: [
      { name: 'LAPTOP-ADI-42', type: 'Host' },
      { name: 'malware_xyz123', type: 'FileHash' },
      { name: 'trojan.exe', type: 'Process' }
    ],
    logs: 78,
    sentinelSeverity: 'High',
    attention: 'True Positive Detected',
    owner: { name: 'Jessica Park', role: 'L3 Specialist' },
    tags: ['Malware', 'Urgent', 'Escalated'],
    flowId: 'FL-02'
  },
  {
    id: '13',
    client: { 
      name: 'Apple', 
      logo: 'https://images.unsplash.com/photo-1609538106201-e0dc68873410?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxBcHBsZSUyMGxvZ298ZW58MXx8fHwxNzY2NDQwNzI2fDA&ixlib=rb-4.1.0&q=80&w=1080&utm_source=figma&utm_medium=referral'
    },
    incidentNumber: '8823',
    status: 'New',
    type: 'Privilege escalation attempt',
    created: '2026-11-17T08:12:00',
    entities: [
      { name: 'developer@apple.com', type: 'Account' },
      { name: 'sudo', type: 'Process' }
    ],
    logs: 34,
    sentinelSeverity: 'High',
    attention: 'Threat Intel: High Risk',
    owner: null,
    tags: ['Privilege Escalation', 'Critical'],
    flowId: 'FL-02'
  },
  {
    id: '14',
    client: { 
      name: 'Microsoft', 
      logo: 'https://images.unsplash.com/photo-1662947036644-ecfde1221ac7?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxNaWNyb3NvZnQlMjBsb2dvfGVufDF8fHx8MTc2NjQyOTcwNHww&ixlib=rb-4.1.0&q=80&w=1080&utm_source=figma&utm_medium=referral'
    },
    incidentNumber: '6677',
    status: 'New',
    type: 'Unusual network traffic pattern',
    created: '2026-11-17T05:42:00',
    entities: [
      { name: '10.20.30.40', type: 'IP' },
      { name: 'WEB-MS-PROD', type: 'Host' }
    ],
    logs: 156,
    sentinelSeverity: 'Medium',
    attention: 'Threat Intel: Low Risk',
    owner: { name: 'Mike Johnson', role: 'L1 Analyst' },
    tags: ['Network', 'Monitoring']
  },
  {
    id: '15',
    client: { 
      name: 'Google', 
      logo: 'https://images.unsplash.com/photo-1662947190722-5d272f82a526?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxHb29nbGUlMjBsb2dvfGVufDF8fHx8MTc2NjQ4NTgzNXww&ixlib=rb-4.1.0&q=80&w=1080&utm_source=figma&utm_medium=referral'
    },
    incidentNumber: '4456',
    status: 'Closed',
    type: 'Suspicious email attachment opened',
    created: '2026-11-16T06:24:00',
    entities: [
      { name: 'finance@google.com', type: 'Mailbox' },
      { name: 'invoice.pdf.exe', type: 'FileHash' }
    ],
    logs: 12,
    sentinelSeverity: 'Low',
    attention: 'No Attention',
    owner: { name: 'Emily Rodriguez', role: 'L1 Analyst' }
  },
  {
    id: '16',
    client: { 
      name: 'Nike', 
      logo: 'https://images.unsplash.com/photo-1706879349357-f17b91de99a5?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxOaWtlJTIwbG9nb3xlbnwxfHx8fDE3NjY0ODU4MzV8MA&ixlib=rb-4.1.0&q=80&w=1080&utm_source=figma&utm_medium=referral'
    },
    incidentNumber: '9988',
    status: 'Active',
    type: 'Data exfiltration attempt',
    created: '2026-11-17T07:27:00',
    entities: [
      { name: 'contractor@nike.com', type: 'Account' },
      { name: '192.168.50.22', type: 'IP' },
      { name: 'ftp.exe', type: 'Process' }
    ],
    logs: 89,
    sentinelSeverity: 'High',
    attention: 'True Positive Detected',
    owner: { name: 'David Martinez', role: 'L2 Analyst' },
    flowId: 'FL-01'
  },
  {
    id: '17',
    client: { 
      name: 'Adidas', 
      logo: 'https://images.unsplash.com/photo-1555274175-75f4056dfd05?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxBZGlkYXMlMjBsb2dvfGVufDF8fHx8MTc2NjQ4NTgzNXww&ixlib=rb-4.1.0&q=80&w=1080&utm_source=figma&utm_medium=referral'
    },
    incidentNumber: '2211',
    status: 'New',
    type: 'Brute force attack detected',
    created: '2026-11-17T03:42:00',
    entities: [
      { name: 'vpn@adidas.com', type: 'Account' },
      { name: '45.67.89.10', type: 'IP' }
    ],
    logs: 234,
    sentinelSeverity: 'Medium',
    attention: 'Tuning: False Positive',
    owner: null
  },
  {
    id: '18',
    client: { 
      name: 'Apple', 
      logo: 'https://images.unsplash.com/photo-1609538106201-e0dc68873410?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxBcHBsZSUyMGxvZ298ZW58MXx8fHwxNzY2NDQwNzI2fDA&ixlib=rb-4.1.0&q=80&w=1080&utm_source=figma&utm_medium=referral'
    },
    incidentNumber: '5543',
    status: 'Active',
    type: 'Unauthorized API access',
    created: '2026-11-17T08:57:00',
    entities: [
      { name: 'api-service@apple.com', type: 'Account' },
      { name: 'API-GATEWAY-01', type: 'Host' }
    ],
    logs: 67,
    sentinelSeverity: 'High',
    attention: 'True Positive Detected',
    owner: { name: 'Jessica Park', role: 'L3 Specialist' }
  },
  {
    id: '19',
    client: { 
      name: 'Microsoft', 
      logo: 'https://images.unsplash.com/photo-1662947036644-ecfde1221ac7?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxNaWNyb3NvZnQlMjBsb2dvfGVufDF8fHx8MTc2NjQyOTcwNHww&ixlib=rb-4.1.0&q=80&w=1080&utm_source=figma&utm_medium=referral'
    },
    incidentNumber: '7734',
    status: 'Closed',
    type: 'Phishing campaign identified',
    created: '2026-11-15T02:51:00',
    entities: [
      { name: 'security@microsoft.com', type: 'Mailbox' },
      { name: 'phishing_link_hash', type: 'FileHash' }
    ],
    logs: 45,
    sentinelSeverity: 'Low',
    attention: 'No Attention',
    owner: { name: 'Sarah Chen', role: 'L1 Analyst' }
  },
  {
    id: '20',
    client: { 
      name: 'Google', 
      logo: 'https://images.unsplash.com/photo-1662947190722-5d272f82a526?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxHb29nbGUlMjBsb2dvfGVufDF8fHx8MTc2NjQ4NTgzNXww&ixlib=rb-4.1.0&q=80&w=1080&utm_source=figma&utm_medium=referral'
    },
    incidentNumber: '1123',
    status: 'New',
    type: 'Ransomware indicators found',
    created: '2026-11-17T09:22:00',
    entities: [
      { name: 'FILE-SERVER-03', type: 'Host' },
      { name: 'encrypt.exe', type: 'Process' },
      { name: 'ransom_note.txt', type: 'FileHash' }
    ],
    logs: 312,
    sentinelSeverity: 'High',
    attention: 'True Positive Detected',
    owner: { name: 'Robert Williams', role: 'SOC Manager' },
    flowId: 'FL-02'
  },
  {
    id: '21',
    client: { 
      name: 'Nike', 
      logo: 'https://images.unsplash.com/photo-1706879349357-f17b91de99a5?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxOaWtlJTIwbG9nb3xlbnwxfHx8fDE3NjY0ODU4MzV8MA&ixlib=rb-4.1.0&q=80&w=1080&utm_source=figma&utm_medium=referral'
    },
    incidentNumber: '6654',
    status: 'New',
    type: 'Lateral movement detected',
    created: '2026-11-17T07:57:00',
    entities: [
      { name: 'admin@nike.com', type: 'Account' },
      { name: 'DC-NIKE-01', type: 'Host' },
      { name: 'psexec.exe', type: 'Process' }
    ],
    logs: 98,
    sentinelSeverity: 'Medium',
    attention: 'Threat Intel: Medium Risk',
    owner: { name: 'Mike Johnson', role: 'L1 Analyst' },
    flowId: 'FL-01'
  },
  {
    id: '22',
    client: { 
      name: 'Adidas', 
      logo: 'https://images.unsplash.com/photo-1555274175-75f4056dfd05?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxBZGlkYXMlMjBsb2dvfGVufDF8fHx8MTc2NjQ4NTgzNXww&ixlib=rb-4.1.0&q=80&w=1080&utm_source=figma&utm_medium=referral'
    },
    incidentNumber: '3398',
    status: 'Active',
    type: 'SQL injection attempt',
    created: '2026-11-17T06:22:00',
    entities: [
      { name: 'WEB-APP-DB', type: 'Host' },
      { name: '88.99.11.22', type: 'IP' }
    ],
    logs: 145,
    sentinelSeverity: 'High',
    attention: 'True Positive Detected',
    owner: { name: 'David Martinez', role: 'L2 Analyst' }
  },
  {
    id: '23',
    client: { 
      name: 'Apple', 
      logo: 'https://images.unsplash.com/photo-1609538106201-e0dc68873410?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxBcHBsZSUyMGxvZ298ZW58MXx8fHwxNzY2NDQwNzI2fDA&ixlib=rb-4.1.0&q=80&w=1080&utm_source=figma&utm_medium=referral'
    },
    incidentNumber: '8876',
    status: 'Closed',
    autoClosed: true,
    type: 'Insider threat alert',
    created: '2026-11-10T07:35:00',
    entities: [
      { name: 'former_employee@apple.com', type: 'Account' }
    ],
    logs: 23,
    sentinelSeverity: 'Low',
    attention: 'No Attention',
    owner: null
  },
  {
    id: '24',
    client: { 
      name: 'Microsoft', 
      logo: 'https://images.unsplash.com/photo-1662947036644-ecfde1221ac7?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxNaWNyb3NvZnQlMjBsb2dvfGVufDF8fHx8MTc2NjQyOTcwNHww&ixlib=rb-4.1.0&q=80&w=1080&utm_source=figma&utm_medium=referral'
    },
    incidentNumber: '4421',
    status: 'New',
    type: 'Cryptomining activity detected',
    created: '2026-11-17T04:32:00',
    entities: [
      { name: 'COMPUTE-NODE-12', type: 'Host' },
      { name: 'miner.exe', type: 'Process' }
    ],
    logs: 267,
    sentinelSeverity: 'Medium',
    attention: 'Tuning: False Positive',
    owner: { name: 'Emily Rodriguez', role: 'L1 Analyst' }
  },
  {
    id: '25',
    client: { 
      name: 'Google', 
      logo: 'https://images.unsplash.com/photo-1662947190722-5d272f82a526?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxHb29nbGUlMjBsb2dvfGVufDF8fHx8MTc2NjQ4NTgzNXww&ixlib=rb-4.1.0&q=80&w=1080&utm_source=figma&utm_medium=referral'
    },
    incidentNumber: '9921',
    status: 'Active',
    type: 'Zero-day exploit attempt',
    created: '2026-11-17T09:27:00',
    entities: [
      { name: 'EDGE-ROUTER-01', type: 'Host' },
      { name: '123.45.67.89', type: 'IP' },
      { name: 'exploit_payload', type: 'FileHash' }
    ],
    logs: 421,
    sentinelSeverity: 'High',
    attention: 'True Positive Detected',
    owner: { name: 'Robert Williams', role: 'SOC Manager' }
  },
];

// Every client in the book. The client filter holds exactly the clients that
// are ticked, so "all" is this whole list and "none" is an empty one — the
// usual select-all behaviour, where you can tick all and then untick one.
const ALL_CLIENTS = Array.from(new Set(mockIncidents.map(i => i.client.name))).sort();

// The incident panel's status (AI Triage B): a dot and the word, no filled
// pill — and, in the table, no faded ring round the dot either. Colours come
// from status.ts, shared with that panel.
function StatusBadge({ status, autoClosed }: { status: IncidentStatus; autoClosed?: boolean }) {
  return (
    <span
      className="inline-flex items-center gap-2 text-xs text-[#092E3F] whitespace-nowrap"
      title={autoClosed ? 'Closed automatically by Noise Reduction' : undefined}
    >
      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${STATUS_DOT[status]}`} aria-hidden="true" />
      {autoClosed && status === 'Closed' ? 'Auto-closed' : status}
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

function AttentionBadge({ attention }: { attention: AttentionType }) {
  // The approved colours live in attention.ts, shared with the panel header
  // and the Threat Analysis chart, so the three can't drift apart.
  return (
    <span className={`px-3 py-1.5 rounded-[8px] text-xs whitespace-nowrap truncate block max-w-full ${ATTENTION_BADGE[attention]}`}>
      {attention}
    </span>
  );
}

// One "+N more" chip for the whole table — Entities, Attention and Action all
// use it, so the same idea always looks the same size. Interactive ones add
// MORE_CHIP_HOVER.
// The Entities style: grey, 14px.
const MORE_CHIP = 'inline-flex items-center shrink-0 px-2 py-1 rounded-[8px] text-sm bg-[#eef1f3] text-[#495565]';
const MORE_CHIP_HOVER = 'cursor-pointer hover:bg-[#e2e7e9] transition-colors';

// An incident carrying more than one classification shows the highest-priority
// badge plus a count, because hiding the rest entirely is what made analysts
// think the others were not there at all.
function AttentionCell({ incident }: { incident: Incident }) {
  const list = allAttentions(incident);
  const [primary, ...rest] = list;

  // Every row reserves the same slot for the +N, filled or not, so the badges
  // end on one edge down the column and the counts line up beside them.
  const slot = 'shrink-0 w-9 flex justify-end';

  if (rest.length === 0) {
    return (
      <span className="inline-flex items-center gap-1 min-w-0 max-w-full">
        <AttentionBadge attention={primary} />
        <span className={slot} aria-hidden="true" />
      </span>
    );
  }

  return (
    <span className="group/att relative inline-flex items-center gap-1 min-w-0 max-w-full">
      <AttentionBadge attention={primary} />
      <span className={slot}>
        <span className={`${MORE_CHIP} cursor-help`}>
          +{rest.length}
        </span>
      </span>
      <span className="absolute right-0 top-full mt-1.5 w-64 p-3 bg-[#092E3F] text-white text-[11px] leading-relaxed text-left normal-case rounded-[8px] shadow-lg opacity-0 invisible group-hover/att:opacity-100 group-hover/att:visible transition-all z-30 pointer-events-none">
        <span className="block font-medium mb-1.5">This incident is {list.length} things at once</span>
        {list.map((a, i) => (
          <span key={a} className="flex items-baseline gap-1.5">
            <span className={i === 0 ? 'text-white' : 'text-white/70'}>{a}</span>
            {i === 0 && <span className="text-white/45">shown</span>}
          </span>
        ))}
        <span className="block mt-1.5 text-white/60">
          A verdict and a threat-intel level are not mutually exclusive. The table shows the highest-priority one.
        </span>
      </span>
    </span>
  );
}

// ─── Resolve — the AI analysis and recommendation engine ─────────────────────
// Named in one place so it is one string to change. It analyses an incident,
// says what it is, and proposes the actions that follow. Response Flows (SOAR)
// are deliberately out of scope here and will come back later.

const FEATURE = 'Resolve';

// Real analysis takes 4–10 minutes, which is what the copy promises. The demo
// run is compressed so the prototype is usable in a session.
const ANALYSIS_ETA = '4–10 min';
const DEMO_ANALYSIS_MS = 18000;
const DEMO_ACTION_MS = 3200;

type ImpactTier = 'high' | 'medium' | 'low';

interface ResolveAction {
  id: string;
  label: string;
  target?: string;
  tier: ImpactTier;
  // Whether running this action is enough to close the incident on its own.
  // Containing an identity is self-contained and reversible. Isolating a device
  // is not — an analyst still has to confirm the attack is actually over, so
  // those incidents stay open with a follow-up.
  closes: boolean;
  // A reclassification is never taken automatically; the analyst decides.
  manualOnly?: boolean;
}

// What Resolve concluded. Triage's label is a starting point — the deeper
// analysis can confirm it, downgrade it, or come back undecided.
type AnalysisOutcome = 'TruePositive' | 'FalsePositive' | 'Undetermined';

function getAnalysisOutcome(incident: Incident): AnalysisOutcome {
  const seed = incident.id.split('').reduce((s, c) => s + c.charCodeAt(0), 0);
  const bucket = seed % 10;
  const type = incident.type.toLowerCase();
  if (/(malware|ransom|exfil|lateral|zero-?day|sql injection|exploit)/.test(type)) {
    return bucket < 8 ? 'TruePositive' : bucket < 9 ? 'Undetermined' : 'FalsePositive';
  }
  if (/(brute|password|spray|cracking|failed login)/.test(type)) {
    return bucket < 4 ? 'TruePositive' : bucket < 7 ? 'FalsePositive' : 'Undetermined';
  }
  return bucket < 6 ? 'TruePositive' : bucket < 8 ? 'Undetermined' : 'FalsePositive';
}

// The verb on an action's button. "Run" named the mechanism, not the act — the
// button now says what is about to happen, and the row beside it carries the
// object ("Investigate in Sentinel" → Investigate).
const ACTION_CTA: Record<string, string> = {
  isolate: 'Isolate',
  'block-user': 'Block',
  'block-ip': 'Block',
  disable: 'Disable',
  revoke: 'Revoke',
  investigate: 'Investigate',
  ticket: 'Create',
  tune: 'Tune',
  'close-fp': 'Confirm',
  reclassify: 'Reclassify',
};
const actionCta = (a: ResolveAction) => ACTION_CTA[a.id] ?? a.label.split(' ')[0];

// The actions Resolve proposes once it has run. Ordered so index 0 is the one
// the table surfaces.
function getResolveActions(incident: Incident): ResolveAction[] {
  const has = (t: EntityType) => incident.entities.some(e => e.type === t);
  const type = incident.type.toLowerCase();
  // `name` — these read `.value`, which entities don't have, so every action's
  // target was empty and the expanded list never said what it would act on.
  const user = incident.entities.find(e => e.type === 'Account' || e.type === 'Mailbox')?.name;
  const host = incident.entities.find(e => e.type === 'Host')?.name;
  // Never a private address: blocking 192.168.x.x cuts off a machine inside the
  // customer's own network, not an attacker.
  const ip = incident.entities.find(e => e.type === 'IP' && !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.)/.test(e.name))?.name;
  const acts: ResolveAction[] = [];
  const list = allAttentions(incident);

  // A false positive that the analysis disagrees with: the only thing on offer
  // is the reclassification, and a human has to take it.
  if (list.includes('Tuning: False Positive') || list[0] === 'No Attention') {
    if (getAnalysisOutcome(incident) === 'TruePositive') {
      acts.push({ id: 'reclassify', label: 'Reclassify as true positive', tier: 'high', closes: false, manualOnly: true });
      acts.push({ id: 'investigate', label: 'Investigate in Sentinel', tier: 'medium', closes: false });
      return acts;
    }
    acts.push({ id: 'close-fp', label: 'Confirm false positive', tier: 'low', closes: true });
    acts.push({ id: 'tune', label: 'Tune the rule', tier: 'low', closes: false });
    return acts;
  }

  if (/(password|cracking|brute|spray|sign-?in)/.test(type)) {
    acts.push({ id: 'block-user', label: 'Block user', target: user, tier: 'high', closes: true });
    acts.push({ id: 'revoke', label: 'Revoke sessions', target: user, tier: 'medium', closes: true });
  } else if (/(malware|ransom|powershell|endpoint|execution|lateral|exfil)/.test(type) || has('FileHash') || has('Process')) {
    // Isolation does not close anything — somebody has to confirm the box is clean.
    acts.push({ id: 'isolate', label: 'Isolate device', target: host, tier: 'high', closes: false });
    acts.push({ id: 'investigate', label: 'Investigate in Sentinel', target: host, tier: 'medium', closes: false });
  } else if (/(credential|guest|user|principal|token|oauth|consent|identity|role|permission)/.test(type) || has('Account') || has('Mailbox')) {
    acts.push({ id: 'disable', label: 'Disable account', target: user, tier: 'high', closes: true });
    acts.push({ id: 'revoke', label: 'Revoke sessions', target: user, tier: 'medium', closes: true });
  } else if (has('Host')) {
    acts.push({ id: 'isolate', label: 'Isolate device', target: host, tier: 'high', closes: false });
    acts.push({ id: 'investigate', label: 'Investigate in Sentinel', target: host, tier: 'medium', closes: false });
  } else {
    acts.push({ id: 'investigate', label: 'Investigate in Sentinel', tier: 'medium', closes: false });
  }

  if (ip && list.some(a => a.startsWith('Threat Intel'))) {
    acts.push({ id: 'block-ip', label: 'Block IP', target: ip, tier: 'medium', closes: false });
  }
  acts.push({ id: 'ticket', label: 'Create ticket', tier: 'low', closes: false });
  return acts;
}

// ─── The same actions in the incident panel ──────────────────────────────────
// The panel used to write its own recommendations, so a row could isolate a
// device while the panel it opened recommended revoking a session and knew
// nothing of the isolation. For a true positive the panel now shows exactly
// the table's list, under the same ids, so what ran in one is done in the
// other. Returns null when an action has no panel form (tune, reclassify) —
// those incidents keep the panel's own list.
const TARGET_LABEL: Record<string, string> = { isolate: 'Device', 'block-ip': 'Address' };
const WHY: Record<string, string> = {
  isolate: 'Cuts the device off the network while responders look, so the activity can’t spread from it. It doesn’t close the incident — someone has to confirm the device is clean.',
  'block-user': 'Stops the account signing in anywhere while the attempts continue.',
  disable: 'Takes the account out of use until someone has checked what it did.',
  revoke: 'Signs the account out everywhere, so a stolen session stops working now rather than when it expires.',
  'block-ip': 'The address is tied to this activity. Blocking it stops the next attempt from the same place.',
};
function panelActions(incident: Incident, acts: ResolveAction[]): DecisionAction[] | null {
  const out: DecisionAction[] = [];
  for (const a of acts) {
    if (TABLE_ACTION[a.id]) {
      const c = contain(TABLE_ACTION[a.id], a.label, { label: TARGET_LABEL[a.id] ?? 'User', value: a.target ?? '' }, WHY[a.id] ?? '');
      out.push({ ...c, id: a.id, target: a.target ? c.target : undefined });
    } else if (a.id === 'ticket') {
      const who = incident.entities.find(e => e.type === 'Account' || e.type === 'Mailbox')?.name ?? incident.type;
      out.push(ticket(who, 'The activity is malicious and needs an owner. A ticket gets responders to confirm the scope.'));
    } else if (a.id === 'investigate') {
      out.push({
        id: 'investigate', kind: 'investigate', title: 'Investigate in Sentinel', channel: 'Sentinel',
        target: a.target ? { label: 'Start with', value: a.target } : undefined,
        why: 'Some of what happened is still unknown. The raw events in Sentinel are where to look.',
      });
    } else return null;
  }
  return out;
}

// ─── Per-incident Resolve lifecycle ──────────────────────────────────────────
//  idle       → never analysed
//  analyzing  → Resolve is working (4–10 min in production)
//  ready      → analysis finished, actions proposed, none run yet
//  executing  → an action is running
//  partial    → some actions run, incident still open
//  closed     → actions run and the incident was closed
//  open       → actions run but the incident stays open for verification
type RunPhase = 'idle' | 'analyzing' | 'ready' | 'executing' | 'partial' | 'closed' | 'open';

interface RunState {
  phase: RunPhase;
  done: string[];        // ids of actions already run
  startedAt?: number;    // for the elapsed timer
  log: string[];         // changelog lines, newest last
  closedBy?: 'resolve' | 'analyst';  // who closed it, so the table can say so
  progress?: { current: number; total: number };  // bulk runs report n of m
}

const EMPTY_RUN: RunState = { phase: 'idle', done: [], log: [] };

// True positives are analysed on arrival, so they land already holding a plan.
function seedRunState(incidents: Incident[]): Record<string, RunState> {
  const out: Record<string, RunState> = {};
  for (const i of incidents) {
    if (allAttentions(i).includes('True Positive Detected')) {
      out[i.id] = { phase: 'ready', done: [], log: [`${FEATURE} analysed this incident on arrival`] };
    }
  }
  return out;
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

function OwnerBadge({ owner }: { owner: { name: string; role: string } | null }) {
  if (!owner) {
    return (
      <div className="flex items-center gap-2">
        <div className="w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center">
          <User className="w-3.5 h-3.5 text-gray-400" />
        </div>
        <div>
          <p className="text-sm text-gray-400 italic">Unassigned</p>
          <p className="text-xs text-red-500">No owner</p>
        </div>
      </div>
    );
  }

  // Get initials from name
  const initials = owner.name
    .split(' ')
    .map(n => n[0])
    .join('')
    .toUpperCase();

  // Color based on role
  const roleColors = {
    'L1 Analyst': 'bg-blue-100 text-blue-600',
    'L2 Analyst': 'bg-purple-100 text-purple-600',
    'L3 Specialist': 'bg-orange-100 text-orange-600',
    'SOC Manager': 'bg-emerald-100 text-emerald-600'
  };

  const colorClass = roleColors[owner.role as keyof typeof roleColors] || 'bg-gray-100 text-gray-600';

  return (
    <div className="flex items-center gap-2">
      <div className={`w-7 h-7 rounded-full ${colorClass} flex items-center justify-center text-xs shrink-0`}>
        {initials}
      </div>
      <div className="min-w-0">
        <p className="text-sm text-[#092E3F] truncate">{owner.name}</p>
        <p className="text-xs text-[#092E3F]/50 truncate">{owner.role}</p>
      </div>
    </div>
  );
}

const ITEMS_PER_PAGE = 10;

// The two action-column designs under test.
//   'stacked'  — the top action plus a +N chip that expands the row (A)
//   'run-all'  — one button that runs every automatic action (B)
// Reclassification never joins a bulk run: it stays the analyst's call in both.
export type ActionVariant = 'stacked' | 'run-all';

export default function Incidents({ variant = 'stacked', onNavigate }: {
  variant?: ActionVariant;
  /** Takes a page key, optionally with a deep-link argument after '?'. */
  onNavigate?: (page: string) => void;
} = {}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDate, setSelectedDate] = useState('Last 7 days');
  const [isDateDropdownOpen, setIsDateDropdownOpen] = useState(false);
  // The client picker in the Overview header. Multi-tenant view only.
  const [isClientPickerOpen, setIsClientPickerOpen] = useState(false);
  // Auto-closed incidents never needed a human, so the table leaves them out
  // unless asked.
  const [showAutoClosed, setShowAutoClosed] = useState(false);
  const workspace = useWorkspace();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [hoveredEntityId, setHoveredEntityId] = useState<string | null>(null);
  const [openDropdownId, setOpenDropdownId] = useState<string | null>(null);
  const [dropdownPosition, setDropdownPosition] = useState<'bottom' | 'top'>('bottom');
  const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 });
  const [columnWidths, setColumnWidths] = useState({
    client: 120,
    incident: 90,
    status: 90,
    type: 250,
    created: 150,
    entities: 130,
    logs: 70,
    severity: 90,
    owner: 140,
    tags: 150,
    attention: 200,
    action: 290
  });
  const [resizing, setResizing] = useState<string | null>(null);
  const [sortColumn, setSortColumn] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [allIncidents, setIncidents] = useState<Incident[]>(mockIncidents);
  // In one tenant's workspace the table is that tenant's incidents only. The
  // Client column already hides there, so without this the rows would be
  // every customer's with nothing saying whose.
  const incidents = useScoped(allIncidents, i => i.client.name);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(ITEMS_PER_PAGE);
  const [isColumnsDropdownOpen, setIsColumnsDropdownOpen] = useState(false);
  const [visibleColumns, setVisibleColumns] = useState({
    client: true,
    incident: true,
    status: true,
    type: true,
    created: true,
    entities: true,
    logs: true,
    severity: true,
    owner: false,
    tags: false,
    attention: true,
    action: true
  });
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState<Date>(new Date());
  const [isFiltersDropdownOpen, setIsFiltersDropdownOpen] = useState(false);
  const [expandedFilterSection, setExpandedFilterSection] = useState<string | null>(null);
  const [selectedFilters, setSelectedFilters] = useState({
    clients: [...ALL_CLIENTS] as string[],
    status: [] as IncidentStatus[],
    severity: [] as SeverityLevel[],
    owner: [] as string[],
    attention: [] as AttentionType[],
    handling: [] as ('Automated' | 'Manual')[]
  });
  // Clients filter narrows anything only when at least one client is unticked.
  // The Clients filter is an all-clients tool; in one tenant's workspace a
  // choice left over from the all-clients view must not narrow anything.
  const clientFilterActive = !workspace.single && selectedFilters.clients.length !== ALL_CLIENTS.length;
  const [selectedIncidents, setSelectedIncidents] = useState<string[]>([]);
  const [selectedIncidentDetail, setSelectedIncidentDetail] = useState<Incident | null>(null);
  // Per-incident Resolve lifecycle (see RunPhase). True positives arrive
  // already analysed; everything else starts idle.
  const [runState, setRunState] = useState<Record<string, RunState>>(() => seedRunState(mockIncidents));
  const getRun = (id: string): RunState => runState[id] ?? EMPTY_RUN;
  const setRun = (id: string, next: Partial<RunState>) =>
    setRunState(prev => ({ ...prev, [id]: { ...(prev[id] ?? EMPTY_RUN), ...next } }));
  // Rows whose stacked action list is open (the +N chip in the Action column).
  const [openActionRows, setOpenActionRows] = useState<string[]>([]);
  const toggleActionRow = (id: string) =>
    setOpenActionRows(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);

  const openIncident = (incident: Incident) => {
    setSelectedIncidentDetail(incident);
  };

  // AI Analysis button — opens the detail sidebar and scrolls straight to the
  // AI Analysis section. Analysis kicks off on first open only; re-analysis
  // lives in the sidebar (false positives only), never from the table.
  const startAnalysis = (incident: Incident) => {
    const cur = getRun(incident.id);
    if (cur.phase !== 'idle') return;
    setRun(incident.id, {
      phase: 'analyzing',
      startedAt: Date.now(),
      log: [...cur.log, `${FEATURE} analysis started`],
    });
    setTimeout(() => {
      setRun(incident.id, { phase: 'ready', log: [...cur.log, `${FEATURE} analysis started`, `${FEATURE} proposed a response plan`] });
    }, DEMO_ANALYSIS_MS);
  };

  const openIncidentForAnalysis = (incident: Incident) => {
    setSelectedIncidentDetail(incident);
    startAnalysis(incident);
    setTimeout(() => {
      document.getElementById('ai-analysis-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  // Run one proposed action. Whether the incident then closes depends on the
  // action: containing an identity finishes the job, isolating a device does not.
  const runActionNow = (incident: Incident, action: ResolveAction) => {
    const cur = getRun(incident.id);
    if (cur.done.includes(action.id)) return;
    setRun(incident.id, { phase: 'executing', log: [...cur.log, `Running ${action.label}…`] });
    setTimeout(() => settle(incident, action, cur, true), DEMO_ACTION_MS);
  };

  // Where an incident stands once an action has run — from the table or from
  // the incident panel, which share one list of actions and one record of
  // what has run, so the two can never disagree about it.
  const settle = (incident: Incident, action: ResolveAction, cur: RunState, announce: boolean) => {
    const done = [...cur.done, action.id];
    const all = getResolveActions(incident);
    const ranAnyOpenEnded = all.filter(a => done.includes(a.id)).some(a => !a.closes);
    const everyActionRun = all.filter(a => !a.manualOnly).every(a => done.includes(a.id));
    const shouldClose = !ranAnyOpenEnded && action.closes;
    const log = [...cur.log, `${action.label}${action.target ? ` — ${action.target}` : ''} completed`];
    if (shouldClose) {
      log.push(`Incident closed automatically after ${action.label.toLowerCase()}`);
      setRun(incident.id, { phase: 'closed', done, log, closedBy: 'resolve' });
      if (announce) toast.success(`${incident.incidentNumber} closed — ${action.label.toLowerCase()} completed`);
    } else {
      log.push(everyActionRun ? 'Incident kept open for analyst verification' : 'Incident kept open — more actions to run');
      setRun(incident.id, { phase: everyActionRun ? 'open' : 'partial', done, log });
      if (announce) toast.success(`${action.label} completed — ${incident.incidentNumber} stays open`);
    }
  };

  /** Ran from the incident panel: record it here without running it again. */
  const markDone = (incident: Incident, id: string) => {
    const cur = getRun(incident.id);
    const action = getResolveActions(incident).find(a => a.id === id);
    if (!action || cur.done.includes(id)) return;
    settle(incident, action, cur, false);
  };
  /** Undone in the panel (a ticket, never a containment). */
  const markUndone = (incident: Incident, id: string) => {
    const cur = getRun(incident.id);
    if (!cur.done.includes(id) || cur.phase === 'closed') return;
    const done = cur.done.filter(x => x !== id);
    setRun(incident.id, { done, phase: done.length ? 'partial' : 'ready' });
  };

  // Variant B. Runs every automatic action back to back, reporting n of m as it
  // goes. manualOnly actions (reclassification) are deliberately excluded — a
  // bulk button must never change a classification on the analyst's behalf.
  const runAllActionsNow = (incident: Incident) => {
    const cur = getRun(incident.id);
    const queue = getResolveActions(incident).filter(a => !a.manualOnly && !cur.done.includes(a.id));
    if (queue.length === 0) return;

    let log = [...cur.log, `Running ${queue.length} action${queue.length !== 1 ? 's' : ''}…`];
    let done = [...cur.done];
    setRun(incident.id, { phase: 'executing', log, progress: { current: 1, total: queue.length } });

    const step = (i: number) => {
      setTimeout(() => {
        const a = queue[i];
        done = [...done, a.id];
        log = [...log, `${a.label}${a.target ? ` — ${a.target}` : ''} completed`];

        if (i + 1 < queue.length) {
          setRun(incident.id, { phase: 'executing', done, log, progress: { current: i + 2, total: queue.length } });
          step(i + 1);
          return;
        }

        // Same rule as a single run: anything that leaves the box unverified
        // keeps the incident open, however many actions succeeded.
        const ranAnyOpenEnded = getResolveActions(incident)
          .filter(x => done.includes(x.id))
          .some(x => !x.closes);
        if (ranAnyOpenEnded) {
          log = [...log, 'Incident kept open for analyst verification'];
          setRun(incident.id, { phase: 'open', done, log, progress: undefined });
          toast.success(`${queue.length} actions completed — ${incident.incidentNumber} stays open for verification`);
        } else {
          log = [...log, `Incident closed automatically after ${queue.length} action${queue.length !== 1 ? 's' : ''}`];
          setRun(incident.id, { phase: 'closed', done, log, closedBy: 'resolve', progress: undefined });
          toast.success(`${incident.incidentNumber} closed — ${queue.length} actions completed`);
        }
      }, DEMO_ACTION_MS);
    };
    step(0);
  };

  // ── First run of a containment action for a customer ──
  // One click on "Isolate device" runs a playbook in the customer's own
  // environment. In v2, until someone has confirmed which playbook that is for
  // this customer, the click stops once at FirstRunPlaybook; after that it runs.
  //
  // v1 has no pop-up: the click runs whatever the customer's mapping says. An
  // action with no playbook set up can't run, so it says so and links to
  // Playbook Mapping instead. The pop-up is v2 (features.ts).
  const { isConfirmed, statusOf, problemFor, markOpened } = usePlaybookInstalls();
  const v2 = useV2();
  const [firstRun, setFirstRun] = useState<{
    client: string; items: FirstRunItem[]; label: string; then: () => void;
  } | null>(null);
  const unconfirmed = (incident: Incident, acts: ResolveAction[]): FirstRunItem[] =>
    acts
      .filter(a => TABLE_ACTION[a.id] && !isConfirmed(incident.client.name, TABLE_ACTION[a.id]))
      .map(a => ({ action: TABLE_ACTION[a.id], label: a.label, target: a.target }));
  const openPlaybooks = onNavigate
    ? (action: ActionId) => { setFirstRun(null); requestPlaybooks(action); onNavigate('playbooks'); }
    : undefined;

  /** v1: the first action in the list with no playbook set up, told about instead of run. */
  const blockedByMapping = (incident: Incident, acts: ResolveAction[]) => {
    const a = acts.find(x => TABLE_ACTION[x.id] && statusOf(incident.client.name, TABLE_ACTION[x.id]).kind === 'none');
    if (!a) return false;
    toast.error(`${a.label} isn’t set up${workspace.single ? '' : ` for ${incident.client.name}`} yet`, {
      description: 'Choose the playbook it should run on Playbook Mapping.',
      ...(openPlaybooks ? { action: { label: 'Set up', onClick: () => openPlaybooks(TABLE_ACTION[a.id]) } } : {}),
    });
    return true;
  };

  /**
   * Both versions: the first action whose playbook is set up but can't run —
   * missing permissions, an invalid connection, turned off. Running it would
   * report success and change nothing, so it says so and links to the
   * playbook in Sentinel, where it has to be fixed.
   */
  const blockedByProblem = (incident: Incident, acts: ResolveAction[]) => {
    const client = incident.client.name;
    const a = acts.find(x => TABLE_ACTION[x.id] && problemFor(client, TABLE_ACTION[x.id]));
    if (!a) return false;
    const action = TABLE_ACTION[a.id];
    const r = statusOf(client, action) as { playbook: string };
    toast.error(`${a.label} can’t run${workspace.single ? '' : ` for ${client}`}`, {
      description: `${PROBLEM_LABEL[problemFor(client, action)!]}: ${r.playbook} does nothing until it’s fixed in ${workspace.single ? 'your' : `${client}’s`} Sentinel.`,
      action: {
        label: 'Open in Sentinel',
        onClick: () => { markOpened(client, r.playbook); window.open(playbookUrl(client, r.playbook), '_blank', 'noreferrer'); },
      },
    });
    return true;
  };

  const runAction = (incident: Incident, action: ResolveAction) => {
    if (blockedByProblem(incident, [action])) return;
    if (!v2.playbookOnIncident) {
      if (!blockedByMapping(incident, [action])) runActionNow(incident, action);
      return;
    }
    const items = unconfirmed(incident, [action]);
    if (!items.length) return runActionNow(incident, action);
    setFirstRun({
      client: incident.client.name, items,
      label: `Confirm and ${actionCta(action).toLowerCase()}`,
      then: () => runActionNow(incident, action),
    });
  };
  const runAllActions = (incident: Incident) => {
    const cur = getRun(incident.id);
    const queue = getResolveActions(incident).filter(a => !a.manualOnly && !cur.done.includes(a.id));
    if (blockedByProblem(incident, queue)) return;
    if (!v2.playbookOnIncident) {
      if (!blockedByMapping(incident, queue)) runAllActionsNow(incident);
      return;
    }
    const items = unconfirmed(incident, queue);
    if (!items.length) return runAllActionsNow(incident);
    setFirstRun({
      client: incident.client.name, items,
      label: `Confirm and run all ${queue.length}`,
      then: () => runAllActionsNow(incident),
    });
  };

  // The analyst's own close. Reached from the sidebar after an action left the
  // incident open — verification is a human judgement, so Resolve never does it.
  const closeIncident = (incident: Incident, announce = true) => {
    const cur = getRun(incident.id);
    if (cur.phase === 'closed') return;
    setRun(incident.id, {
      phase: 'closed',
      closedBy: 'analyst',
      log: [...cur.log, 'Verified by analyst — incident closed'],
    });
    if (announce) toast.success(`${incident.incidentNumber} closed`);
  };

  const [activeQuickAction, setActiveQuickAction] = useState<string | null>(null);
  const [showAnalysisSidebar, setShowAnalysisSidebar] = useState(false);
  const [assignToAnalyst, setAssignToAnalyst] = useState<string>('');
  const [bulkStatus, setBulkStatus] = useState<IncidentStatus>('Active');
  const [bulkSeverity, setBulkSeverity] = useState<SeverityLevel>('Medium');
  const [notificationMessage, setNotificationMessage] = useState('');
  const [notificationMethod, setNotificationMethod] = useState<'email' | 'sms' | 'both'>('email');
  const [selectedPlaybook, setSelectedPlaybook] = useState('');
  const [tagModalOpen, setTagModalOpen] = useState(false);
  const [selectedIncidentForTags, setSelectedIncidentForTags] = useState<string | null>(null);
  const [newTag, setNewTag] = useState('');
  const [isOverviewExpanded, setIsOverviewExpanded] = useState(true);
  // "Close all" on the Threat Analysis card asks first, with the list in front
  // of the analyst — closing in bulk without seeing what goes is how a real
  // incident gets buried.
  const [isCloseFalsePositivesOpen, setIsCloseFalsePositivesOpen] = useState(false);
  const [metricFilters, setMetricFilters] = useState<{
    threatType: string | null;
    threatTenant: string | null;
    attention: AttentionType | null;
  }>({
    threatType: null,
    threatTenant: null,
    attention: null
  });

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

  const availableAnalysts = [
    { id: 'sarah', name: 'Sarah Mitchell', role: 'Senior Analyst' },
    { id: 'james', name: 'James Rodriguez', role: 'SOC Analyst' },
    { id: 'emily', name: 'Emily Chen', role: 'Security Engineer' },
    { id: 'michael', name: 'Michael Brown', role: 'SOC Analyst' },
    { id: 'lisa', name: 'Lisa Anderson', role: 'Threat Hunter' }
  ];

  const availablePlaybooks = [
    { id: 'phishing', name: 'Phishing Investigation', description: 'Automated phishing email analysis and containment' },
    { id: 'malware', name: 'Malware Response', description: 'Isolate endpoint and run forensic analysis' },
    { id: 'bruteforce', name: 'Brute Force Mitigation', description: 'Block IP and reset affected credentials' },
    { id: 'dataleakage', name: 'Data Leakage Response', description: 'Identify scope and notify stakeholders' },
    { id: 'ransomware', name: 'Ransomware Containment', description: 'Emergency isolation and backup verification' }
  ];

  const columnOptions = [
    { key: 'client', label: 'Client' },
    { key: 'incident', label: 'Incident' },
    { key: 'status', label: 'Status' },
    { key: 'type', label: 'Type' },
    { key: 'created', label: 'Created' },
    { key: 'entities', label: 'Entities' },
    { key: 'logs', label: 'Logs' },
    { key: 'severity', label: 'Severity' },
    { key: 'owner', label: 'Owner' },
    { key: 'tags', label: 'Tags' },
    { key: 'attention', label: 'Attention' },
    { key: 'action', label: 'Action' }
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
    setShowAutoClosed(false);
    setMetricFilters({ threatType: null, threatTenant: null, attention: null });
    setSelectedFilters({
      clients: [...ALL_CLIENTS],
      status: [],
      severity: [],
      owner: [],
      attention: [],
      handling: []
    });
  };

  const handleRefreshTable = async () => {
    setIsRefreshing(true);
    // Simulate loading for 1.5 seconds
    await new Promise(resolve => setTimeout(resolve, 1500));
    setLastRefreshed(new Date());
    setIsRefreshing(false);
  };

  // "Updated 4m ago" is worked out at render, so tick now and then to keep it
  // honest while the page sits open.
  const [, setClock] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setClock(n => n + 1), 30000);
    return () => clearInterval(id);
  }, []);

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

  const handleCopyIncident = async (incidentNumber: string, id: string) => {
    try {
      // Try modern clipboard API first
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(incidentNumber);
      } else {
        // Fallback for browsers/contexts where clipboard API is blocked
        const textArea = document.createElement('textarea');
        textArea.value = incidentNumber;
        textArea.style.position = 'fixed';
        textArea.style.left = '-999999px';
        textArea.style.top = '-999999px';
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        document.execCommand('copy');
        textArea.remove();
      }
      setCopiedId(id);
      setTimeout(() => {
        setCopiedId(null);
        setHoveredId(null);
      }, 2000);
    } catch (err) {
      // Final fallback using execCommand
      try {
        const textArea = document.createElement('textarea');
        textArea.value = incidentNumber;
        textArea.style.position = 'fixed';
        textArea.style.left = '-999999px';
        textArea.style.top = '-999999px';
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        document.execCommand('copy');
        textArea.remove();
        setCopiedId(id);
        setTimeout(() => {
          setCopiedId(null);
          setHoveredId(null);
        }, 2000);
      } catch (fallbackErr) {
        console.error('Failed to copy:', fallbackErr);
      }
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    setTooltipPos({ x: e.clientX, y: e.clientY });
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

  // Tag management functions
  const handleAddTag = (incidentId: string, tag: string) => {
    if (!tag.trim()) return;
    
    setIncidents(prev => prev.map(incident => {
      if (incident.id === incidentId) {
        if (!incident.tags.includes(tag.trim())) {
          return { ...incident, tags: [...incident.tags, tag.trim()] };
        }
      }
      return incident;
    }));
    toast.success(`Tag "${tag}" added to incident`);
  };

  const handleRemoveTag = (incidentId: string, tagToRemove: string) => {
    setIncidents(prev => prev.map(incident => {
      if (incident.id === incidentId) {
        return { ...incident, tags: incident.tags.filter(tag => tag !== tagToRemove) };
      }
      return incident;
    }));
    toast.success(`Tag "${tagToRemove}" removed from incident`);
  };

  const handleOpenTagModal = (incidentId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedIncidentForTags(incidentId);
    setTagModalOpen(true);
    setNewTag('');
  };

  const handleAddNewTag = () => {
    if (newTag.trim() && selectedIncidentForTags) {
      handleAddTag(selectedIncidentForTags, newTag);
      setNewTag('');
    }
  };

  const handleSort = (column: string) => {
    if (sortColumn === column) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortColumn(column);
      setSortDirection('asc');
    }

    // The full list, not the tenant's slice — setting the slice back would drop
    // every other tenant's incidents.
    const sortedIncidents = [...allIncidents].sort((a, b) => {
      if (column === 'client') {
        return sortDirection === 'asc'
          ? a.client.name.localeCompare(b.client.name)
          : b.client.name.localeCompare(a.client.name);
      } else if (column === 'incident') {
        return sortDirection === 'asc'
          ? a.incidentNumber.localeCompare(b.incidentNumber)
          : b.incidentNumber.localeCompare(a.incidentNumber);
      } else if (column === 'status') {
        return sortDirection === 'asc'
          ? a.status.localeCompare(b.status)
          : b.status.localeCompare(a.status);
      } else if (column === 'type') {
        return sortDirection === 'asc'
          ? a.type.localeCompare(b.type)
          : b.type.localeCompare(a.type);
      } else if (column === 'created') {
        return sortDirection === 'asc'
          ? a.created.localeCompare(b.created)
          : b.created.localeCompare(a.created);
      } else if (column === 'entities') {
        return sortDirection === 'asc'
          ? a.entities.length - b.entities.length
          : b.entities.length - a.entities.length;
      } else if (column === 'logs') {
        return sortDirection === 'asc'
          ? a.logs - b.logs
          : b.logs - a.logs;
      } else if (column === 'severity') {
        return sortDirection === 'asc'
          ? a.sentinelSeverity.localeCompare(b.sentinelSeverity)
          : b.sentinelSeverity.localeCompare(a.sentinelSeverity);
      } else if (column === 'owner') {
        // Sort with null owners at the end
        if (!a.owner && !b.owner) return 0;
        if (!a.owner) return sortDirection === 'asc' ? 1 : -1;
        if (!b.owner) return sortDirection === 'asc' ? -1 : 1;
        return sortDirection === 'asc'
          ? a.owner.name.localeCompare(b.owner.name)
          : b.owner.name.localeCompare(a.owner.name);
      } else if (column === 'attention') {
        return sortDirection === 'asc'
          ? a.attention.localeCompare(b.attention)
          : b.attention.localeCompare(a.attention);
      }
      return 0;
    });

    setIncidents(sortedIncidents);
  };

  // Get unique filter options from incidents
  const uniqueClients = ALL_CLIENTS;

  const uniqueOwners = useMemo(() => {
    const owners = mockIncidents
      .map(i => i.owner?.name)
      .filter((name): name is string => name !== null && name !== undefined);
    const uniqueOwnerNames = Array.from(new Set(owners)).sort();
    // Add "Unassigned" option if there are any incidents without owners
    const hasUnassigned = mockIncidents.some(i => !i.owner);
    return hasUnassigned ? ['Unassigned', ...uniqueOwnerNames] : uniqueOwnerNames;
  }, []);

  const uniqueStatuses: IncidentStatus[] = ['New', 'Active', 'Closed'];
  const uniqueSeverities: SeverityLevel[] = ['Low', 'Medium', 'High'];
  const uniqueAttention: AttentionType[] = ['True Positive Detected', 'Threat Intel: Medium', 'Threat Intel: Low', 'No Attention'];

  const toggleFilterSection = (section: string) => {
    setExpandedFilterSection(expandedFilterSection === section ? null : section);
  };

  const toggleFilterValue = (category: 'clients' | 'status' | 'severity' | 'owner' | 'attention' | 'handling', value: string) => {
    setSelectedFilters(prev => {
      const currentValues = prev[category] as string[];
      const isSelected = currentValues.includes(value);
      const next = isSelected
        ? currentValues.filter(v => v !== value)
        : [...currentValues, value];

      return {
        ...prev,
        [category]: next
      };
    });
    setCurrentPage(1); // Reset to page 1 when filters change
  };

  // Metric card filter handlers
  const handleThreatTypeClick = (threatType: string, tenant: string | null) => {
    const isSame = metricFilters.threatType === threatType && metricFilters.threatTenant === tenant;
    setMetricFilters(prev => ({
      ...prev,
      threatType: isSame ? null : threatType,
      threatTenant: isSame ? null : tenant
    }));
    setCurrentPage(1);
    toast.success(isSame ? 'Filter cleared' : `Filtering by: ${threatType}${tenant ? ` (${tenant})` : ''}`);
  };

  const handleAttentionClick = (attention: AttentionType) => {
    setMetricFilters(prev => ({
      ...prev,
      attention: prev.attention === attention ? null : attention
    }));
    setCurrentPage(1);
    toast.success(metricFilters.attention === attention ? 'Filter cleared' : `Filtering by: ${attention}`);
  };

  // Filter incidents based on search query and filters
  const filteredIncidents = useMemo(() => {
    let filtered = showAutoClosed ? incidents : incidents.filter(i => !i.autoClosed);

    // Apply search filter
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(incident => {
        // Search in incident number
        if (incident.incidentNumber.toLowerCase().includes(query)) return true;
        
        // Search in client name
        if (incident.client.name.toLowerCase().includes(query)) return true;
        
        // Search in status
        if (incident.status.toLowerCase().includes(query)) return true;
        
        // Search in type
        if (incident.type.toLowerCase().includes(query)) return true;
        
        // Search in attention
        if (allAttentions(incident).some(a => a.toLowerCase().includes(query))) return true;
        
        // Search in severity
        if (incident.sentinelSeverity.toLowerCase().includes(query)) return true;
        
        // Search in entities
        if (incident.entities.some(entity => 
          entity.name.toLowerCase().includes(query) || 
          entity.type.toLowerCase().includes(query)
        )) return true;
        
        return false;
      });
    }

    // Apply advanced filters
    if (clientFilterActive) {
      filtered = filtered.filter(incident => selectedFilters.clients.includes(incident.client.name));
    }

    if (selectedFilters.status.length > 0) {
      filtered = filtered.filter(incident => selectedFilters.status.includes(incident.status));
    }

    if (selectedFilters.severity.length > 0) {
      filtered = filtered.filter(incident => selectedFilters.severity.includes(incident.sentinelSeverity));
    }

    if (selectedFilters.owner.length > 0) {
      filtered = filtered.filter(incident => {
        if (selectedFilters.owner.includes('Unassigned')) {
          return !incident.owner || selectedFilters.owner.includes(incident.owner?.name || '');
        }
        return incident.owner && selectedFilters.owner.includes(incident.owner.name);
      });
    }

    if (selectedFilters.attention.length > 0) {
      // Match any classification the incident carries — filtering by Low Risk
      // must not hide an incident the table has just told you is also Low Risk.
      filtered = filtered.filter(incident =>
        allAttentions(incident).some(a => selectedFilters.attention.includes(a)));
    }

    // Handling: analysed automatically on arrival (true positives) vs started
    // by hand. Response Flows used to own this and will again later.
    if (selectedFilters.handling.length > 0) {
      filtered = filtered.filter(incident => {
        const automatic = allAttentions(incident).includes('True Positive Detected');
        return selectedFilters.handling.includes(automatic ? 'Automated' : 'Manual');
      });
    }

    // Apply metric card filters
    if (metricFilters.threatType) {
      filtered = filtered.filter(incident => incident.type === metricFilters.threatType);
      if (metricFilters.threatTenant) {
        filtered = filtered.filter(incident => incident.client.name === metricFilters.threatTenant);
      }
    }

    if (metricFilters.attention) {
      filtered = filtered.filter(incident => allAttentions(incident).includes(metricFilters.attention!));
    }

    return filtered;
  }, [incidents, searchQuery, selectedFilters, metricFilters, showAutoClosed]);

  // Calculate statistics for metric cards
  // Open incidents the system classified as false positives.
  // The client selection scopes the Overview as well as the table. It is the
  // same state as the Clients section in Filters, so the header picker and
  // that list can never disagree. Empty means every client.
  // ─── Active filters, one chip each ────────────────────────────────────────
  // Every way the table can be narrowed shows up here as a removable chip —
  // toolbar, Filters menu, client picker and Overview cards alike — so there
  // is one place to see what's active and one "Clear all". Grouped per kind,
  // so a Filters section with three values is one chip, not three.
  const listOf = (values: string[], max = 2) =>
    values.length <= max ? values.join(', ') : `${values.slice(0, max).join(', ')} +${values.length - max}`;
  const removeCategory = (category: 'status' | 'severity' | 'owner' | 'attention' | 'handling') => {
    setSelectedFilters(prev => ({ ...prev, [category]: [] }));
    setCurrentPage(1);
  };
  const activeChips: { key: string; label: string; value: string; remove: () => void }[] = [];
  if (searchQuery.trim()) activeChips.push({ key: 'search', label: 'Search', value: `"${searchQuery.trim()}"`, remove: () => { setSearchQuery(''); setCurrentPage(1); } });
  if (selectedDate !== 'Last 7 days') activeChips.push({ key: 'date', label: 'Date', value: selectedDate, remove: () => { setSelectedDate('Last 7 days'); setCurrentPage(1); } });
  if (clientFilterActive) activeChips.push({
    key: 'clients', label: 'Clients',
    value: selectedFilters.clients.length === 0 ? 'none' : listOf([...selectedFilters.clients].sort()),
    remove: () => { setSelectedFilters(prev => ({ ...prev, clients: [...ALL_CLIENTS] })); setCurrentPage(1); },
  });
  ([
    ['status', 'Status'], ['severity', 'Severity'], ['owner', 'Owner'], ['attention', 'Attention'], ['handling', 'Handling'],
  ] as const).forEach(([category, label]) => {
    const values = selectedFilters[category] as string[];
    if (values.length > 0) activeChips.push({ key: category, label, value: listOf(values), remove: () => removeCategory(category) });
  });
  if (metricFilters.threatType) activeChips.push({
    key: 'threat', label: 'Key threat',
    value: metricFilters.threatTenant ? `${metricFilters.threatType} · ${metricFilters.threatTenant}` : metricFilters.threatType,
    remove: () => handleThreatTypeClick(metricFilters.threatType!, metricFilters.threatTenant),
  });
  if (metricFilters.attention) activeChips.push({
    key: 'analysis', label: 'Threat analysis', value: metricFilters.attention,
    remove: () => handleAttentionClick(metricFilters.attention!),
  });
  if (showAutoClosed) activeChips.push({ key: 'autoclosed', label: 'Auto-closed', value: 'shown', remove: () => { setShowAutoClosed(false); setCurrentPage(1); } });

  const clientScopedIncidents = useMemo(
    () => clientFilterActive
      ? incidents.filter(i => selectedFilters.clients.includes(i.client.name))
      : incidents,
    [incidents, selectedFilters.clients, clientFilterActive]
  );

  const openFalsePositives = useMemo(
    () => clientScopedIncidents.filter(i => i.status !== 'Closed' && allAttentions(i).includes('Tuning: False Positive')),
    [clientScopedIncidents]
  );

  const closeFalsePositives = () => {
    const closing = openFalsePositives;
    const previous = new Map(closing.map(i => [i.id, i.status]));
    setIncidents(prev => prev.map(i => previous.has(i.id) ? { ...i, status: 'Closed' as IncidentStatus } : i));
    setIsCloseFalsePositivesOpen(false);
    toast.success(`Closed ${closing.length} false positive${closing.length !== 1 ? 's' : ''}`, {
      description: closing.map(i => `#${i.incidentNumber}`).join(', '),
      // Long enough to notice a bulk close and reach for Undo.
      duration: 10000,
      action: {
        label: 'Undo',
        onClick: () => setIncidents(prev => prev.map(i => previous.has(i.id) ? { ...i, status: previous.get(i.id)! } : i)),
      },
    });
  };

  const statistics = useMemo(() => {
    // Key Threats - top 5 threat types
    // Multi-tenant: grouped per tenant, so the same threat at two tenants is
    // two rows. Single tenant: there is only one tenant, so grouped by threat
    // alone and no tenant is named.
    const threatGroups = new Map<string, Incident[]>();
    clientScopedIncidents.forEach(incident => {
      const key = workspace.single ? incident.type : `${incident.type}\u0000${incident.client.name}`;
      if (!threatGroups.has(key)) threatGroups.set(key, []);
      threatGroups.get(key)!.push(incident);
    });
    const keyThreats = Array.from(threatGroups.values())
      .sort((a, b) => b.length - a.length)
      .slice(0, 5)
      .map(group => ({
        type: group[0].type,
        tenant: workspace.single ? null : group[0].client.name,
        incidentNumbers: group.map(i => i.incidentNumber),
      }));

    // Attention metrics
    const attentionCounts = {
      // Counted across every classification, so an incident that is both a true
      // positive and a low-risk intel match is counted under both. The totals
      // therefore exceed the incident count — that is the point.
      'True Positive Detected': clientScopedIncidents.filter(i => allAttentions(i).includes('True Positive Detected')).length,
      'Threat Intel: High Risk': clientScopedIncidents.filter(i => allAttentions(i).includes('Threat Intel: High Risk')).length,
      'Threat Intel: Medium Risk': clientScopedIncidents.filter(i => allAttentions(i).includes('Threat Intel: Medium Risk')).length,
      'Threat Intel: Low Risk': clientScopedIncidents.filter(i => allAttentions(i).includes('Threat Intel: Low Risk')).length,
      'Tuning: False Positive': clientScopedIncidents.filter(i => allAttentions(i).includes('Tuning: False Positive')).length
    };

    return { keyThreats, attentionCounts };
  }, [clientScopedIncidents, workspace.single]);

  // Apply sorting
  const sortedIncidents = useMemo(() => {
    if (!sortColumn) return filteredIncidents;

    const sorted = [...filteredIncidents].sort((a, b) => {
      let aValue: any;
      let bValue: any;

      switch (sortColumn) {
        case 'client':
          aValue = a.client.name.toLowerCase();
          bValue = b.client.name.toLowerCase();
          break;
        case 'incident':
          aValue = a.incidentNumber;
          bValue = b.incidentNumber;
          break;
        case 'status':
          aValue = a.status;
          bValue = b.status;
          break;
        case 'type':
          aValue = a.type.toLowerCase();
          bValue = b.type.toLowerCase();
          break;
        case 'created':
          aValue = new Date(a.created).getTime();
          bValue = new Date(b.created).getTime();
          break;
        case 'severity':
          const severityOrder = { 'High': 3, 'Medium': 2, 'Low': 1 };
          aValue = severityOrder[a.sentinelSeverity as keyof typeof severityOrder];
          bValue = severityOrder[b.sentinelSeverity as keyof typeof severityOrder];
          break;
        case 'owner':
          aValue = a.owner?.name || '';
          bValue = b.owner?.name || '';
          break;
        case 'attention':
          aValue = a.attention;
          bValue = b.attention;
          break;
        default:
          return 0;
      }

      if (aValue < bValue) return sortDirection === 'asc' ? -1 : 1;
      if (aValue > bValue) return sortDirection === 'asc' ? 1 : -1;
      return 0;
    });

    return sorted;
  }, [filteredIncidents, sortColumn, sortDirection]);

  // Pagination calculations
  const totalPages = Math.ceil(sortedIncidents.length / pageSize);
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = startIndex + pageSize;
  const currentIncidents = sortedIncidents.slice(startIndex, endIndex);

  const handlePreviousPage = () => {
    setCurrentPage(prev => Math.max(1, prev - 1));
  };

  const handleNextPage = () => {
    setCurrentPage(prev => Math.min(totalPages, prev + 1));
  };

  const handlePageClick = (page: number) => {
    setCurrentPage(page);
  };

  // Generate page numbers to display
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
        pages.push(-1); // Ellipsis
        pages.push(totalPages);
      } else if (currentPage >= totalPages - 2) {
        pages.push(1);
        pages.push(-1); // Ellipsis
        for (let i = totalPages - 3; i <= totalPages; i++) {
          pages.push(i);
        }
      } else {
        pages.push(1);
        pages.push(-1); // Ellipsis
        for (let i = currentPage - 1; i <= currentPage + 1; i++) {
          pages.push(i);
        }
        pages.push(-1); // Ellipsis
        pages.push(totalPages);
      }
    }
    
    return pages;
  };

  // Bulk selection handlers
  const handleSelectAll = () => {
    if (selectedIncidents.length === currentIncidents.length) {
      setSelectedIncidents([]);
    } else {
      setSelectedIncidents(currentIncidents.map(incident => incident.id));
    }
  };

  const handleSelectIncident = (incidentId: string) => {
    setSelectedIncidents(prev => {
      if (prev.includes(incidentId)) {
        return prev.filter(id => id !== incidentId);
      } else {
        return [...prev, incidentId];
      }
    });
  };

  const handleClearSelection = () => {
    setSelectedIncidents([]);
  };

  // Quick action handlers
  const handleAssignSubmit = () => {
    if (!assignToAnalyst) return;
    
    const analyst = availableAnalysts.find(a => a.id === assignToAnalyst);
    const count = selectedIncidents.length;
    
    setIncidents(prev => prev.map(incident => {
      if (selectedIncidents.includes(incident.id)) {
        return {
          ...incident,
          owner: analyst ? { name: analyst.name, role: analyst.role } : incident.owner
        };
      }
      return incident;
    }));
    
    toast.success(`Successfully assigned ${count} incident${count !== 1 ? 's' : ''} to ${analyst?.name}`);
    
    setActiveQuickAction(null);
    setAssignToAnalyst('');
    setSelectedIncidents([]);
  };

  const handleChangeStatusSubmit = () => {
    const count = selectedIncidents.length;
    
    setIncidents(prev => prev.map(incident => {
      if (selectedIncidents.includes(incident.id)) {
        return {
          ...incident,
          status: bulkStatus,
          severity: bulkSeverity
        };
      }
      return incident;
    }));
    
    toast.success(`Successfully updated ${count} incident${count !== 1 ? 's' : ''} to ${bulkStatus} with ${bulkSeverity} severity`);
    
    setActiveQuickAction(null);
    setSelectedIncidents([]);
  };

  const closeNotifyModal = () => {
    setActiveQuickAction(null);
    setNotificationMessage('');
    setNotificationMethod('email');
  };

  // Who the selected incidents belong to — a selection in the all-clients view
  // can span customers, and the modal has to say who is being written to.
  const notifyCustomers = useMemo(() => {
    const by = new Map<string, number>();
    allIncidents.filter(i => selectedIncidents.includes(i.id))
      .forEach(i => by.set(i.client.name, (by.get(i.client.name) ?? 0) + 1));
    return [...by.entries()];
  }, [allIncidents, selectedIncidents]);

  const handleNotifyCustomer = () => {
    if (!notificationMessage.trim()) return;
    
    const count = selectedIncidents.length;
    const methodText = notificationMethod === 'both' ? 'email and SMS' : notificationMethod.toUpperCase();
    
    console.log('Sending notification to customers:', {
      incidents: selectedIncidents,
      message: notificationMessage,
      method: notificationMethod
    });
    
    toast.success(`Notification sent via ${methodText} for ${count} incident${count !== 1 ? 's' : ''}`);
    
    closeNotifyModal();
    setSelectedIncidents([]);
  };

  const handleCreateTicket = () => {
    const count = selectedIncidents.length;
    
    console.log('Creating tickets for incidents:', selectedIncidents);
    
    toast.success(`Successfully created ${count} ticket${count !== 1 ? 's' : ''} in ConnectWise`);
    
    setActiveQuickAction(null);
    setSelectedIncidents([]);
  };

  const handleRunPlaybook = () => {
    if (!selectedPlaybook) return;
    
    const count = selectedIncidents.length;
    const playbook = availablePlaybooks.find(p => p.id === selectedPlaybook);
    
    console.log('Running playbook:', {
      playbook: selectedPlaybook,
      incidents: selectedIncidents
    });
    
    toast.success(`${playbook?.name} playbook started for ${count} incident${count !== 1 ? 's' : ''}`);
    
    setActiveQuickAction(null);
    setSelectedPlaybook('');
    setSelectedIncidents([]);
  };

  const isAllSelected = currentIncidents.length > 0 && selectedIncidents.length === currentIncidents.length;
  const isSomeSelected = selectedIncidents.length > 0 && selectedIncidents.length < currentIncidents.length;

  return (
    <div className="flex-1 bg-gradient-to-br from-gray-50 to-gray-100 overflow-y-auto overflow-x-hidden bg-[rgba(0,0,0,0)]">
      {/* Entity Tooltip */}
      {hoveredEntityId && (() => {
        const incident = mockIncidents.find(i => i.id === hoveredEntityId);
        if (!incident || incident.entities.length <= 1) return null;
        
        return (
          <div 
            className="fixed z-50 pointer-events-none"
            style={{ 
              left: `${tooltipPos.x + 15}px`, 
              top: `${tooltipPos.y + 15}px` 
            }}
          >
            <div className="bg-white rounded-[8px] shadow-2xl border border-[var(--stroke)] p-3 min-w-[240px]">
              <div className="text-xs uppercase tracking-wider text-[#092E3F]/50 mb-2 px-1">
                All Entities ({incident.entities.length})
              </div>
              <div className="space-y-1.5">
                {incident.entities.map((entity, idx) => (
                  <div 
                    key={idx} 
                    className="flex items-center gap-2 px-2 py-1.5 rounded-[8px] hover:bg-gray-50 transition-colors"
                  >
                    <div className="p-1.5 rounded-[8px] bg-[#e5f2f4]">
                      <EntityIcon type={entity.type} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-[10px] uppercase tracking-wide text-[#092E3F]/50">
                        {entity.type}
                      </div>
                      <div className="text-xs text-[#092E3F] truncate">
                        {entity.name}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      })()}
      
      {/* Tooltip */}
      {(hoveredId || copiedId) && (
        <div 
          className="fixed z-50 pointer-events-none"
          style={{ 
            left: `${tooltipPos.x + 15}px`, 
            top: `${tooltipPos.y + 15}px` 
          }}
        >
          <div className={`px-3 py-2 rounded-[8px] shadow-lg flex items-center gap-2 text-xs whitespace-nowrap transition-all ${
            copiedId 
              ? 'bg-[#2A96A8] text-white shadow-[#2A96A8]/30' 
              : 'bg-[#092E3F] text-white shadow-gray-900/20'
          }`}>
            {copiedId ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>#{mockIncidents.find(i => i.id === copiedId)?.incidentNumber} copied to clipboard!</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy to clipboard</span>
              </>
            )}
          </div>
        </div>
      )}
      
      {/* At least the window's height, but free to grow: the page scrolls,
          not the table. */}
      <div className="max-w-full min-h-full flex flex-col p-6">
        {/* Header Section — 12px to the table, like every gap around the toolbar */}
        <div className="mb-3">
          {/* Overview Accordion */}
          <div className="mb-6">
            <div className="flex items-center justify-between gap-4 mb-3">
            <button
              onClick={() => setIsOverviewExpanded(!isOverviewExpanded)}
              className="flex items-center gap-2 hover:opacity-70 transition-opacity"
            >
              <h2 className="text-lg text-[#092E3F]">Overview</h2>
              {isOverviewExpanded ? (
                <ChevronUp className="w-5 h-5 text-[#092E3F]/60" />
              ) : (
                <ChevronDown className="w-5 h-5 text-[#092E3F]/60" />
              )}
            </button>

            {/* Client picker — multi-tenant view only; one tenant in view has
                nothing to pick between. */}
            {!workspace.single && (() => {
              const picked = selectedFilters.clients;
              const allState: 'all' | 'some' | 'none' =
                !clientFilterActive ? 'all' : picked.length === 0 ? 'none' : 'some';
              const label = allState === 'all'
                ? 'All clients'
                : allState === 'none'
                  ? 'No clients'
                  : picked.length <= 2
                    ? [...picked].sort().join(', ')
                    : `${picked.length} clients`;
              return (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setIsClientPickerOpen(o => !o)}
                    aria-haspopup="listbox"
                    aria-expanded={isClientPickerOpen}
                    className={`relative flex items-center gap-2 h-9 px-3 bg-white border rounded-[8px] text-sm text-[#092E3F] transition-colors ${
                      isClientPickerOpen ? 'border-[#2A96A8]' : 'border-[var(--stroke)] hover:border-[#2A96A8]'
                    }`}
                  >
                    <Users className="w-4 h-4 text-[#092E3F]/60" />
                    <span className="max-w-[200px] truncate">{label}</span>
                    {/* Changed from the default: the Overview and the table are
                        showing part of the book, not all of it. */}
                    {clientFilterActive && (
                      <span
                        className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#2A96A8] ring-2 ring-white"
                        aria-label="Filter applied"
                      />
                    )}
                    <ChevronDown className={`w-4 h-4 text-[#092E3F]/60 transition-transform ${isClientPickerOpen ? 'rotate-180' : ''}`} />
                  </button>

                  {isClientPickerOpen && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => setIsClientPickerOpen(false)} />
                      <div
                        role="listbox"
                        aria-multiselectable="true"
                        className="absolute right-0 top-full mt-2 w-64 bg-white rounded-[8px] shadow-xl border border-[var(--stroke)] z-50 py-1 max-h-96 overflow-y-auto"
                      >
                        {/* Select all: ticked when every client is, a dash when only
                            some are, empty when none are. Clicking it ticks all,
                            or unticks all when everything is already ticked. */}
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={allState === 'all' ? true : allState === 'some' ? 'mixed' : false}
                          onClick={() => {
                            setSelectedFilters(prev => ({ ...prev, clients: allState === 'all' ? [] : [...ALL_CLIENTS] }));
                            setCurrentPage(1);
                          }}
                          className="w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-gray-50 transition-colors focus:outline-none focus-visible:bg-gray-50"
                        >
                          <span className={`w-4 h-4 shrink-0 rounded-[4px] border-2 transition-colors flex items-center justify-center ${
                            allState === 'none' ? 'border-gray-300' : 'bg-[#2A96A8] border-[#2A96A8]'
                          }`}>
                            {allState === 'all' && <Check className="w-2.5 h-2.5 text-white" strokeWidth={4} />}
                            {allState === 'some' && <span className="w-2 h-0.5 rounded-[1px] bg-white" />}
                          </span>
                          <span className="flex-1 text-sm text-[#092E3F]">All clients</span>
                          <span className="text-xs text-[#092E3F]/40 tabular-nums">{incidents.length}</span>
                        </button>
                        <div className="my-1 border-t border-gray-100" />
                        {uniqueClients.map(client => {
                          const checked = picked.includes(client);
                          const logo = mockIncidents.find(i => i.client.name === client)?.client.logo;
                          const count = incidents.filter(i => i.client.name === client).length;
                          return (
                            <label
                              key={client}
                              role="option"
                              aria-selected={checked}
                              className="flex items-center gap-3 px-3 py-2 hover:bg-gray-50 cursor-pointer transition-colors"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => { toggleFilterValue('clients', client); setCurrentPage(1); }}
                                className="peer sr-only"
                              />
                              <span className="w-4 h-4 shrink-0 rounded-[4px] border-2 border-gray-300 peer-checked:bg-[#2A96A8] peer-checked:border-[#2A96A8] peer-focus-visible:ring-2 peer-focus-visible:ring-[#2A96A8]/40 transition-colors flex items-center justify-center">
                                <Check className={`w-2.5 h-2.5 text-white ${checked ? 'opacity-100' : 'opacity-0'}`} strokeWidth={4} />
                              </span>
                              {logo && <img src={logo} alt="" className="w-5 h-5 rounded-full object-cover border border-[var(--stroke)] shrink-0" />}
                              <span className="flex-1 text-sm text-[#092E3F] truncate">{client}</span>
                              <span className="text-xs text-[#092E3F]/40 tabular-nums">{count}</span>
                            </label>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              );
            })()}
            </div>

            {/* Metric Cards */}
            {isOverviewExpanded && (
              <IncidentMetricCards
                selectedDate={selectedDate}
                statistics={statistics}
                activeFilters={metricFilters}
                onThreatTypeClick={handleThreatTypeClick}
                onOpenNotifications={onNavigate ? focus => onNavigate(`notifications?focus=${focus}`) : undefined}
                onAttentionClick={handleAttentionClick}
                openFalsePositives={openFalsePositives.length}
                onCloseFalsePositives={() => setIsCloseFalsePositivesOpen(true)}
              />
            )}
          </div>

          {/* Alerts Title with Count — 12px to the toolbar, the same as the
              toolbar's own gaps and its gap to the table. */}
          <div className="flex items-center gap-2 mb-3">
            <h1 className="text-[#092E3F]">Alerts <span className="text-[#092E3F]/50">({sortedIncidents.length})</span></h1>
          </div>

          {/* Filters Bar - Clean Design */}
          <div className="flex items-center gap-3 flex-wrap">
            {/* Search */}
            <div className="relative flex-1 min-w-[280px]">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[#092E3F]/40" />
              <input
                type="text"
                placeholder="Search incidents..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1); // Reset to page 1 when search changes
                }}
                className="w-full pl-[48px] pr-[16px] py-[10px] leading-5 bg-white border border-[var(--stroke)] rounded-[8px] text-sm text-[#092E3F] placeholder:text-[#092E3F]/40 focus:outline-none focus:ring-2 focus:ring-[#2A96A8]/20 focus:border-[#2A96A8] transition-all"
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
                {(clientFilterActive || selectedFilters.status.length > 0 || selectedFilters.severity.length > 0 || selectedFilters.owner.length > 0 || selectedFilters.attention.length > 0 || selectedFilters.handling.length > 0) && (
                  <span className="ml-1 px-1.5 py-0.5 bg-[#2A96A8] text-white text-xs rounded-[8px]">
                    {(clientFilterActive ? 1 : 0) + selectedFilters.status.length + selectedFilters.severity.length + selectedFilters.owner.length + selectedFilters.attention.length + selectedFilters.handling.length}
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

                    {/* Clients Filter — all clients only */}
                    {!workspace.single && <div className="border-b border-gray-100">
                      <button
                        className="w-full px-4 py-3 flex items-center justify-between hover:bg-gray-50 transition-colors"
                        onClick={() => toggleFilterSection('clients')}
                      >
                        <span className="text-sm text-[#092E3F]">Clients</span>
                        <div className="flex items-center gap-2">
                          {clientFilterActive && (
                            <span className="px-1.5 py-0.5 bg-[#2A96A8] text-white text-xs rounded-[8px]">
                              {selectedFilters.clients.length}/{ALL_CLIENTS.length}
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
                    </div>}

                    {/* Status Filter */}
                    <div className="border-b border-gray-100">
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
                          {uniqueStatuses.map((status) => (
                            <label
                              key={status}
                              className="flex items-center gap-3 px-2 py-2 hover:bg-gray-50 rounded-[8px] cursor-pointer transition-colors"
                            >
                              <div className="relative flex items-center">
                                <input
                                  type="checkbox"
                                  checked={selectedFilters.status.includes(status)}
                                  onChange={() => toggleFilterValue('status', status)}
                                  className="peer sr-only"
                                />
                                <div className="w-4 h-4 rounded-[4px] border-2 border-gray-300 peer-checked:bg-[#2A96A8] peer-checked:border-[#2A96A8] transition-all duration-200 flex items-center justify-center">
                                  <svg 
                                    className={`w-2.5 h-2.5 text-white transition-all duration-200 ${
                                      selectedFilters.status.includes(status) 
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
                              <span className="text-sm text-[#092E3F]">{status}</span>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Severity Filter */}
                    <div className="border-b border-gray-100">
                      <button
                        className="w-full px-4 py-3 flex items-center justify-between hover:bg-gray-50 transition-colors"
                        onClick={() => toggleFilterSection('severity')}
                      >
                        <span className="text-sm text-[#092E3F]">Severity</span>
                        <div className="flex items-center gap-2">
                          {selectedFilters.severity.length > 0 && (
                            <span className="px-1.5 py-0.5 bg-[#2A96A8] text-white text-xs rounded-[8px]">
                              {selectedFilters.severity.length}
                            </span>
                          )}
                          {expandedFilterSection === 'severity' ? (
                            <ChevronUp className="w-4 h-4 text-[#092E3F]/60" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-[#092E3F]/60" />
                          )}
                        </div>
                      </button>
                      {expandedFilterSection === 'severity' && (
                        <div className="px-4 pb-2 space-y-1">
                          {uniqueSeverities.map((severity) => (
                            <label
                              key={severity}
                              className="flex items-center gap-3 px-2 py-2 hover:bg-gray-50 rounded-[8px] cursor-pointer transition-colors"
                            >
                              <div className="relative flex items-center">
                                <input
                                  type="checkbox"
                                  checked={selectedFilters.severity.includes(severity)}
                                  onChange={() => toggleFilterValue('severity', severity)}
                                  className="peer sr-only"
                                />
                                <div className="w-4 h-4 rounded-[4px] border-2 border-gray-300 peer-checked:bg-[#2A96A8] peer-checked:border-[#2A96A8] transition-all duration-200 flex items-center justify-center">
                                  <svg 
                                    className={`w-2.5 h-2.5 text-white transition-all duration-200 ${
                                      selectedFilters.severity.includes(severity) 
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
                              <span className="text-sm text-[#092E3F]">{severity}</span>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Owner Filter */}
                    <div className="border-b border-gray-100">
                      <button
                        className="w-full px-4 py-3 flex items-center justify-between hover:bg-gray-50 transition-colors"
                        onClick={() => toggleFilterSection('owner')}
                      >
                        <span className="text-sm text-[#092E3F]">Owner</span>
                        <div className="flex items-center gap-2">
                          {selectedFilters.owner.length > 0 && (
                            <span className="px-1.5 py-0.5 bg-[#2A96A8] text-white text-xs rounded-[8px]">
                              {selectedFilters.owner.length}
                            </span>
                          )}
                          {expandedFilterSection === 'owner' ? (
                            <ChevronUp className="w-4 h-4 text-[#092E3F]/60" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-[#092E3F]/60" />
                          )}
                        </div>
                      </button>
                      {expandedFilterSection === 'owner' && (
                        <div className="px-4 pb-2 space-y-1">
                          {uniqueOwners.map((owner) => (
                            <label
                              key={owner}
                              className="flex items-center gap-3 px-2 py-2 hover:bg-gray-50 rounded-[8px] cursor-pointer transition-colors"
                            >
                              <div className="relative flex items-center">
                                <input
                                  type="checkbox"
                                  checked={selectedFilters.owner.includes(owner)}
                                  onChange={() => toggleFilterValue('owner', owner)}
                                  className="peer sr-only"
                                />
                                <div className="w-4 h-4 rounded-[4px] border-2 border-gray-300 peer-checked:bg-[#2A96A8] peer-checked:border-[#2A96A8] transition-all duration-200 flex items-center justify-center">
                                  <svg 
                                    className={`w-2.5 h-2.5 text-white transition-all duration-200 ${
                                      selectedFilters.owner.includes(owner) 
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
                              <span className={`text-sm ${owner === 'Unassigned' ? 'text-red-500 italic' : 'text-[#092E3F]'}`}>{owner}</span>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Attention Filter */}
                    <div>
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

                    {/* Handling Filter — automated (flow-owned) vs manual */}
                    <div>
                      <button
                        className="w-full px-4 py-3 flex items-center justify-between hover:bg-gray-50 transition-colors"
                        onClick={() => toggleFilterSection('handling')}
                      >
                        <span className="text-sm text-[#092E3F]">Handling</span>
                        <div className="flex items-center gap-2">
                          {selectedFilters.handling.length > 0 && (
                            <span className="px-1.5 py-0.5 bg-[#2A96A8] text-white text-xs rounded-[8px]">
                              {selectedFilters.handling.length}
                            </span>
                          )}
                          {expandedFilterSection === 'handling' ? (
                            <ChevronUp className="w-4 h-4 text-[#092E3F]/60" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-[#092E3F]/60" />
                          )}
                        </div>
                      </button>
                      {expandedFilterSection === 'handling' && (
                        <div className="px-4 pb-2 space-y-1">
                          {(['Automated', 'Manual'] as const).map((handling) => (
                            <label
                              key={handling}
                              className="flex items-center gap-3 px-2 py-2 hover:bg-gray-50 rounded-[8px] cursor-pointer transition-colors"
                            >
                              <div className="relative flex items-center">
                                <input
                                  type="checkbox"
                                  checked={selectedFilters.handling.includes(handling)}
                                  onChange={() => toggleFilterValue('handling', handling)}
                                  className="peer sr-only"
                                />
                                <div className="w-4 h-4 rounded-[4px] border-2 border-gray-300 peer-checked:bg-[#2A96A8] peer-checked:border-[#2A96A8] transition-all duration-200 flex items-center justify-center">
                                  <svg
                                    className={`w-2.5 h-2.5 text-white transition-all duration-200 ${
                                      selectedFilters.handling.includes(handling)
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
                              <span className="flex items-center gap-1.5 text-sm text-[#092E3F]">
                                {handling === 'Automated' && <Zap className="w-3.5 h-3.5 text-[#2A96A8]" />}
                                {handling}
                              </span>
                            </label>
                          ))}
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
                    {columnOptions.filter(c => !(workspace.single && c.key === 'client')).map((column) => (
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

            {/* Auto-closed incidents: hidden by default. Framed like the other
                toolbar controls — white box, hairline border, teal on hover. */}
            {(() => {
              const autoClosedCount = clientScopedIncidents.filter(i => i.autoClosed).length;
              return (
                <div
                  className="flex items-center gap-2 px-3 py-[10px] bg-white border border-[var(--stroke)] rounded-[8px] hover:border-[#2A96A8] transition-all cursor-pointer select-none"
                  onClick={() => { setShowAutoClosed(v => !v); setCurrentPage(1); }}
                >
                  <Switch
                    on={showAutoClosed}
                    onChange={() => { setShowAutoClosed(v => !v); setCurrentPage(1); }}
                    title="Show auto-closed incidents"
                  />
                  <span className="text-sm text-[#092E3F] whitespace-nowrap">
                    Show auto-closed <span className="text-[#092E3F]/40 tabular-nums">({autoClosedCount})</span>
                  </span>
                  {/* What "auto-closed" means. Same dark tooltip as the
                      Attention column's +N badge. Hover or keyboard focus. */}
                  <span
                    className="group/autoclose relative inline-flex"
                    onClick={e => e.stopPropagation()}
                  >
                    <span
                      tabIndex={0}
                      role="img"
                      aria-label="About auto-closed incidents"
                      aria-describedby="autoclosed-tip"
                      className="inline-flex rounded-full text-[#092E3F]/40 hover:text-[#092E3F]/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2A96A8]/40 cursor-help"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                    </span>
                    <span
                      id="autoclosed-tip"
                      role="tooltip"
                      className="absolute left-1/2 -translate-x-1/2 top-full mt-2 w-72 p-3 bg-[#092E3F] text-white text-[11px] leading-relaxed text-left rounded-[8px] shadow-lg opacity-0 invisible group-hover/autoclose:opacity-100 group-hover/autoclose:visible group-focus-within/autoclose:opacity-100 group-focus-within/autoclose:visible transition-all z-50 pointer-events-none"
                    >
                      <span className="block font-medium mb-1">Closed automatically</span>
                      These incidents were closed by Noise Reduction (under Tuning), which auto-closes known false positives so they never reach an analyst. They're hidden by default; switch this on to see them.
                    </span>
                  </span>
                </div>
              );
            })()}

            {/* Refresh — same white button as Filters and Columns. When the
                table was last refreshed is on hover. */}
            <div className="relative group">
              <button
                type="button"
                onClick={handleRefreshTable}
                disabled={isRefreshing}
                aria-describedby="refresh-tip"
                className="flex items-center gap-2 px-[20px] py-[10px] bg-white border border-[var(--stroke)] rounded-[8px] hover:border-[#2A96A8] focus:outline-none focus-visible:border-[#2A96A8] focus-visible:ring-[3px] focus-visible:ring-[#2A96A8]/15 transition-all text-sm text-[#092E3F] disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw className={`w-4 h-4 text-[#092E3F]/60 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>{isRefreshing ? 'Refreshing…' : 'Refresh'}</span>
              </button>
              <div
                id="refresh-tip"
                role="tooltip"
                className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2.5 py-1.5 bg-[#092E3F] text-white text-xs rounded-[8px] opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity pointer-events-none whitespace-nowrap z-30"
              >
                Last refreshed {getTimeSinceRefresh().toLowerCase()}
              </div>
            </div>


          </div>

          {/* Active filters — directly under the controls that set them */}
          {activeChips.length > 0 && (
            <div className="flex items-center gap-2 flex-wrap mt-3" aria-label="Active filters">
              {activeChips.map(chip => (
                <span
                  key={chip.key}
                  className="inline-flex items-center gap-1 pl-2.5 pr-1 py-1 bg-[#2A96A8]/10 border border-[#2A96A8]/30 rounded-[8px] text-sm text-[#092E3F] max-w-full"
                >
                  <span className="text-[#092E3F]/50 shrink-0">{chip.label}:</span>
                  <span className="truncate max-w-[260px]" title={chip.value}>{chip.value}</span>
                  <button
                    type="button"
                    onClick={chip.remove}
                    aria-label={`Remove ${chip.label} filter`}
                    className="shrink-0 p-0.5 rounded-[4px] text-[#092E3F]/50 hover:text-[#092E3F] hover:bg-[#2A96A8]/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2A96A8]/40 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              ))}
              <button
                type="button"
                onClick={handleResetFilters}
                // Design system Ghost (tertiary), on the grey canvas.
                className="inline-flex items-center px-2.5 py-1 rounded-[8px] bg-transparent text-sm font-bold text-[#092E3F] hover:bg-[#092E3F]/[0.07] active:bg-[#092E3F]/[0.12] focus:outline-none focus-visible:ring-[3px] focus-visible:ring-[#2A96A8]/15 transition-colors"
              >
                Clear all
              </button>
            </div>
          )}
        </div>

        {/* Table Section - Modern Design */}
        <div className={`${TABLE_SHELL} flex-1 flex flex-col relative`}>
          {/* Loading Overlay */}
          {isRefreshing && (
            <div className="absolute inset-0 bg-white/80 backdrop-blur-sm z-50 flex items-center justify-center">
              <div className="flex flex-col items-center gap-3">
                <RotateCw className="w-8 h-8 text-[#2A96A8] animate-spin" />
                <p className="text-sm text-[#092E3F]/70">Refreshing table...</p>
              </div>
            </div>
          )}
          {/* Sideways only, for when the columns are wider than the screen.
              Up and down is the page's job — overflow-y is hidden outright,
              because the rows' hidden hover tooltips hang below the last row
              and would otherwise leave a few px of phantom vertical scroll. */}
          <div className="overflow-x-auto overflow-y-hidden scrollbar-thin scrollbar-thumb-gray-300 scrollbar-track-transparent">
            <table className="w-full">
              <thead className={`${TABLE_HEAD} sticky top-0 z-10`}>
                <tr>
                  {/* Single tenant: every row is the same client, so the column
                      shrinks to just its selection checkbox. */}
                  {visibleColumns.client && workspace.single && (
                  <th className={TABLE_TH} style={{ width: 48, minWidth: 48, maxWidth: 48 }} aria-label="Select">
                    {selectedIncidents.length > 0 && (
                      <button
                        type="button"
                        onClick={handleSelectAll}
                        aria-label={isAllSelected ? 'Deselect all' : 'Select all'}
                        className={`w-4 h-4 rounded-[4px] border-2 transition-all duration-200 flex items-center justify-center ${
                          isAllSelected || isSomeSelected ? 'bg-[#2A96A8] border-[#2A96A8]' : 'border-gray-300 hover:border-[#2A96A8] bg-white'
                        }`}
                      >
                        {isAllSelected && <svg className="w-2.5 h-2.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>}
                        {isSomeSelected && !isAllSelected && <span className="w-2.5 h-0.5 bg-white rounded-[8px]" />}
                      </button>
                    )}
                  </th>
                  )}
                  {visibleColumns.client && !workspace.single && (
                  <th 
                    className={`${TABLE_TH} ${TABLE_TH_INTERACTIVE}`}
                    style={{ width: `${columnWidths.client}px`, minWidth: `${columnWidths.client}px`, maxWidth: `${columnWidths.client}px` }}
                    onClick={() => handleSort('client')}
                  >
                    <div className="flex items-center gap-2">
                      {/* Select All Checkbox - shown when any items are selected */}
                      {selectedIncidents.length > 0 && (
                        <div onClick={(e) => { e.stopPropagation(); handleSelectAll(); }} className="mr-1">
                          <div 
                            className={`w-4 h-4 rounded-[4px] border-2 transition-all duration-200 flex items-center justify-center cursor-pointer ${
                              isAllSelected || isSomeSelected
                                ? 'bg-[#2A96A8] border-[#2A96A8]'
                                : 'border-gray-300 hover:border-[#2A96A8] bg-white'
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
                      )}
                      Client
                      {sortColumn === 'client' ? (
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
                      onMouseDown={handleMouseDown('client')}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="w-0.5 h-4 bg-gray-300 group-hover:bg-[#2A96A8]" />
                    </div>
                  </th>
                  )}
                  {visibleColumns.incident && (
                  <th 
                    className={`${TABLE_TH} ${TABLE_TH_INTERACTIVE}`}
                    style={{ width: `${columnWidths.incident}px`, minWidth: `${columnWidths.incident}px`, maxWidth: `${columnWidths.incident}px` }}
                    onClick={() => handleSort('incident')}
                  >
                    <div className="flex items-center gap-2">
                      Incident
                      {sortColumn === 'incident' ? (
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
                      onMouseDown={handleMouseDown('incident')}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="w-0.5 h-4 bg-gray-300 group-hover:bg-[#2A96A8]" />
                    </div>
                  </th>
                  )}
                  {visibleColumns.status && (
                  <th 
                    className={`${TABLE_TH} ${TABLE_TH_INTERACTIVE}`}
                    style={{ width: `${columnWidths.status}px`, minWidth: `${columnWidths.status}px`, maxWidth: `${columnWidths.status}px` }}
                    onClick={() => handleSort('status')}
                  >
                    <div className="flex items-center gap-2">
                      Status
                      {sortColumn === 'status' ? (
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
                      onMouseDown={handleMouseDown('status')}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="w-0.5 h-4 bg-gray-300 group-hover:bg-[#2A96A8]" />
                    </div>
                  </th>
                  )}
                  {visibleColumns.type && (
                  <th 
                    className={`${TABLE_TH} ${TABLE_TH_INTERACTIVE}`}
                    style={{ width: `${columnWidths.type}px`, minWidth: `${columnWidths.type}px`, maxWidth: `${columnWidths.type}px` }}
                    onClick={() => handleSort('type')}
                  >
                    <div className="flex items-center gap-2">
                      Type
                      {sortColumn === 'type' ? (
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
                      onMouseDown={handleMouseDown('type')}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="w-0.5 h-4 bg-gray-300 group-hover:bg-[#2A96A8]" />
                    </div>
                  </th>
                  )}
                  {visibleColumns.created && (
                  <th 
                    className={`${TABLE_TH} ${TABLE_TH_INTERACTIVE}`}
                    style={{ width: `${columnWidths.created}px`, minWidth: `${columnWidths.created}px`, maxWidth: `${columnWidths.created}px` }}
                    onClick={() => handleSort('created')}
                  >
                    <div className="flex items-center gap-2">
                      Created
                      {sortColumn === 'created' ? (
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
                      onMouseDown={handleMouseDown('created')}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="w-0.5 h-4 bg-gray-300 group-hover:bg-[#2A96A8]" />
                    </div>
                  </th>
                  )}
                  {visibleColumns.entities && (
                  <th 
                    className={`${TABLE_TH} ${TABLE_TH_INTERACTIVE}`}
                    style={{ width: `${columnWidths.entities}px`, minWidth: `${columnWidths.entities}px`, maxWidth: `${columnWidths.entities}px` }}
                    onClick={() => handleSort('entities')}
                  >
                    <div className="flex items-center gap-2">
                      Entities
                      {sortColumn === 'entities' ? (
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
                      onMouseDown={handleMouseDown('entities')}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="w-0.5 h-4 bg-gray-300 group-hover:bg-[#2A96A8]" />
                    </div>
                  </th>
                  )}
                  {visibleColumns.logs && (
                  <th 
                    className={`${TABLE_TH} ${TABLE_TH_INTERACTIVE}`}
                    style={{ width: `${columnWidths.logs}px`, minWidth: `${columnWidths.logs}px`, maxWidth: `${columnWidths.logs}px` }}
                    onClick={() => handleSort('logs')}
                  >
                    <div className="flex items-center gap-2">
                      Logs
                      {sortColumn === 'logs' ? (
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
                      onMouseDown={handleMouseDown('logs')}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="w-0.5 h-4 bg-gray-300 group-hover:bg-[#2A96A8]" />
                    </div>
                  </th>
                  )}
                  {visibleColumns.severity && (
                  <th 
                    className={`${TABLE_TH} ${TABLE_TH_INTERACTIVE} text-center`}
                    style={{ width: `${columnWidths.severity}px`, minWidth: `${columnWidths.severity}px`, maxWidth: `${columnWidths.severity}px` }}
                    onClick={() => handleSort('severity')}
                  >
                    <div className="flex items-center justify-center gap-2">
                      Severity
                      {sortColumn === 'severity' ? (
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
                      onMouseDown={handleMouseDown('severity')}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="w-0.5 h-4 bg-gray-300 group-hover:bg-[#2A96A8]" />
                    </div>
                  </th>
                  )}
                  {visibleColumns.owner && (
                  <th 
                    className={`${TABLE_TH} ${TABLE_TH_INTERACTIVE}`}
                    style={{ width: `${columnWidths.owner}px`, minWidth: `${columnWidths.owner}px`, maxWidth: `${columnWidths.owner}px` }}
                    onClick={() => handleSort('owner')}
                  >
                    <div className="flex items-center gap-2">
                      Owner
                      {sortColumn === 'owner' ? (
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
                      onMouseDown={handleMouseDown('owner')}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="w-0.5 h-4 bg-gray-300 group-hover:bg-[#2A96A8]" />
                    </div>
                  </th>
                  )}
                  {visibleColumns.tags && (
                  <th 
                    className={`${TABLE_TH} relative group select-none`}
                    style={{ width: `${columnWidths.tags}px`, minWidth: `${columnWidths.tags}px`, maxWidth: `${columnWidths.tags}px` }}
                  >
                    <div className="flex items-center justify-start gap-2">
                      <Tag className="w-3.5 h-3.5" />
                      Tags
                    </div>
                    <div 
                      className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-[#2A96A8] transition-colors flex items-center justify-center"
                      onMouseDown={handleMouseDown('tags')}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="w-0.5 h-4 bg-gray-300 group-hover:bg-[#2A96A8]" />
                    </div>
                  </th>
                  )}
                  {visibleColumns.attention && (
                  <th 
                    className={`${TABLE_TH_TYPE} bg-[#e5f2f4] text-[#1e7d8f] relative group select-none cursor-pointer hover:bg-[#d0e8ec] transition-colors`}
                    style={{ width: `${columnWidths.attention}px`, minWidth: `${columnWidths.attention}px`, maxWidth: `${columnWidths.attention}px` }}
                    onClick={() => handleSort('attention')}
                  >
                    {/* Centred over the column. The sort arrow hangs off the
                        label's right side, so it never pulls the word off centre. */}
                    <div className="flex items-center justify-center">
                      <span className="relative">
                        Attention
                        <span className="absolute left-full top-1/2 -translate-y-1/2 ml-1.5">
                          {sortColumn === 'attention' ? (
                            sortDirection === 'asc' ? (
                              <ArrowUp className="w-3.5 h-3.5 text-[#2A96A8]" />
                            ) : (
                              <ArrowDown className="w-3.5 h-3.5 text-[#2A96A8]" />
                            )
                          ) : (
                            <ArrowUpDown className="w-3.5 h-3.5 text-[#092E3F]/30 opacity-0 group-hover:opacity-100 transition-opacity" />
                          )}
                        </span>
                      </span>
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
                    className={`${TABLE_TH_TYPE} bg-[#e5f2f4] text-[#1e7d8f] select-none`}
                    // Centred over the column. Inline, because TABLE_TH_TYPE's
                    // text-left would otherwise win.
                    style={{ width: `${columnWidths.action}px`, minWidth: `${columnWidths.action}px`, maxWidth: `${columnWidths.action}px`, textAlign: 'center' }}
                  >
                    Action
                  </th>
                  )}
                </tr>
              </thead>
              <tbody className={TABLE_BODY}>
                {currentIncidents.length === 0 ? (
                  <tr>
                    <td colSpan={Object.values(visibleColumns).filter(Boolean).length} className="px-4 py-20 text-center">
                      <div className="flex flex-col items-center justify-center gap-4">
                        <div className="w-16 h-16 bg-gradient-to-br from-[#2A96A8]/10 to-[#2A96A8]/5 rounded-[8px] flex items-center justify-center">
                          <Inbox className="w-8 h-8 text-[#2A96A8]/40" />
                        </div>
                        <div className="max-w-md">
                          <h3 className="text-[#092E3F] mb-2">
                            {workspace.single && incidents.length === 0 ? 'No incidents yet' : 'No incidents found'}
                          </h3>
                          <p className="text-sm text-[#092E3F]/60 mb-4">
                            {workspace.single && incidents.length === 0
                              ? 'Nothing has come in from your Sentinel in this period.'
                              : 'We couldn’t find any incidents matching your search criteria. Try adjusting your filters or search terms.'}
                          </p>
                          {(searchQuery || clientFilterActive || selectedFilters.status.length > 0 || selectedFilters.severity.length > 0 || selectedFilters.owner.length > 0 || selectedFilters.attention.length > 0) && (
                            <button
                              onClick={handleResetFilters}
                              className="inline-flex items-center gap-2 px-4 py-2 bg-[#2A96A8] text-white rounded-[8px] hover:bg-[#1d7080] transition-all text-sm"
                            >
                              <Undo2 className="w-4 h-4" />
                              Clear all filters
                            </button>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                ) : (
                  currentIncidents.map((incident, index) => (
                  <React.Fragment key={incident.id}>
                  <tr 
                    // A click opens the incident — unless it was the end of a
                    // drag that selected text (an incident number, an entity),
                    // so values can be selected and copied straight off the row.
                    onClick={() => {
                      if ((window.getSelection()?.toString() ?? '').trim()) return;
                      openIncident(incident);
                    }}
                    className={`transition-colors group cursor-pointer ${
                      selectedIncidents.includes(incident.id)
                        ? 'bg-[#2A96A8]/5 hover:bg-[#2A96A8]/10'
                        : 'hover:bg-[#fafbfb]'
                    }`}
                  >
                    {/* Client - Avatar transforms to checkbox on hover/selection */}
                    {visibleColumns.client && workspace.single && (
                    <td className={TABLE_TD} style={{ width: 48, minWidth: 48, maxWidth: 48 }} onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => handleSelectIncident(incident.id)}
                        aria-label={`Select incident ${incident.incidentNumber}`}
                        aria-pressed={selectedIncidents.includes(incident.id)}
                        className={`w-4 h-4 rounded-[4px] border-2 transition-all duration-200 flex items-center justify-center ${
                          selectedIncidents.includes(incident.id)
                            ? 'bg-[#2A96A8] border-[#2A96A8] opacity-100'
                            : `border-gray-300 hover:border-[#2A96A8] bg-white ${selectedIncidents.length > 0 ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'}`
                        }`}
                      >
                        {selectedIncidents.includes(incident.id) && <svg className="w-2.5 h-2.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>}
                      </button>
                    </td>
                    )}
                    {visibleColumns.client && !workspace.single && (
                    <td className={TABLE_TD} style={{ width: `${columnWidths.client}px`, minWidth: `${columnWidths.client}px`, maxWidth: `${columnWidths.client}px` }}>
                      <div className="flex items-center gap-2 overflow-hidden">
                        <div className="relative w-8 h-8 shrink-0" onClick={(e) => e.stopPropagation()}>
                          {/* Avatar - hidden on hover or when ANY item is selected */}
                          <img 
                            src={incident.client.logo} 
                            alt={incident.client.name} 
                            className={`w-8 h-8 rounded-full object-cover border border-[var(--stroke)] transition-opacity ${
                              selectedIncidents.length > 0 ? 'opacity-0' : 'opacity-100 group-hover:opacity-0'
                            }`}
                          />
                          {/* Checkbox - shown on hover or when ANY item is selected */}
                          <div 
                            className={`absolute inset-0 flex items-center justify-center transition-opacity ${
                              selectedIncidents.length > 0 ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={selectedIncidents.includes(incident.id)}
                              onChange={() => handleSelectIncident(incident.id)}
                              className="peer sr-only"
                            />
                            <div 
                              onClick={() => handleSelectIncident(incident.id)}
                              className={`w-4 h-4 rounded-[4px] border-2 transition-all duration-200 flex items-center justify-center cursor-pointer ${
                                selectedIncidents.includes(incident.id)
                                  ? 'bg-[#2A96A8] border-[#2A96A8]'
                                  : 'border-gray-300 hover:border-[#2A96A8] bg-white'
                              }`}
                            >
                              <svg 
                                className={`w-2.5 h-2.5 text-white transition-all duration-200 ${
                                  selectedIncidents.includes(incident.id)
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
                        </div>
                        <span className="text-sm text-[#092E3F] truncate">{incident.client.name}</span>
                      </div>
                    </td>
                    )}

                    {/* Incident Number */}
                    {visibleColumns.incident && (
                    <td className={TABLE_TD} style={{ width: `${columnWidths.incident}px`, minWidth: `${columnWidths.incident}px`, maxWidth: `${columnWidths.incident}px` }}>
                      {/* One label: the number opens the incident, and the copy
                          icon slides in inside it — only when this label is
                          hovered or focused, not the whole row. */}
                      <span className="group/num inline-flex items-center bg-[#e5f2f4] text-[#092E3F] rounded-[8px] text-sm hover:bg-[#2A96A8] hover:text-white focus-within:bg-[#2A96A8] focus-within:text-white transition-colors">
                        {/* Plain text, not a button, so it can be drag-selected.
                            A click falls through to the row, which opens the
                            incident; Enter does the same from the keyboard. */}
                        <span
                          role="button"
                          tabIndex={0}
                          className="pl-2.5 pr-2.5 group-hover/num:pr-1 group-focus-within/num:pr-1 py-1 rounded-[8px] select-text focus:outline-none transition-[padding]"
                          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openIncident(incident); } }}
                          title={`Open incident #${incident.incidentNumber}`}
                        >
                          #{incident.incidentNumber}
                        </span>
                        <button
                          type="button"
                          aria-label={`Copy incident number ${incident.incidentNumber}`}
                          className="w-0 opacity-0 overflow-hidden group-hover/num:w-6 group-hover/num:opacity-100 group-focus-within/num:w-6 group-focus-within/num:opacity-100 flex items-center justify-center self-stretch mr-0.5 rounded-[6px] hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60 transition-all"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCopyIncident(incident.incidentNumber, incident.id);
                          }}
                          onMouseEnter={() => setHoveredId(incident.id)}
                          onMouseLeave={() => {
                            if (copiedId !== incident.id) {
                              setHoveredId(null);
                            }
                          }}
                          onMouseMove={handleMouseMove}
                        >
                          {copiedId === incident.id ? (
                            <Check className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 shrink-0" />
                          )}
                        </button>
                      </span>
                    </td>
                    )}

                    {/* Status */}
                    {visibleColumns.status && (
                    <td className={TABLE_TD} style={{ width: `${columnWidths.status}px`, minWidth: `${columnWidths.status}px`, maxWidth: `${columnWidths.status}px` }}>
                      <StatusBadge status={incident.status} autoClosed={incident.autoClosed} />
                    </td>
                    )}

                    {/* Type */}
                    {visibleColumns.type && (
                    <td className={TABLE_TD} style={{ width: `${columnWidths.type}px`, minWidth: `${columnWidths.type}px`, maxWidth: `${columnWidths.type}px` }}>
                      <p className="text-sm text-[#092E3F] truncate" title={incident.type}>
                        {incident.type}
                      </p>
                    </td>
                    )}

                    {/* Created */}
                    {visibleColumns.created && (
                    <td className={TABLE_TD} style={{ width: `${columnWidths.created}px`, minWidth: `${columnWidths.created}px`, maxWidth: `${columnWidths.created}px` }}>
                      <span className="text-sm text-[#092E3F]/60 truncate block whitespace-nowrap tabular-nums">{formatDateTime(incident.created)}</span>
                    </td>
                    )}

                    {/* Entities */}
                    {visibleColumns.entities && (
                    <td className={TABLE_TD} style={{ width: `${columnWidths.entities}px`, minWidth: `${columnWidths.entities}px`, maxWidth: `${columnWidths.entities}px` }}>
                      <div className="flex items-center gap-1.5 overflow-hidden">
                        <span className="inline-block px-2.5 py-1 bg-[#eef1f3] text-[#495565] rounded-[8px] text-sm truncate max-w-full">
                          {incident.entities[0].name}
                        </span>
                        {incident.entities.length > 1 && (
                          <span 
                            className={`${MORE_CHIP} ${MORE_CHIP_HOVER}`}
                            onMouseEnter={() => setHoveredEntityId(incident.id)}
                            onMouseLeave={() => setHoveredEntityId(null)}
                            onMouseMove={handleMouseMove}
                          >
                            +{incident.entities.length - 1}
                          </span>
                        )}
                      </div>
                    </td>
                    )}

                    {/* Logs */}
                    {visibleColumns.logs && (
                    <td className={TABLE_TD} style={{ width: `${columnWidths.logs}px`, minWidth: `${columnWidths.logs}px`, maxWidth: `${columnWidths.logs}px` }}>
                      <span className="text-sm text-[#092E3F]/80">{incident.logs}</span>
                    </td>
                    )}

                    {/* Sentinel Severity */}
                    {visibleColumns.severity && (
                    <td className={`${TABLE_TD} text-center`} style={{ width: `${columnWidths.severity}px`, minWidth: `${columnWidths.severity}px`, maxWidth: `${columnWidths.severity}px` }}>
                      <SeverityBadge severity={incident.sentinelSeverity} />
                    </td>
                    )}

                    {/* Owner */}
                    {visibleColumns.owner && (
                    <td className={TABLE_TD} style={{ width: `${columnWidths.owner}px`, minWidth: `${columnWidths.owner}px`, maxWidth: `${columnWidths.owner}px` }}>
                      <OwnerBadge owner={incident.owner} />
                    </td>
                    )}

                    {/* Tags */}
                    {visibleColumns.tags && (
                    <td 
                      className="px-4 py-3" 
                      style={{ width: `${columnWidths.tags}px`, minWidth: `${columnWidths.tags}px`, maxWidth: `${columnWidths.tags}px` }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {(incident.tags || []).map((tag, idx) => (
                          <span 
                            key={idx}
                            className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#2A96A8]/10 text-[#2A96A8] rounded-[8px] text-sm group/tag hover:bg-[#2A96A8]/20 transition-colors"
                          >
                            {tag}
                            <button
                              onClick={() => handleRemoveTag(incident.id, tag)}
                              className="opacity-0 group-hover/tag:opacity-100 hover:text-red-600 transition-all"
                              title="Remove tag"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                        <button
                          onClick={(e) => handleOpenTagModal(incident.id, e)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 border border-dashed border-[#2A96A8]/30 text-[#2A96A8] rounded-[8px] text-sm hover:bg-[#2A96A8]/10 hover:border-[#2A96A8] transition-all"
                          title="Add tag"
                        >
                          <Plus className="w-3 h-3" />
                          Add
                        </button>
                      </div>
                    </td>
                    )}

                    {/* Attention */}
                    {visibleColumns.attention && (
                    <td className={`${TABLE_TD} text-right bg-[#e5f2f4]/30`} style={{ width: `${columnWidths.attention}px`, minWidth: `${columnWidths.attention}px`, maxWidth: `${columnWidths.attention}px` }}>
                      <div className="flex justify-end">
                        <AttentionCell incident={incident} />
                      </div>
                    </td>
                    )}

                    {/* Actions */}
                    {visibleColumns.action && (
                    <td className={`${TABLE_TD} relative bg-[#e5f2f4]/30`} style={{ width: `${columnWidths.action}px`, minWidth: `${columnWidths.action}px`, maxWidth: `${columnWidths.action}px` }} onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1.5">
                        {(() => {
                          const run = getRun(incident.id);
                          const actions = getResolveActions(incident);
                          const list = allAttentions(incident);
                          const isTP = list.includes('True Positive Detected');
                          const isIntel = list.some(a => a.startsWith('Threat Intel'));
                          const open = (e: React.MouseEvent) => { e.stopPropagation(); setSelectedIncidentDetail(incident); };

                          const CTA = "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] text-sm font-medium whitespace-nowrap bg-white border border-[var(--stroke)] text-[#092E3F] hover:bg-[#092E3F] hover:border-[#092E3F] hover:text-white transition-colors";
                          const STATUS = "inline-flex items-center gap-1.5 px-1 py-1.5 text-sm font-medium whitespace-nowrap text-[#5c707a] hover:text-[#092E3F] hover:underline cursor-pointer transition-colors";

                          // Running — the analyst is watching several screens, so
                          // both waits say what is happening and roughly how long.
                          if (run.phase === 'analyzing') {
                            return (
                              <button onClick={open} className={STATUS} title={`${FEATURE} is analysing this incident · typically ${ANALYSIS_ETA}`}>
                                <RotateCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                                Analysing… <span className="text-[#87999f]">~{ANALYSIS_ETA}</span>
                              </button>
                            );
                          }
                          if (run.phase === 'executing') {
                            return (
                              <span className="inline-flex items-center gap-1.5 px-1 py-1.5 text-sm font-medium whitespace-nowrap text-[#5c707a]">
                                <RotateCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                                {run.progress
                                  ? `Running ${run.progress.current} of ${run.progress.total}…`
                                  : 'Running action…'}
                              </span>
                            );
                          }
                          if (run.phase === 'closed') {
                            return (
                              <button onClick={open} className={STATUS} title={run.log.join(' · ')}>
                                <Check className="w-3.5 h-3.5 shrink-0" />
                                {run.closedBy === 'analyst' ? 'Closed' : `Closed by ${FEATURE}`}
                              </button>
                            );
                          }
                          if (run.phase === 'open' || run.phase === 'partial') {
                            // Some ran. If others are left, the row keeps going
                            // with the next one — it used to say "Verify & close"
                            // here with two actions still waiting. Only once
                            // everything has run and the incident is left open
                            // (isolating a device doesn't finish the job) is
                            // verifying the next step. It opens the panel, where
                            // what ran is ticked and Close incident sits on top.
                            const left = actions.filter(a => !a.manualOnly && !run.done.includes(a.id));
                            if (left.length > 0) {
                              const next = left[0];
                              return (
                                <button
                                  onClick={(e) => { e.stopPropagation(); runAction(incident, next); }}
                                  className={CTA}
                                  title={next.target ? `${next.label} — ${next.target}` : next.label}
                                >
                                  <span className="font-normal text-[#87999f]">Next</span>
                                  {next.label}
                                </button>
                              );
                            }
                            return (
                              // The chevron says it opens something — the panel, where
                              // what ran is ticked and Close incident sits on top.
                              <button onClick={open} className={`${STATUS} gap-0.5`} title={run.log.join(' · ')}>
                                Verify &amp; close
                                <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                              </button>
                            );
                          }

                          // Analysed and waiting. Variant B offers the whole plan as
                          // one button — the hover title still names what will run,
                          // so "no drill-down" doesn't mean "no idea what happens".
                          if (run.phase === 'ready' && variant === 'run-all' && actions.length > 0) {
                            const auto = actions.filter(a => !a.manualOnly);
                            if (auto.length > 1) {
                              return (
                                <button
                                  onClick={(e) => { e.stopPropagation(); runAllActions(incident); }}
                                  className={CTA}
                                  title={`Runs, in order: ${auto.map(a => a.target ? `${a.label} (${a.target})` : a.label).join(' · ')}`}
                                >
                                  <Zap className="w-3.5 h-3.5 shrink-0" />
                                  Run all {auto.length}
                                </button>
                              );
                            }
                            // One automatic action is not a plan — just offer it.
                            const only = auto[0] ?? actions[0];
                            return (
                              <button
                                onClick={(e) => { e.stopPropagation(); only.manualOnly ? open(e) : runAction(incident, only); }}
                                className={CTA}
                                title={only.target ? `${only.label} — ${only.target}` : only.label}
                              >
                                {only.label}
                              </button>
                            );
                          }

                          // Analysed and waiting — show the action that matters most,
                          // with the rest one click away rather than hidden.
                          if (run.phase === 'ready' && actions.length > 0) {
                            // The +N for the rest sits in its own slot further down,
                            // so this row's button ends where every other row's does.
                            const [primary] = actions;
                            return (
                              <button
                                onClick={(e) => { e.stopPropagation(); runAction(incident, primary); }}
                                className={CTA}
                                title={primary.target ? `${primary.label} — ${primary.target}` : primary.label}
                              >
                                {primary.label}
                              </button>
                            );
                          }

                          // Threat intel — analysis has to be asked for.
                          if (isIntel && !isTP) {
                            return (
                              <button onClick={(e) => { e.stopPropagation(); openIncidentForAnalysis(incident); }} className={CTA}>
                                Analyze
                              </button>
                            );
                          }

                          // False positives and no-attention rows get Close only; the
                          // three-dots menu carries Analyze for the 0.3% that are wrong.
                          return null;
                        })()}

                        {/* Close — false positives, no-attention rows, and anything
                            Resolve has finished with. */}
                        {(() => {
                          const run = getRun(incident.id);
                          const list = allAttentions(incident);
                          const quiet = list.includes('Tuning: False Positive') || list[0] === 'No Attention';
                          if (run.phase === 'analyzing' || run.phase === 'executing' || run.phase === 'closed') return null;
                          if (!quiet) return null;
                          // An icon-only button, so its name shows the instant it's
                          // hovered or focused — not after the browser's title delay.
                          return (
                            <span className="relative inline-flex group/close">
                              <button
                                className="bg-white p-[6px] rounded-full border border-[var(--stroke)] hover:border-[#2A96A8] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2A96A8]/40 transition-colors text-[#2f7d52]"
                                aria-label="Close incident"
                                onClick={(e) => { e.stopPropagation(); toast.success(`Incident ${incident.incidentNumber} closed`); }}
                              >
                                <div className="size-6 flex items-center justify-center">
                                  <Check className="w-4 h-4" />
                                </div>
                              </button>
                              <span
                                role="tooltip"
                                className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 px-2.5 py-1.5 bg-[#092E3F] text-white text-xs rounded-[8px] whitespace-nowrap pointer-events-none opacity-0 group-hover/close:opacity-100 group-focus-within/close:opacity-100 z-30"
                              >
                                Close incident
                              </span>
                            </span>
                          );
                        })()}

                        {/* +N more actions — a fixed slot on every row, filled or
                            not, so the main actions end on one edge down the column
                            and the round buttons never move. Same idea as the
                            Attention column's +N. */}
                        <span className="shrink-0 w-9 flex justify-start">
                          {(() => {
                            const run = getRun(incident.id);
                            const actions = getResolveActions(incident);
                            // Before anything ran: the rest of the plan. Part-way
                            // through: what is left beyond the Next button.
                            const more = run.phase === 'partial'
                              ? actions.filter(a => !a.manualOnly && !run.done.includes(a.id)).length - 1
                              : actions.length - 1;
                            if ((run.phase !== 'ready' && run.phase !== 'partial') || variant === 'run-all' || more < 1) return null;
                            return (
                              <button
                                onClick={(e) => { e.stopPropagation(); toggleActionRow(incident.id); }}
                                className={`${MORE_CHIP} ${MORE_CHIP_HOVER}`}
                                title={`${more} more recommended action${more !== 1 ? 's' : ''}`}
                              >
                                +{more}
                              </button>
                            );
                          })()}
                        </span>

                        {/* Sentinel — same instant tooltip as Close incident */}
                        <span className="relative inline-flex group/sentinel">
                          <button
                            className="bg-white p-[6px] rounded-full border border-[var(--stroke)] hover:border-[#2A96A8] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2A96A8]/40 transition-colors"
                            aria-label="Investigate in Sentinel"
                            onClick={(e) => { e.stopPropagation(); }}
                          >
                            <div className="size-6 flex items-center justify-center">
                              <img src={imgSentinelPng} alt="" className="h-5 w-auto object-contain" />
                            </div>
                          </button>
                          <span
                            role="tooltip"
                            className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 px-2.5 py-1.5 bg-[#092E3F] text-white text-xs rounded-[8px] whitespace-nowrap pointer-events-none opacity-0 group-hover/sentinel:opacity-100 group-focus-within/sentinel:opacity-100 z-30"
                          >
                            Investigate in Sentinel
                          </span>
                        </span>

                        {/* More Actions Dropdown — same instant tooltip as the
                            buttons beside it, hidden while its menu is open. */}
                        <div className="relative group/more">
                          <button 
                            className="bg-[#f6f6f6] p-[7px] rounded-full hover:bg-gray-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2A96A8]/40 transition-all"
                            aria-label="More actions"
                            aria-haspopup="menu"
                            aria-expanded={openDropdownId === incident.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              
                              // Calculate if dropdown should open upward or downward
                              const buttonRect = e.currentTarget.getBoundingClientRect();
                              const viewportHeight = window.innerHeight;
                              const dropdownHeight = 320; // Approximate height of dropdown menu
                              const spaceBelow = viewportHeight - buttonRect.bottom;
                              
                              setDropdownPosition(spaceBelow < dropdownHeight ? 'top' : 'bottom');
                              setOpenDropdownId(openDropdownId === incident.id ? null : incident.id);
                            }}
                          >
                            <div className="size-6 flex items-center justify-center">
                              <svg className="size-6" fill="none" viewBox="0 0 24 24">
                                <path d={svgPaths.p1cbf28b0} fill="#6B828C" />
                              </svg>
                            </div>
                          </button>
                          {openDropdownId !== incident.id && (
                            <span
                              role="tooltip"
                              className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 px-2.5 py-1.5 bg-[#092E3F] text-white text-xs rounded-[8px] whitespace-nowrap pointer-events-none opacity-0 group-hover/more:opacity-100 group-focus-within/more:opacity-100 z-30"
                            >
                              More actions
                            </span>
                          )}

                          {/* Dropdown Menu */}
                          {openDropdownId === incident.id && (
                            <>
                              <div 
                                className="fixed inset-0 z-40" 
                                onClick={() => setOpenDropdownId(null)}
                              />
                              <div className={`absolute right-0 ${dropdownPosition === 'top' ? 'bottom-full mb-1' : 'top-full mt-1'} w-56 bg-white rounded-[8px] shadow-xl border border-[var(--stroke)] py-2 z-50`}>
                                {getRun(incident.id).phase === 'idle' && (
                                  <>
                                    <button
                                      className="w-full px-4 py-2.5 text-left text-sm text-[#092E3F] hover:bg-gray-50 transition-colors flex items-center gap-3"
                                      onClick={() => {
                                        setOpenDropdownId(null);
                                        openIncidentForAnalysis(incident);
                                      }}
                                    >
                                      <Sparkles className="w-4 h-4 text-[#1e7d8f]" />
                                      <span>Analyze</span>
                                    </button>
                                    <div className="my-1 border-t border-gray-100" />
                                  </>
                                )}

                                <button
                                  className="w-full px-4 py-2.5 text-left text-sm text-[#092E3F] hover:bg-gray-50 transition-colors flex items-center gap-3"
                                  onClick={() => {
                                    console.log('Open in AutoTask');
                                    setOpenDropdownId(null);
                                  }}
                                >
                                  <img src={imgAutotaskPng} alt="" className="w-4 h-4 object-cover rounded-[8px]" />
                                  <span>Open in AutoTask</span>
                                </button>

                                <button
                                  className="w-full px-4 py-2.5 text-left text-sm text-[#092E3F] hover:bg-gray-50 transition-colors flex items-center gap-3"
                                  onClick={() => {
                                    console.log('Open in company.Seculyze');
                                    setOpenDropdownId(null);
                                  }}
                                >
                                  <ExternalLink className="w-4 h-4 text-[#092E3F]/60" />
                                  <span>Open in company.Seculyze</span>
                                </button>

                                <div className="my-1 border-t border-gray-100" />
                                
                                <button 
                                  className="w-full px-4 py-2.5 text-left text-sm text-[#092E3F] hover:bg-gray-50 transition-colors flex items-center gap-3"
                                  onClick={() => {
                                    console.log('Discard Attention');
                                    setOpenDropdownId(null);
                                  }}
                                >
                                  <AlertCircle className="w-4 h-4 text-[#092E3F]/60" />
                                  <span>Discard Attention</span>
                                </button>
                                
                                <button 
                                  className="w-full px-4 py-2.5 text-left text-sm text-[#092E3F] hover:bg-gray-50 transition-colors flex items-center gap-3"
                                  onClick={() => {
                                    console.log('Remove from Queue');
                                    setOpenDropdownId(null);
                                  }}
                                >
                                  <Trash2 className="w-4 h-4 text-[#092E3F]/60" />
                                  <span>Remove from Queue</span>
                                </button>

                                <div className="my-1 border-t border-gray-100" />
                                
                                <button 
                                  className="w-full px-4 py-2.5 text-left text-sm text-[#092E3F] hover:bg-gray-50 transition-colors flex items-center gap-3"
                                  onClick={() => {
                                    console.log('Edit');
                                    setOpenDropdownId(null);
                                  }}
                                >
                                  <Edit className="w-4 h-4 text-[#092E3F]/60" />
                                  <span>Edit</span>
                                </button>
                                
                                <button 
                                  className="w-full px-4 py-2.5 text-left text-sm text-[#092E3F] hover:bg-gray-50 transition-colors flex items-center gap-3"
                                  onClick={() => {
                                    console.log('Generate Incident Report');
                                    setOpenDropdownId(null);
                                  }}
                                >
                                  <FileCheck className="w-4 h-4 text-[#092E3F]/60" />
                                  <span>Generate Incident Report</span>
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    </td>
                    )}
                  </tr>
                  {openActionRows.includes(incident.id) && ['ready', 'partial'].includes(getRun(incident.id).phase) && (() => {
                    const actions = getResolveActions(incident);
                    const run = getRun(incident.id);
                    return (
                      <tr key={`${incident.id}-actions`} className="bg-[#fafbfb]">
                        <td colSpan={20} className="px-4 pb-3 pt-0 border-b border-gray-100">
                          <div className="flex justify-end">
                            <div className="w-full max-w-[520px] border border-[var(--stroke)] rounded-[8px] bg-white overflow-hidden">
                              <div className={`${GRID_HEAD} flex items-center justify-between gap-3`}>
                                <span>{FEATURE} recommends {actions.length} action{actions.length !== 1 ? 's' : ''}</span>
                                {/* Every action left that Resolve may take on its own —
                                    reclassifying stays the analyst's call, so it's
                                    never in the batch. Asks once for any playbook
                                    nobody has confirmed for this customer yet. */}
                                {(() => {
                                  const left = actions.filter(a => !a.manualOnly && !run.done.includes(a.id));
                                  if (left.length < 2) return null;
                                  return (
                                    <button
                                      onClick={(e) => { e.stopPropagation(); runAllActions(incident); }}
                                      title={left.map(a => a.label).join(' · ')}
                                      // Secondary, like each row's own button — not the
                                      // one primary thing on the page.
                                      className="shrink-0 px-2.5 py-1 rounded-[8px] text-[11px] font-medium normal-case tracking-normal
                                                 bg-white border border-[var(--stroke)] text-[#092E3F] hover:bg-[#092E3F] hover:text-white transition-colors"
                                    >
                                      Run all {left.length}
                                    </button>
                                  );
                                })()}
                              </div>
                              <div className="divide-y divide-gray-100">
                                {actions.map(a => {
                                  const ran = run.done.includes(a.id);
                                  return (
                                    <div key={a.id} className="flex items-center gap-3 px-3.5 py-2.5">
                                      <span className="flex-1 min-w-0">
                                        <span className="flex items-center gap-2 flex-wrap">
                                          <span className="text-sm font-medium text-[#092E3F]">{a.label}</span>
                                          {a.manualOnly && (
                                            <span className="px-1.5 py-0.5 rounded-[8px] text-[10px] font-medium bg-[#f7efdf] text-[#c07d1e]">
                                              Your decision
                                            </span>
                                          )}
                                          {!a.closes && !a.manualOnly && (
                                            <span className="px-1.5 py-0.5 rounded-[8px] text-[10px] font-medium bg-[#f1f4f5] text-[#5c707a]">
                                              Leaves incident open
                                            </span>
                                          )}
                                        </span>
                                        {a.target && (
                                          <span className="block text-[11px] text-[#6b828c] mt-0.5 truncate">{a.target}</span>
                                        )}
                                      </span>
                                      {ran ? (
                                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2f7d52] shrink-0">
                                          <Check className="w-3.5 h-3.5" />Done
                                        </span>
                                      ) : (
                                        <button
                                          onClick={(e) => { e.stopPropagation(); runAction(incident, a); }}
                                          className="shrink-0 px-2.5 py-1 rounded-[8px] text-[11px] font-medium bg-white border border-[var(--stroke)] text-[#092E3F] hover:bg-[#092E3F] hover:text-white transition-colors"
                                        >
                                          {actionCta(a)}
                                        </button>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })()}
                  </React.Fragment>
                ))
                )}
              </tbody>
            </table>
          </div>

          <Pagination
            page={currentPage}
            pageSize={pageSize}
            total={sortedIncidents.length}
            onPageChange={setCurrentPage}
            onPageSizeChange={setPageSize}
          />
        </div>

        {/* Quick Actions Panel */}
        {selectedIncidents.length > 0 && (
          <div className="fixed bottom-0 left-0 right-0 z-50 animate-in slide-in-from-bottom-5 duration-300">
            <div className="bg-white border-t border-[var(--stroke)] shadow-2xl">
              <div className="max-w-[1400px] mx-auto px-6 py-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-[#2A96A8] text-white flex items-center justify-center">
                        <span className="text-sm">{selectedIncidents.length}</span>
                      </div>
                      <div>
                        <p className="text-sm text-[#092E3F]">
                          <span className="font-medium">{selectedIncidents.length}</span> incident{selectedIncidents.length !== 1 ? 's' : ''} selected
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

                    {/* Quick Action Buttons */}
                    <div className="flex items-center gap-2">
                      <button
                        className="flex items-center gap-2 px-4 py-2 bg-[#092E3F] text-white rounded-[8px] hover:bg-[#092E3F]/90 transition-all text-sm"
                        onClick={() => setActiveQuickAction('assign')}
                      >
                        <UserPlus className="w-4 h-4" />
                        Assign
                      </button>

                      <button
                        className="flex items-center gap-2 px-4 py-2 bg-white border border-[var(--stroke)] text-[#092E3F] rounded-[8px] hover:border-[#2A96A8] hover:text-[#2A96A8] transition-all text-sm"
                        onClick={() => setActiveQuickAction('changeStatus')}
                      >
                        <Edit className="w-4 h-4" />
                        Change Status
                      </button>

                      {/* MSSP only — the single-tenant app has no customer to notify. */}
                      {!workspace.single && (
                      <button
                        className="flex items-center gap-2 px-4 py-2 bg-white border border-[var(--stroke)] text-[#092E3F] rounded-[8px] hover:border-[#2A96A8] hover:text-[#2A96A8] transition-all text-sm"
                        onClick={() => setActiveQuickAction('notify')}
                      >
                        <Bell className="w-4 h-4" />
                        Notify Customer
                      </button>
                      )}

                      <button
                        className="flex items-center gap-2 px-4 py-2 bg-white border border-[var(--stroke)] text-[#092E3F] rounded-[8px] hover:border-[#2A96A8] hover:text-[#2A96A8] transition-all text-sm"
                        onClick={() => setActiveQuickAction('ticket')}
                      >
                        <Ticket className="w-4 h-4" />
                        Create Ticket
                      </button>

                      <button
                        className="flex items-center gap-2 px-4 py-2 bg-white border border-[var(--stroke)] text-[#092E3F] rounded-[8px] hover:border-[#2A96A8] hover:text-[#2A96A8] transition-all text-sm"
                        onClick={() => setActiveQuickAction('playbook')}
                      >
                        <Play className="w-4 h-4" />
                        Run Playbook
                      </button>

                      <button
                        className="flex items-center gap-2 px-4 py-2 bg-[#2A96A8] text-white rounded-[8px] hover:bg-[#237f8e] transition-all text-sm"
                        onClick={() => setShowAnalysisSidebar(true)}
                      >
                        <Sparkles className="w-4 h-4" />
                        Analyse Selected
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

        {/* Assign Modal */}
        {activeQuickAction === 'assign' && (
          <>
            <div 
              className="fixed inset-0 bg-black/50 z-50" 
              onClick={() => setActiveQuickAction(null)}
            />
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
              <div className="bg-white rounded-[8px] shadow-2xl w-full max-w-md animate-in zoom-in-95 duration-200">
                <div className="border-b border-[var(--stroke)] px-6 py-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg text-[#092E3F]">Assign Incidents</h3>
                    <button 
                      onClick={() => setActiveQuickAction(null)}
                      className="p-1 rounded-[8px] hover:bg-gray-100 transition-colors"
                    >
                      <X className="w-5 h-5 text-[#092E3F]/60" />
                    </button>
                  </div>
                  <p className="text-sm text-[#092E3F]/60 mt-1">
                    Assign {selectedIncidents.length} incident{selectedIncidents.length !== 1 ? 's' : ''} to an analyst
                  </p>
                </div>
                <div className="px-6 py-4">
                  <label className="block text-sm text-[#092E3F]/70 mb-2">Select Analyst</label>
                  <select
                    value={assignToAnalyst}
                    onChange={(e) => setAssignToAnalyst(e.target.value)}
                    className="w-full px-4 py-2.5 border border-[var(--stroke)] rounded-[8px] text-[#092E3F] focus:outline-none focus:border-[#2A96A8] transition-colors"
                  >
                    <option value="">Choose an analyst...</option>
                    {availableAnalysts.map(analyst => (
                      <option key={analyst.id} value={analyst.id}>
                        {analyst.name} - {analyst.role}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="border-t border-[var(--stroke)] px-6 py-4 flex items-center justify-end gap-3">
                  <button
                    onClick={() => setActiveQuickAction(null)}
                    className="px-4 py-2 text-sm text-[#092E3F]/70 hover:text-[#092E3F] transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleAssignSubmit}
                    disabled={!assignToAnalyst}
                    className="px-6 py-2 bg-[#2A96A8] text-white rounded-[8px] hover:bg-[#2A96A8]/90 transition-all text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Assign
                  </button>
                </div>
              </div>
            </div>
          </>
        )}

        {/* Close False Positives — confirm with the full list */}
        {isCloseFalsePositivesOpen && (
          <>
            <div
              className="fixed inset-0 bg-black/50 z-50"
              onClick={() => setIsCloseFalsePositivesOpen(false)}
            />
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="close-fp-title"
                className="pointer-events-auto bg-white rounded-[8px] shadow-2xl w-full max-w-xl flex flex-col max-h-[80vh] animate-in zoom-in-95 duration-200"
              >
                <div className="border-b border-[var(--stroke)] px-6 py-4">
                  <div className="flex items-center justify-between">
                    <h3 id="close-fp-title" className="text-lg text-[#092E3F]">Close false positives</h3>
                    <button
                      onClick={() => setIsCloseFalsePositivesOpen(false)}
                      aria-label="Cancel"
                      className="p-1 rounded-[8px] hover:bg-gray-100 transition-colors"
                    >
                      <X className="w-5 h-5 text-[#092E3F]/60" />
                    </button>
                  </div>
                  <p className="text-sm text-[#092E3F]/60 mt-1">
                    {openFalsePositives.length} open incident{openFalsePositives.length !== 1 ? 's were' : ' was'} classified as false positive. Review them before closing.
                  </p>
                </div>

                <ul className="flex-1 overflow-y-auto px-6 py-3 divide-y divide-[var(--stroke)]">
                  {openFalsePositives.map(incident => {
                    const others = allAttentions(incident).filter(a => a !== 'Tuning: False Positive' && a !== 'No Attention');
                    return (
                      <li key={incident.id} className="flex items-center gap-3 py-2.5">
                        <img
                          src={incident.client.logo}
                          alt=""
                          className="w-7 h-7 rounded-full object-cover border border-[var(--stroke)] shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm text-[#092E3F] truncate" title={incident.type}>{incident.type}</p>
                          <p className="text-xs text-[#092E3F]/50 truncate">
                            #{incident.incidentNumber}{workspace.single ? '' : ` · ${incident.client.name}`} · {formatDateTime(incident.created)}
                            {others.length > 0 && (
                              <span className="text-[#092E3F]/70"> · Also {others.join(', ')}</span>
                            )}
                          </p>
                        </div>
                        <span className="shrink-0 px-2 py-0.5 rounded-[4px] bg-gray-100 text-[11px] text-[#092E3F]/70">{incident.status}</span>
                      </li>
                    );
                  })}
                </ul>

                <div className="border-t border-[var(--stroke)] px-6 py-4 flex items-center justify-end gap-3">
                  <button
                    onClick={() => setIsCloseFalsePositivesOpen(false)}
                    className="px-4 py-2 text-sm text-[#092E3F]/70 hover:text-[#092E3F] transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={closeFalsePositives}
                    className="px-6 py-2 bg-[#2A96A8] text-white rounded-[8px] hover:bg-[#2A96A8]/90 transition-all text-sm"
                  >
                    Close {openFalsePositives.length} incident{openFalsePositives.length !== 1 ? 's' : ''}
                  </button>
                </div>
              </div>
            </div>
          </>
        )}

        {/* Change Status Modal */}
        {activeQuickAction === 'changeStatus' && (
          <>
            <div 
              className="fixed inset-0 bg-black/50 z-50" 
              onClick={() => setActiveQuickAction(null)}
            />
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
              <div className="bg-white rounded-[8px] shadow-2xl w-full max-w-md animate-in zoom-in-95 duration-200">
                <div className="border-b border-[var(--stroke)] px-6 py-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg text-[#092E3F]">Change Status & Severity</h3>
                    <button 
                      onClick={() => setActiveQuickAction(null)}
                      className="p-1 rounded-[8px] hover:bg-gray-100 transition-colors"
                    >
                      <X className="w-5 h-5 text-[#092E3F]/60" />
                    </button>
                  </div>
                  <p className="text-sm text-[#092E3F]/60 mt-1">
                    Update {selectedIncidents.length} incident{selectedIncidents.length !== 1 ? 's' : ''}
                  </p>
                </div>
                <div className="px-6 py-4 space-y-4">
                  <div>
                    <label className="block text-sm text-[#092E3F]/70 mb-2">Status</label>
                    <select
                      value={bulkStatus}
                      onChange={(e) => setBulkStatus(e.target.value as IncidentStatus)}
                      className="w-full px-4 py-2.5 border border-[var(--stroke)] rounded-[8px] text-[#092E3F] focus:outline-none focus:border-[#2A96A8] transition-colors"
                    >
                      <option value="New">New</option>
                      <option value="Active">Active</option>
                      <option value="Closed">Closed</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm text-[#092E3F]/70 mb-2">Severity</label>
                    <select
                      value={bulkSeverity}
                      onChange={(e) => setBulkSeverity(e.target.value as SeverityLevel)}
                      className="w-full px-4 py-2.5 border border-[var(--stroke)] rounded-[8px] text-[#092E3F] focus:outline-none focus:border-[#2A96A8] transition-colors"
                    >
                      <option value="Critical">Critical</option>
                      <option value="High">High</option>
                      <option value="Medium">Medium</option>
                      <option value="Low">Low</option>
                    </select>
                  </div>
                </div>
                <div className="border-t border-[var(--stroke)] px-6 py-4 flex items-center justify-end gap-3">
                  <button
                    onClick={() => setActiveQuickAction(null)}
                    className="px-4 py-2 text-sm text-[#092E3F]/70 hover:text-[#092E3F] transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleChangeStatusSubmit}
                    className="px-6 py-2 bg-[#2A96A8] text-white rounded-[8px] hover:bg-[#2A96A8]/90 transition-all text-sm"
                  >
                    Update
                  </button>
                </div>
              </div>
            </div>
          </>
        )}

        {/* Notify Customer Modal */}
        {activeQuickAction === 'notify' && (
          <>
            <div 
              className="fixed inset-0 bg-black/50 z-50" 
              onClick={closeNotifyModal}
            />
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
              <div className="bg-white rounded-[8px] shadow-2xl w-full max-w-2xl animate-in zoom-in-95 duration-200">
                <div className="border-b border-[var(--stroke)] px-6 py-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg text-[#092E3F]">{notifyCustomers.length > 1 ? 'Notify Customers' : 'Notify Customer'}</h3>
                    <button 
                      onClick={closeNotifyModal}
                      className="p-1 rounded-[8px] hover:bg-gray-100 transition-colors"
                    >
                      <X className="w-5 h-5 text-[#092E3F]/60" />
                    </button>
                  </div>
                  <p className="text-sm text-[#092E3F]/60 mt-1">
                    Send notification for {selectedIncidents.length} incident{selectedIncidents.length !== 1 ? 's' : ''}
                    {' to '}{notifyCustomers.map(([c, n], i) => (
                      <span key={c}>{i > 0 && (i === notifyCustomers.length - 1 ? ' and ' : ', ')}<span className="text-[#092E3F]">{c}</span>{notifyCustomers.length > 1 && ` (${n})`}</span>
                    ))}
                  </p>
                  {notifyCustomers.length > 1 && (
                    <p className="text-xs text-[#092E3F]/50 mt-1">Each customer is sent only their own incidents.</p>
                  )}
                </div>
                <div className="px-6 py-4 space-y-4">
                  {/* Notification Method Selection */}
                  <div>
                    <label className="block text-sm text-[#092E3F]/70 mb-3">Notification Method</label>
                    <div className="flex gap-3">
                      <button
                        onClick={() => setNotificationMethod('email')}
                        className={`flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-[8px] border-2 transition-all ${
                          notificationMethod === 'email'
                            ? 'border-[#2A96A8] bg-[#2A96A8]/5 text-[#2A96A8]'
                            : 'border-[var(--stroke)] text-[#092E3F]/60 hover:border-gray-300'
                        }`}
                      >
                        <Mail className="w-5 h-5" />
                        <span className="text-sm font-medium">Email</span>
                      </button>
                      
                      <button
                        onClick={() => setNotificationMethod('sms')}
                        className={`flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-[8px] border-2 transition-all ${
                          notificationMethod === 'sms'
                            ? 'border-[#2A96A8] bg-[#2A96A8]/5 text-[#2A96A8]'
                            : 'border-[var(--stroke)] text-[#092E3F]/60 hover:border-gray-300'
                        }`}
                      >
                        <MessageSquare className="w-5 h-5" />
                        <span className="text-sm font-medium">SMS</span>
                      </button>
                      
                      <button
                        onClick={() => setNotificationMethod('both')}
                        className={`flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-[8px] border-2 transition-all ${
                          notificationMethod === 'both'
                            ? 'border-[#2A96A8] bg-[#2A96A8]/5 text-[#2A96A8]'
                            : 'border-[var(--stroke)] text-[#092E3F]/60 hover:border-gray-300'
                        }`}
                      >
                        <div className="flex items-center gap-1">
                          <Mail className="w-4 h-4" />
                          <MessageSquare className="w-4 h-4" />
                        </div>
                        <span className="text-sm font-medium">Both</span>
                      </button>
                    </div>
                  </div>

                  {/* Message Input */}
                  <div>
                    <label className="block text-sm text-[#092E3F]/70 mb-2">Notification Message</label>
                    <textarea
                      value={notificationMessage}
                      onChange={(e) => setNotificationMessage(e.target.value)}
                      placeholder="Enter your message to the customer..."
                      rows={6}
                      className="w-full px-4 py-3 border border-[var(--stroke)] rounded-[8px] text-[#092E3F] focus:outline-none focus:border-[#2A96A8] transition-colors resize-none"
                    />
                    <p className="text-xs text-[#092E3F]/50 mt-2">
                      {notificationMethod === 'email' && 'This message will be sent to all affected customers via email.'}
                      {notificationMethod === 'sms' && 'This message will be sent to all affected customers via SMS. Keep it concise for better delivery.'}
                      {notificationMethod === 'both' && 'This message will be sent to all affected customers via both email and SMS.'}
                    </p>
                  </div>
                </div>
                <div className="border-t border-[var(--stroke)] px-6 py-4 flex items-center justify-end gap-3">
                  <button
                    onClick={closeNotifyModal}
                    className="px-4 py-2 text-sm text-[#092E3F]/70 hover:text-[#092E3F] transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleNotifyCustomer}
                    disabled={!notificationMessage.trim()}
                    className="px-6 py-2 bg-[#2A96A8] text-white rounded-[8px] hover:bg-[#2A96A8]/90 transition-all text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Send Notification
                  </button>
                </div>
              </div>
            </div>
          </>
        )}

        {/* Create Ticket Modal */}
        {activeQuickAction === 'ticket' && (
          <>
            <div 
              className="fixed inset-0 bg-black/50 z-50" 
              onClick={() => setActiveQuickAction(null)}
            />
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
              <div className="bg-white rounded-[8px] shadow-2xl w-full max-w-md animate-in zoom-in-95 duration-200">
                <div className="border-b border-[var(--stroke)] px-6 py-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg text-[#092E3F]">Create Tickets</h3>
                    <button 
                      onClick={() => setActiveQuickAction(null)}
                      className="p-1 rounded-[8px] hover:bg-gray-100 transition-colors"
                    >
                      <X className="w-5 h-5 text-[#092E3F]/60" />
                    </button>
                  </div>
                  <p className="text-sm text-[#092E3F]/60 mt-1">
                    Create tickets for {selectedIncidents.length} incident{selectedIncidents.length !== 1 ? 's' : ''}
                  </p>
                </div>
                <div className="px-6 py-4">
                  <div className="bg-gray-50 rounded-[8px] p-4 space-y-2">
                    <div className="flex items-center gap-2 text-sm text-[#092E3F]">
                      <Check className="w-4 h-4 text-[#2A96A8]" />
                      <span>Tickets will be created in ConnectWise</span>
                    </div>
                    <div className="flex items-center gap-2 text-sm text-[#092E3F]">
                      <Check className="w-4 h-4 text-[#2A96A8]" />
                      <span>Incident details will be auto-populated</span>
                    </div>
                    <div className="flex items-center gap-2 text-sm text-[#092E3F]">
                      <Check className="w-4 h-4 text-[#2A96A8]" />
                      <span>Customers will be notified automatically</span>
                    </div>
                  </div>
                </div>
                <div className="border-t border-[var(--stroke)] px-6 py-4 flex items-center justify-end gap-3">
                  <button
                    onClick={() => setActiveQuickAction(null)}
                    className="px-4 py-2 text-sm text-[#092E3F]/70 hover:text-[#092E3F] transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleCreateTicket}
                    className="px-6 py-2 bg-[#2A96A8] text-white rounded-[8px] hover:bg-[#2A96A8]/90 transition-all text-sm"
                  >
                    Create Tickets
                  </button>
                </div>
              </div>
            </div>
          </>
        )}

        {/* Run Playbook Modal */}
        {activeQuickAction === 'playbook' && (
          <>
            <div 
              className="fixed inset-0 bg-black/50 z-50" 
              onClick={() => setActiveQuickAction(null)}
            />
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
              <div className="bg-white rounded-[8px] shadow-2xl w-full max-w-lg animate-in zoom-in-95 duration-200">
                <div className="border-b border-[var(--stroke)] px-6 py-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg text-[#092E3F]">Run Playbook</h3>
                    <button 
                      onClick={() => setActiveQuickAction(null)}
                      className="p-1 rounded-[8px] hover:bg-gray-100 transition-colors"
                    >
                      <X className="w-5 h-5 text-[#092E3F]/60" />
                    </button>
                  </div>
                  <p className="text-sm text-[#092E3F]/60 mt-1">
                    Execute automated playbook on {selectedIncidents.length} incident{selectedIncidents.length !== 1 ? 's' : ''}
                  </p>
                </div>
                <div className="px-6 py-4">
                  <label className="block text-sm text-[#092E3F]/70 mb-2">Select Playbook</label>
                  <div className="space-y-2">
                    {availablePlaybooks.map(playbook => (
                      <label
                        key={playbook.id}
                        className={`block p-4 border-2 rounded-[4px] cursor-pointer transition-all ${
                          selectedPlaybook === playbook.id
                            ? 'border-[#2A96A8] bg-[#2A96A8]/5'
                            : 'border-[var(--stroke)] hover:border-[#2A96A8]/50'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <input
                            type="radio"
                            name="playbook"
                            value={playbook.id}
                            checked={selectedPlaybook === playbook.id}
                            onChange={(e) => setSelectedPlaybook(e.target.value)}
                            className="mt-1"
                          />
                          <div className="flex-1">
                            <div className="text-sm text-[#092E3F]">{playbook.name}</div>
                            <div className="text-xs text-[#092E3F]/60 mt-0.5">{playbook.description}</div>
                          </div>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
                <div className="border-t border-[var(--stroke)] px-6 py-4 flex items-center justify-end gap-3">
                  <button
                    onClick={() => setActiveQuickAction(null)}
                    className="px-4 py-2 text-sm text-[#092E3F]/70 hover:text-[#092E3F] transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleRunPlaybook}
                    disabled={!selectedPlaybook}
                    className="px-6 py-2 bg-[#2A96A8] text-white rounded-[8px] hover:bg-[#2A96A8]/90 transition-all text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Run Playbook
                  </button>
                </div>
              </div>
            </div>
          </>
        )}

        {/* Tag Management Modal */}
        {tagModalOpen && selectedIncidentForTags && (
          <>
            <div 
              className="fixed inset-0 bg-black/50 z-50" 
              onClick={() => {
                setTagModalOpen(false);
                setSelectedIncidentForTags(null);
                setNewTag('');
              }}
            />
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
              <div className="bg-white rounded-[8px] shadow-2xl w-full max-w-md animate-in zoom-in-95 duration-200">
                <div className="border-b border-[var(--stroke)] px-6 py-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg text-[#092E3F] flex items-center gap-2">
                      <Tag className="w-5 h-5 text-[#2A96A8]" />
                      Manage Tags
                    </h3>
                    <button 
                      onClick={() => {
                        setTagModalOpen(false);
                        setSelectedIncidentForTags(null);
                        setNewTag('');
                      }}
                      className="p-1 rounded-[8px] hover:bg-gray-100 transition-colors"
                    >
                      <X className="w-5 h-5 text-[#092E3F]/60" />
                    </button>
                  </div>
                  <p className="text-sm text-[#092E3F]/60 mt-1">
                    Add or remove tags for Incident #{incidents.find(i => i.id === selectedIncidentForTags)?.incidentNumber}
                  </p>
                </div>
                
                <div className="px-6 py-4">
                  {/* Current Tags */}
                  <div className="mb-4">
                    <label className="block text-sm text-[#092E3F]/70 mb-2">Current Tags</label>
                    <div className="flex flex-wrap gap-2 min-h-[40px] p-3 bg-gray-50 rounded-[8px]">
                      {(incidents.find(i => i.id === selectedIncidentForTags)?.tags || []).length === 0 ? (
                        <span className="text-sm text-[#092E3F]/40 italic">No tags added yet</span>
                      ) : (
                        (incidents.find(i => i.id === selectedIncidentForTags)?.tags || []).map((tag, idx) => (
                          <span 
                            key={idx}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#2A96A8]/10 text-[#2A96A8] rounded-[8px] text-sm group hover:bg-[#2A96A8]/20 transition-colors"
                          >
                            {tag}
                            <button
                              onClick={() => handleRemoveTag(selectedIncidentForTags, tag)}
                              className="hover:text-red-600 transition-colors"
                              title="Remove tag"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </span>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Add New Tag */}
                  <div>
                    <label className="block text-sm text-[#092E3F]/70 mb-2">Add New Tag</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newTag}
                        onChange={(e) => setNewTag(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && newTag.trim()) {
                            handleAddNewTag();
                          }
                        }}
                        placeholder="Enter tag name..."
                        className="flex-1 px-3 py-2 bg-gray-50 border border-[var(--stroke)] rounded-[8px] text-sm text-[#092E3F] placeholder:text-[#092E3F]/40 focus:outline-none focus:ring-2 focus:ring-[#2A96A8]/20 focus:border-[#2A96A8] transition-all"
                      />
                      <button
                        onClick={handleAddNewTag}
                        disabled={!newTag.trim()}
                        className="px-4 py-2 bg-[#2A96A8] text-white rounded-[8px] hover:bg-[#2A96A8]/90 transition-all text-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                      >
                        <Plus className="w-4 h-4" />
                        Add
                      </button>
                    </div>
                  </div>

                  {/* Popular Tags */}
                  <div className="mt-4">
                    <label className="block text-sm text-[#092E3F]/70 mb-2">Quick Add</label>
                    <div className="flex flex-wrap gap-2">
                      {['Urgent', 'Review', 'Investigation', 'Escalated', 'Monitoring', 'False Positive'].map((tag) => (
                        <button
                          key={tag}
                          onClick={() => {
                            if (selectedIncidentForTags) {
                              handleAddTag(selectedIncidentForTags, tag);
                            }
                          }}
                          disabled={(incidents.find(i => i.id === selectedIncidentForTags)?.tags || []).includes(tag)}
                          className="px-3 py-1.5 border border-[#2A96A8]/30 text-[#2A96A8] rounded-[8px] text-xs hover:bg-[#2A96A8]/10 hover:border-[#2A96A8] transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          {tag}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="border-t border-[var(--stroke)] px-6 py-4 flex items-center justify-end">
                  <button
                    onClick={() => {
                      setTagModalOpen(false);
                      setSelectedIncidentForTags(null);
                      setNewTag('');
                    }}
                    className="px-6 py-2 bg-[#2A96A8] text-white rounded-[8px] hover:bg-[#2A96A8]/90 transition-all text-sm"
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          </>
        )}

        {/* Multi-Incident Analysis Sidebar */}
        {showAnalysisSidebar && selectedIncidents.length > 0 && (
          <MultiIncidentAnalysisSidebar
            incidents={incidents.filter(inc => selectedIncidents.includes(inc.id)).map(inc => ({
              id: inc.id,
              incidentNumber: inc.incidentNumber,
              type: inc.type,
              sentinelSeverity: inc.sentinelSeverity,
              client: { name: inc.client.name },
              status: inc.status,
            }))}
            onClose={() => setShowAnalysisSidebar(false)}
          />
        )}

        {/* Incident Detail Panel */}
        {firstRun && (
          <FirstRunPlaybook
            client={firstRun.client}
            items={firstRun.items}
            confirmLabel={firstRun.label}
            onConfirm={() => { const go = firstRun.then; setFirstRun(null); go(); }}
            onCancel={() => setFirstRun(null)}
            onOpenTable={openPlaybooks}
          />
        )}

        {selectedIncidentDetail && (() => {
          const detail = selectedIncidentDetail;
          const detailRun = getRun(detail.id);
          const detailActions = getResolveActions(detail);
          const list = allAttentions(detail);

          // Incidents (A) uses the new incident panel; (B) keeps the old one
          // so the two can still be compared.
          if (variant === 'stacked') {
            const panel = toPanelIncident({
              id: detail.id,
              incidentNumber: detail.incidentNumber,
              client: detail.client.name,
              type: detail.type,
              created: detail.created,
              entities: detail.entities,
              logs: detail.logs,
              severity: detail.sentinelSeverity,
              status: detail.status,
              attention: detail.attention,
              also: detail.also,
            });
            // One list: for a true positive the panel shows the table's actions.
            const lead = panel.alerts[0];
            const shared = lead?.analysis.verdict === 'TruePositive' ? panelActions(detail, detailActions) : null;
            const panelIncident = shared
              ? { ...panel, alerts: [{ ...lead, analysis: { ...lead.analysis, actions: shared,
                  footerNote: shared.some(a => a.kind === 'contain') ? undefined : lead.analysis.footerNote } }, ...panel.alerts.slice(1)] }
              : panel;
            return (
              <IncidentTriageSidebarV2
                key={detail.id}
                incident={panelIncident}
                doneActions={shared ? detailRun.done : undefined}
                onActionDone={shared ? id => markDone(detail, id) : undefined}
                onActionUndone={shared ? id => markUndone(detail, id) : undefined}
                awaitingVerification={!!shared && detailRun.phase === 'open'}
                onIncidentClosed={() => closeIncident(detail, false)}
                logEntries={panel.logEntries}
                pinId="incidents-main"
                // The table's Resolve state decides where the analysis starts:
                // not run yet, running (start it here too), or finished.
                initialPhase={detailRun.phase === 'idle' || detailRun.phase === 'analyzing' ? 'none' : 'done'}
                autoStart={detailRun.phase === 'analyzing'}
                onAnalyze={() => startAnalysis(detail)}
                onClose={() => setSelectedIncidentDetail(null)}
                onOpenPlaybooks={openPlaybooks}
              />
            );
          }

          return (
          <IncidentDetail
            incident={{
              ...detail,
              incident: detail.incidentNumber,
              severity: detail.sentinelSeverity,
              entities: detail.entities.length,
              attention: [detail.attention],
              tags: detail.tags,
              classification: list.includes('Tuning: False Positive') ? 'FalsePositive' : 'TruePositive',
            }}
            analysisOutcome={detailRun.phase === 'idle' ? undefined : getAnalysisOutcome(detail)}
            // Resolve's state, so the sidebar and the table always agree.
            resolve={{
              feature: FEATURE,
              eta: ANALYSIS_ETA,
              phase: detailRun.phase,
              closedBy: detailRun.closedBy,
              done: detailRun.done,
              log: detailRun.log,
              actions: detailActions.map(a => ({ ...a, cta: actionCta(a) })),
              onAnalyze: () => startAnalysis(detail),
              onRunAction: (id: string) => {
                const a = detailActions.find(x => x.id === id);
                if (a) runAction(detail, a);
              },
              onCloseIncident: () => closeIncident(detail),
              // Variant B also gets bulk execution in the panel; the per-action
              // buttons stay, because the detail view is where detail belongs.
              onRunAll: variant === 'run-all' ? () => runAllActions(detail) : undefined,
              progress: detailRun.progress,
            }}
            onClose={() => setSelectedIncidentDetail(null)}
            onUpdateTags={(incidentId, newTags) => {
              setIncidents(prev => prev.map(inc =>
                inc.id === incidentId ? { ...inc, tags: newTags } : inc
              ));
              if (selectedIncidentDetail) {
                setSelectedIncidentDetail({ ...selectedIncidentDetail, tags: newTags });
              }
            }}
          />
          );
        })()}
      </div>
    </div>
  );
}
