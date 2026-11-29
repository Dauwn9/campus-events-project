/** Статистика посещаемости для обзора админки. Чистая функция: одинакова для базы и демо-режима. */

export type StatsEvent = {
  id: string;
  title: string;
  categoryId: string;
  endsAt: string;
};

export type StatsRegistration = {
  eventId: string;
  status: string;
  createdAt: string;
  checkedInAt: string | null;
};

export type AttendanceStats = {
  attendance: {
    finishedEvents: number;
    confirmed: number;
    attended: number;
    noShows: number;
    /** Доля пришедших, 0–100; null — пока нет завершённых событий с записями. */
    rate: number | null;
  };
  activeStudents: number;
  recentEvents: {
    id: string;
    title: string;
    endsAt: string;
    confirmed: number;
    attended: number;
    rate: number | null;
  }[];
  categories: { id: string; name: string; registrations: number }[];
  weeks: { start: string; count: number }[];
};

const DAY_MS = 86_400_000;
// Астана: UTC+5 без перехода на летнее время — недели считаем по местному времени.
const ZONE_OFFSET_MS = 5 * 60 * 60 * 1000;

/** Начало недели (понедельник, 00:00 по Астане) в UTC. */
export function weekStart(time: number) {
  const local = time + ZONE_OFFSET_MS;
  const day = Math.floor(local / DAY_MS);
  // 1 января 1970 — четверг; (day + 3) % 7 = 0 для понедельника.
  const monday = day - ((day + 3) % 7);
  return monday * DAY_MS - ZONE_OFFSET_MS;
}

const percent = (part: number, total: number) =>
  total > 0 ? Math.round((part / total) * 100) : null;

export function buildAttendanceStats(input: {
  events: StatsEvent[];
  categories: { id: string; name: string }[];
  registrations: StatsRegistration[];
  activeStudents: number;
  now?: number;
  weeksBack?: number;
}): AttendanceStats {
  const now = input.now ?? Date.now();
  const weeksBack = input.weeksBack ?? 8;
  const eventById = new Map(input.events.map((event) => [event.id, event]));
  const finished = input.events.filter((event) => Date.parse(event.endsAt) < now);
  const finishedIds = new Set(finished.map((event) => event.id));

  const perEvent = new Map<string, { confirmed: number; attended: number }>();
  const perCategory = new Map<string, number>();
  const firstWeek = weekStart(now) - (weeksBack - 1) * 7 * DAY_MS;
  const weekCounts = new Map<number, number>();

  for (const registration of input.registrations) {
    const event = eventById.get(registration.eventId);
    if (!event) continue;
    const created = Date.parse(registration.createdAt);
    if (created >= firstWeek) {
      const week = weekStart(created);
      weekCounts.set(week, (weekCounts.get(week) ?? 0) + 1);
    }
    if (registration.status !== "CONFIRMED") continue;
    perCategory.set(event.categoryId, (perCategory.get(event.categoryId) ?? 0) + 1);
    if (!finishedIds.has(event.id)) continue;
    const counts = perEvent.get(event.id) ?? { confirmed: 0, attended: 0 };
    counts.confirmed += 1;
    if (registration.checkedInAt) counts.attended += 1;
    perEvent.set(event.id, counts);
  }

  let confirmed = 0;
  let attended = 0;
  for (const counts of perEvent.values()) {
    confirmed += counts.confirmed;
    attended += counts.attended;
  }

  return {
    attendance: {
      finishedEvents: finished.length,
      confirmed,
      attended,
      noShows: confirmed - attended,
      rate: percent(attended, confirmed),
    },
    activeStudents: input.activeStudents,
    recentEvents: finished
      .filter((event) => perEvent.has(event.id))
      .sort((a, b) => Date.parse(b.endsAt) - Date.parse(a.endsAt))
      .slice(0, 6)
      .map((event) => {
        const counts = perEvent.get(event.id)!;
        return {
          id: event.id,
          title: event.title,
          endsAt: event.endsAt,
          ...counts,
          rate: percent(counts.attended, counts.confirmed),
        };
      }),
    categories: input.categories
      .map((category) => ({
        id: category.id,
        name: category.name,
        registrations: perCategory.get(category.id) ?? 0,
      }))
      .filter((category) => category.registrations > 0)
      .sort((a, b) => b.registrations - a.registrations)
      .slice(0, 6),
    weeks: Array.from({ length: weeksBack }, (_, index) => {
      const start = firstWeek + index * 7 * DAY_MS;
      return { start: new Date(start).toISOString(), count: weekCounts.get(start) ?? 0 };
    }),
  };
}
