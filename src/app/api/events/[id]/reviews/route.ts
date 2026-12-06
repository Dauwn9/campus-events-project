import { apiError, requireApiRole } from "@/lib/api-response";
import { getPublicEventReviews, saveReviewForUser } from "@/lib/services/reviews";

type RouteContext = { params: Promise<{ id: string }> };

/** Отзывы события и средняя оценка. Открыто всем, но только для опубликованных, прошедших и отменённых событий. */
export async function GET(_request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    return Response.json(await getPublicEventReviews(id), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return apiError(error);
  }
}

/** Поставить или изменить свою оценку: { rating: 1–5, text?: string }. */
export async function POST(request: Request, { params }: RouteContext) {
  try {
    const actor = await requireApiRole("STUDENT");
    const { id } = await params;
    const body = await request.json();
    const review = await saveReviewForUser(actor, {
      eventId: id,
      rating: body?.rating,
      text: body?.text,
    });
    return Response.json(review, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}
