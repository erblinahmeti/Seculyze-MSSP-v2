import { useState } from 'react';
import { toast } from 'sonner@2.0.3';
import { CheckCircle2, Ticket, Loader2 } from 'lucide-react';
import SidePanel from '../SidePanel';
import { itsmLogo } from '../itsm';
import { ChangeHistory, type ChangeEntry } from '../ChangeHistory';
import { useWorkspace } from '../WorkspaceContext';
import {
  SettingsCard, SectionHeader, Field, SaveBar, ConfirmDialog, InfoTip,
  BTN_PRIMARY, BTN_SECONDARY, BTN_SMALL, BTN_GHOST, INPUT, CURRENT_USER, now, useScoped,
} from './parts';

// ─── 3rd party apps ──────────────────────────────────────────────────────────
//
// The ticketing systems Seculyze can open tickets in. A connected app's card
// lists what it is connected with — secrets fully masked, IDs partly — with
// Edit and Disconnect; an app that isn't connected says what it does and
// offers Connect. Connect / Edit open the same side panel, with that app's
// own fields.

type AppKey = 'Jira' | 'Autotask' | 'Xurrent';

/** How a value shows on the card: in full, partly masked, or fully masked. */
type Mask = 'none' | 'partial' | 'full';

interface AppDef {
  key: AppKey;
  blurb: string;
  fields: { id: string; label: string; placeholder: string; mask: Mask; hint?: string }[];
}

const APPS: AppDef[] = [
  {
    key: 'Jira',
    blurb: 'Open Jira issues from Sentinel incidents and keep their status in sync.',
    fields: [
      { id: 'email', label: 'Email', placeholder: 'secops@yourcompany.com', mask: 'none' },
      { id: 'token', label: 'API Token', placeholder: 'Paste the API token', mask: 'full', hint: 'Create one in your Atlassian account under Security → API tokens.' },
      { id: 'domain', label: 'Domain', placeholder: 'yourcompany.atlassian.net', mask: 'none' },
      { id: 'project', label: 'Project Key', placeholder: 'SEC', mask: 'partial' },
    ],
  },
  {
    key: 'Autotask',
    blurb: 'Create Autotask PSA tickets for incidents, in the queue you choose.',
    fields: [
      { id: 'username', label: 'Username', placeholder: 'api-user@yourcompany.com', mask: 'none' },
      { id: 'company', label: 'Company ID', placeholder: '0000000', mask: 'partial' },
      { id: 'queue', label: 'Queue ID', placeholder: '0000000', mask: 'partial' },
      { id: 'secret', label: 'Secret', placeholder: 'Paste the API secret', mask: 'full' },
      { id: 'code', label: 'Integration Code', placeholder: 'Paste the integration code', mask: 'full' },
    ],
  },
  {
    key: 'Xurrent',
    blurb: 'Raise Xurrent requests from incidents and route them to a service instance.',
    fields: [
      { id: 'token', label: 'API Token', placeholder: 'Paste the personal access token', mask: 'full' },
      { id: 'account', label: 'Account', placeholder: 'yourcompany-it', mask: 'none' },
      { id: 'instance', label: 'Service Instance ID', placeholder: '000', mask: 'none' },
    ],
  },
];

const masked = (v: string, mask: Mask) =>
  mask === 'full' ? '*'.repeat(16)
    : mask === 'partial' ? `${v.slice(0, Math.min(3, Math.ceil(v.length / 2)))}*****`
    : v;

interface Connection { values: Record<string, string>; by: string; at: string }

