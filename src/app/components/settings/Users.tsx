import { useMemo, useState } from 'react';
import { toast } from 'sonner@2.0.3';
import { Pencil, Trash2, UserPlus, Search, Copy, ExternalLink } from 'lucide-react';
import SidePanel from '../SidePanel';
import { useWorkspace } from '../WorkspaceContext';
import { TABLE_SHELL, TABLE_HEAD, TABLE_TH, TABLE_BODY, TABLE_ROW, TABLE_TD } from '../tableStyles';
import { formatDateTime } from '../dates';
import {
  SettingsCard, SectionHeader, Field, ConfirmDialog, initials,
  BTN_PRIMARY, BTN_GHOST, INPUT, LABEL,
} from './parts';

// ─── User management ─────────────────────────────────────────────────────────
//
// Who can sign in, and what they can do. The MSSP console and a standalone
// tenant each have their own people, so the list is kept per workspace and a
// single tenant never sees the MSSP's staff.

type Role = 'Admin' | 'Analyst' | 'Viewer';

const ROLES: { role: Role; blurb: string }[] = [
  { role: 'Admin', blurb: 'Everything an analyst can do, plus settings, licences and users.' },
  { role: 'Analyst', blurb: 'Works incidents, tunes alert rules and changes configurations.' },
  { role: 'Viewer', blurb: 'Sees everything, changes nothing.' },
];

const ROLE_STYLE: Record<Role, string> = {
  Admin: 'bg-[#092E3F] text-white',
  Analyst: 'bg-[#e5f2f4] text-[#1e7d8f]',
  Viewer: 'bg-[#eef1f3] text-[#5c707a]',
};

interface User { id: string; name: string; email: string; role: Role }

const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, '');

function seed(domain: string, mssp: boolean): User[] {
  const people: [string, string, Role][] = mssp
    ? [
        ['John Doe', 'john.doe', 'Admin'],
        ['Kristian Holm', 'kristian', 'Admin'],
        ['Lena Hoff', 'lena.hoff', 'Analyst'],
        ['Sam Ortiz', 'sam.ortiz', 'Analyst'],
        ['Mia Schulz', 'mia.schulz', 'Analyst'],
        ['Jonas Berg', 'jonas.berg', 'Viewer'],
      ]
    : [
        ['John Doe', 'john.doe', 'Admin'],
        ['Anna Lind', 'anna.lind', 'Analyst'],
        ['Peter Madsen', 'peter.madsen', 'Analyst'],
        ['IT Service Desk', 'it-admin', 'Viewer'],
      ];
  return people.map(([name, local, role], i) => ({
    id: `usr_${(0x3fa2c1 + i * 7919 + domain.length * 131).toString(16)}`,
    name,
    email: `${local}@${domain}`,
    role,
  }));
}

