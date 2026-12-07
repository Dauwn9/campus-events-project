/**
 * Подробная статистика для вкладки «Статистика» в админке.
 * Чистая функция: одинакова для базы и демо-режима.
 *
 * Фильтры:
 * - период — по дате начала события (день по Астане, UTC+5);
 * - категория и организатор — по событию;
 * - высшая школа — по студенту: считаются только записи студентов этой школы.
 */

export type DetailedStatsFilters = {
  from?: string;
  to?: string;
  category?: string;
  school?: string;
  organizer?: string;
};

export type DetailedStatsEvent = {
  id: string;
  title: string;
  categoryId: string;
  categoryName: string;
  organizerId: string;
  organizerName: string;
  startsAt: string;
  endsAt: string;
  capacity: number;
};

export type DetailedStatsRegistration = {
  eventId: string;
  status: string;
  createdAt: string;
  checkedInAt: string | null;
  school: string | null;
};

export type DetailedStatsReview = { eventId: string; rating: number };

type Counts = {
  confirmed: number;
  waitlist: number;
  cancelled: number;
  /** Подтверждённые записи на уже закончившиеся события — база для посещаемости. */
  finishedConfirmed: number;
  attended: number;
};

export type StatsGroupRow = {
  id: string;
  name: string;
  events: number;
  confirmed: number;
  attended: number;
  /** Доля пришедших среди записавшихся на закончившиеся события, 0–100. */
  rate: number | null;
  reviews: number;
  avgRating: number | null;
};

export type StatsEventRow = {
  id: string;
  title: string;
  startsAt: string;
  categoryName: string;
  organizerId: string;
  organizerName: string;
  capacity: number;
  confirmed: number;
  waitlist: number;
  attended: number;
  finished: boolean;
  rate: number | null;
  reviews: number;
  avgRating: number | null;
};

export type TimelineGranularity = "day" | "week" | "month";

export type DetailedStats = {
  totals: {
    events: number;
    finishedEvents: number;
    capacity: number;
    confirmed: number;
    waitlist: number;
    cancelled: number;
    attended: number;
    noShows: number;
    attendanceRate: number | null;
    /** Заполненность: подтверждённые записи от суммы лимитов, 0–100. */
    fillRate: number | null;
    reviews: number;
    avgRating: number | null;
  };
  timeline: {
    granularity: TimelineGranularity;
    buckets: { start: string; count: number }[];
  };
  categories: StatsGroupRow[];
  organizers: StatsGroupRow[];
  schools: { name: string; confirmed: number; attended: number; rate: number | null }[];
  events: StatsEventRow[];
};

const DAY_MS = 86_400_000;
// Астана: UTC+5 без перехода на летнее время.
const ZONE_OFFSET_MS = 5 * 60 * 60 * 1000;
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
export const NO_SCHOOL = "Без высшей школы";

/** День по Астане в виде YYYY-MM-DD. */
export function localDateKey(iso: string | number) {
  const time = typeof iso === "number" ? iso : Date.parse(iso);
  return new Date(time + ZONE_OFFSET_MS).toISOString().slice(0, 10);
}

/** Полночь дня YYYY-MM-DD по Астане, в миллисекундах UTC. */
function localDayStart(key: string) {
  return Date.parse(`${key}T00:00:00.000Z`) - ZONE_OFFSET_MS;
}

function isDateKey(value: string | undefined): value is string {
  return Boolean(value && DATE_KEY.test(value) && !Number.isNaN(Date.parse(value)));
}

/** Оставляет из параметров адреса только допустимые значения. */
export function parseStatsFilters(
  params: Record<string, string | string[] | undefined>,
): DetailedStatsFilters {
  const single = (key: string) => {
    const value = params[key];
    const text = Array.isArray(value) ? value[0] : value;
    return text?.trim() || undefined;
  };
  let from = isDateKey(single("from")) ? single("from") : undefined;
  let to = isDateKey(single("to")) ? single("to") : undefined;
  if (from && to && from > to) [from, to] = [to, from];
  return {
    from,
    to,
    category: single("category"),
    school: single("school"),
    organizer: single("organizer"),
  };
}

const percent = (part: number, total: number) =>
  total > 0 ? Math.round((part / total) * 100) : null;

const average = (sum: number, count: number) =>
  count > 0 ? Math.round((sum / count) * 10) / 10 : null;

function emptyCounts(): Counts {
  return { confirmed: 0, waitlist: 0, cancelled: 0, finishedConfirmed: 0, attended: 0 };
}

