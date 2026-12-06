import { randomUUID } from "node:crypto";
import { readStore, changeStore, type CampusReview } from "./demo-store";
import { ServiceError, USE_MOCKS } from "./errors";
import { getPrisma } from "@/lib/prisma";
import type { Role } from "@/lib/roles";
import {
  saveReviewInputSchema,
  type RatingSummary,
  type Review,
} from "@/lib/validators/review";

type ReviewActor = { id: string; name: string; role: Role };

/** Что нужно знать о событии и записи студента, чтобы решить, можно ли оценить. */
export type ReviewEligibilityInput = {
  status: string;
  endsAt: Date;
  archivedAt: Date | null;
  checkedInAt: Date | null;
};

/**
 * Причина, по которой студент не может оценить событие, или null — можно.
 * Единственное место с этим правилом: API, форма на странице события и
 * кнопка «Оценить» в «Моих записях» опираются только на него.
 */
export function reviewBlockReason(
  input: ReviewEligibilityInput,
  now: Date = new Date(),
): string | null {
  if (input.status === "CANCELLED") return "Событие отменено — оценить его нельзя.";
  if (input.status !== "PUBLISHED" && input.status !== "FINISHED") {
    return "Событие недоступно для оценки.";
  }
  if (input.endsAt.getTime() > now.getTime()) {
    return "Оценить можно после окончания события.";
  }
  if (!input.checkedInAt) {
    return "Оценивают только те, кого отметили на входе.";
  }
  if (now.getTime() - input.endsAt.getTime() > REVIEW_WINDOW_MS) {
    return `Оценку можно поставить в течение ${REVIEW_WINDOW_DAYS} дней после события.`;
  }
  return null;
}

/** Сколько дней после окончания события студент может поставить или изменить оценку. */
export const REVIEW_WINDOW_DAYS = 30;
const REVIEW_WINDOW_MS = REVIEW_WINDOW_DAYS * 24 * 60 * 60 * 1000;

/** Статусы, при которых событие и его отзывы видны всем (как на странице события). */
const PUBLIC_EVENT_STATUSES = ["PUBLISHED", "FINISHED", "CANCELLED"];

export type ReviewWithEvent = Review & { eventTitle: string };

const reviewInclude = {
  user: { select: { name: true } },
  event: { select: { title: true } },
} as const;

function mapDatabaseReview(review: {
  id: string;
  eventId: string;
  userId: string;
  rating: number;
  text: string | null;
  createdAt: Date;
  updatedAt: Date;
  user: { name: string };
  event: { title: string };
}): ReviewWithEvent {
  return {
    id: review.id,
    eventId: review.eventId,
    userId: review.userId,
    userName: review.user.name,
    rating: review.rating,
    text: review.text,
    createdAt: review.createdAt.toISOString(),
    updatedAt: review.updatedAt.toISOString(),
    eventTitle: review.event.title,
  };
}

function withoutEventTitle(review: ReviewWithEvent): Review {
  const result: Partial<ReviewWithEvent> = { ...review };
  delete result.eventTitle;
  return result as Review;
}

function withEventTitle(review: CampusReview): ReviewWithEvent {
  const event = readStore().events.find((item) => item.id === review.eventId);
  return { ...review, eventTitle: event?.title ?? "Событие удалено" };
}

const roundAverage = (value: number) => Math.round(value * 10) / 10;

function summarize(ratings: number[]): RatingSummary {
  if (!ratings.length) return { average: null, count: 0 };
  const sum = ratings.reduce((total, rating) => total + rating, 0);
  return { average: roundAverage(sum / ratings.length), count: ratings.length };
}

const newestFirst = (a: { updatedAt: string }, b: { updatedAt: string }) =>
  b.updatedAt.localeCompare(a.updatedAt);

/** Отзывы события (новые сверху) и сводка по ним — для страницы события. */
export async function getEventReviews(
  eventId: string,
): Promise<{ reviews: ReviewWithEvent[]; summary: RatingSummary }> {
  if (!USE_MOCKS) {
    const reviews = await getPrisma().eventReview.findMany({
      where: { eventId },
      include: reviewInclude,
      orderBy: { updatedAt: "desc" },
    });
    return {
      reviews: reviews.map(mapDatabaseReview),
      summary: summarize(reviews.map((review) => review.rating)),
    };
  }

  const reviews = readStore()
    .reviews.filter((review) => review.eventId === eventId)
    .sort(newestFirst);
  return {
    reviews: reviews.map(withEventTitle),
    summary: summarize(reviews.map((review) => review.rating)),
  };
}

