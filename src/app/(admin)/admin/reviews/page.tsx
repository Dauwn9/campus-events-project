import Link from "next/link";
import ActionForm from "@/components/workspace/ActionForm";
import { PageHeading } from "@/components/workspace/WorkspaceUI";
import { deleteReviewAction } from "@/app/review-actions";
import { getAdminReviews } from "@/lib/services/reviews";
import { datePart } from "@/lib/event-design";

const stars = (rating: number) => "★".repeat(rating) + "☆".repeat(5 - rating);

export default async function AdminReviewsPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  const { filter } = await searchParams;
  const lowOnly = filter === "low";
  const reviews = await getAdminReviews(lowOnly ? { maxRating: 2 } : {});

  return (
    <>
      <PageHeading
        eyebrow="АДМИН-ПАНЕЛЬ / ОТЗЫВЫ"
        title="Отзывы о событиях"
        text="Оценки ставят студенты, которые были на событии. Оскорбительные отзывы можно удалить — рейтинг организатора пересчитается."
      />
      <nav className="workspace-tabs" aria-label="Фильтр отзывов">
        <Link className={lowOnly ? "" : "active"} href="/admin/reviews">
          Все
        </Link>
        <Link className={lowOnly ? "active" : ""} href="/admin/reviews?filter=low">
          Низкие оценки (1–2)
        </Link>
      </nav>
      {!reviews.length ? (
        <section className="workspace-panel">
          <p className="table-empty">
            {lowOnly ? "Низких оценок нет." : "Отзывов пока нет."}
          </p>
        </section>
      ) : (
        <ul className="space-y-3">
          {reviews.map((review) => (
            <li key={review.id}>
              <article className="workspace-panel flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-muted">
                    <Link href={`/events/${review.eventId}`} className="text-primary hover:underline">
                      {review.eventTitle}
                    </Link>{" "}
                    ·{" "}
                    <Link href={`/users/${review.userId}`} className="hover:underline">
                      {review.userName}
                    </Link>{" "}
                    ·{" "}
                    {datePart(review.updatedAt, {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}
                  </p>
                  <p aria-label={`Оценка ${review.rating} из 5`} className="font-semibold">
                    {stars(review.rating)}
                  </p>
                  {review.text && <p className="mt-1 whitespace-pre-line">{review.text}</p>}
                </div>
                <ActionForm
                  action={deleteReviewAction.bind(null, review.id)}
                  confirm="Удалить отзыв? Его нельзя будет восстановить."
                >
                  <button className="workspace-button secondary">Удалить</button>
                </ActionForm>
              </article>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
