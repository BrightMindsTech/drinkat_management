import { DEFAULT_APP_TIMEZONE } from '@/lib/shifts';
import { combineWeighted, type KpiComponent } from '@/lib/kpi-engine';
import {
  BRANCH_INSPECTION_KIND,
  parseInspectionPayload,
} from '@/lib/qc-branch-inspection';
import { isCustomerComplaintReport, parseComplaintPayload, complaintFilledSlots } from '@/lib/qc-complaints';
import { WAREHOUSE_INSPECTION_KIND, parseWarehouseInspectionPayload } from '@/lib/qc-warehouse-inspection';

/** Branch QC-report month score. Not employee KPI. Not payroll. */
export const BRANCH_QC_MONTH_WEIGHTS = {
  inspections: 50,
  notes: 25,
  complaints: 25,
} as const;

export const NOTE_SEVERITY_PENALTY = {
  low: 4,
  medium: 8,
  high: 15,
  critical: 25,
} as const;

export const COMPLAINT_REPORT_PENALTY = 12;
export const COMPLAINT_SLOT_PENALTY = 6;

export type QcMonthReportKind = 'inspection' | 'complaint' | 'note';

export type QcMonthReportInput = {
  category?: string | null;
  severity?: string | null;
  photosJson?: string | null;
};

export function classifyQcMonthReport(item: QcMonthReportInput): QcMonthReportKind {
  if (isInspectionMonthReport(item)) return 'inspection';
  if (isCustomerComplaintReport({ category: item.category ?? undefined, photosJson: item.photosJson ?? undefined })) {
    return 'complaint';
  }
  return 'note';
}

export function isInspectionMonthReport(item: QcMonthReportInput): boolean {
  const category = item.category ?? '';
  if (category === BRANCH_INSPECTION_KIND || category === WAREHOUSE_INSPECTION_KIND) return true;
  const raw = item.photosJson ?? '';
  if (!raw) return false;
  return Boolean(parseInspectionPayload(raw) || parseWarehouseInspectionPayload(raw) || peekInspectionKind(raw));
}

function peekInspectionKind(raw: string): boolean {
  try {
    const v = JSON.parse(raw) as { kind?: unknown };
    return v?.kind === BRANCH_INSPECTION_KIND || v?.kind === WAREHOUSE_INSPECTION_KIND;
  } catch {
    return false;
  }
}

export function countStoredInspectionItems(photosJson: string | null | undefined): { pass: number; fail: number } | null {
  if (!photosJson) return null;
  const branch = parseInspectionPayload(photosJson);
  if (branch) return countAnswerResults(branch.answers);
  const warehouse = parseWarehouseInspectionPayload(photosJson);
  if (warehouse) return countAnswerResults(warehouse.answers);
  try {
    const v = JSON.parse(photosJson) as { kind?: unknown; answers?: unknown };
    if (v?.kind !== BRANCH_INSPECTION_KIND && v?.kind !== WAREHOUSE_INSPECTION_KIND) return null;
    if (!v.answers || typeof v.answers !== 'object' || Array.isArray(v.answers)) return null;
    return countAnswerResults(v.answers as Record<string, { result?: unknown }>);
  } catch {
    return null;
  }
}

function countAnswerResults(answers: Record<string, { result?: unknown } | undefined>): { pass: number; fail: number } | null {
  let pass = 0;
  let fail = 0;
  for (const row of Object.values(answers)) {
    if (row?.result === 'fail') fail += 1;
    else if (row?.result === 'pass') pass += 1;
  }
  if (pass + fail <= 0) return null;
  return { pass, fail };
}

export function noteSeverityPenalty(severity: string | null | undefined): number {
  const s = String(severity ?? 'medium').toLowerCase();
  if (s === 'low') return NOTE_SEVERITY_PENALTY.low;
  if (s === 'high') return NOTE_SEVERITY_PENALTY.high;
  if (s === 'critical') return NOTE_SEVERITY_PENALTY.critical;
  return NOTE_SEVERITY_PENALTY.medium;
}

