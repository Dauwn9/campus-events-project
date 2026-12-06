import test from "node:test";
import assert from "node:assert/strict";
import { REVIEW_WINDOW_DAYS, reviewBlockReason, type ReviewEligibilityInput } from "./reviews";
import { saveReviewInputSchema } from "@/lib/validators/review";

const now = new Date("2026-12-07T12:00:00Z");
const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

const attended: ReviewEligibilityInput = {
  status: "FINISHED",
  endsAt: daysAgo(1),
  archivedAt: null,
  checkedInAt: daysAgo(1.1),
};

test("отмеченный на входе студент может оценить прошедшее событие", () => {
  assert.equal(reviewBlockReason(attended, now), null);
  assert.equal(reviewBlockReason({ ...attended, status: "PUBLISHED" }, now), null);
});

test("архивное событие оценить можно", () => {
  assert.equal(reviewBlockReason({ ...attended, archivedAt: daysAgo(0.5) }, now), null);
});

test("без отметки на входе оценить нельзя", () => {
  assert.match(reviewBlockReason({ ...attended, checkedInAt: null }, now) ?? "", /отметили на входе/);
});

test("до окончания события оценить нельзя", () => {
  const ongoing = { ...attended, status: "PUBLISHED", endsAt: new Date(now.getTime() + 60_000) };
  assert.match(reviewBlockReason(ongoing, now) ?? "", /после окончания/);
});

test("отменённое, черновик и событие на модерации оценить нельзя", () => {
  assert.match(reviewBlockReason({ ...attended, status: "CANCELLED" }, now) ?? "", /отменено/);
  for (const status of ["DRAFT", "PENDING", "REJECTED"]) {
    assert.notEqual(reviewBlockReason({ ...attended, status }, now), null, status);
  }
});

test(`оценку можно поставить в течение ${REVIEW_WINDOW_DAYS} дней`, () => {
  assert.equal(reviewBlockReason({ ...attended, endsAt: daysAgo(REVIEW_WINDOW_DAYS - 1) }, now), null);
  assert.match(
    reviewBlockReason({ ...attended, endsAt: daysAgo(REVIEW_WINDOW_DAYS + 1) }, now) ?? "",
    /в течение/,
  );
});

test("оценка — целое от 1 до 5, пустой текст становится null", () => {
  const parsed = saveReviewInputSchema.parse({ eventId: "e1", rating: "4", text: "   " });
  assert.equal(parsed.rating, 4);
  assert.equal(parsed.text, null);
  for (const rating of [0, 6, 2.5, "abc"]) {
    assert.equal(saveReviewInputSchema.safeParse({ eventId: "e1", rating }).success, false, String(rating));
  }
  assert.equal(
    saveReviewInputSchema.safeParse({ eventId: "e1", rating: 5, text: "x".repeat(1001) }).success,
    false,
  );
});
