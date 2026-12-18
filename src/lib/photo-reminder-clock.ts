import { DEFAULT_APP_TIMEZONE } from '@/lib/shifts';
import { photoInstantInZone, photoPeriodKey, shiftPhotoPeriodKey } from '@/lib/photo-time';

/** East / Hashmiyeh (MEU, HU): 8am and 3pm Asia/Amman. */
export const PHOTO_REMINDER_DAY_SLOTS = ['08:00', '15:00'] as const;
/** Luminous (Airport) + Cloud Kitchen: 8am, 6pm, 1am Asia/Amman. */
export const PHOTO_REMINDER_LATE_SLOTS = ['08:00', '18:00', '01:00'] as const;

export function isLatePhotoReminderBranch(branchName: string | null | undefined): boolean {
  const n = (branchName ?? '').toLowerCase();
  return (
    n.includes('airport') ||
    n.includes('luminous') ||
    n.includes('cloud kitchen') ||
    n.includes('لومينوس') ||
    n.includes('كلاود')
  );
}

export function photoReminderSlotsForBranch(branchName: string | null | undefined): readonly string[] {
  return isLatePhotoReminderBranch(branchName) ? PHOTO_REMINDER_LATE_SLOTS : PHOTO_REMINDER_DAY_SLOTS;
}

export function latestDuePhotoReminderSlot(
  now: Date,
  branchName: string | null | undefined,
  timeZone = DEFAULT_APP_TIMEZONE
): { hm: string; at: Date } | null {
  const slots = photoReminderSlotsForBranch(branchName);
  const today = photoPeriodKey(now, timeZone);
  const yesterday = shiftPhotoPeriodKey(today, -1, timeZone);
  let best: { hm: string; at: Date } | null = null;
  for (const day of [yesterday, today]) {
    for (const hm of slots) {
      const at = photoInstantInZone(day, hm, timeZone);
      if (at.getTime() > now.getTime()) continue;
      if (!best || at.getTime() > best.at.getTime()) best = { hm, at };
    }
  }
  return best;
}

/** Cron is every 5 minutes. Stay inside this window so a late tick still sends, and 14:00 does not. */
export const PHOTO_REMINDER_SLOT_WINDOW_MS = 10 * 60 * 1000;

/** The branch clock that just struck, or null if now is not that slot. */
export function photoReminderSlotInWindow(
  now: Date,
  branchName: string | null | undefined,
  timeZone = DEFAULT_APP_TIMEZONE
): { hm: string; at: Date } | null {
  const slots = photoReminderSlotsForBranch(branchName);
  const today = photoPeriodKey(now, timeZone);
  const yesterday = shiftPhotoPeriodKey(today, -1, timeZone);
  const nowMs = now.getTime();
  let best: { hm: string; at: Date } | null = null;
  for (const day of [yesterday, today]) {
    for (const hm of slots) {
      const at = photoInstantInZone(day, hm, timeZone);
      const delta = nowMs - at.getTime();
      if (delta < 0 || delta >= PHOTO_REMINDER_SLOT_WINDOW_MS) continue;
      if (!best || at.getTime() > best.at.getTime()) best = { hm, at };
    }
  }
  return best;
}

/** One push per person — latest lastRemindedAt across their open tasks. */
export function latestPhotoReminderAt(times: Array<Date | null | undefined>): Date | null {
  let latest: Date | null = null;
  for (const t of times) {
    if (!t) continue;
    if (!latest || t.getTime() > latest.getTime()) latest = t;
  }
  return latest;
}

/** True only in the minutes after this branch's clock, and only once for that strike. */
export function shouldSendPhotoReminderAtClock(
  lastRemindedAt: Date | null,
  now: Date,
  branchName: string | null | undefined,
  timeZone = DEFAULT_APP_TIMEZONE
): boolean {
  const slot = photoReminderSlotInWindow(now, branchName, timeZone);
  if (!slot) return false;
  if (!lastRemindedAt) return true;
  return lastRemindedAt.getTime() < slot.at.getTime();
}