export function ThirdPartyAppsSection() {
  const ws = useWorkspace();
  const scoped = useScoped();
  // Mock connections: the MSSP has all three; a standalone company its own Jira.
  const [all, setAll] = useState<Record<string, Partial<Record<AppKey, Connection>>>>({});
  const scopeKey = ws.single ? `tenant:${ws.tenant}` : 'mssp';
  const jira = (domain: string): Connection => ({
    values: { email: `secops@${domain}`, token: 'atl-token', domain: `${domain.replace('.com', '')}-team.atlassian.net`, project: 'SOC' },
    by: `it-admin@${domain}`, at: '2026-09-12T10:30:00',
  });
  const conns: Partial<Record<AppKey, Connection>> = all[scopeKey] ?? (ws.single
    ? { Jira: jira(scoped.domain) }
    : {
        Jira: jira('seculyze.com'),
        Autotask: { values: { username: 'api-user@seculyze.com', company: '2974318', queue: '2961180', secret: 'at-secret', code: 'at-code' }, by: 'kristian@seculyze.com', at: '2026-10-02T09:12:00' },
        Xurrent: { values: { token: 'xr-token', account: 'seculyze-it', instance: '286' }, by: 'kristian@seculyze.com', at: '2026-10-20T15:44:00' },
      });
  const setConns = (fn: (c: Partial<Record<AppKey, Connection>>) => Partial<Record<AppKey, Connection>>) =>
    setAll(a => ({ ...a, [scopeKey]: fn(conns) }));
  const [open, setOpen] = useState<AppKey | null>(null);
  const [confirm, setConfirm] = useState<AppKey | null>(null);

  const disconnect = (k: AppKey) => {
    setConns(prev => { const n = { ...prev }; delete n[k]; return n; });
    setConfirm(null);
    setOpen(null);
    toast.success(`${k} disconnected`);
  };

  return (
    <SettingsCard id="apps">
      <SectionHeader title="3rd party apps" />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {APPS.map(app => {
          const c = conns[app.key];
          const logo = itsmLogo(app.key);
          return (
            <div key={app.key} className="border border-[var(--stroke)] rounded-[8px] flex flex-col overflow-hidden">
              <div className="flex items-center gap-2.5 px-4 py-3 border-b border-gray-100 bg-[#fafbfb]">
                <span className="w-8 h-8 rounded-[4px] border border-gray-100 bg-white flex items-center justify-center shrink-0 overflow-hidden">
                  {logo ? <img src={logo} alt="" className="w-5 h-5 object-contain" /> : <Ticket className="w-4 h-4 text-[#87999f]" />}
                </span>
                <span className="text-sm font-semibold text-[#092E3F] flex-1">{app.key}</span>
                <InfoTip label={`About ${app.key}`}><p>{app.blurb}</p></InfoTip>
              </div>

              <div className="px-4 py-3 flex-1">
                {c ? (
                  <dl className="space-y-1.5 text-sm">
                    {app.fields.map(f => (
                      <div key={f.id} className="flex gap-1.5 min-w-0">
                        <dt className="text-[#6b828c] shrink-0">{f.label}:</dt>
                        <dd className="text-[#092E3F] truncate" title={f.mask === 'none' ? c.values[f.id] : undefined}>
                          {masked(c.values[f.id] ?? '', f.mask)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p className="text-xs text-[#6b828c] leading-5">
                    <span className="block text-[11px] text-[#87999f] mb-1">Not connected</span>
                    {app.blurb}
                  </p>
                )}
              </div>

              <div className="px-4 pb-4 flex justify-end gap-2">
                {c ? (
                  <>
                    <button onClick={() => setOpen(app.key)} className={BTN_SMALL}>Edit</button>
                    <button onClick={() => setConfirm(app.key)} className={BTN_SMALL}>Disconnect</button>
                  </>
                ) : (
                  <button onClick={() => setOpen(app.key)} className={BTN_SMALL}>Connect</button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {open && (
        <ConnectPanel
          key={open}
          app={APPS.find(a => a.key === open)!}
          existing={conns[open]}
          onClose={() => setOpen(null)}
          onSave={values => {
            setConns(prev => ({ ...prev, [open]: { values, by: scoped.me, at: now() } }));
            toast.success(conns[open] ? `${open} updated` : `${open} connected`);
            setOpen(null);
          }}
          onDisconnect={() => setConfirm(open)}
        />
      )}
      <ConfirmDialog
        open={confirm !== null}
        title={`Disconnect ${confirm}?`}
        body="New incidents can't be ticketed there until you connect it again. Existing tickets stay as they are."
        confirmLabel="Disconnect"
        onConfirm={() => confirm && disconnect(confirm)}
        onCancel={() => setConfirm(null)}
      />
    </SettingsCard>
  );
}

function ConnectPanel({ app, existing, onClose, onSave, onDisconnect }: {
  app: AppDef;
  existing?: Connection;
  onClose: () => void;
  onSave: (values: Record<string, string>) => void;
  onDisconnect: () => void;
}) {
  const [values, setValues] = useState<Record<string, string>>(existing?.values ?? {});
  const [testing, setTesting] = useState(false);
  const [tested, setTested] = useState(!!existing);
  const complete = app.fields.every(f => (values[f.id] ?? '').trim());

  const test = () => {
    setTesting(true);
    setTimeout(() => { setTesting(false); setTested(true); toast.success(`Connected to ${app.key}`); }, 700);
  };

  return (
    <SidePanel
      id="settings-connect-app"
      open
      onClose={onClose}
      width={480}
      header={
        <>
          <p className="text-white text-base font-semibold">{existing ? `Edit ${app.key}` : `Connect ${app.key}`}</p>
          <p className="text-white/60 text-xs mt-0.5">{app.blurb}</p>
        </>
      }
      footer={
        <div className="px-5 py-3 border-t border-[var(--stroke)] flex items-center gap-2 bg-white">
          {existing && (
            <button onClick={onDisconnect} className="mr-auto px-3 py-2 text-sm text-[#c0392b] rounded-[4px] hover:bg-[#fbeeec] transition-colors">
              Disconnect
            </button>
          )}
          <button onClick={onClose} className={`${BTN_GHOST} ${existing ? '' : 'ml-auto'}`}>Cancel</button>
          <button onClick={() => onSave(values)} disabled={!complete || !tested} className={BTN_PRIMARY}>
            {existing ? 'Save' : 'Connect'}
          </button>
        </div>
      }
    >
      <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
        {app.fields.map(f => (
          <Field key={f.id} label={f.label} hint={f.hint}>
            <input
              type={f.mask === 'full' ? 'password' : 'text'}
              autoComplete="off"
              value={values[f.id] ?? ''}
              onChange={e => { setValues(v => ({ ...v, [f.id]: e.target.value })); setTested(false); }}
              placeholder={f.placeholder}
              className={INPUT}
            />
          </Field>
        ))}
        <div className="flex items-center gap-3 pt-1">
          <button onClick={test} disabled={!complete || testing} className={BTN_SECONDARY}>
            {testing && <Loader2 className="w-4 h-4 animate-spin" />} Test connection
          </button>
          {tested && !testing && (
            <span className="inline-flex items-center gap-1 text-xs text-[#1e7d8f]"><CheckCircle2 className="w-3.5 h-3.5" /> Connection works</span>
          )}
          {!tested && complete && !testing && <span className="text-xs text-[#87999f]">Test before you save.</span>}
        </div>
      </div>
    </SidePanel>
  );
}

// ─── Sentinel incident tagging ───────────────────────────────────────────────
//
// The tags Seculyze writes on the Sentinel incidents it classifies, so they
// can be filtered and automated on in Sentinel. One card per classification:
// the checkbox says whether Seculyze tags it at all, the field what the tag
// says. A change applies to incidents tagged from then on, never rewrites old
// ones, and goes into the change history like any other setting.

type TagKey = 'tp' | 'ti-high' | 'ti-medium' | 'ti-low';
interface TagSetting { on: boolean; tag: string }

const TAGS: { key: TagKey; label: string; fallback: string }[] = [
  { key: 'tp',        label: 'True Positive',        fallback: 'Seculyze-TruePositive' },
  { key: 'ti-high',   label: 'Threat Intel: High',   fallback: 'Seculyze-TI-High' },
  { key: 'ti-medium', label: 'Threat Intel: Medium', fallback: 'Seculyze-TI-Medium' },
  { key: 'ti-low',    label: 'Threat Intel: Low',    fallback: 'Seculyze-TI-Low' },
];

const tagError = (key: TagKey, all: Record<TagKey, TagSetting>) => {
  if (!all[key].on) return null;
  const v = all[key].tag.trim();
  if (!v) return 'A tag is required.';
  if (v.length > 50) return 'Keep it to 50 characters.';
  if (/[,;]/.test(v)) return "Commas and semicolons aren't allowed.";
  if (TAGS.some(t => t.key !== key && all[t.key].on && all[t.key].tag.trim().toLowerCase() === v.toLowerCase())) return 'Each classification needs its own tag.';
  return null;
};

export function IncidentTaggingSection() {
  const scoped = useScoped();
  const [saved, setSaved] = useState<Record<TagKey, TagSetting>>({
    'tp':        { on: true,  tag: 'Seculyze-TruePositive' },
    'ti-high':   { on: true,  tag: 'Seculyze-TI-Critical' },
    'ti-medium': { on: false, tag: 'Seculyze-TI-Medium' },
    'ti-low':    { on: true,  tag: 'Seculyze-TI-Low' },
  });
  const [draft, setDraft] = useState(saved);
  const [history, setHistory] = useState<ChangeEntry[]>([
    { change: 'Threat Intel: Medium tagging turned off', by: 'lena.hoff@seculyze.com', at: '2026-11-18T14:05:00' },
    { change: 'Threat Intel: High tag changed from Seculyze-TI-High to Seculyze-TI-Critical', by: 'lena.hoff@seculyze.com', at: '2026-11-04T10:22:00' },
  ]);

  const set = (k: TagKey, patch: Partial<TagSetting>) => setDraft(d => ({ ...d, [k]: { ...d[k], ...patch } }));
  const errors = Object.fromEntries(TAGS.map(t => [t.key, tagError(t.key, draft)])) as Record<TagKey, string | null>;
  const changes = TAGS.flatMap(t => {
    const a = saved[t.key], b = draft[t.key], tag = b.tag.trim();
    const out: string[] = [];
    if (a.on !== b.on) out.push(`${t.label} tagging turned ${b.on ? 'on' : 'off'}`);
    if (tag !== a.tag && b.on) out.push(`${t.label} tag changed from ${a.tag} to ${tag}`);
    return out;
  });
  const dirty = TAGS.some(t => draft[t.key].on !== saved[t.key].on || draft[t.key].tag.trim() !== saved[t.key].tag);
  const valid = TAGS.every(t => !errors[t.key]);

  const save = () => {
    const at = now();
    setHistory(h => [...changes.map(change => ({ change, by: CURRENT_USER.email, at })), ...h]);
    const next = Object.fromEntries(TAGS.map(t => {
      const d = draft[t.key];
      // A cleared field on a tag that's switched off keeps the last tag.
      return [t.key, { on: d.on, tag: d.tag.trim() || saved[t.key].tag }];
    })) as Record<TagKey, TagSetting>;
    setSaved(next);
    setDraft(next);
    toast.success('Incident tags saved', { description: 'Changes apply to incidents classified from now on.' });
  };

  return (
    <SettingsCard id="tagging">
      <SectionHeader
        title="Sentinel incident tagging"
        info={<p>When Seculyze classifies a Sentinel incident, it adds the tag for that classification, so you can filter, report and run automation rules on it in Sentinel. Untick one to stop tagging it. Changes affect incidents tagged from then on — existing incidents keep their tag.</p>}
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {TAGS.map(t => {
          const { on, tag } = draft[t.key];
          const err = errors[t.key];
          const id = `tag-${t.key}`;
          return (
            <div key={t.key} className="border border-[var(--stroke)] rounded-[8px] p-4">
              <div className="flex items-center justify-between gap-3 mb-3">
                <label htmlFor={`${id}-on`} className={`text-sm font-medium cursor-pointer ${on ? 'text-[#092E3F]' : 'text-[#87999f]'}`}>
                  {t.label}
                </label>
                <input
                  id={`${id}-on`}
                  type="checkbox"
                  checked={on}
                  onChange={e => set(t.key, { on: e.target.checked })}
                  aria-label={`Tag ${t.label} incidents`}
                  className="w-4 h-4 shrink-0 cursor-pointer accent-[#2A96A8]"
                />
              </div>
              <input
                id={id}
                value={tag}
                onChange={e => set(t.key, { tag: e.target.value })}
                disabled={!on}
                placeholder={t.fallback}
                aria-label={`Tag for ${t.label}`}
                aria-invalid={!!err}
                className={`${INPUT} disabled:cursor-not-allowed ${err ? 'border-[#c0392b] focus:border-[#c0392b]' : ''}`}
              />
              {err && <p className="text-[11px] text-[#c0392b] mt-1">{err}</p>}
            </div>
          );
        })}
      </div>
      <SaveBar
        dirty={dirty}
        valid={valid}
        onSave={save}
        onDiscard={() => setDraft(saved)}
        note="Unsaved changes · apply to new incidents only"
      />
      {history.length > 0 && (
        <div className="mt-4 space-y-1.5">
          <ChangeHistory entries={scoped.entries(history)} />
        </div>
      )}
    </SettingsCard>
  );
}
