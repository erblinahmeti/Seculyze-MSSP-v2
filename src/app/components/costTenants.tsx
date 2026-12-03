import { TENANTS } from './tenants';
import { useWorkspace } from './WorkspaceContext';
import { Building2 } from 'lucide-react';
import { MenuButton } from './Toolbar';

// ─── Per-tenant cost data ────────────────────────────────────────────────────
//
// The Cost pages were written against one workspace, so their mock rows are
// one customer's log sources. Across the book every row has to belong to
// someone — a silent SigninLogs or a budget breach means nothing until it says
// whose — so each page now generates a variant of its hand-written sources per
// tenant from these helpers.
//
// The home tenant keeps the hand-written figures exactly, so the single-tenant
// page reads the way it always did. Everyone else is the same estate resized
// to a deterministic scale, which keeps the fleet believable without sixty
// copies of the same numbers, and keeps every figure stable across reloads.

/** The tenant whose figures are the hand-written originals — the default single tenant. */
export const HOME_TENANT = TENANTS[0];

/** A stable 0–1 number for a key. Same key, same number, every render. */
export function unit(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

/** How big a tenant's estate is next to the home tenant's: 1 for the home tenant, 0.3–1.4 for the rest. */
export function tenantScale(tenant: string): number {
  if (tenant === HOME_TENANT) return 1;
  return Math.round((0.3 + unit(`scale:${tenant}`) * 1.1) * 100) / 100;
}

/** A tenant name as it would appear in a domain or a NetBIOS name. */
export const tenantSlug = (tenant: string) => tenant.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Round a resized figure to something a person would have typed. */
export function roundNice(n: number): number {
  if (n >= 1000) return Math.round(n / 100) * 100;
  if (n >= 100) return Math.round(n / 10) * 10;
  return Math.round(n);
}

/**
 * The hand-written copy is one customer's: a nordwind.dk domain, dollar and
 * GB/day figures sized to that estate. This rewrites it for the tenant it now
 * belongs to, so a finding never quotes another customer's numbers. "Your
 * workspace" is left alone — see inScope.
 */
export function retext(text: string, tenant: string, scale = 1): string {
  const slug = tenantSlug(tenant);
  return text
    .replace(/nordwind/g, slug)
    .replace(/NORDWIND/g, slug.toUpperCase())
    .replace(/\$([\d,]+)/g, (_, n: string) =>
      '$' + roundNice(Number(n.replace(/,/g, '')) * scale).toLocaleString('en-US'))
    .replace(/(\d+) GB\/day/g, (_, n: string) => `${Math.round(Number(n) * scale)} GB/day`);
}

/**
 * Single-tenant and MSSP are two separate products sharing one prototype. In a
 * single workspace the customer has never heard of any other tenant, so copy
 * stays "your workspace". Only across the book does it name whose — there,
 * "your workspace" on a page of sixty would mean nobody's.
 */
export function inScope(text: string, tenant: string, single: boolean): string {
  return single ? text : text.replace(/your workspace/g, `${tenant}'s workspace`);
}

/** The tenants that actually have rows, in the console's usual tenant order. */
export function tenantsIn<T>(rows: T[], tenantOf: (row: T) => string): string[] {
  const present = new Set(rows.map(tenantOf));
  return TENANTS.filter(t => present.has(t));
}

/** "1 tenant", "3 tenants". */
export const tenantsLabel = (n: number) => `${n} tenant${n === 1 ? '' : 's'}`;

/**
 * The tenant filter every Cost page shows across the book. Only offered in
 * "All clients" — in one tenant's workspace there is nothing to choose. The
 * toolbar's own menu button, with a search, so it matches every other filter.
 */
export function TenantSelect({ value, onChange, tenants }: {
  value: string;
  onChange: (tenant: string) => void;
  tenants: string[];
}) {
  return (
    <MenuButton
      label="Tenant"
      icon={Building2}
      value={value}
      onChange={onChange}
      searchable
      options={[{ value: 'all', label: 'All tenants' }, ...tenants.map(t => ({ value: t, label: t }))]}
    />
  );
}

/**
 * A tenant's name, across the book, as a way into that tenant. Clicking it
 * switches to that tenant's single-tenant view and stays on the same page —
 * "show me Nike's Data Collection" without going via the workspace picker.
 * Stops the click there, so a row it sits in doesn't open or expand too.
 */
export function TenantLink({ tenant, className = '' }: { tenant: string; className?: string }) {
  const { setTenant } = useWorkspace();
  return (
    <button
      type="button"
      onClick={e => { e.stopPropagation(); setTenant(tenant); }}
      title={`Open ${tenant}’s workspace`}
      className={`max-w-full truncate text-left hover:underline underline-offset-2 transition-colors ${className}`}
    >
      {tenant}
    </button>
  );
}
