import { Fragment } from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import Badge from "@/components/ui/Badge";
import Card from "@/components/ui/Card";
import { getCurrentUser } from "@/lib/auth";
import { addCommentAction } from "@/app/admin-actions";
import { getCategoryById } from "@/lib/services/categories";
import { getComments } from "@/lib/services/comments";
import { getEventById } from "@/lib/services/events";
import { getEventReviews, getMyReviewState } from "@/lib/services/reviews";
import EventPoster from "@/components/events/EventPoster";
import { datePart } from "@/lib/event-design";
import ScrollToHash from "@/components/events/ScrollToHash";
import { getEventRegistrationState } from "@/lib/services/registrations";
import { getMyFavoriteIds } from "@/lib/services/favorites";
import { registerAction, favoriteAction, deleteCommentAction } from "@/app/campus-actions";
import { saveReviewAction, deleteReviewAction } from "@/app/review-actions";
import ActionForm from "@/components/workspace/ActionForm";

function Stars({ value, className = "" }: { value: number; className?: string }) {
  const filled = Math.round(value);
  return (
    <span
      role="img"
      aria-label={`Оценка ${value} из 5`}
      className={`tracking-wide text-amber-500 ${className}`}
    >
      {"★".repeat(filled)}
      <span className="text-border">{"★".repeat(5 - filled)}</span>
    </span>
  );
}

function reviewsWord(count: number) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return "отзыв";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "отзыва";
  return "отзывов";
}

