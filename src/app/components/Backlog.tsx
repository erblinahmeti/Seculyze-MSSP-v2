import { ArrowRight, Check, ChevronDown, ExternalLink, ListTodo, RotateCcw } from 'lucide-react';
import Switch from './Switch';
import { type FeatureKey, resetFeatures, setFeature, setV2Markers, useV2, useV2Markers } from './features';
import { BACKLOG, BACKLOG_SWITCHES, type BacklogItem, type Status } from './backlogData';

// ─── Backlog ─────────────────────────────────────────────────────────────────
//
// What each feature holds back from the version shipping now, and what comes
// next — with the switches that show a held-back version in the prototype.
//
// Each switch is a v1 / v2 choice rather than an on/off, because the question
// in a review is "which version are we looking at", and the two columns under
// it say what differs. The column of the version showing is the coloured one.
// A small sketch of each version sits above its list, so the difference can
// be seen before it is read.
//
// "Mark v2 in the app" puts a purple V2 tag on every part of the interface
// that only exists in a v2 switch, for walking someone through what is new.

const STATUS: Record<Status, { label: string; cls: string }> = {
  built:  { label: 'Built · behind a switch', cls: 'bg-[#2A96A8]/10 text-[#1e7d8f]' },
  idea:   { label: 'Idea', cls: 'bg-[#eef1f3] text-[#5c707a]' },
  parked: { label: 'Parked', cls: 'bg-[#c07d1e]/10 text-[#9a6418]' },
};

