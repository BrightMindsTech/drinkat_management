export const PHOTO_REJECT_NOTE_MAX = 500;
export const PHOTO_REJECT_NO_REASON = 'no reason provided';

export function storedPhotoRejectNote(raw: string | null | undefined): string | null {
  const text = String(raw ?? '')
    .trim()
    .slice(0, PHOTO_REJECT_NOTE_MAX);
  return text || null;
}

export function photoRejectReasonForNotify(note: string | null | undefined): string {
  return storedPhotoRejectNote(note) ?? PHOTO_REJECT_NO_REASON;
}

export function photoRejectReasonForDisplay(
  status: string,
  note: string | null | undefined,
  noReasonLabel: string
): string | null {
  if (status !== 'rejected') return null;
  return storedPhotoRejectNote(note) ?? noReasonLabel;
}