export default async function EventPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ commentError?: string; commentStatus?: string }>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const event = await getEventById(id);
  if (!event) notFound();

  const userPromise = getCurrentUser();
  const [category, comments, user, { reviews, summary }, myReview] = await Promise.all([
    getCategoryById(event.categoryId),
    getComments(id),
    userPromise,
    getEventReviews(id),
    // Состояние оценки нужно только вошедшему пользователю.
    userPromise.then((current) =>
      current.id && current.role !== "GUEST" ? getMyReviewState(current, id) : null,
    ),
  ]);
  const canComment = user.role === "STUDENT";
  if (!["PUBLISHED","FINISHED","CANCELLED"].includes(event.status) && user.role!=="ADMIN" && !(user.role==="ORGANIZER"&&user.id===event.organizerId)) notFound();
  const registration = user.role==="STUDENT" ? await getEventRegistrationState(id) : null;
  const isFavorite = user.role==="STUDENT" ? (await getMyFavoriteIds()).includes(id) : false;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link href="/" className="text-sm text-primary hover:underline">
        ← К афише
      </Link>
      {user.role === "ORGANIZER" && user.id === event.organizerId && (
        <Link
          href={`/organizer/${event.id}/edit`}
          className="workspace-button secondary"
        >
          Редактировать событие
        </Link>
      )}
      <article className="space-y-4">
        <div className="detail-cover"><EventPoster categoryId={event.categoryId} title={event.title} imageUrl={event.imageUrl} large /></div>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-bold">{event.title}</h1>
          {category && <Badge>{category.name}</Badge>}
        </div>
        <p className="text-muted">{event.description}</p>
        <Card className="grid gap-3 sm:grid-cols-2">
          <p>
            <span className="font-medium">Когда: </span>
            {datePart(event.startsAt, { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" })} (Астана)
          </p>
          <p>
            <span className="font-medium">Место: </span>
            {event.location}
          </p>
          {event.organizerName && (
            <p>
              <span className="font-medium">Организатор: </span>
              <Link href={`/users/${event.organizerId}`} className="text-primary hover:underline">
                {event.organizerName} →
              </Link>
            </p>
          )}
          <p>
            <span className="font-medium">Свободно мест: </span>
            {Math.max(0, event.capacity - event.registeredCount)}
          </p>
        </Card>
      </article>

      <section className="event-registration-panel" aria-label="Участие в событии">
        <div><h2>{registration?.state==="REGISTERED"?"Вы в списке участников":registration?.state==="WAITLISTED"?"Вы в листе ожидания":"Станьте частью события"}</h2><p>{event.status==="CANCELLED"?"Организатор отменил это событие.":registration?.state==="REGISTERED"?"Покажите QR-билет организатору на входе.":registration?.state==="WAITLISTED"?"При освобождении места запись подтвердится автоматически.":"Выбирайте встречи, которые сделают вашу студенческую жизнь ярче."}</p></div>
        <div className="registration-buttons">
          {user.role==="STUDENT"?<>
            {registration?.state==="REGISTERED"||registration?.state==="WAITLISTED"?<Link className="workspace-button" href="/my-registrations">Мои билеты →</Link>:registration?.state==="PAST"?<span className="status-tag">Запись закрыта</span>:registration?.state==="NOT_OPEN_YET"?<p className="form-info">Запись откроется {registration.opensAt&&datePart(registration.opensAt,{day:"numeric",month:"long",hour:"2-digit",minute:"2-digit"})} (Астана).</p>:<ActionForm action={registerAction.bind(null,id)}><button className="workspace-button">{registration?.state==="PRIORITY_REGISTER"?"Приоритетная запись":registration?.state==="JOIN_WAITLIST"?"Встать в очередь":"Записаться"}</button></ActionForm>}
            {["PUBLISHED","FINISHED"].includes(event.status)&&<ActionForm action={favoriteAction.bind(null,id)}><button className="workspace-button secondary">{isFavorite?"Убрать из избранного":"В избранное"}</button></ActionForm>}
          </>:user.role==="GUEST"?<Link href="/login" className="workspace-button">Войти и записаться →</Link>:<Link href={user.role==="ADMIN"?"/admin/moderation":"/organizer"} className="workspace-button secondary">В рабочий кабинет →</Link>}
        </div>
      </section>

      <section id="reviews" className="space-y-4" aria-labelledby="reviews-heading">
        <ScrollToHash id="reviews" />
        <h2 id="reviews-heading" className="text-2xl font-bold">
          Отзывы
        </h2>
        {summary.average === null ? (
          <p className="text-muted">Пока нет оценок</p>
        ) : (
          <p className="flex flex-wrap items-center gap-2">
            <Stars value={summary.average} className="text-xl" />
            <span className="font-medium">
              {summary.average.toFixed(1)} ★ · {summary.count} {reviewsWord(summary.count)}
            </span>
          </p>
        )}
        {reviews.length > 0 && (
          <div className="space-y-3">
            {reviews.map((review) => (
              <Card key={review.id} className="space-y-2">
                <div className="flex flex-wrap justify-between gap-2">
                  {user.role === "GUEST" ? (
                    <span className="font-medium">{review.userName}</span>
                  ) : (
                    <Link href={`/users/${review.userId}`} className="font-medium text-primary hover:underline">
                      {review.userName}
                    </Link>
                  )}
                  <time className="text-sm text-muted" dateTime={review.createdAt}>
                    {datePart(review.createdAt, { day: "numeric", month: "long", year: "numeric" })}
                  </time>
                </div>
                <Stars value={review.rating} />
                {review.text && <p className="whitespace-pre-wrap">{review.text}</p>}
                {(user.role === "ADMIN" || user.id === review.userId) && (
                  <ActionForm action={deleteReviewAction.bind(null, review.id)} confirm="Удалить этот отзыв?">
                    <button className="comment-delete">Удалить</button>
                  </ActionForm>
                )}
              </Card>
            ))}
          </div>
        )}
        {myReview?.canReview ? (
          <ActionForm
            action={saveReviewAction.bind(null, id)}
            className="space-y-3"
          >
            <fieldset className="space-y-1">
              <legend className="font-medium">Ваша оценка</legend>
              <div className="inline-flex flex-row-reverse justify-end text-3xl leading-none">
                {[5, 4, 3, 2, 1].map((value) => (
                  <Fragment key={value}>
                    <input
                      id={`rating-${value}`}
                      type="radio"
                      name="rating"
                      value={value}
                      required
                      defaultChecked={myReview.review?.rating === value}
                      className="peer sr-only"
                    />
                    <label
                      htmlFor={`rating-${value}`}
                      title={`${value} из 5`}
                      className="cursor-pointer px-0.5 text-border hover:text-amber-500 peer-checked:text-amber-500 peer-focus-visible:underline [&:hover~label]:text-amber-500"
                    >
                      <span aria-hidden="true">★</span>
                      <span className="sr-only">{value} из 5</span>
                    </label>
                  </Fragment>
                ))}
              </div>
            </fieldset>
            <label htmlFor="review-text" className="block font-medium">
              Что понравилось?
            </label>
            <textarea
              id="review-text"
              name="text"
              maxLength={1000}
              rows={3}
              defaultValue={myReview.review?.text ?? ""}
              className="w-full rounded-control border border-border px-3 py-2 outline-none focus:border-primary"
              placeholder="Необязательно"
            />
            <button
              type="submit"
              className="rounded-control bg-primary px-4 py-2 text-white hover:bg-primary-hover"
            >
              {myReview.review ? "Обновить оценку" : "Оценить"}
            </button>
          </ActionForm>
        ) : user.role === "GUEST" ? (
          <p className="text-sm text-muted">
            <Link href="/login" className="text-primary hover:underline">
              Войдите, чтобы оценить
            </Link>
          </p>
        ) : (
          user.role === "STUDENT" &&
          myReview?.reason && <p className="text-sm text-muted">{myReview.reason}</p>
        )}
      </section>

      <section className="space-y-4" aria-labelledby="comments-heading">
        <h2 id="comments-heading" className="text-2xl font-bold">
          Комментарии ({comments.length})
        </h2>
        {query.commentStatus === "added" && (
          <p role="status" className="text-sm text-green-700">
            Комментарий добавлен.
          </p>
        )}
        {query.commentError === "invalid" && (
          <p role="alert" className="text-sm text-red-700">
            Напишите комментарий длиной до 1000 символов.
          </p>
        )}
        {comments.length === 0 ? (
          <p className="text-muted">Пока нет комментариев. Будьте первым!</p>
        ) : (
          <div className="space-y-3">
            {comments.map((comment) => (
              <Card key={comment.id} className="space-y-2">
                <div className="flex flex-wrap justify-between gap-2">
                  {user.role === "GUEST" ? (
                    <span className="font-medium">{comment.userName}</span>
                  ) : (
                    <Link href={`/users/${comment.userId}`} className="font-medium text-primary hover:underline">
                      {comment.userName}
                    </Link>
                  )}
                  <time className="text-sm text-muted" dateTime={comment.createdAt}>
                    {new Date(comment.createdAt).toLocaleString("ru-RU")}
                  </time>
                </div>
                <p className="whitespace-pre-wrap">{comment.text}</p>
                {(user.role==="ADMIN"||user.id===comment.userId)&&<ActionForm action={deleteCommentAction.bind(null,comment.id)} confirm="Удалить этот комментарий?"><button className="comment-delete">Удалить комментарий</button></ActionForm>}
              </Card>
            ))}
          </div>
        )}
        {canComment ? (
          <form action={addCommentAction} className="space-y-3">
            <input type="hidden" name="eventId" value={event.id} />
            <label htmlFor="comment-text" className="block font-medium">
              Ваш комментарий
            </label>
            <textarea
              id="comment-text"
              name="text"
              required
              maxLength={1000}
              rows={4}
              className="w-full rounded-control border border-border px-3 py-2 outline-none focus:border-primary"
              placeholder="Поделитесь впечатлениями или задайте вопрос"
            />
            <button
              type="submit"
              className="rounded-control bg-primary px-4 py-2 text-white hover:bg-primary-hover"
            >
              Отправить
            </button>
          </form>
        ) : (
          <p className="text-sm text-muted">
            <Link href="/login" className="text-primary hover:underline">
              Войдите как студент
            </Link>
            , чтобы оставить комментарий.
          </p>
        )}
      </section>
    </div>
  );
}