export default function Backlog({ onNavigate }: { onNavigate?: (page: string) => void }) {
  const v2 = useV2();
  const markers = useV2Markers();
  const anyOn = Object.values(v2).some(Boolean);

  return (
    <div className="flex-1 bg-gradient-to-br from-gray-50 to-gray-100 overflow-auto">
      <div className="p-6 max-w-[1100px]">
        <div className="flex items-start justify-between gap-4 mb-6 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-[8px] bg-[#092E3F] flex items-center justify-center shrink-0">
              <ListTodo className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-[#092E3F] text-xl font-semibold">Backlog</h1>
              <p className="text-sm text-[#092E3F]/60">
                What each feature holds back from this version, and what’s next. Switch a version on to see it in the app.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-4 pt-1">
            <Switch on={markers} onChange={() => setV2Markers(!markers)} label="Mark v2 in the app"
              title="Put a V2 tag on every part of the app that only exists in a v2 switch" />
            {anyOn && (
              <button onClick={resetFeatures}
                className="inline-flex items-center gap-1.5 h-8 px-3 bg-white border border-[var(--stroke)] rounded-[4px] text-xs font-medium text-[#092E3F] hover:border-[#2A96A8] transition-colors">
                <RotateCcw className="w-3.5 h-3.5" /> Back to v1
              </button>
            )}
          </div>
        </div>

        <div className="space-y-6">
          {BACKLOG.map(section => (
            <section key={section.feature} className="bg-white border border-[var(--stroke)] rounded-[8px] overflow-hidden">
              <div className="px-5 pt-4 pb-3 border-b border-[var(--stroke)]">
                <h2 className="text-base font-semibold text-[#092E3F]">{section.feature}</h2>
                <p className="text-sm text-[#5c707a] mt-1 max-w-3xl">
                  <span className="font-bold text-[#092E3F]">Now: </span>{section.now}
                </p>
              </div>

              {section.switches.map(key => (
                <VersionSwitch key={key} id={key} on={v2[key]} onNavigate={onNavigate} />
              ))}

              <div className="px-5 pt-4 pb-2">
                <p className="text-[10px] font-medium uppercase tracking-wide text-[#87999f] mb-1">
                  Held back and next · {section.items.length}
                </p>
              </div>
              <div className="pb-2">
                {section.items.map(item => <ItemRow key={item.title} item={item} on={item.flag ? v2[item.flag] : false} />)}
              </div>
            </section>
          ))}
        </div>

        <p className="text-xs text-[#87999f] mt-6">
          Switches are saved in this browser only, so a refresh keeps them. The list itself lives in backlogData.ts.
        </p>
      </div>
    </div>
  );
}

// ─── one version switch ──────────────────────────────────────────────────────

function VersionSwitch({ id, on, onNavigate }: { id: FeatureKey; on: boolean; onNavigate?: (page: string) => void }) {
  const s = BACKLOG_SWITCHES[id];
  const P = PREVIEWS[id];
  return (
    <div className="px-5 py-4 border-b border-[var(--stroke)] bg-[#fafbfb]">
      <div className="flex items-start justify-between gap-4 mb-3">
        <div className="min-w-0">
          <p className="text-sm font-bold text-[#092E3F]">{s.title}</p>
          <p className="text-xs text-[#5c707a] mt-0.5">{s.summary}</p>
        </div>
        <div role="radiogroup" aria-label={`${s.title}: version`} className="flex items-center gap-1 bg-[#eef1f3] rounded-[8px] p-1 shrink-0">
          {([false, true] as const).map(v => (
            <button
              key={String(v)}
              role="radio"
              aria-checked={on === v}
              onClick={() => setFeature(id, v)}
              className={`px-3 py-1 rounded-[4px] text-xs font-medium transition-colors ${
                on === v ? 'bg-white text-[#092E3F] shadow-sm' : 'text-[#092E3F]/60 hover:text-[#092E3F]'
              }`}
            >
              {v ? 'v2' : 'v1'}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <VersionColumn label="v1 · shipping now" active={!on} points={s.v1} preview={P?.v1} />
        <VersionColumn label="v2 · held back" active={on} points={s.v2} preview={P?.v2} />
      </div>

      {onNavigate && (
        <div className="flex items-center gap-4 mt-3 text-xs">
          <span className="text-[#87999f]">See it on</span>
          {s.seeIt.map(l => (
            <button key={l.page} onClick={() => onNavigate(l.page)}
              className="inline-flex items-center gap-1 font-medium text-[#1e7d8f] hover:text-[#092E3F]">
              {l.label} <ArrowRight className="w-3 h-3" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function VersionColumn({ label, active, points, preview }: {
  label: string; active: boolean; points: string[]; preview?: React.ReactNode;
}) {
  return (
    <div className={`rounded-[8px] border p-3 transition-colors ${
      active ? 'border-[#2A96A8] bg-white shadow-sm' : 'border-[var(--stroke)] bg-white/60'
    }`}>
      <p className={`flex items-center gap-1.5 text-[11px] font-medium mb-2 ${active ? 'text-[#1e7d8f]' : 'text-[#87999f]'}`}>
        {active && <Check className="w-3.5 h-3.5" />}
        {label}
        {active && <span className="font-normal text-[#5c707a]">· showing in the app</span>}
      </p>
      {preview && (
        <div className={`mb-3 rounded-[4px] bg-[#f1f4f5] p-2.5 pointer-events-none select-none ${active ? '' : 'opacity-60'}`} aria-hidden>
          {preview}
        </div>
      )}
      <ul className={`space-y-1.5 text-xs leading-5 ${active ? 'text-[#092E3F]' : 'text-[#6b828c]'}`}>
        {points.map(p => (
          <li key={p} className="flex gap-2">
            <span className={`mt-2 w-1 h-1 rounded-full shrink-0 ${active ? 'bg-[#2A96A8]' : 'bg-[#b7c4c9]'}`} />
            <span>{p}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ─── one backlog item ────────────────────────────────────────────────────────

function ItemRow({ item, on }: { item: BacklogItem; on: boolean }) {
  const st = STATUS[item.status];
  return (
    <div className="flex items-start gap-4 px-5 py-2.5 border-t border-gray-100">
      <div className="w-44 shrink-0 pt-0.5 flex flex-col items-start gap-1">
        <span className={`inline-flex px-1.5 py-0.5 rounded-[4px] text-[11px] ${st.cls}`}>{st.label}</span>
        {item.flag && (
          <span className={`text-[11px] ${on ? 'text-[#1e7d8f] font-medium' : 'text-[#87999f]'}`}>
            {on ? 'On — showing in the app' : 'Off'}
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm text-[#092E3F]">{item.title}</p>
        <p className="text-xs text-[#5c707a] mt-0.5 leading-5">{item.detail}</p>
        {item.held && (
          <p className="text-xs text-[#87999f] mt-1 leading-5"><span className="font-medium">Held back because:</span> {item.held}</p>
        )}
      </div>
    </div>
  );
}

// ─── sketches of each version ────────────────────────────────────────────────
//
// Drawn, not the real components: the real ones need an incident and a
// customer behind them, and a sketch can show the one thing that differs
// without everything around it.

const MiniCard = ({ children }: { children: React.ReactNode }) => (
  <div className="rounded-[4px] border border-[var(--stroke)] bg-white px-2.5 py-2 text-[11px] text-[#092E3F]">{children}</div>
);
const MiniBtn = ({ primary, children }: { primary?: boolean; children: React.ReactNode }) => (
  <span className={`inline-flex items-center h-5 px-2 rounded-[4px] text-[10px] ${
    primary ? 'bg-[#092E3F] text-white' : 'border border-[var(--stroke)] text-[#092E3F]'
  }`}>{children}</span>
);

const PREVIEWS: Partial<Record<FeatureKey, { v1: React.ReactNode; v2: React.ReactNode }>> = {
  playbookOnIncident: {
    v1: (
      <MiniCard>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-bold">Revoke user session</p>
            <p className="text-[10px] text-[#092E3F]/60 mt-0.5">
              Playbook <span className="text-[#092E3F]">Nike-Revoke-UserSessions</span>
              <ExternalLink className="inline w-2.5 h-2.5 ml-0.5 -mt-px" /> · Nike’s own ·{' '}
              <span className="font-medium text-[#1e7d8f]">Change</span>
            </p>
          </div>
          <MiniBtn primary>Run</MiniBtn>
        </div>
        <p className="mt-1.5 text-[10px] text-[#87999f]">Change → opens Playbook Mapping</p>
      </MiniCard>
    ),
    v2: (
      <MiniCard>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="font-bold">Revoke user session</p>
            <div className="mt-1 flex items-center gap-1.5">
              <span className="flex-1 flex items-center justify-between h-5 px-1.5 rounded-[4px] border border-[#2A96A8] text-[10px]">
                Nike-Revoke-UserSessions <ChevronDown className="w-2.5 h-2.5 text-[#6b828c]" />
              </span>
              <span className="text-[10px] font-medium text-[#1e7d8f]">Done</span>
            </div>
          </div>
        </div>
        <div className="mt-1.5 px-1.5 py-1 rounded-[4px] bg-[#fafbfb] border border-[var(--stroke)]">
          <p className="text-[10px]">Is that the right one to run?</p>
          <div className="mt-1 flex justify-end gap-1"><MiniBtn>Cancel</MiniBtn><MiniBtn primary>Confirm and run</MiniBtn></div>
        </div>
      </MiniCard>
    ),
  },
};