const newId = () => `usr_${Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0')}`;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function UserManagementSection() {
  const ws = useWorkspace();
  const scopeKey = ws.single ? `tenant:${ws.tenant}` : 'mssp';
  const domain = ws.single ? `${slug(ws.tenant ?? 'company')}.com` : 'seculyze.com';
  // One list per workspace, created the first time it is viewed.
  const [lists, setLists] = useState<Record<string, User[]>>({});
  const users = lists[scopeKey] ?? seed(domain, !ws.single);
  const me = users[0];
  const setUsers = (fn: (u: User[]) => User[]) => setLists(l => ({ ...l, [scopeKey]: fn(l[scopeKey] ?? seed(domain, !ws.single)) }));

  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<User | 'new' | null>(null);
  const [deleting, setDeleting] = useState<User | null>(null);
  const needle = q.trim().toLowerCase();
  const rows = useMemo(() => users.filter(u => !needle || `${u.name} ${u.email} ${u.role} ${u.id}`.toLowerCase().includes(needle)), [users, needle]);
  const admins = users.filter(u => u.role === 'Admin').length;

  return (
    <SettingsCard id="users">
      <SectionHeader
        title="User management"
        description={`${users.length} user${users.length === 1 ? '' : 's'} can sign in to ${ws.single ? 'your workspace' : 'the MSSP console'}.`}
        right={
          <button onClick={() => setEditing('new')} className={BTN_PRIMARY}>
            <UserPlus className="w-4 h-4" /> Create user
          </button>
        }
      />
      {users.length > 6 && (
        <div className="relative w-64 mb-3">
          <Search className="w-3.5 h-3.5 text-[#092E3F]/40 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search users…" className={`${INPUT} pl-8 py-1.5`} />
        </div>
      )}
      <div className={TABLE_SHELL}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px]">
            <thead className={TABLE_HEAD}>
              <tr>
                <th className={TABLE_TH}>Name</th>
                <th className={TABLE_TH}>Email</th>
                <th className={TABLE_TH}>Role</th>
                <th className={TABLE_TH}>ID</th>
                <th className={`${TABLE_TH} text-right`}>Actions</th>
              </tr>
            </thead>
            <tbody className={TABLE_BODY}>
              {rows.length === 0 && (
                <tr><td colSpan={5} className={`${TABLE_TD} text-[#6b828c]`}>No users match.</td></tr>
              )}
              {rows.map(u => {
                const isMe = u.id === me.id;
                const lastAdmin = u.role === 'Admin' && admins === 1;
                const noDelete = isMe ? "You can't delete your own account." : lastAdmin ? 'Keep at least one admin.' : null;
                return (
                  <tr key={u.id} className={TABLE_ROW}>
                    <td className={TABLE_TD}>
                      <div className="flex items-center gap-2.5">
                        <span className="w-7 h-7 rounded-full bg-[#2A96A8]/15 text-[#1e7d8f] text-[11px] font-semibold flex items-center justify-center shrink-0">
                          {initials(u.name)}
                        </span>
                        <span className="font-medium">{u.name}</span>
                        {isMe && <span className="text-[11px] text-[#87999f]">You</span>}
                      </div>
                    </td>
                    <td className={`${TABLE_TD} text-[#092E3F]/80`}>{u.email}</td>
                    <td className={TABLE_TD}>
                      <span className={`inline-block px-2 py-0.5 rounded-[4px] text-[11px] font-medium ${ROLE_STYLE[u.role]}`}>{u.role}</span>
                    </td>
                    <td className={`${TABLE_TD} text-[#6b828c]`}>
                      <button
                        onClick={() => { navigator.clipboard?.writeText(u.id).catch(() => {}); toast('User ID copied'); }}
                        title="Copy ID"
                        className="inline-flex items-center gap-1 hover:text-[#092E3F]"
                      >
                        {u.id} <Copy className="w-3 h-3 opacity-60" />
                      </button>
                    </td>
                    <td className={`${TABLE_TD} text-right`}>
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => setEditing(u)}
                          title={`Edit ${u.name}`}
                          aria-label={`Edit ${u.name}`}
                          className="w-8 h-8 inline-flex items-center justify-center rounded-[4px] text-[#6b828c] hover:bg-[#f1f4f5] hover:text-[#092E3F]"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setDeleting(u)}
                          disabled={!!noDelete}
                          title={noDelete ?? `Delete ${u.name}`}
                          aria-label={`Delete ${u.name}`}
                          className="w-8 h-8 inline-flex items-center justify-center rounded-[4px] text-[#6b828c] hover:bg-[#fbeeec] hover:text-[#c0392b] disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-[#6b828c] disabled:cursor-not-allowed"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <UserPanel
          key={editing === 'new' ? 'new' : editing.id}
          user={editing === 'new' ? null : editing}
          domain={domain}
          taken={users.filter(u => editing === 'new' || u.id !== editing.id).map(u => u.email.toLowerCase())}
          lockRole={editing !== 'new' && ((editing.id === me.id) || (editing.role === 'Admin' && admins === 1))}
          onClose={() => setEditing(null)}
          onSave={u => {
            if (editing === 'new') {
              setUsers(list => [...list, { ...u, id: newId() }]);
              toast.success(`${u.name} created`, { description: `An invitation was sent to ${u.email}.` });
            } else {
              setUsers(list => list.map(x => (x.id === editing.id ? { ...x, ...u } : x)));
              toast.success(`${u.name} updated`);
            }
            setEditing(null);
          }}
        />
      )}
      <ConfirmDialog
        open={deleting !== null}
        title={`Delete ${deleting?.name}?`}
        body={<>{deleting?.email} loses access straight away. This can't be undone — you'd have to create the user again.</>}
        confirmLabel="Delete user"
        onConfirm={() => {
          if (!deleting) return;
          setUsers(list => list.filter(u => u.id !== deleting.id));
          toast.success(`${deleting.name} deleted`);
          setDeleting(null);
        }}
        onCancel={() => setDeleting(null)}
      />
    </SettingsCard>
  );
}

