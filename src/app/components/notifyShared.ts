import { Bell, ShieldAlert, TrendingUp, Wallet } from 'lucide-react';
import type { NotifySection } from './notifyRules';

// ─── shared by both Notifications designs ────────────────────────────────────
// The sections and the input rules are the same whichever way the page is laid
// out, so V1 (by trigger) and V2 (columns) read them from here.

export interface Section {
  id: NotifySection;
  icon: typeof Bell;
  title: string;
  description: string;
}

export const SECTIONS: Section[] = [
  {
    id: 'incident',
    icon: ShieldAlert,
    title: 'Incidents',
    description: 'When Seculyze classifies an incident, who hears about it.',
  },
  {
    id: 'budget',
    icon: Wallet,
    title: 'Ingestion Budget',
    description: 'When a log source is heading past its budget, or already has.',
  },
  {
    id: 'anomaly',
    icon: TrendingUp,
    title: 'Ingestion Anomalies',
    description: 'When the anomaly detector sees a spike, or a source goes quiet.',
  },
];


// ─── validation ──────────────────────────────────────────────────────────────

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const isPhone = (v: string) => /^\+?[\d\s()-]+$/.test(v) && v.replace(/\D/g, '').length >= 7;

export const KIND_META = {
  email: {
    placeholder: 'name@company.com',
    invalid: 'That doesn’t look like an e-mail address.',
    valid: (v: string) => EMAIL_RE.test(v),
    // Pasting a list from a mail client is the common case.
    split: (v: string) => v.split(/[,;\s]+/),
  },
  sms: {
    placeholder: '+45 1234 5678',
    invalid: 'Use a phone number with country code.',
    valid: isPhone,
    split: (v: string) => v.split(/[,;]+/),
  },
} as const;

export type PersonKind = keyof typeof KIND_META;
