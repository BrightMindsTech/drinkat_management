import { normalizeUserRole, type AppUserRole } from '@/lib/formVisibility';

/** Keys must exist on `LocaleMessages['nav']`. */
export type DashboardNavLabelKey =
  | 'home'
  | 'teamAccess'
  | 'qc'
  | 'forms'
  | 'reports'
  | 'ratings'
  | 'qcSubmissions'
  | 'myTasks'
  | 'issues'
  | 'kpi'
  | 'qcOverview'
  | 'sopLibrary'
  | 'technicalSupport'
  | 'photoCheck'
  | 'photoReview'
  | 'photoOps'
  | 'qcReports'
  | 'photoArchive'
  | 'broadcast'
  | 'hrNotes'
  | 'branchScore';

export type DashboardNavItem = { href: string; labelKey: DashboardNavLabelKey };

export type DashboardNavFlags = {
  photoRequired?: boolean;
  photoOpsAdmin?: boolean;
  qcReportsInbox?: boolean;
  hrKpiReviewer?: boolean;
};

const base = '/dashboard';

const supportItem: DashboardNavItem = { href: `${base}/support`, labelKey: 'technicalSupport' };
const branchScoreItem: DashboardNavItem = { href: `${base}/branch-score`, labelKey: 'branchScore' };

function withBranchScore(items: DashboardNavItem[]): DashboardNavItem[] {
  if (items.some((i) => i.href === branchScoreItem.href)) return items;
  const next = [...items];
  const kpiIdx = next.findIndex((i) => i.href.endsWith('/kpi'));
  if (kpiIdx >= 0) {
    next.splice(kpiIdx, 0, branchScoreItem);
    return next;
  }
  const supportIdx = next.findIndex((i) => i.href.endsWith('/support'));
  if (supportIdx >= 0) {
    next.splice(supportIdx, 0, branchScoreItem);
    return next;
  }
  next.push(branchScoreItem);
  return next;
}

export function getDashboardNavItems(
  role: string | undefined | null,
  flags: DashboardNavFlags = {}
): DashboardNavItem[] {
  const r = normalizeUserRole(role);
  const items: DashboardNavItem[] = [{ href: base, labelKey: 'home' }];

  if (r === 'owner') {
    items.push(
      { href: `${base}/photo-review`, labelKey: 'photoReview' },
      { href: `${base}/photo-archive`, labelKey: 'photoArchive' },
      { href: `${base}/photo-ops`, labelKey: 'photoOps' },
      { href: `${base}/qc-reports`, labelKey: 'qcReports' },
      { href: `${base}/hr`, labelKey: 'teamAccess' },
      { href: `${base}/kpi`, labelKey: 'kpi' },
      supportItem
    );
    return withBranchScore(items);
  }

  if (r === 'qc') {
    items.push(
      { href: `${base}/photo-review`, labelKey: 'photoReview' },
      { href: `${base}/photo-archive`, labelKey: 'photoArchive' },
      { href: `${base}/qc-reports`, labelKey: 'qcReports' },
      { href: `${base}/kpi`, labelKey: 'kpi' },
      { href: `${base}/broadcast`, labelKey: 'broadcast' },
      supportItem
    );
    return withBranchScore(items);
  }

  if (r === 'manager') {
    items.push(
      { href: `${base}/photo`, labelKey: 'photoCheck' },
      { href: `${base}/qc-reports`, labelKey: 'qcReports' },
      { href: `${base}/kpi`, labelKey: 'kpi' },
      supportItem
    );
    return withBranchScore(items);
  }

  if (r === 'marketing') {
    items.push(supportItem);
    return withBranchScore(items);
  }

  if (r === 'staff' || r === 'assistant_manager') {
    const staffItems: DashboardNavItem[] = flags.hrKpiReviewer
      ? [
          { href: base, labelKey: 'home' },
          { href: `${base}/photo`, labelKey: 'photoCheck' },
        ]
      : [{ href: `${base}/photo`, labelKey: 'photoCheck' }];
    if (flags.photoOpsAdmin) staffItems.push({ href: `${base}/photo-ops`, labelKey: 'photoOps' });
    if (flags.qcReportsInbox) staffItems.push({ href: `${base}/qc-reports`, labelKey: 'qcReports' });
    if (r === 'assistant_manager') staffItems.push({ href: `${base}/issues`, labelKey: 'issues' });
    if (flags.hrKpiReviewer) {
      staffItems.push({ href: `${base}/hr`, labelKey: 'teamAccess' });
      staffItems.push({ href: `${base}/hr-notes`, labelKey: 'hrNotes' });
      staffItems.push({ href: `${base}/photo-archive`, labelKey: 'photoArchive' });
    }
    staffItems.push(
      { href: `${base}/kpi`, labelKey: 'kpi' },
      { href: `${base}/broadcast`, labelKey: 'broadcast' },
      supportItem
    );
    return withBranchScore(staffItems);
  }

  if (flags.photoRequired) {
    items.push({ href: `${base}/photo`, labelKey: 'photoCheck' });
  }
  if (flags.photoOpsAdmin) {
    items.push({ href: `${base}/photo-ops`, labelKey: 'photoOps' });
  }
  if (flags.qcReportsInbox) {
    items.push({ href: `${base}/qc-reports`, labelKey: 'qcReports' });
  }
  if (flags.hrKpiReviewer) {
    items.push({ href: `${base}/hr`, labelKey: 'teamAccess' });
    items.push({ href: `${base}/hr-notes`, labelKey: 'hrNotes' });
    items.push({ href: `${base}/photo-archive`, labelKey: 'photoArchive' });
  }
  items.push(
    { href: `${base}/kpi`, labelKey: 'kpi' },
    { href: `${base}/broadcast`, labelKey: 'broadcast' },
    supportItem
  );
  return withBranchScore(items);
}

/** Branch staff land on photo checks after login. HR / QC keep the apps home. */
export function staffLandsOnPhotoChecks(
  role: string | undefined | null,
  flags: { hrKpiReviewer?: boolean; qcHome?: boolean } = {}
): boolean {
  const r = normalizeUserRole(role);
  if (r !== 'staff' && r !== 'assistant_manager') return false;
  if (flags.hrKpiReviewer || flags.qcHome) return false;
  return true;
}

export function getDashboardShortcutDestinations(
  role: string | undefined | null,
  flags: DashboardNavFlags = {}
): DashboardNavItem[] {
  return getDashboardNavItems(role, flags).filter((x) => x.href !== base);
}

export function isNavActive(pathname: string, href: string): boolean {
  if (href === base) return pathname === base || pathname === `${base}/`;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export type { AppUserRole };