/**
 * То же, что getEventReviews, но для публичного API: отзывы события на
 * модерации, в черновике или отклонённого не отдаём — 404, как у комментариев.
 */
export async function getPublicEventReviews(
  eventId: string,
): Promise<{ reviews: ReviewWithEvent[]; summary: RatingSummary }> {
  const status = !USE_MOCKS
    ? (
        await getPrisma().event.findUnique({
          where: { id: eventId },
          select: { status: true },
        })
      )?.status
    : readStore().events.find((item) => item.id === eventId)?.status;
  if (!status || !PUBLIC_EVENT_STATUSES.includes(status)) {
    throw new ServiceError("NOT_FOUND", "Событие недоступно");
  }
  return getEventReviews(eventId);
}

/** Сводки сразу по нескольким событиям — для кабинета организатора. */
export async function getEventRatings(
  eventIds: string[],
): Promise<Map<string, RatingSummary>> {
  const result = new Map<string, RatingSummary>(
    eventIds.map((id) => [id, { average: null, count: 0 }]),
  );
  if (!eventIds.length) return result;

  if (!USE_MOCKS) {
    const groups = await getPrisma().eventReview.groupBy({
      by: ["eventId"],
      where: { eventId: { in: eventIds } },
      _avg: { rating: true },
      _count: { _all: true },
    });
    for (const group of groups) {
      const average = group._avg.rating;
      result.set(group.eventId, {
        average: average === null ? null : roundAverage(average),
        count: group._count._all,
      });
    }
    return result;
  }

  const reviews = readStore().reviews;
  for (const id of eventIds) {
    result.set(
      id,
      summarize(reviews.filter((review) => review.eventId === id).map((review) => review.rating)),
    );
  }
  return result;
}

/** Рейтинг организатора по всем его событиям и последние отзывы — для его страницы. */
export async function getOrganizerReviews(
  organizerId: string,
  limit = 5,
): Promise<{ summary: RatingSummary; latest: ReviewWithEvent[] }> {
  if (!USE_MOCKS) {
    const where = { event: { organizerId } };
    const [aggregate, latest] = await Promise.all([
      getPrisma().eventReview.aggregate({
        where,
        _avg: { rating: true },
        _count: { _all: true },
      }),
      getPrisma().eventReview.findMany({
        where,
        include: reviewInclude,
        orderBy: { updatedAt: "desc" },
        take: limit,
      }),
    ]);
    const average = aggregate._avg.rating;
    return {
      summary: {
        average: average === null ? null : roundAverage(average),
        count: aggregate._count._all,
      },
      latest: latest.map(mapDatabaseReview),
    };
  }

  const store = readStore();
  const eventIds = new Set(
    store.events.filter((event) => event.organizerId === organizerId).map((event) => event.id),
  );
  const reviews = store.reviews
    .filter((review) => eventIds.has(review.eventId))
    .sort(newestFirst);
  return {
    summary: summarize(reviews.map((review) => review.rating)),
    latest: reviews.slice(0, limit).map(withEventTitle),
  };
}

async function loadEligibility(
  userId: string,
  eventId: string,
): Promise<ReviewEligibilityInput | null> {
  if (!USE_MOCKS) {
    const event = await getPrisma().event.findUnique({
      where: { id: eventId },
      select: {
        status: true,
        endsAt: true,
        archivedAt: true,
        registrations: { where: { userId }, select: { checkedInAt: true } },
      },
    });
    if (!event) return null;
    return {
      status: event.status,
      endsAt: event.endsAt,
      archivedAt: event.archivedAt,
      checkedInAt: event.registrations[0]?.checkedInAt ?? null,
    };
  }

  const store = readStore();
  const event = store.events.find((item) => item.id === eventId);
  if (!event) return null;
  const registration = store.registrations.find(
    (item) => item.eventId === eventId && item.userId === userId,
  );
  return {
    status: event.status,
    endsAt: new Date(event.endsAt),
    archivedAt: event.archivedAt ? new Date(event.archivedAt) : null,
    checkedInAt: registration?.checkedInAt ? new Date(registration.checkedInAt) : null,
  };
}

/**
 * Может ли пользователь оценить событие, и его текущий отзыв.
 * Для формы на странице события и кнопки «Оценить».
 */
