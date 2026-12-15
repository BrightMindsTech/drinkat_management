import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireSession } from '@/lib/session';
import { withApiErrors } from '@/lib/api-route-error';
import { kpiPeriodInstantBounds, monthPeriodKey, resolveKpiPeriod } from '@/lib/kpi-compute';
import { scoreBranchQcMonth, shiftMonthPeriodKey } from '@/lib/qc-branch-month-score';

export const GET = withApiErrors(async function GET(req: NextRequest) {
  await requireSession();
  const requested = new URL(req.url).searchParams.get('periodKey') ?? 'month';
  const resolved = resolveKpiPeriod(requested);
  const periodKey = /^\d{4}-\d{2}$/.test(resolved.periodKey) ? resolved.periodKey : monthPeriodKey();
  const bounds = kpiPeriodInstantBounds(periodKey);
  if (!bounds) return Response.json({ error: 'Invalid month' }, { status: 400 });

  const branches = await prisma.branch.findMany({
    select: { id: true, name: true },
    orderBy: { name: 'asc' },
  });
  const reports = await prisma.qcFieldReport.findMany({
    where: {
      createdAt: { gte: bounds.start, lt: bounds.end },
      ...(branches.length ? { branchId: { in: branches.map((b) => b.id) } } : { branchId: '__none__' }),
    },
    select: { branchId: true, category: true, severity: true, photosJson: true },
  });

  const byBranch = new Map<string, typeof reports>();
  for (const row of reports) {
    const list = byBranch.get(row.branchId) ?? [];
    list.push(row);
    byBranch.set(row.branchId, list);
  }

  const scores = branches.map((branch) => {
    const scored = scoreBranchQcMonth(byBranch.get(branch.id) ?? []);
    return {
      branchId: branch.id,
      branchName: branch.name,
      periodKey,
      total: scored.total,
      usedWeight: scored.usedWeight,
      inspectionPass: scored.inspectionPass,
      inspectionFail: scored.inspectionFail,
      noteCount: scored.noteCount,
      complaintCount: scored.complaintCount,
      components: scored.components,
      employmentDecisionUse: false,
      purpose: 'branch_qc_reports_month',
    };
  });

  return Response.json({
    periodKey,
    prevPeriodKey: shiftMonthPeriodKey(periodKey, -1),
    nextPeriodKey: shiftMonthPeriodKey(periodKey, 1),
    currentPeriodKey: monthPeriodKey(),
    scores,
  });
});
