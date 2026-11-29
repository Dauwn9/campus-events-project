import assert from "node:assert/strict";
import test from "node:test";
import {
  canRestore,
  decideLogin,
  formatCountdown,
  isBlockActive,
  joinFullName,
  purgeDate,
} from "./account-status";

const NOW = new Date("2026-12-01T12:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const inFuture = (ms: number) => new Date(NOW.getTime() + ms);
const normal = { blocked: false, blockedUntil: null, deletedAt: null };

test("обычный пользователь входит", () => {
  assert.deepEqual(decideLogin(normal, { restore: false, now: NOW }), {
    kind: "allow",
  });
});

test("блокировка со сроком показывает дату разблокировки", () => {
  const until = inFuture(2 * 60 * 60 * 1000);
  assert.deepEqual(
    decideLogin({ ...normal, blocked: true, blockedUntil: until }, { restore: false, now: NOW }),
    { kind: "blocked", until },
  );
});

test("бессрочная блокировка возвращает until = null", () => {
  assert.deepEqual(
    decideLogin({ ...normal, blocked: true }, { restore: false, now: NOW }),
    { kind: "blocked", until: null },
  );
});

test("истёкшая блокировка больше не мешает входу", () => {
  const user = { ...normal, blocked: true, blockedUntil: ago(1000) };
  assert.equal(isBlockActive(user, NOW), false);
  assert.equal(decideLogin(user, { restore: false, now: NOW }).kind, "allow");
});

test("удалённый аккаунт: вход предлагает восстановление до даты стирания", () => {
  const deletedAt = ago(10 * DAY);
  const decision = decideLogin({ ...normal, deletedAt }, { restore: false, now: NOW });
  assert.equal(decision.kind, "deleted");
  assert.equal(
    decision.kind === "deleted" && decision.purgeAt.toISOString(),
    new Date(deletedAt.getTime() + 30 * DAY).toISOString(),
  );
});

test("удалённый аккаунт восстанавливается, если пользователь подтвердил", () => {
  assert.equal(
    decideLogin({ ...normal, deletedAt: ago(29 * DAY) }, { restore: true, now: NOW }).kind,
    "restore",
  );
});

test("после 30 дней восстановить нельзя", () => {
  const deletedAt = ago(30 * DAY);
  assert.equal(canRestore(deletedAt, NOW), false);
  assert.equal(decideLogin({ ...normal, deletedAt }, { restore: true, now: NOW }).kind, "expired");
  assert.equal(canRestore(ago(30 * DAY - 1000), NOW), true);
});

test("восстановленный, но заблокированный аккаунт всё равно не входит", () => {
  const until = inFuture(DAY);
  assert.deepEqual(
    decideLogin(
      { blocked: true, blockedUntil: until, deletedAt: ago(DAY) },
      { restore: true, now: NOW },
    ),
    { kind: "blocked", until },
  );
});

test("дата стирания — ровно через 30 дней", () => {
  assert.equal(
    purgeDate(new Date("2026-12-01T00:00:00.000Z")).toISOString(),
    "2026-12-31T00:00:00.000Z",
  );
});

test("таймер блокировки форматируется понятно", () => {
  assert.equal(formatCountdown(0), "00:00:00");
  assert.equal(formatCountdown(-5000), "00:00:00");
  assert.equal(formatCountdown(65 * 1000), "00:01:05");
  assert.equal(formatCountdown(2 * DAY + 3 * 3600 * 1000 + 15 * 60 * 1000 + 9000), "2 д 03:15:09");
});

test("полное имя собирается из имени и фамилии", () => {
  assert.equal(joinFullName(" Дарья ", " Ким "), "Дарья Ким");
  assert.equal(joinFullName("Дарья", ""), "Дарья");
});
