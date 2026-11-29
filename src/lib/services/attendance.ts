import { getPrisma } from "@/lib/prisma";
import { USE_MOCKS } from "./errors";

/** Сколько неявок с последнего сброса возвращают статус в STANDARD (раздел 5 плана). */
export const NO_SHOWS_TO_RESET = 2;

type PriorityState = {
  priorityStatus: "STANDARD" | "ACTIVE";
  noShowCount: number;
  priorityVisits: number;
};

/**
 * Что происходит с пользователем после ещё одной неявки.
 * При 2 неявках статус возвращается в STANDARD, счётчик неявок и прогресс
 * к «Активному» обнуляются. attendedCount (посещения за всё время) не трогаем.
 */
export function applyNoShow(state: PriorityState): PriorityState & { reset: boolean } {
  const noShowCount = state.noShowCount + 1;
  if (noShowCount >= NO_SHOWS_TO_RESET)
    return { priorityStatus: "STANDARD", noShowCount: 0, priorityVisits: 0, reset: true };
  return { ...state, noShowCount, reset: false };
}

export type NoShowRunResult = { counted: number; resetUsers: number };

/**
 * Засчитать неявки по завершённым событиям: запись CONFIRMED без отметки
 * входа после окончания события. Повторный запуск безопасен — у записи
 * ставится noShowAt, и второй раз она не считается.
 *
 * Запускается Vercel Cron (/api/cron/attendance) и при открытии обзора админки.
 */
export async function processNoShows(
  now = new Date(),
  batchSize = 200,
): Promise<NoShowRunResult> {
  // В демо-режиме неявки не хранятся: статус считается из посещений на лету.
  if (USE_MOCKS) return { counted: 0, resetUsers: 0 };

  const prisma = getPrisma();
  const pending = await prisma.registration.findMany({
    where: {
      status: "CONFIRMED",
      checkedInAt: null,
      noShowAt: null,
      event: { endsAt: { lt: now }, status: { in: ["PUBLISHED", "FINISHED"] } },
    },
    select: { id: true, userId: true },
    orderBy: { createdAt: "asc" },
    take: batchSize,
  });

  let counted = 0;
  let resetUsers = 0;
  for (const registration of pending) {
    const result = await prisma.$transaction(async (transaction) => {
      // Условие noShowAt = null: при двух одновременных запусках запись
      // засчитает только один из них.
      const marked = await transaction.registration.updateMany({
        where: { id: registration.id, noShowAt: null, checkedInAt: null },
        data: { noShowAt: now },
      });
      if (marked.count === 0) return null;
      // Блокировка строки пользователя: две неявки одного студента подряд
      // не должны прочитать один и тот же старый счётчик.
      await transaction.$queryRaw`SELECT id FROM "User" WHERE id = ${registration.userId} FOR UPDATE`;
      const user = await transaction.user.findUnique({
        where: { id: registration.userId },
        select: { priorityStatus: true, noShowCount: true, priorityVisits: true },
      });
      if (!user) return null;
      const next = applyNoShow(user);
      await transaction.user.update({
        where: { id: registration.userId },
        data: {
          priorityStatus: next.priorityStatus,
          noShowCount: next.noShowCount,
          priorityVisits: next.priorityVisits,
        },
      });
      return next;
    });
    if (!result) continue;
    counted += 1;
    if (result.reset) resetUsers += 1;
  }
  return { counted, resetUsers };
}