export async function getMyReviewState(
  actor: { id: string; role: Role },
  eventId: string,
): Promise<{ canReview: boolean; reason: string | null; review: Review | null }> {
  if (actor.role !== "STUDENT") {
    return { canReview: false, reason: "Оценивают только студенты.", review: null };
  }
  const eligibility = await loadEligibility(actor.id, eventId);
  if (!eligibility) throw new ServiceError("NOT_FOUND", "Событие недоступно");
  const reason = reviewBlockReason(eligibility);

  let review: Review | null = null;
  if (!USE_MOCKS) {
    const found = await getPrisma().eventReview.findUnique({
      where: { eventId_userId: { eventId, userId: actor.id } },
      include: reviewInclude,
    });
    review = found ? withoutEventTitle(mapDatabaseReview(found)) : null;
  } else {
    const found = readStore().reviews.find(
      (item) => item.eventId === eventId && item.userId === actor.id,
    );
    review = found ? { ...found } : null;
  }
  return { canReview: reason === null, reason, review };
}

/** Создаёт отзыв или обновляет свой прежний (один на студента и событие). */
export async function saveReviewForUser(
  actor: ReviewActor,
  input: unknown,
): Promise<Review> {
  if (actor.role !== "STUDENT") {
    throw new ServiceError("FORBIDDEN", "Оценивать события могут только студенты.");
  }
  const parsed = saveReviewInputSchema.parse(input);
  const eligibility = await loadEligibility(actor.id, parsed.eventId);
  if (!eligibility) throw new ServiceError("NOT_FOUND", "Событие недоступно");
  const reason = reviewBlockReason(eligibility);
  if (reason) throw new ServiceError("FORBIDDEN", reason);

  if (!USE_MOCKS) {
    const review = await getPrisma().eventReview.upsert({
      where: { eventId_userId: { eventId: parsed.eventId, userId: actor.id } },
      create: {
        eventId: parsed.eventId,
        userId: actor.id,
        rating: parsed.rating,
        text: parsed.text,
      },
      update: { rating: parsed.rating, text: parsed.text },
      include: reviewInclude,
    });
    return withoutEventTitle(mapDatabaseReview(review));
  }

  return changeStore((store) => {
    const now = new Date().toISOString();
    const existing = store.reviews.find(
      (item) => item.eventId === parsed.eventId && item.userId === actor.id,
    );
    if (existing) {
      existing.rating = parsed.rating;
      existing.text = parsed.text;
      existing.updatedAt = now;
      return { ...existing };
    }
    const review: CampusReview = {
      id: `review-${randomUUID()}`,
      eventId: parsed.eventId,
      userId: actor.id,
      userName: actor.name,
      rating: parsed.rating,
      text: parsed.text,
      createdAt: now,
      updatedAt: now,
    };
    store.reviews.push(review);
    return { ...review };
  });
}

/** Удаляет отзыв: автор — свой, администратор — любой. Возвращает eventId. */
export async function deleteReviewForUser(
  actor: { id: string; role: Role },
  id: string,
): Promise<string> {
  if (actor.role !== "STUDENT" && actor.role !== "ADMIN") {
    throw new ServiceError("FORBIDDEN", "Нельзя удалить отзыв.");
  }

  if (!USE_MOCKS) {
    const review = await getPrisma().eventReview.findUnique({
      where: { id },
      select: { eventId: true, userId: true },
    });
    if (!review) throw new ServiceError("NOT_FOUND", "Отзыв не найден");
    if (actor.role !== "ADMIN" && review.userId !== actor.id) {
      throw new ServiceError("FORBIDDEN", "Нельзя удалить чужой отзыв");
    }
    await getPrisma().eventReview.delete({ where: { id } });
    return review.eventId;
  }

  return changeStore((store) => {
    const review = store.reviews.find((item) => item.id === id);
    if (!review) throw new ServiceError("NOT_FOUND", "Отзыв не найден");
    if (actor.role !== "ADMIN" && review.userId !== actor.id) {
      throw new ServiceError("FORBIDDEN", "Нельзя удалить чужой отзыв");
    }
    store.reviews = store.reviews.filter((item) => item.id !== id);
    return review.eventId;
  });
}

/** Последние отзывы по сайту — для модерации в админке. maxRating — «только низкие». */
export async function getAdminReviews(
  filters: { maxRating?: number } = {},
  limit = 100,
): Promise<ReviewWithEvent[]> {
  const { maxRating } = filters;
  if (!USE_MOCKS) {
    const reviews = await getPrisma().eventReview.findMany({
      where: maxRating ? { rating: { lte: maxRating } } : {},
      include: reviewInclude,
      orderBy: { updatedAt: "desc" },
      take: limit,
    });
    return reviews.map(mapDatabaseReview);
  }

  return readStore()
    .reviews.filter((review) => !maxRating || review.rating <= maxRating)
    .sort(newestFirst)
    .slice(0, limit)
    .map(withEventTitle);
}
