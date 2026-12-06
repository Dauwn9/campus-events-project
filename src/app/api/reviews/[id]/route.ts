import { apiError, requireApiRole } from "@/lib/api-response";
import { deleteReviewForUser } from "@/lib/services/reviews";

/** Удалить отзыв: студент — свой, администратор — любой. */
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await requireApiRole("STUDENT", "ADMIN");
    const { id } = await params;
    const eventId = await deleteReviewForUser(actor, id);
    return Response.json({ eventId });
  } catch (error) {
    return apiError(error);
  }
}
