import { prisma } from '@/lib/prisma';
import { requireSession } from '@/lib/session';
import { withApiErrors } from '@/lib/api-route-error';
import { employeePhotoRequired, receivesPhotoSubmitReminders } from '@/lib/photo-eligibility';
import { generatePhotoTasksForEmployee } from '@/lib/photo-generate';
import { assignApprovedPhotoTypes } from '@/lib/photo-ops-program';
import { photoDaysOfWeekForBranch } from '@/lib/photo-official-windows';
import { photoPeriodKey, photoWindowInstants, shiftPhotoPeriodKey } from '@/lib/photo-time';
import { listUpcomingPhotoWindows, nextPhotoWave } from '@/lib/photo-upcoming';
import {
  BRANCH_PHOTO_CLAIMED,
  hideClaimedPhotoTasksForEmployee,
  listClaimedPhotoWindowsWithSubmitter,
  listClaimedScheduleIdsForEmployee,
} from '@/lib/photo-branch-claim';

const typeSelect = {
  code: true,
  titleEn: true,
  titleAr: true,
  requiresMeasurement: true,
  measurementUnit: true,
  handwrittenNote: true,
  criteriaJson: true,
  minPhotos: true,
  maxPhotos: true,
} as const;

export const GET = withApiErrors(async function GET(req: Request) {
  const session = await requireSession();
  const readOnly = new URL(req.url).searchParams.get('read') === '1';
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    include: { employee: { include: { branch: { select: { name: true } } } } },
  });
  if (!user?.employee) return Response.json({ required: false, items: [], upcoming: [] });
  const emp = user.employee;
  const required = await employeePhotoRequired(prisma, emp.id);
  if (!required) return Response.json({ required: false, items: [], upcoming: [] });

  const now = new Date();
  const periodKey = photoPeriodKey(now);
  if (!readOnly) {
    const assignedCount = await prisma.photoCheckEmployeeType.count({
      where: { employeeId: emp.id, assigned: true },
    });
    if (assignedCount === 0) {
      await assignApprovedPhotoTypes(prisma, emp.id);
    }
    const existingToday = await prisma.photoCheckTask.count({
      where: { assigneeEmployeeId: emp.id, periodKey },
    });
    if (existingToday === 0) {
      try {
        await generatePhotoTasksForEmployee(prisma, emp.id, now);
      } catch (e) {
        console.error('[photo-checks/tasks] generate failed', emp.id, e);
      }
    }
  }
  const yesterdayKey = shiftPhotoPeriodKey(periodKey, -1);
  const claimedToday = readOnly
    ? { claimedScheduleIds: await listClaimedScheduleIdsForEmployee(prisma, {
        employeeId: emp.id,
        branchId: emp.branchId,
        periodKey,
      }) }
    : await hideClaimedPhotoTasksForEmployee(prisma, {
        employeeId: emp.id,
        branchId: emp.branchId,
        periodKey,
      });
  const claimedYesterday = readOnly
    ? { claimedScheduleIds: await listClaimedScheduleIdsForEmployee(prisma, {
        employeeId: emp.id,
        branchId: emp.branchId,
        periodKey: yesterdayKey,
      }) }
    : await hideClaimedPhotoTasksForEmployee(prisma, {
        employeeId: emp.id,
        branchId: emp.branchId,
        periodKey: yesterdayKey,
      });
  const [claimedTodayWithNames, claimedYesterdayWithNames] = await Promise.all([
    listClaimedPhotoWindowsWithSubmitter(prisma, {
      employeeId: emp.id,
      branchId: emp.branchId,
      periodKey,
    }),
    listClaimedPhotoWindowsWithSubmitter(prisma, {
      employeeId: emp.id,
      branchId: emp.branchId,
      periodKey: yesterdayKey,
    }),
  ]);
  const [items, assignments, schedules] = await Promise.all([
    prisma.photoCheckTask.findMany({
      where: {
        assigneeEmployeeId: emp.id,
        OR: [
          {
            status: { notIn: ['cancelled'] },
            OR: [{ periodKey }, { periodKey: yesterdayKey, dueAt: { gte: now } }],
          },
          {
            status: 'cancelled',
            excusedReason: BRANCH_PHOTO_CLAIMED,
            periodKey: { in: [periodKey, yesterdayKey] },
          },
        ],
      },
      include: {
        type: { select: typeSelect },
        schedule: { select: { slotKey: true, slotLabelEn: true, slotLabelAr: true, dueTime: true, startTime: true } },
        submission: { select: { id: true, status: true, aiVerdict: true, aiScore: true } },
      },
      orderBy: [{ dueAt: 'asc' }],
    }),
    prisma.photoCheckEmployeeType.findMany({
      where: { employeeId: emp.id, assigned: true },
      select: { typeId: true },
    }),
    prisma.photoCheckSchedule.findMany({
      where: { active: true, type: { active: true, provisional: false } },
      select: {
        id: true,
        typeId: true,
        employeeId: true,
        branchId: true,
        role: true,
        daysOfWeekJson: true,
        slotKey: true,
        slotLabelEn: true,
        slotLabelAr: true,
        startTime: true,
        dueTime: true,
        type: { select: { id: true, ...typeSelect } },
      },
    }),
  ]);

  const assigned = new Set(assignments.map((a) => a.typeId));
  const relevant = schedules
    .filter((s) => {
      if (s.employeeId && s.employeeId !== emp.id) return false;
      if (s.branchId && s.branchId !== emp.branchId) return false;
      if (s.role && s.role !== emp.role) return false;
      return assigned.has(s.typeId);
    })
    .map((s) => ({
      ...s,
      daysOfWeekJson: photoDaysOfWeekForBranch(s.type.code, emp.branch.name),
    }));

  const have = new Set([
    ...items.map((t) => `${t.scheduleId}:${t.periodKey}`),
    ...claimedToday.claimedScheduleIds.map((id) => `${id}:${periodKey}`),
    ...claimedYesterday.claimedScheduleIds.map((id) => `${id}:${yesterdayKey}`),
  ]);
  const upcomingAll = listUpcomingPhotoWindows(
    relevant.map((s) => ({
      scheduleId: s.id,
      typeId: s.typeId,
      slotKey: s.slotKey,
      slotLabelEn: s.slotLabelEn,
      slotLabelAr: s.slotLabelAr,
      startTime: s.startTime,
      dueTime: s.dueTime,
      daysOfWeekJson: s.daysOfWeekJson,
    })),
    now
  ).filter((w) => !have.has(`${w.scheduleId}:${w.periodKey}`));

  const typeById = new Map(relevant.map((s) => [s.typeId, s.type]));
  const upcoming = nextPhotoWave(upcomingAll)
    .map((w) => {
      const type = typeById.get(w.typeId);
      if (!type) return null;
      return {
        id: `upcoming:${w.scheduleId}:${w.periodKey}`,
        kind: 'upcoming' as const,
        status: 'scheduled',
        dueAt: w.dueAt.toISOString(),
        windowStartAt: w.windowStartAt.toISOString(),
        slotKey: w.slotKey,
        type,
        schedule: { slotKey: w.slotKey, slotLabelEn: w.slotLabelEn, slotLabelAr: w.slotLabelAr },
        submission: null,
      };
    })
    .filter((row): row is NonNullable<typeof row> => row != null);

  const claimNameByKey = new Map(
    [...claimedTodayWithNames, ...claimedYesterdayWithNames].map((row) => [
      `${row.scheduleId}:${row.periodKey}`,
      row.submittedByName,
    ])
  );
  const overlayItems = items.map((task) => {
    const submittedByName = claimNameByKey.get(`${task.scheduleId}:${task.periodKey}`) ?? null;
    const unavailable =
      Boolean(submittedByName) ||
      (task.status === 'cancelled' && task.excusedReason === BRANCH_PHOTO_CLAIMED);
    return {
      ...task,
      unavailable,
      submittedByName: unavailable ? submittedByName : null,
    };
  });
  const haveTaskKeys = new Set(overlayItems.map((t) => `${t.scheduleId}:${t.periodKey}`));
  const scheduleById = new Map(relevant.map((s) => [s.id, s]));
  for (const claim of [...claimedTodayWithNames, ...claimedYesterdayWithNames]) {
    const key = `${claim.scheduleId}:${claim.periodKey}`;
    if (haveTaskKeys.has(key)) continue;
    const schedule = scheduleById.get(claim.scheduleId);
    if (!schedule) continue;
    const { windowStartAt, dueAt } = photoWindowInstants(
      claim.periodKey,
      schedule.startTime,
      schedule.dueTime
    );
    overlayItems.push({
      id: `claimed:${claim.scheduleId}:${claim.periodKey}`,
      scheduleId: claim.scheduleId,
      typeId: schedule.typeId,
      assigneeEmployeeId: emp.id,
      branchId: emp.branchId,
      periodKey: claim.periodKey,
      slotKey: schedule.slotKey,
      windowStartAt,
      dueAt,
      status: 'cancelled',
      submissionId: null,
      reminderCount: 0,
      lastRemindedAt: null,
      lastReminderKind: null,
      excusedReason: BRANCH_PHOTO_CLAIMED,
      createdAt: windowStartAt,
      updatedAt: windowStartAt,
      type: schedule.type,
      schedule: {
        slotKey: schedule.slotKey,
        slotLabelEn: schedule.slotLabelEn,
        slotLabelAr: schedule.slotLabelAr,
        dueTime: schedule.dueTime,
        startTime: schedule.startTime,
      },
      submission: null,
      unavailable: true,
      submittedByName: claim.submittedByName,
    } as (typeof overlayItems)[number]);
  }

  return Response.json({
    required: true,
    submitReminders: receivesPhotoSubmitReminders({
      employeeRole: emp.role,
      userRole: session.user.role,
    }),
    periodKey,
    now: now.toISOString(),
    branchName: emp.branch.name,
    items: overlayItems,
    upcoming,
  });
});