function UserPanel({ user, domain, taken, lockRole, onClose, onSave }: {
  user: User | null;
  domain: string;
  taken: string[];
  lockRole: boolean;
  onClose: () => void;
  onSave: (u: Omit<User, 'id'>) => void;
}) {
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [role, setRole] = useState<Role>(user?.role ?? 'Analyst');
  const [touched, setTouched] = useState(false);

  const nameErr = !name.trim() ? 'Enter a name.' : null;
  const emailErr = !email.trim() ? 'Enter an email.'
    : !EMAIL.test(email.trim()) ? "That isn't a valid email."
    : taken.includes(email.trim().toLowerCase()) ? 'A user with this email already exists.' : null;
  const valid = !nameErr && !emailErr;

  const submit = () => {
    setTouched(true);
    if (valid) onSave({ name: name.trim(), email: email.trim(), role });
  };

  return (
    <SidePanel
      id="settings-user"
      open
      onClose={onClose}
      width={460}
      header={
        <>
          <p className="text-white text-base font-semibold">{user ? `Edit ${user.name}` : 'Create user'}</p>
          <p className="text-white/60 text-xs mt-0.5">{user ? user.id : "They'll get an email invitation to sign in."}</p>
        </>
      }
      footer={
        <div className="px-5 py-3 border-t border-[var(--stroke)] flex items-center justify-end gap-2 bg-white">
          <button onClick={onClose} className={BTN_GHOST}>Cancel</button>
          <button onClick={submit} className={BTN_PRIMARY}>{user ? 'Save' : 'Create user'}</button>
        </div>
      }
    >
      <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
        <Field label="Full name" error={touched ? nameErr : null}>
          <input value={name} onChange={e => setName(e.target.value)} placeholder="Jane Smith" className={INPUT} autoFocus />
        </Field>
        <Field label="Email" error={touched ? emailErr : null}>
          <input value={email} onChange={e => setEmail(e.target.value)} placeholder={`jane.smith@${domain}`} className={INPUT} />
        </Field>
        <fieldset>
          <legend className={LABEL}>Role</legend>
          {lockRole && <p className="text-[11px] text-[#87999f] -mt-1 mb-2">{user?.role === 'Admin' ? "This role can't change: keep at least one admin, and you can't demote yourself." : ''}</p>}
          <div className="space-y-2">
            {ROLES.map(r => (
              <label
                key={r.role}
                className={`flex items-start gap-3 px-3 py-2.5 border rounded-[4px] cursor-pointer transition-colors ${
                  role === r.role ? 'border-[#2A96A8] bg-[#f3f9fa]' : 'border-[var(--stroke)] hover:border-[#2A96A8]/50'
                } ${lockRole && role !== r.role ? 'opacity-40 pointer-events-none' : ''}`}
              >
                <input type="radio" name="role" checked={role === r.role} onChange={() => setRole(r.role)} disabled={lockRole} className="mt-0.5 accent-[#2A96A8]" />
                <span>
                  <span className="block text-sm font-medium text-[#092E3F]">{r.role}</span>
                  <span className="block text-xs text-[#6b828c]">{r.blurb}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>
    </SidePanel>
  );
}

// ─── App info ────────────────────────────────────────────────────────────────

const APP = { version: '2.14.0', build: '2026.12.11-4f2a9c1', released: '2026-12-11T09:00:00', region: 'EU · Denmark' };

export function AppInfoSection() {
  return (
    <SettingsCard id="app-info">
      <SectionHeader
        title="App info"
        className="mb-3"
        right={
          <a href="#" onClick={e => e.preventDefault()} className={BTN_GHOST}>Release notes <ExternalLink className="w-3.5 h-3.5" /></a>
        }
      />
      <dl className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          ['Version', APP.version],
          ['Build', APP.build],
          ['Released', formatDateTime(APP.released).split(',')[0]],
          ['Hosting region', APP.region],
        ].map(([k, v]) => (
          <div key={k}>
            <dt className="text-[11px] uppercase tracking-wide text-[#6b828c]">{k}</dt>
            <dd className="text-sm text-[#092E3F] mt-0.5">{v}</dd>
          </div>
        ))}
      </dl>
    </SettingsCard>
  );
}
