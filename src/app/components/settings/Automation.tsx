import { useState } from 'react';
import { toast } from 'sonner@2.0.3';
import Switch from '../Switch';
import { ChangeHistory, type ChangeEntry } from '../ChangeHistory';
import { SettingsCard, SectionHeader, CURRENT_USER, now, useScoped } from './parts';

// ─── Automation switches ─────────────────────────────────────────────────────
//
// Three on/off behaviours, each its own card so the page's section nav can
// point at it. Each keeps the shared change history, like LLM Alert Analysis.

interface Toggle { on: boolean; history: ChangeEntry[] }

const entry = (on: boolean, by: string, at: string): ChangeEntry => ({ change: on ? 'Enabled' : 'Disabled', by, at });

function useToggle(initial: Toggle, name: string) {
  const [t, setT] = useState(initial);
  const set = (on: boolean) => setT(prev => ({ on, history: [entry(on, CURRENT_USER.email, now()), ...prev.history] }));
  const flip = () => {
    const was = t.on;
    set(!was);
    toast.success(`${name} ${was ? 'disabled' : 'enabled'}`, { action: { label: 'Undo', onClick: () => set(was) }, duration: 6000 });
  };
  return [t, flip] as const;
}

/**
 * A section with one switch, laid out as the setting it controls: the section
 * title names the feature (with the why in its info tip), the box inside names
 * the choice and what it does, with the switch beside it.
 */
function ToggleCard({ id, title, info, setting, description, toggle, onFlip }: {
  id: string;
  title: string;
  info: React.ReactNode;
  setting: string;
  description: React.ReactNode;
  toggle: Toggle;
  onFlip: () => void;
}) {
  const history = useScoped().entries(toggle.history);
  return (
    <SettingsCard id={id}>
      <SectionHeader title={title} info={info} />
      <div className="flex items-start justify-between gap-6 border border-[var(--stroke)] rounded-[8px] px-4 py-3.5 max-w-[720px]">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-[#092E3F]">{setting}</h3>
          <p className="text-xs text-[#6b828c] mt-1 leading-5">{description}</p>
        </div>
        <div className="shrink-0 pt-0.5">
          <Switch on={toggle.on} onChange={onFlip} title={setting} />
        </div>
      </div>
      {history.length > 0 && (
        <div className="mt-4 space-y-1.5">
          <ChangeHistory entries={history} />
        </div>
      )}
    </SettingsCard>
  );
}

export function NoiseReductionMultiAlertSection() {
  const [t, flip] = useToggle({ on: true, history: [entry(true, 'kristian@seculyze.com', '2026-09-18T11:40:00')] }, 'Multi-alert incidents');
  return (
    <ToggleCard
      id="nr-multi-alert"
      title="Noise reduction for multi-alert incidents"
      info={<p>When enabled, your noise reduction rules can act on fusion, multi-stage, and multi-alert incidents — including closing them once all associated alerts have been classified as false positive by the ML and matched to an active noise reduction rule. These incident types are designed to detect complex, correlated attack patterns, so we don't recommend enabling this in most environments. Use only if you fully understand the implications for your security coverage.</p>}
      setting="Include multi-alert incidents"
      description="Allow fusion, multi-stage, and other multi-alert incidents to be handled by your noise reduction rules. By default these incident types are excluded."
      toggle={t}
      onFlip={flip}
    />
  );
}

export function AutoUpdateRulesSection() {
  const [t, flip] = useToggle({ on: false, history: [] }, 'Automatic Microsoft rule updates');
  return (
    <ToggleCard
      id="auto-update"
      title="Auto-update alert rules"
      info={<p>When enabled, updates that Microsoft publishes to an alert rule are applied automatically — without waiting for manual review or any further confirmation. Turn this off if you prefer to review and apply each rule update yourself.</p>}
      setting="Automatically apply Microsoft rule updates"
      description="When Microsoft publishes an update to an alert rule, apply it automatically instead of waiting for manual review."
      toggle={t}
      onFlip={flip}
    />
  );
}

export function QuickCloseSection() {
  const [t, flip] = useToggle({
    on: true,
    history: [
      entry(true, 'sam.ortiz@seculyze.com', '2026-11-21T14:05:00'),
      entry(false, 'lena.hoff@seculyze.com', '2026-10-30T08:47:00'),
    ],
  }, 'Quick-close for multi-stage incidents');
  return (
    <ToggleCard
      id="quick-close"
      title="Quick-close for multi-stage incidents"
      info={<p>When enabled, multi-stage incidents can be quick-closed directly from the incident table and from Threat Analysis. Multi-stage incidents correlate several related alerts, so closing them in one action means the individual alerts are not reviewed separately. Leave this off if you want these incidents to always be reviewed manually.</p>}
      setting="Allow quick-closing multi-stage incidents"
      description="Allow fusion, multi-stage, and other multi-alert incidents to be quick-closed from the incident table and Threat Analysis. By default these incident types cannot be quick-closed."
      toggle={t}
      onFlip={flip}
    />
  );
}
