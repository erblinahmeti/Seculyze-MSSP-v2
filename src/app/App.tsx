import { useEffect, useState } from 'react';
import { Toaster } from 'sonner@2.0.3';
import Sidebar from './components/Sidebar';
import { WorkspaceProvider, useWorkspace } from './components/WorkspaceContext';
import { SidePanelProvider, useReservedWidth } from './components/SidePanel';
import Dashboard from './components/Dashboard';
import Incidents from './components/Incidents';
import IncidentsBackup from './components/IncidentsBackup';
import IncidentsTriageTest from './components/IncidentsTriageTest';
import Calibrate from './components/Calibrate';
import NoiseReduction from './components/NoiseReduction';
import Configurations from './components/Configurations';
import LogSources from './components/LogSources';
import { FlowsProvider } from './components/FlowsContext';
import AutomationAudit from './components/AutomationAudit';
import ResponseFlowsC from './components/ResponseFlowsC';
import AlertRules from './components/AlertRules';
import Policies from './components/Policies';
import Playbooks from './components/Playbooks';
import Backlog from './components/Backlog';
import DataCollection from './components/DataCollection';
import IngestionBudget from './components/IngestionBudget';
import IngestionAnomalies from './components/IngestionAnomalies';
import IngestionAnomaliesV2 from './components/IngestionAnomaliesV2';
import Reports from './components/Reports';
import Clients from './components/Clients';
import ClientRegistry from './components/ClientRegistry';
import Workflows from './components/Workflows';
import AutomatedReporting from './components/AutomatedReporting';
import ResponseFlows from './components/ResponseFlows';
import ResponseFlowsLoFi from './components/ResponseFlowsLoFi';
import Settings from './components/Settings';
import HelpCenter from './components/HelpCenter';
import Notifications from './components/Notifications';

function App() {
  return (
    <WorkspaceProvider>
      <FlowsProvider>
        <SidePanelProvider>
        <Console />
      </SidePanelProvider>
      </FlowsProvider>
    </WorkspaceProvider>
  );
}

function Console() {
  // A page key may carry a deep-link argument after '?', so one navigate
  // callback can say "open this page, pointed at that". Configurations uses it
  // to hand off a recommendation with its trigger already chosen.
  const [activePage, setActivePage] = useState('dashboard');
  const [page, arg] = activePage.split('?');
  const params = new URLSearchParams(arg ?? '');
  const startTrigger = params.get('trigger') ?? undefined;
  const focus = params.get('focus') ?? undefined;
  // A pinned panel is docked, not floating, so the page gives up the width
  // rather than letting it sit on top of the content.
  const reserved = useReservedWidth();
  // Log Sources is a single-tenant page. Across the book the same question is
  // the Log Sources column on Calibrate Overview, so switching to All tenants
  // while on it lands there rather than on an empty page.
  const { single } = useWorkspace();
  useEffect(() => {
    if (page === 'log-sources' && !single) setActivePage('calibrate-overview');
  }, [page, single]);

  const renderPage = () => {
    switch (page) {
      case 'dashboard':
        return <Dashboard />;
      // Distinct keys, so React remounts instead of reusing the instance: each
      // variant must start from a clean slate rather than inherit actions the
      // facilitator ran on the other one.
      case 'incidents':
        return <Incidents key="incidents-a" variant="stacked" onNavigate={setActivePage} />;
      // Same page, second action-column design, so both can be put in front of
      // users without maintaining a forked copy.
      case 'incidents-b':
        return <Incidents key="incidents-b" variant="run-all" onNavigate={setActivePage} />;
      case 'incidents-backup':
        return <IncidentsBackup />;
      // Test pages for the AI Analysis sidebar redesign; each variant has its
      // own data and sidebar, and distinct keys so nothing carries over.
      case 'incidents-triage':
        return <IncidentsTriageTest key="triage-a" variant="a" />;
      case 'incidents-triage-b':
        return <IncidentsTriageTest key="triage-b" variant="b" />;
      case 'notifications':
        return <Notifications focus={focus} onNavigate={setActivePage} />;
      case 'calibrate-overview':
        return <Calibrate onNavigate={setActivePage} />;
      case 'log-sources':
        return <LogSources onNavigate={setActivePage} />;
      case 'noise-reduction':
        return <NoiseReduction />;
      case 'configurations':
        return <Configurations onNavigate={setActivePage} />;
      case 'automation-audit':
        return <AutomationAudit />;
      case 'playbooks':
        return <Playbooks />;
      case 'backlog':
        return <Backlog onNavigate={setActivePage} />;
      case 'alert-rules':
        return <AlertRules />;
      case 'data-collection':
        return <DataCollection />;
      case 'ingestion-anomalies':
        return <IngestionAnomalies />;
      case 'ingestion-anomalies-v2':
        return <IngestionAnomaliesV2 />;
      case 'ingestion-budget':
        return <IngestionBudget />;
      case 'client-registry':
        return <ClientRegistry />;
      case 'onboard-client':
        return <Workflows />;
      case 'automated-reporting':
        return <AutomatedReporting />;
      case 'response-flows':
        return <ResponseFlows onNavigate={setActivePage} />;
      case 'response-flows-c':
        return <ResponseFlowsC onNavigate={setActivePage} startTrigger={startTrigger as any} />;
      case 'response-flows-lofi':
        return <ResponseFlowsLoFi />;
      case 'settings':
        return <Settings />;
      case 'help-center':
        return <HelpCenter />;
      default:
        return <Dashboard />;
    }
  };

  return (
    <div className="flex h-screen bg-gradient-to-br from-gray-50 to-gray-100">
      {/* Dismissable, because a toast you can only wait out is a toast that
          sits in front of what you were doing. The ones that carry an Undo run
          longer on purpose, so the close button matters most there. */}
      <Toaster
        position="top-right"
        closeButton
        toastOptions={{
          style: {
            background: 'white',
            border: '1px solid #2A96A8',
            color: '#092E3F',
          },
          className: 'toast',
          classNames: {
            closeButton:
              'bg-white border-[var(--stroke)] text-[#6b828c] hover:text-[#092E3F] hover:border-[#2A96A8]',
          },
          duration: 3000,
        }}
      />
      <Sidebar activeItem={page} onNavigate={setActivePage} />
      {/* No transition on this margin. `transition-[margin]` resolved to a
          0s animation that nonetheless held the computed value at 0, so a
          pinned panel docked but the page never gave up the width and the
          two overlapped. Correct layout beats an animation. */}
      <div className="flex-1 min-w-0 flex" style={{ marginRight: reserved }}>
        {renderPage()}
      </div>
    </div>
  );
}

export default App;