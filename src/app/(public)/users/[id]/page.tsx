import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAnyRole } from "@/lib/auth";
import { getPublicProfile, type ProfileEvent } from "@/lib/services/users";
import { getEventById } from "@/lib/services/events";
import { getOrganizerReviews, type ReviewWithEvent } from "@/lib/services/reviews";
import type { RatingSummary } from "@/lib/validators/review";
import { datePart } from "@/lib/event-design";

const roleLabels = {
  STUDENT: "Студент",
  ORGANIZER: "Организатор",
  ADMIN: "Администратор",
} as const;

const pluralRules = new Intl.PluralRules("ru");

/** «4.3 ★ · 12 отзывов по 5 событиям» */
function ratingLabel({ average, count }: RatingSummary, events: number) {
  if (average === null) return "Пока нет оценок";
  const form = pluralRules.select(count);
  const reviewsWord = form === "one" ? "отзыв" : form === "few" ? "отзыва" : "отзывов";
  const eventsWord = pluralRules.select(events) === "one" ? "событию" : "событиям";
  return `${average.toFixed(1)} ★ · ${count} ${reviewsWord} по ${events} ${eventsWord}`;
}

type ProfileReview = ReviewWithEvent & { eventAvailable: boolean };

/** Рейтинг и последние отзывы. Событие в архиве не открывается — на него не ссылаемся. */
async function loadOrganizerReviews(organizerId: string) {
  const { summary, latest } = await getOrganizerReviews(organizerId);
  const events = await Promise.all(latest.map((review) => getEventById(review.eventId)));
  const reviews: ProfileReview[] = latest.map((review, index) => ({
    ...review,
    eventAvailable: events[index] !== null,
  }));
  return { summary, reviews };
}

function ReviewList({ reviews }: { reviews: ProfileReview[] }) {
  return (
    <section className="space-y-3" aria-label="Последние отзывы">
      <h2 className="text-xl font-bold">Последние отзывы</h2>
      {reviews.length === 0 ? (
        <p className="text-muted">Пока нет отзывов.</p>
      ) : (
        <ul className="space-y-2">
          {reviews.map((review) => (
            <li key={review.id} className="space-y-1 rounded-control border border-border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link href={`/users/${review.userId}`} className="font-medium text-primary hover:underline">
                  {review.userName}
                </Link>
                <span role="img" aria-label={`Оценка ${review.rating} из 5`} className="text-amber-500">
                  {"★".repeat(review.rating)}
                  {"☆".repeat(5 - review.rating)}
                </span>
              </div>
              {review.text && <p className="whitespace-pre-wrap break-words">{review.text}</p>}
              <p className="text-sm text-muted">
                {review.eventAvailable ? (
                  <Link href={`/events/${review.eventId}`} className="text-primary hover:underline">
                    {review.eventTitle}
                  </Link>
                ) : (
                  review.eventTitle
                )}
                {" · "}
                <time dateTime={review.updatedAt}>
                  {datePart(review.updatedAt, { day: "numeric", month: "long", year: "numeric" })}
                </time>
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function EventList({ title, events, empty }: { title: string; events: ProfileEvent[]; empty: string }) {
  return (
    <section className="space-y-3" aria-label={title}>
      <h2 className="text-xl font-bold">{title}</h2>
      {events.length === 0 ? (
        <p className="text-muted">{empty}</p>
      ) : (
        <ul className="space-y-2">
          {events.map((event) => (
            <li key={event.id} className="rounded-control border border-border p-3">
              <Link href={`/events/${event.id}`} className="font-medium text-primary hover:underline">
                {event.title}
              </Link>
              <p className="text-sm text-muted">
                {datePart(event.startsAt, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })} · {event.location}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default async function UserProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [viewer, { id }] = await Promise.all([
    requireAnyRole("STUDENT", "ORGANIZER", "ADMIN"),
    params,
  ]);
  const profile = await getPublicProfile(viewer, id);
  if (!profile) notFound();
  const organizer = profile.role === "ORGANIZER" ? await loadOrganizerReviews(profile.id) : null;

  const initials = profile.name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link href="/" className="text-sm text-primary hover:underline">
        ← К афише
      </Link>
      <article className="workspace-panel profile-public space-y-3">
        <div className="flex flex-wrap items-center gap-4">
          <span className="profile-avatar" aria-hidden="true">{initials}</span>
          <div>
            <h1 className="text-3xl font-bold">{profile.name}</h1>
            <p className="text-muted">{roleLabels[profile.role]}</p>
            {organizer && (
              <p className="font-medium">{ratingLabel(organizer.summary, profile.ratedEventsCount)}</p>
            )}
          </div>
        </div>
        {profile.isOwn && (
          <p className="form-info">
            Так ваш профиль видят другие{profile.isPrivate ? " — сейчас он закрыт, видно только имя" : ""}.{" "}
            <Link href="/profile" className="text-primary hover:underline">Настройки профиля</Link>
          </p>
        )}
        {!profile.isOwn && profile.isPrivate && profile.canSeeDetails && (
          <p className="form-info">Профиль закрыт. Вы видите его полностью как администратор.</p>
        )}
        {!profile.canSeeDetails ? (
          <p className="text-muted">Профиль закрыт. Пользователь скрыл свои данные.</p>
        ) : (
          <dl className="grid gap-2 sm:grid-cols-3">
            {profile.role === "STUDENT" && (
              <>
                <div>
                  <dt className="text-sm text-muted">Учебная группа</dt>
                  <dd className="font-medium">{profile.group || "Не указана"}</dd>
                </div>
                <div>
                  <dt className="text-sm text-muted">Статус</dt>
                  <dd>
                    <span className={`status-tag ${profile.isActive ? "status-active" : ""}`}>
                      {profile.isActive ? "Активный" : "Стандартный"}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-muted">Посещений</dt>
                  <dd className="font-medium">{profile.attendedCount}</dd>
                </div>
              </>
            )}
          </dl>
        )}
      </article>

      {profile.canSeeDetails && profile.role === "STUDENT" && (
        <EventList title="Пойдёт на события" events={profile.upcoming} empty="Пока нет предстоящих записей." />
      )}
      {organizer && (
        <>
          <EventList title="Ближайшие события" events={profile.organizedUpcoming} empty="Пока нет ближайших событий." />
          <EventList title="Прошедшие" events={profile.organizedPast} empty="Пока нет прошедших событий." />
          <ReviewList reviews={organizer.reviews} />
        </>
      )}
    </div>
  );
}