/** Начало корзины графика: день, понедельник недели или первое число месяца. */
function bucketStart(time: number, granularity: TimelineGranularity) {
  const key = localDateKey(time);
  if (granularity === "month") return localDayStart(`${key.slice(0, 7)}-01`);
  const day = localDayStart(key);
  if (granularity === "day") return day;
  // 1 января 1970 — четверг; (index + 3) % 7 = 0 для понедельника.
  const index = Math.round((day + ZONE_OFFSET_MS) / DAY_MS);
  return day - ((index + 3) % 7) * DAY_MS;
}

function nextBucket(start: number, granularity: TimelineGranularity) {
  if (granularity === "day") return start + DAY_MS;
  if (granularity === "week") return start + 7 * DAY_MS;
  const [year, month] = localDateKey(start).split("-").map(Number);
  const next = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`;
  return localDayStart(next);
}

function chooseGranularity(first: number, last: number): TimelineGranularity {
  const days = (last - first) / DAY_MS + 1;
  if (days <= 31) return "day";
  if (days <= 26 * 7) return "week";
  return "month";
}

function groupRows(
  events: DetailedStatsEvent[],
  key: (event: DetailedStatsEvent) => { id: string; name: string },
  perEvent: Map<string, Counts>,
  ratings: Map<string, { sum: number; count: number }>,
): StatsGroupRow[] {
  const groups = new Map<
    string,
    { name: string; events: number; counts: Counts; sum: number; reviews: number }
  >();
  for (const event of events) {
    const { id, name } = key(event);
    const group = groups.get(id) ?? {
      name,
      events: 0,
      counts: emptyCounts(),
      sum: 0,
      reviews: 0,
    };
    group.events += 1;
    const counts = perEvent.get(event.id) ?? emptyCounts();
    group.counts.confirmed += counts.confirmed;
    group.counts.finishedConfirmed += counts.finishedConfirmed;
    group.counts.attended += counts.attended;
    const rating = ratings.get(event.id);
    if (rating) {
      group.sum += rating.sum;
      group.reviews += rating.count;
    }
    groups.set(id, group);
  }
  return [...groups.entries()]
    .map(([id, group]) => ({
      id,
      name: group.name,
      events: group.events,
      confirmed: group.counts.confirmed,
      attended: group.counts.attended,
      rate: percent(group.counts.attended, group.counts.finishedConfirmed),
      reviews: group.reviews,
      avgRating: average(group.sum, group.reviews),
    }))
    .sort((a, b) => b.confirmed - a.confirmed || a.name.localeCompare(b.name, "ru"));
}

export function buildDetailedStats(input: {
  events: DetailedStatsEvent[];
  registrations: DetailedStatsRegistration[];
  reviews: DetailedStatsReview[];
  filters: DetailedStatsFilters;
  now?: number;
}): DetailedStats {
  const now = input.now ?? Date.now();
  const { filters } = input;

  const events = input.events
    .filter((event) => {
      const day = localDateKey(event.startsAt);
      return (
        (!filters.from || day >= filters.from) &&
        (!filters.to || day <= filters.to) &&
        (!filters.category || event.categoryId === filters.category) &&
        (!filters.organizer || event.organizerId === filters.organizer)
      );
    })
    .sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt));
  const eventById = new Map(events.map((event) => [event.id, event]));
  const isFinished = (event: DetailedStatsEvent) => Date.parse(event.endsAt) < now;

  const registrations = input.registrations.filter(
    (registration) =>
      eventById.has(registration.eventId) &&
      (!filters.school || (registration.school ?? NO_SCHOOL) === filters.school),
  );

  const perEvent = new Map<string, Counts>();
  const perSchool = new Map<string, { confirmed: number; finished: number; attended: number }>();
  for (const registration of registrations) {
    const event = eventById.get(registration.eventId)!;
    const counts = perEvent.get(event.id) ?? emptyCounts();
    if (registration.status === "WAITLIST") counts.waitlist += 1;
    else if (registration.status === "CANCELLED") counts.cancelled += 1;
    else if (registration.status === "CONFIRMED") {
      counts.confirmed += 1;
      const school = perSchool.get(registration.school ?? NO_SCHOOL) ?? {
        confirmed: 0,
        finished: 0,
        attended: 0,
      };
      school.confirmed += 1;
      if (isFinished(event)) {
        counts.finishedConfirmed += 1;
        school.finished += 1;
        if (registration.checkedInAt) {
          counts.attended += 1;
          school.attended += 1;
        }
      }
      perSchool.set(registration.school ?? NO_SCHOOL, school);
    }
    perEvent.set(event.id, counts);
  }

  const ratings = new Map<string, { sum: number; count: number }>();
  for (const review of input.reviews) {
    if (!eventById.has(review.eventId)) continue;
    const rating = ratings.get(review.eventId) ?? { sum: 0, count: 0 };
    rating.sum += review.rating;
    rating.count += 1;
    ratings.set(review.eventId, rating);
  }

  const totals = emptyCounts();
  for (const counts of perEvent.values()) {
    totals.confirmed += counts.confirmed;
    totals.waitlist += counts.waitlist;
    totals.cancelled += counts.cancelled;
    totals.finishedConfirmed += counts.finishedConfirmed;
    totals.attended += counts.attended;
  }
  let ratingSum = 0;
  let ratingCount = 0;
  for (const rating of ratings.values()) {
    ratingSum += rating.sum;
    ratingCount += rating.count;
  }
  const capacity = events.reduce((sum, event) => sum + event.capacity, 0);

  // График: записи (все статусы) по дате создания, от начала периода до его конца.
  const created = registrations.map((registration) => Date.parse(registration.createdAt));
  const first = filters.from
    ? localDayStart(filters.from)
    : created.length
      ? Math.min(...created)
      : now;
  const last = filters.to
    ? localDayStart(filters.to)
    : Math.max(now, ...created);
  const granularity = chooseGranularity(first, last);
  const bucketCounts = new Map<number, number>();
  for (const time of created) {
    const start = bucketStart(time, granularity);
    bucketCounts.set(start, (bucketCounts.get(start) ?? 0) + 1);
  }
  const buckets: { start: string; count: number }[] = [];
  for (
    let start = bucketStart(first, granularity);
    start <= last && buckets.length < 400;
    start = nextBucket(start, granularity)
  ) {
    buckets.push({ start: new Date(start).toISOString(), count: bucketCounts.get(start) ?? 0 });
  }

  return {
    totals: {
      events: events.length,
      finishedEvents: events.filter(isFinished).length,
      capacity,
      confirmed: totals.confirmed,
      waitlist: totals.waitlist,
      cancelled: totals.cancelled,
      attended: totals.attended,
      noShows: totals.finishedConfirmed - totals.attended,
      attendanceRate: percent(totals.attended, totals.finishedConfirmed),
      fillRate: percent(totals.confirmed, capacity),
      reviews: ratingCount,
      avgRating: average(ratingSum, ratingCount),
    },
    timeline: { granularity, buckets },
    categories: groupRows(
      events,
      (event) => ({ id: event.categoryId, name: event.categoryName }),
      perEvent,
      ratings,
    ),
    organizers: groupRows(
      events,
      (event) => ({ id: event.organizerId, name: event.organizerName }),
      perEvent,
      ratings,
    ),
    schools: [...perSchool.entries()]
      .map(([name, school]) => ({
        name,
        confirmed: school.confirmed,
        attended: school.attended,
        rate: percent(school.attended, school.finished),
      }))
      .sort(
        (a, b) =>
          Number(a.name === NO_SCHOOL) - Number(b.name === NO_SCHOOL) ||
          b.confirmed - a.confirmed ||
          a.name.localeCompare(b.name, "ru"),
      ),
    events: events.map((event) => {
      const counts = perEvent.get(event.id) ?? emptyCounts();
      const rating = ratings.get(event.id);
      const finished = isFinished(event);
      return {
        id: event.id,
        title: event.title,
        startsAt: event.startsAt,
        categoryName: event.categoryName,
        organizerId: event.organizerId,
        organizerName: event.organizerName,
        capacity: event.capacity,
        confirmed: counts.confirmed,
        waitlist: counts.waitlist,
        attended: counts.attended,
        finished,
        rate: finished ? percent(counts.attended, counts.finishedConfirmed) : null,
        reviews: rating?.count ?? 0,
        avgRating: rating ? average(rating.sum, rating.count) : null,
      };
    }),
  };
}

/** CSV для Excel: разделитель «;», BOM, кавычки вокруг каждого поля. */
export function statsEventsCsv(rows: StatsEventRow[]) {
  const header = [
    "Событие",
    "Начало",
    "Категория",
    "Организатор",
    "Лимит",
    "Записано",
    "Лист ожидания",
    "Пришли",
    "Посещаемость, %",
    "Отзывов",
    "Средняя оценка",
  ];
  const escape = (value: string | number | null) =>
    `"${String(value ?? "").replace(/"/g, '""')}"`;
  const lines = rows.map((row) =>
    [
      row.title,
      localDateKey(row.startsAt),
      row.categoryName,
      row.organizerName,
      row.capacity,
      row.confirmed,
      row.waitlist,
      row.finished ? row.attended : "",
      row.rate,
      row.reviews,
      row.avgRating === null ? "" : String(row.avgRating).replace(".", ","),
    ]
      .map(escape)
      .join(";"),
  );
  return `﻿${[header.map(escape).join(";"), ...lines].join("\r\n")}`;
}
