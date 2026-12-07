import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requirePhotoQcReviewer } from '@/lib/session';
import { withApiErrors } from '@/lib/api-route-error';
import { computeAndStoreCurrentEmployeeKpis } from '@/lib/kpi-compute';
import { notifyUsers } from '@/lib/user-notify';
import { runSubmitSideEffects } from '@/lib/submit-side-effects';
import { PHOTO_REJECT_NOTE_MAX, photoRejectReasonForNotify, storedPhotoRejectNote } from '@/lib/photo-reject-reason';
import { z } from 'zod';

const schema = z.object({
  decision: z.enum(['approved', 'rejected']),
  note: z.string().max(PHOTO_REJECT_NOTE_MAX).optional(),
});

export const POST = withApiErrors(async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requirePhotoQcReviewer();
  const { id } = await params;
  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) return Response.json({ error: 'decision must be approved or rejected' }, { status: 400 });

  const existing = await prisma.photoCheckSubmission.findUnique({
    where: { id },
    include: {
      employee: { select: { id: true, branchId: true, userId: true, name: true } },
      type: { select: { titleEn: true } },
    },
  });
  if (!existing) return Response.json({ error: 'Not found' }, { status: 404 });

  const now = new Date();
  const qcNote = parsed.data.decision === 'rejected' ? storedPhotoRejectNote(parsed.data.note) : null;
  const claimed = await prisma.photoCheckSubmission.updateMany({
    where: { id, status: 'pending_qc' },
    data: {
      status: parsed.data.decision,
      qcReviewedById: session.user.id,
      qcReviewedAt: now,
      qcNote,
      updatedAt: now,
    },
  });
  if (claimed.count === 0) {
    return Response.json({ error: 'Already reviewed' }, { status: 409 });
  }

  const item = await prisma.photoCheckSubmission.findUnique({ where: { id } });
  try {
    await computeAndStoreCurrentEmployeeKpis(prisma, existing.employeeId);
  } catch {
    // KPI recompute is best-effort; the swipe decision is already stored.
  }

  if (parsed.data.decision === 'rejected' && existing.employee.userId) {
    const reason = photoRejectReasonForNotify(qcNote);
    const title = 'Photo rejected';
    const typeTitle = existing.type?.titleEn ? ` · ${existing.type.titleEn}` : '';
    const body = `${reason}${typeTitle}`;
    const url = '/dashboard/photo';
    await runSubmitSideEffects('photo-reject-notify', async () => {
      await notifyUsers(prisma, [existing.employee.userId!], {
        category: 'photo_check_rejected',
        title,
        body,
        dataJson: JSON.stringify({ type: 'photo_check_rejected', submissionId: id, url }),
        push: {
          title,
          body,
          data: { type: 'photo_check_rejected', submissionId: id, url },
        },
      });
    });
  }

  return Response.json({ item });
});
