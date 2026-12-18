import type { PrismaClient } from '@prisma/client';
import { normalizeUserRole } from '@/lib/permissions';

const PHOTO_OPS_ROLES = new Set(['staff', 'assistant_manager', 'manager']);

/** Login or employee role that reviews photos instead of submitting them. */
const PHOTO_REMINDER_EXCLUDED_ROLES = new Set(['owner', 'qc']);

/** Push and in-app “take your photos” reminders. Reviewers and the owner stay out. */
export function receivesPhotoSubmitReminders(input: {
  employeeRole?: string | null;
  userRole?: string | null;
}): boolean {
  const employeeRole = normalizeUserRole(input.employeeRole);
  const userRole = input.userRole ? normalizeUserRole(input.userRole) : '';
  if (PHOTO_REMINDER_EXCLUDED_ROLES.has(employeeRole) || PHOTO_REMINDER_EXCLUDED_ROLES.has(userRole)) {
    return false;
  }
  return PHOTO_OPS_ROLES.has(employeeRole);
}

/** Full-time branch staff, including managers. Part-time stays off unless turned on by hand. */
export function employeeEligibleForDefaultPhotoOps(emp: {
  status: string;
  role: string;
  employmentType: string;
}): boolean {
  if (emp.status === 'terminated') return false;
  if (emp.employmentType === 'part_time') return false;
  return PHOTO_OPS_ROLES.has(normalizeUserRole(emp.role));
}

export async function employeePhotoRequired(
  prisma: PrismaClient,
  employeeId: string
): Promise<boolean> {
  const row = await prisma.photoCheckEmployeeSetting.findUnique({
    where: { employeeId },
    select: { required: true },
  });
  return row?.required === true;
}

export async function employeeAssignedType(
  prisma: PrismaClient,
  employeeId: string,
  typeId: string
): Promise<boolean> {
  const required = await employeePhotoRequired(prisma, employeeId);
  if (!required) return false;
  const row = await prisma.photoCheckEmployeeType.findUnique({
    where: { employeeId_typeId: { employeeId, typeId } },
    select: { assigned: true },
  });
  return row?.assigned === true;
}

export async function cancelOpenPhotoTasks(
  prisma: PrismaClient,
  employeeId: string,
  reason: string
): Promise<number> {
  const res = await prisma.photoCheckTask.updateMany({
    where: {
      assigneeEmployeeId: employeeId,
      status: { in: ['scheduled', 'due', 'in_progress', 'overdue'] },
    },
    data: { status: 'cancelled', excusedReason: reason },
  });
  return res.count;
}

export async function cancelOpenPhotoTasksForType(
  prisma: PrismaClient,
  employeeId: string,
  typeId: string,
  reason: string
): Promise<number> {
  const res = await prisma.photoCheckTask.updateMany({
    where: {
      assigneeEmployeeId: employeeId,
      typeId,
      status: { in: ['scheduled', 'due', 'in_progress', 'overdue'] },
    },
    data: { status: 'cancelled', excusedReason: reason },
  });
  return res.count;
}
