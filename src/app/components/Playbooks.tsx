import { useState } from 'react';
import { BookOpen } from 'lucide-react';
import PlaybookMapping from './PlaybookMapping';
import { takeRequestedPlaybooks } from './playbookInstalls';
import { useWorkspace } from './WorkspaceContext';

// ─── Playbook Mapping: which playbook each action runs, per customer ────────
//
// Its own page under Automation, not a tab of Automated Response Flow: the
// mapping is used by automations, by the incidents table and by the incident
// panel alike, so it belongs to none of them. An incident’s "Open
// Playbook Mapping" lands here, opened at that action.

export default function Playbooks() {
  const [initialAction] = useState(() => takeRequestedPlaybooks());
  const { single, tenant } = useWorkspace();

  return (
    <div className="flex-1 bg-gradient-to-br from-gray-50 to-gray-100 overflow-auto">
      <div className="p-6">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-[8px] bg-[#092E3F] flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-[#092E3F] text-xl font-semibold">Playbook Mapping</h1>
            <p className="text-sm text-[#092E3F]/60">
              {single && tenant ? 'Which playbook each action runs in your Sentinel.' : 'Which playbook each action runs, for every customer.'}
            </p>
          </div>
        </div>

        <PlaybookMapping initialAction={initialAction} />
      </div>
    </div>
  );
}
