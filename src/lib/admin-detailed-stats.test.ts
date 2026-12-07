import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDetailedStats,
  localDateKey,
  NO_SCHOOL,
  parseStatsFilters,
  statsEventsCsv,
  type DetailedStatsEvent,
  type DetailedStatsRegistration,
} from "./admin-detailed-stats";

const now = Date.parse("2026-12-07T06:00:00.000Z"); // понедельник, 11:00 по Астане

const event = (id: string, startsAt: string, extra: Partial<DetailedStatsEvent> = {}) => ({
  id,
  title: `Событие ${id}`,
  categoryId: "sport",
  categoryName: "Спорт",
  organizerId: "org1",
  organizerName: "Организатор 1",
  startsAt,
  endsAt: new Date(Date.parse(startsAt) + 2 * 3_600_000).toISOString(),
  capacity: 10,
  ...extra,
});

const registration = (
  eventId: string,
  status: string,
  checkedIn: boolean,
  school: string | null = "ВШ ИТ",
  createdAt = "2026-11-20T08:00:00.000Z",
): DetailedStatsRegistration => ({
  eventId,
  status,
  createdAt,
  checkedInAt: checkedIn ? "2026-11-25T09:00:00.000Z" : null,
  school,
});

const events = [
  event("a", "2026-11-25T09:00:00.000Z"),
  event("b", "2026-12-01T09:00:00.000Z", {
    categoryId: "it",
    categoryName: "IT",
    organizerId: "org2",
    organizerName: "Организатор 2",
  }),
  event("c", "2026-12-20T09:00:00.000Z"), // ещё не прошло
];
const registrations = [
  registration("a", "CONFIRMED", true),
  registration("a", "CONFIRMED", false, "ВШ бизнеса"),
  registration("a", "CANCELLED", false),
  registration("b", "CONFIRMED", true, null),
  registration("b", "WAITLIST", false),
  registration("c", "CONFIRMED", false),
];
const reviews = [
  { eventId: "a", rating: 5 },
  { eventId: "a", rating: 4 },
  { eventId: "b", rating: 3 },
];

test("день по Астане: 19:00 UTC — уже следующий день", () => {
  assert.equal(localDateKey("2026-11-30T18:59:00.000Z"), "2026-11-30");
  assert.equal(localDateKey("2026-11-30T19:00:00.000Z"), "2026-12-01");
});

test("фильтры из адреса: неверные даты отброшены, перепутанные — переставлены", () => {
  assert.deepEqual(parseStatsFilters({ from: "2026-13-40", to: "вчера", category: " " }), {
    from: undefined,
    to: undefined,
    category: undefined,
    school: undefined,
    organizer: undefined,
  });
  const swapped = parseStatsFilters({ from: "2026-12-10", to: "2026-12-01", school: ["ВШ ИТ"] });
  assert.equal(swapped.from, "2026-12-01");
  assert.equal(swapped.to, "2026-12-10");
  assert.equal(swapped.school, "ВШ ИТ");
});

test("итоги без фильтров: посещаемость только по прошедшим событиям", () => {
  const stats = buildDetailedStats({ events, registrations, reviews, filters: {}, now });
  assert.equal(stats.totals.events, 3);
  assert.equal(stats.totals.finishedEvents, 2);
  assert.equal(stats.totals.confirmed, 4);
  assert.equal(stats.totals.waitlist, 1);
  assert.equal(stats.totals.cancelled, 1);
  assert.equal(stats.totals.attended, 2);
  assert.equal(stats.totals.noShows, 1);
  assert.equal(stats.totals.attendanceRate, 67);
  assert.equal(stats.totals.fillRate, 13); // 4 из 30 мест
  assert.equal(stats.totals.reviews, 3);
  assert.equal(stats.totals.avgRating, 4);
  // Новые события — первыми; у непрошедшего посещаемости нет.
  assert.deepEqual(
    stats.events.map((row) => [row.id, row.rate]),
    [["c", null], ["b", 100], ["a", 50]],
  );
});

test("группы: категории, организаторы и школы", () => {
  const stats = buildDetailedStats({ events, registrations, reviews, filters: {}, now });
  assert.deepEqual(
    stats.categories.map((row) => [row.name, row.events, row.confirmed, row.rate, row.avgRating]),
    [
      ["Спорт", 2, 3, 50, 4.5],
      ["IT", 1, 1, 100, 3],
    ],
  );
  assert.deepEqual(
    stats.organizers.map((row) => [row.id, row.reviews]),
    [["org1", 2], ["org2", 1]],
  );
  assert.deepEqual(stats.schools, [
    { name: "ВШ ИТ", confirmed: 2, attended: 1, rate: 100 },
    { name: "ВШ бизнеса", confirmed: 1, attended: 0, rate: 0 },
    { name: NO_SCHOOL, confirmed: 1, attended: 1, rate: 100 },
  ]);
});

test("период, категория, организатор и школа сужают выборку", () => {
  const period = buildDetailedStats({
    events,
    registrations,
    reviews,
    filters: { from: "2026-12-01", to: "2026-12-31" },
    now,
  });
  assert.deepEqual(period.events.map((row) => row.id), ["c", "b"]);
  assert.equal(period.totals.avgRating, 3);

  const organizer = buildDetailedStats({
    events,
    registrations,
    reviews,
    filters: { organizer: "org2" },
    now,
  });
  assert.deepEqual(organizer.events.map((row) => row.id), ["b"]);

  const school = buildDetailedStats({
    events,
    registrations,
    reviews,
    filters: { school: "ВШ бизнеса", category: "sport" },
    now,
  });
  assert.equal(school.totals.confirmed, 1);
  assert.equal(school.totals.attendanceRate, 0);
  assert.equal(school.totals.events, 2);
});

test("график: по дням для короткого периода, по неделям для длинного", () => {
  const short = buildDetailedStats({
    events,
    registrations,
    reviews,
    filters: { from: "2026-11-18", to: "2026-11-24" },
    now,
  });
  assert.equal(short.timeline.granularity, "day");
  assert.equal(short.timeline.buckets.length, 7);
  // В периоде нет событий (25.11 не входит) — записей нет.
  assert.equal(short.timeline.buckets.reduce((sum, bucket) => sum + bucket.count, 0), 0);

  const long = buildDetailedStats({
    events,
    registrations,
    reviews,
    filters: { from: "2026-10-01", to: "2026-12-31" },
    now,
  });
  assert.equal(long.timeline.granularity, "week");
  // Первая неделя начинается в понедельник 28.09 по Астане.
  assert.equal(long.timeline.buckets[0].start, "2026-09-27T19:00:00.000Z");
  assert.equal(long.timeline.buckets.reduce((sum, bucket) => sum + bucket.count, 0), 6);
});

test("CSV: BOM, «;» и экранирование кавычек", () => {
  const stats = buildDetailedStats({
    events: [event("q", "2026-11-25T09:00:00.000Z", { title: 'Квиз "Кампус"' })],
    registrations: [registration("q", "CONFIRMED", true)],
    reviews: [{ eventId: "q", rating: 5 }, { eventId: "q", rating: 4 }],
    filters: {},
    now,
  });
  const csv = statsEventsCsv(stats.events);
  assert.ok(csv.startsWith("﻿\"Событие\";"));
  assert.ok(csv.includes('"Квиз ""Кампус"""'));
  assert.ok(csv.endsWith('"1";"100";"2";"4,5"'));
});
