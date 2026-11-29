import test from "node:test";
import assert from "node:assert/strict";
import { buildAttendanceStats, weekStart } from "./admin-stats";
import {
  ACADEMIC_GROUPS,
  isKnownGroup,
  schoolForGroup,
} from "./academic-groups";
import { applyNoShow } from "./services/attendance";
import { changedFields, formatAuditValue } from "./services/audit";
import { getAuditActionKey } from "./audit-history";

const now = Date.parse("2026-11-29T12:00:00.000Z"); // воскресенье

test("неделя начинается в понедельник 00:00 по Астане", () => {
  // Пн 23.11 00:00 Астана = Вс 22.11 19:00 UTC
  assert.equal(new Date(weekStart(now)).toISOString(), "2026-11-22T19:00:00.000Z");
  assert.equal(
    weekStart(Date.parse("2026-11-22T19:00:00.000Z")),
    Date.parse("2026-11-22T19:00:00.000Z"),
  );
  assert.equal(
    weekStart(Date.parse("2026-11-22T18:59:00.000Z")),
    Date.parse("2026-11-15T19:00:00.000Z"),
  );
});

test("статистика: посещаемость, неявки, категории и недели", () => {
  const stats = buildAttendanceStats({
    now,
    activeStudents: 2,
    categories: [
      { id: "it", name: "IT" },
      { id: "art", name: "Искусство" },
      { id: "empty", name: "Пусто" },
    ],
    events: [
      { id: "past", title: "Хакатон", categoryId: "it", endsAt: "2026-11-20T10:00:00.000Z" },
      { id: "past2", title: "Выставка", categoryId: "art", endsAt: "2026-11-25T10:00:00.000Z" },
      { id: "future", title: "Лекция", categoryId: "it", endsAt: "2026-12-10T10:00:00.000Z" },
    ],
    registrations: [
      { eventId: "past", status: "CONFIRMED", createdAt: "2026-11-10T10:00:00.000Z", checkedInAt: "2026-11-20T09:00:00.000Z" },
      { eventId: "past", status: "CONFIRMED", createdAt: "2026-11-10T10:00:00.000Z", checkedInAt: "2026-11-20T09:00:00.000Z" },
      { eventId: "past", status: "CONFIRMED", createdAt: "2026-11-11T10:00:00.000Z", checkedInAt: null },
      { eventId: "past", status: "CANCELLED", createdAt: "2026-11-11T10:00:00.000Z", checkedInAt: null },
      { eventId: "past2", status: "CONFIRMED", createdAt: "2026-11-24T10:00:00.000Z", checkedInAt: null },
      { eventId: "future", status: "CONFIRMED", createdAt: "2026-11-28T10:00:00.000Z", checkedInAt: null },
      { eventId: "unknown", status: "CONFIRMED", createdAt: "2026-11-28T10:00:00.000Z", checkedInAt: null },
    ],
  });
  assert.deepEqual(stats.attendance, {
    finishedEvents: 2,
    confirmed: 4,
    attended: 2,
    noShows: 2,
    rate: 50,
  });
  assert.equal(stats.activeStudents, 2);
  // Новое событие в списке первым, будущие события не считаются.
  assert.deepEqual(
    stats.recentEvents.map((event) => [event.id, event.attended, event.confirmed, event.rate]),
    [
      ["past2", 0, 1, 0],
      ["past", 2, 3, 67],
    ],
  );
  // Категории без записей не показываются; отменённые записи не считаются.
  assert.deepEqual(
    stats.categories.map((category) => [category.id, category.registrations]),
    [
      ["it", 4],
      ["art", 1],
    ],
  );
  assert.equal(stats.weeks.length, 8);
  assert.equal(stats.weeks.at(-1)!.count, 2); // неделя с 23.11: записи 24.11 и 28.11
  assert.equal(stats.weeks.reduce((sum, week) => sum + week.count, 0), 6);
});

test("статистика без данных не делит на ноль", () => {
  const stats = buildAttendanceStats({ now, activeStudents: 0, categories: [], events: [], registrations: [] });
  assert.equal(stats.attendance.rate, null);
  assert.deepEqual(stats.recentEvents, []);
  assert.ok(stats.weeks.every((week) => week.count === 0));
});

test("неявки: вторая сбрасывает «Активный» и прогресс, первая — нет", () => {
  const active = { priorityStatus: "ACTIVE" as const, noShowCount: 0, priorityVisits: 4 };
  const first = applyNoShow(active);
  assert.deepEqual(first, { ...active, noShowCount: 1, reset: false });
  const second = applyNoShow(first);
  assert.deepEqual(second, {
    priorityStatus: "STANDARD",
    noShowCount: 0,
    priorityVisits: 0,
    reset: true,
  });
  // У обычного студента вторая неявка обнуляет прогресс к «Активному».
  assert.equal(
    applyNoShow({ priorityStatus: "STANDARD", noShowCount: 1, priorityVisits: 2 }).priorityVisits,
    0,
  );
});

test("справочник групп: школа определяется по группе", () => {
  assert.equal(schoolForGroup("IT-23-1"), "Высшая школа информационных технологий");
  assert.equal(schoolForGroup(" ba-24-1 "), "Высшая школа бизнеса");
  assert.equal(schoolForGroup("XX-99-9"), null);
  assert.equal(isKnownGroup("LAW-25-2"), true);
  assert.equal(isKnownGroup(""), false);
  const codes = ACADEMIC_GROUPS.map((group) => group.code);
  assert.equal(new Set(codes).size, codes.length, "коды групп не повторяются");
});

test("журнал: значения в тех же подписях, что и в демо-режиме", () => {
  assert.equal(formatAuditValue("status", "PUBLISHED"), "Опубликовано");
  assert.equal(formatAuditValue("role", "ORGANIZER"), "Организатор");
  assert.equal(formatAuditValue("blocked", false), "Активен");
  assert.equal(formatAuditValue("archivedAt", null), "—");
  assert.equal(formatAuditValue("categoryId", "c1", new Map([["c1", "IT"]])), "IT");
  assert.equal(
    formatAuditValue("startsAt", new Date("2026-12-01T10:00:00.000Z")),
    "2026-12-01T10:00:00.000Z",
  );
  // По этим подписям «История изменений» определяет действие.
  const entry = (field: string, oldValue: string, newValue: string) =>
    getAuditActionKey({ field, entityType: "EVENT", oldValue, newValue });
  assert.equal(entry("status", "На модерации", formatAuditValue("status", "PUBLISHED")), "publish");
  assert.equal(entry("blocked", "Заблокирован", formatAuditValue("blocked", false)), "unblock");
  assert.equal(entry("archivedAt", "2026-11-01", formatAuditValue("archivedAt", null)), "restore");
});

test("журнал: записываются только поля, которые изменились", () => {
  const before = { title: "A", capacity: 10, startsAt: new Date("2026-12-01T10:00:00Z"), rejectionReason: null };
  const after = { title: "B", capacity: 10, startsAt: new Date("2026-12-01T10:00:00Z"), rejectionReason: null };
  assert.deepEqual(changedFields(before, after, ["title", "capacity", "startsAt", "rejectionReason"]), [
    { field: "title", oldValue: "A", newValue: "B" },
  ]);
  // Создание: каждое заполненное поле — изменение с «—».
  assert.deepEqual(
    changedFields(null, { title: "A", rejectionReason: null }, ["title", "rejectionReason"]).map((c) => c.field),
    ["title"],
  );
});
