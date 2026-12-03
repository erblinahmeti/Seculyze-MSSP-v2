import { type FeatureKey, useV2, useV2Markers } from './features';
import { BACKLOG_SWITCHES } from './backlogData';

// ─── V2 tag ──────────────────────────────────────────────────────────────────
//
// A small marker on each part of the interface that only exists in a v2
// switch, so whoever is looking at the prototype can tell what is new without
// a walkthrough. Shown only while that switch is on and "Mark v2 in the app"
// is ticked on the Backlog page — in a v1 demo it is never there.
//
// Purple on purpose: no product element uses it, so it reads as a note on
// the prototype rather than part of the design.

export default function V2Tag({ feature, className = '' }: { feature: FeatureKey; className?: string }) {
  const on = useV2()[feature];
  const markers = useV2Markers();
  if (!on || !markers) return null;
  const name = BACKLOG_SWITCHES[feature]?.title ?? feature;
  return (
    <span
      title={`New in v2 — ${name}. Switch it on or off on the Backlog page.`}
      className={`inline-flex items-center shrink-0 h-4 px-1 rounded-[4px] bg-[#6d4fc2] text-white
                  text-[9px] font-bold tracking-wide leading-none align-middle ${className}`}
    >
      V2
    </span>
  );
}
