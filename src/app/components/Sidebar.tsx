import { useState } from 'react';
import { useWorkspace } from './WorkspaceContext';
import imgSeculyzeLogo from 'figma:asset/f059048282c6434b0ecb2f73ac4a8d51c0755afb.png';
import imgAvatarPlaceholder from 'figma:asset/4d26c05510cc56873f23d8c51c85578f89b6402d.png';
import { 
  LayoutDashboard, 
  AlertTriangle, 
  Gauge, 
  Volume2,
  SlidersHorizontal,
  ScrollText, 
  Bell,
  Database, 
  TrendingUp, 
  Wallet, 
  Users, 
  UserPlus, 
  FileText,
  Settings,
  HelpCircle,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Workflow,
  BookOpen,
  ListTodo
} from 'lucide-react';

type MenuItem = {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  id: string;
  badge?: number;
  /**
   * Keeps the entry out of the nav without deleting it. The route and the page
   * still exist and still work — flip this off to bring the item back.
   */
  hidden?: boolean;
};

type MenuSection = {
  title?: string;
  items: MenuItem[];
};
import WorkspaceSwitcher from './WorkspaceSwitcher';

interface SidebarProps {
  activeItem: string;
  onNavigate: (id: string) => void;
}

function MenuItemComponent({ 
  icon: Icon, 
  label, 
  isActive, 
  onClick,
  isCollapsed,
  badge
}: { 
  icon: React.ComponentType<{ className?: string }>; 
  label: string; 
  isActive: boolean;
  onClick: () => void;
  isCollapsed: boolean;
  badge?: number;
}) {
  return (
    <button
      onClick={onClick}
      className={`
        group relative w-full flex items-center gap-3 px-3 py-2.5 rounded-[8px] transition-all duration-300
        ${isActive 
          ? 'bg-[#2A96A8] text-white shadow-lg shadow-[#2A96A8]/30' 
          : 'text-white/60 hover:bg-white/10 hover:text-white'
        }
        ${isCollapsed ? 'justify-center' : ''}
      `}
      title={isCollapsed ? label : undefined}
    >
      <Icon className={`${isCollapsed ? 'w-5 h-5' : 'w-5 h-5'} shrink-0 transition-transform group-hover:scale-110`} />
      
      {!isCollapsed && (
        <>
          <span className="flex-1 text-left text-sm">{label}</span>
          {badge && (
            <span className={`px-2 py-0.5 rounded-[8px] text-xs ${isActive ? 'bg-white/20' : 'bg-[#2A96A8]'} text-white`}>
              {badge}
            </span>
          )}
        </>
      )}
      
      {/* Tooltip for collapsed state */}
      {isCollapsed && (
        <div className="absolute left-full ml-2 px-3 py-1.5 bg-white text-[#092E3F] text-sm rounded-[8px] opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 whitespace-nowrap z-50 shadow-xl">
          {label}
          {badge && (
            <span className="ml-2 px-1.5 py-0.5 rounded-[8px] bg-[#2A96A8] text-white text-xs">
              {badge}
            </span>
          )}
        </div>
      )}
    </button>
  );
}

function SectionTitle({ title, isCollapsed }: { title?: string; isCollapsed: boolean }) {
  if (!title || isCollapsed) return null;
  
  return (
    <div className="px-3 mt-8 mb-3 first:mt-0">
      <span className="text-xs uppercase tracking-wider text-white/40">
        {title}
      </span>
    </div>
  );
}