export function complaintReportPenalty(item: QcMonthReportInput): number {
  const payload = parseComplaintPayload(item.photosJson ?? undefined);
  const slots = payload ? complaintFilledSlots(payload).length : 0;
  return COMPLAINT_REPORT_PENALTY + slots * COMPLAINT_SLOT_PENALTY;
}

function clampScore(n: number): number {
  return Math.max(0, Math.min(100, n));
}

export function scoreBranchQcMonth(reports: QcMonthReportInput[]): {
  total: number | null;
  usedWeight: number;
  components: KpiComponent[];
  inspectionPass: number;
  inspectionFail: number;
  noteCount: number;
  complaintCount: number;
} {
  let inspectionPass = 0;
  let inspectionFail = 0;
  let notePenalty = 0;
  let noteCount = 0;
  let complaintPenalty = 0;
  let complaintCount = 0;

  for (const item of reports) {
    const kind = classifyQcMonthReport(item);
    if (kind === 'inspection') {
      const counts = countStoredInspectionItems(item.photosJson);
      if (!counts) continue;
      inspectionPass += counts.pass;
      inspectionFail += counts.fail;
      continue;
    }
    if (kind === 'complaint') {
      complaintCount += 1;
      complaintPenalty += complaintReportPenalty(item);
      continue;
    }
    noteCount += 1;
    notePenalty += noteSeverityPenalty(item.severity);
  }

  const inspectionItems = inspectionPass + inspectionFail;
  const components: KpiComponent[] = [
    inspectionItems > 0
      ? {
          key: 'inspections',
          weight: BRANCH_QC_MONTH_WEIGHTS.inspections,
          raw: clampScore((inspectionPass / inspectionItems) * 100),
          status: 'scored',
          evidenceCount: inspectionItems,
        }
      : {
          key: 'inspections',
          weight: BRANCH_QC_MONTH_WEIGHTS.inspections,
          raw: null,
          status: 'not_rated',
          evidenceCount: 0,
        },
    noteCount > 0
      ? {
          key: 'notes',
          weight: BRANCH_QC_MONTH_WEIGHTS.notes,
          raw: clampScore(100 - notePenalty),
          status: 'scored',
          evidenceCount: noteCount,
        }
      : {
          key: 'notes',
          weight: BRANCH_QC_MONTH_WEIGHTS.notes,
          raw: null,
          status: 'not_rated',
          evidenceCount: 0,
        },
    complaintCount > 0
      ? {
          key: 'complaints',
          weight: BRANCH_QC_MONTH_WEIGHTS.complaints,
          raw: clampScore(100 - complaintPenalty),
          status: 'scored',
          evidenceCount: complaintCount,
        }
      : {
          key: 'complaints',
          weight: BRANCH_QC_MONTH_WEIGHTS.complaints,
          raw: null,
          status: 'not_rated',
          evidenceCount: 0,
        },
  ];

  const combined = combineWeighted(components);
  return {
    total: combined.total,
    usedWeight: combined.usedWeight,
    components: combined.components,
    inspectionPass,
    inspectionFail,
    noteCount,
    complaintCount,
  };
}

export function currentQcMonthPeriodKey(now = new Date(), timeZone = DEFAULT_APP_TIMEZONE): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit' }).formatToParts(now);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  return `${year}-${month}`;
}

export function shiftMonthPeriodKey(periodKey: string, delta: number): string {
  const m = /^(\d{4})-(\d{2})$/.exec(periodKey);
  if (!m) return periodKey;
  const idx = Number(m[1]) * 12 + (Number(m[2]) - 1) + delta;
  const year = Math.floor(idx / 12);
  const month = (idx % 12) + 1;
  return `${year}-${String(month).padStart(2, '0')}`;
}