export default function Sidebar({ activeItem, onNavigate }: SidebarProps) {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const { single } = useWorkspace();

  const menuSections: MenuSection[] = [
    {
      items: [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'incidents', label: 'Incidents (A)', icon: AlertTriangle, badge: 3 },
        { id: 'incidents-b', label: 'Incidents (B)', icon: AlertTriangle },
        // The AI triage test pages, parked now that Incidents (A) has the new
        // incident panel. Set hidden to false to put them back in the nav.
        { id: 'incidents-triage', label: 'Incidents (AI Triage)', icon: AlertTriangle, hidden: true },
        { id: 'incidents-triage-b', label: 'Incidents (AI Triage B)', icon: AlertTriangle, hidden: true },
        // Parked, not retired — the frozen pre-Resolve snapshot. Set hidden to
        // false (or drop the flag) to put it back in the nav.
        { id: 'incidents-backup', label: 'Incidents (Backup)', icon: AlertTriangle, hidden: true },
        { id: 'notifications', label: 'Notifications', icon: Bell },
      ],
    },
    {
      title: 'Tuning',
      items: [
        { id: 'calibrate-overview', label: 'Calibrate Overview', icon: Gauge },
        { id: 'alert-rules', label: 'Alert Rules', icon: Volume2 },
        // One workspace's sources only — across the book it is a column on
        // Calibrate Overview, whose row menu opens this for that tenant.
        { id: 'log-sources', label: 'Log Sources', icon: Database, hidden: !single },
        { id: 'noise-reduction', label: 'Noise Reduction', icon: Volume2 },
        { id: 'configurations', label: 'Configurations', icon: SlidersHorizontal },
      ],
    },
    {
      title: 'Cost & Analytics',
      items: [
        { id: 'data-collection', label: 'Data Collection', icon: Database },
        { id: 'ingestion-anomalies', label: 'Ingestion Anomalies', icon: TrendingUp },
        { id: 'ingestion-anomalies-v2', label: 'Ingestion Anomalies (B)', icon: TrendingUp },
        { id: 'ingestion-budget', label: 'Ingestion Budget', icon: Wallet },
      ],
    },
    {
      title: 'Clients',
      // MSSP only. The single-tenant app is one company with no clients.
      items: [
        { id: 'client-registry', label: 'Client Registry', icon: Users, hidden: single },
        { id: 'onboard-client', label: 'Onboard Client', icon: UserPlus, hidden: single },
      ],
    },
    {
      title: 'Automation',
      items: [
        // Version C is the final one. The A–E comparison page and the lo-fi
        // sketch are parked; set hidden to false to put them back in the nav.
        { id: 'response-flows', label: 'Response Flows', icon: Workflow, hidden: true },
        { id: 'response-flows-c', label: 'Automated Response Flow', icon: Workflow },
        { id: 'response-flows-lofi', label: 'Response Flows (Lo-fi)', icon: Workflow, hidden: true },
        { id: 'playbooks', label: 'Playbook Mapping', icon: BookOpen },
        { id: 'automation-audit', label: 'Automation Audit', icon: ScrollText },
        { id: 'automated-reporting', label: 'Automated Reporting', icon: FileText },
      ],
    },
    {
      // Not part of the product: what each version holds back, and the
      // switches that show the next version in this prototype.
      title: 'Prototype',
      items: [
        { id: 'backlog', label: 'Backlog', icon: ListTodo },
      ],
    },
  ];

  return (
    <div 
      className={`
        h-screen bg-[#092E3F] flex flex-col shadow-2xl relative transition-all duration-300
        ${isCollapsed ? 'w-20' : 'w-64'}
      `}
    >
      {/* Header with Logo */}
      <div className={`px-6 py-6 flex items-center ${isCollapsed ? 'justify-center' : 'justify-between'}`}>
        {!isCollapsed ? (
          <>
            <img 
              src={imgSeculyzeLogo} 
              alt="Seculyze" 
              className="h-8 w-auto"
            />
            <button
              onClick={() => setIsCollapsed(!isCollapsed)}
              className="w-8 h-8 rounded-[8px] bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-all duration-200"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </>
        ) : (
          <div className="relative group">
            <img 
              src={imgSeculyzeLogo} 
              alt="Seculyze" 
              className="h-8 w-auto cursor-pointer transition-opacity duration-200 group-hover:opacity-0"
            />
            <button
              onClick={() => setIsCollapsed(!isCollapsed)}
              className="absolute inset-0 flex items-center justify-center w-8 h-8 rounded-[8px] bg-white/10 hover:bg-white/20 text-white opacity-0 group-hover:opacity-100 transition-all duration-200"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Which workspace the whole console is about. */}
      <WorkspaceSwitcher isCollapsed={isCollapsed} />


      {/* Navigation Menu */}
      <div className="flex-1 overflow-y-auto px-3 py-2 scrollbar-thin scrollbar-thumb-white/20 scrollbar-track-transparent">
        <nav className="space-y-2">
          {menuSections.map((section, index) => {
            const items = section.items.filter(item => !item.hidden);
            // Hiding the last item in a section would otherwise leave its
            // heading floating above nothing.
            if (items.length === 0) return null;
            return (
            <div key={index} className={section.title ? 'mb-6' : ''}>
              <SectionTitle title={section.title} isCollapsed={isCollapsed} />
              <div className="space-y-1">
                {items.map((item) => (
                  <MenuItemComponent
                    key={item.id}
                    icon={item.icon}
                    label={item.label}
                    isActive={activeItem === item.id}
                    onClick={() => onNavigate(item.id)}
                    isCollapsed={isCollapsed}
                    badge={item.badge}
                  />
                ))}
              </div>
            </div>
            );
          })}
        </nav>
      </div>

      {/* User Profile Section */}
      <div className="p-3 border-t border-white/10">
        {!isCollapsed ? (
          <div className="space-y-2">
            {/* User Profile Card */}
            <div className="p-3 rounded-[8px] bg-white/5 hover:bg-white/10 transition-all duration-200 cursor-pointer group">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full overflow-hidden ring-2 ring-[#2A96A8]/50 shrink-0">
                  <img 
                    src={imgAvatarPlaceholder} 
                    alt="User" 
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-white text-sm truncate">John Doe</p>
                  <p className="text-white/50 text-xs truncate">Admin</p>
                </div>
                <LogOut className="w-4 h-4 text-white/50 opacity-0 group-hover:opacity-100 transition-opacity" />
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex gap-2">
              <button
                onClick={() => onNavigate('settings')}
                className="flex-1 p-2.5 rounded-[8px] bg-white/5 hover:bg-white/10 text-white/70 hover:text-white transition-all duration-200 flex items-center justify-center gap-2"
                title="Settings"
              >
                <Settings className="w-4 h-4" />
                <span className="text-xs">Settings</span>
              </button>
              <button
                onClick={() => onNavigate('help-center')}
                className="flex-1 p-2.5 rounded-[8px] bg-white/5 hover:bg-white/10 text-white/70 hover:text-white transition-all duration-200 flex items-center justify-center gap-2"
                title="Help"
              >
                <HelpCircle className="w-4 h-4" />
                <span className="text-xs">Help</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {/* Collapsed User Avatar */}
            <button className="relative group w-full flex justify-center">
              <div className="w-10 h-10 rounded-full overflow-hidden ring-2 ring-[#2A96A8]/50 hover:ring-[#2A96A8] transition-all duration-200">
                <img 
                  src={imgAvatarPlaceholder} 
                  alt="User" 
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="absolute left-full ml-2 px-3 py-2 bg-[#092E3F] text-white text-sm rounded-[8px] opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 whitespace-nowrap z-50 shadow-xl border border-[var(--stroke)]/10">
                <p className="font-medium">John Doe</p>
                <p className="text-xs text-white/50">Admin</p>
              </div>
            </button>
            
            {/* Collapsed Action Buttons */}
            <button
              onClick={() => onNavigate('settings')}
              className="relative group w-full p-2.5 rounded-[8px] bg-white/5 hover:bg-white/10 text-white/70 hover:text-white transition-all duration-200 flex items-center justify-center"
              title="Settings"
            >
              <Settings className="w-4 h-4" />
              <div className="absolute left-full ml-2 px-3 py-1.5 bg-[#092E3F] text-white text-sm rounded-[8px] opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 whitespace-nowrap z-50 shadow-xl border border-[var(--stroke)]/10">
                Settings
              </div>
            </button>

            <button
              onClick={() => onNavigate('help-center')}
              className="relative group w-full p-2.5 rounded-[8px] bg-white/5 hover:bg-white/10 text-white/70 hover:text-white transition-all duration-200 flex items-center justify-center"
              title="Help"
            >
              <HelpCircle className="w-4 h-4" />
              <div className="absolute left-full ml-2 px-3 py-1.5 bg-[#092E3F] text-white text-sm rounded-[8px] opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 whitespace-nowrap z-50 shadow-xl border border-[var(--stroke)]/10">
                Help Center
              </div>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}