// Правила доступа к аккаунту при входе. Здесь нет базы и сети,
// поэтому всё можно проверить обычными тестами (account-status.test.ts).

export const ACCOUNT_RESTORE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export type AccountFlags = {
  blocked: boolean;
  blockedUntil: Date | null;
  deletedAt: Date | null;
};

/** Блокировка действует: без срока или срок ещё не истёк. */
export function isBlockActive(
  user: Pick<AccountFlags, "blocked" | "blockedUntil">,
  now = new Date(),
): boolean {
  if (!user.blocked) return false;
  return !user.blockedUntil || user.blockedUntil.getTime() > now.getTime();
}

/** Дата, после которой удалённый аккаунт стирается окончательно. */
export function purgeDate(deletedAt: Date): Date {
  return new Date(deletedAt.getTime() + ACCOUNT_RESTORE_DAYS * DAY_MS);
}

/** Удалённый аккаунт ещё можно восстановить. */
export function canRestore(deletedAt: Date, now = new Date()): boolean {
  return purgeDate(deletedAt).getTime() > now.getTime();
}

export type LoginDecision =
  | { kind: "allow" }
  | { kind: "restore" }
  | { kind: "deleted"; purgeAt: Date }
  | { kind: "expired" }
  | { kind: "blocked"; until: Date | null };

/**
 * Что делать после того, как пароль уже проверен.
 * Сначала удаление (удалённый аккаунт важнее блокировки), потом блокировка.
 */
export function decideLogin(
  user: AccountFlags,
  options: { restore: boolean; now?: Date },
): LoginDecision {
  const now = options.now ?? new Date();
  if (user.deletedAt) {
    if (!canRestore(user.deletedAt, now)) return { kind: "expired" };
    if (!options.restore) {
      return { kind: "deleted", purgeAt: purgeDate(user.deletedAt) };
    }
    if (isBlockActive(user, now)) {
      return { kind: "blocked", until: user.blockedUntil };
    }
    return { kind: "restore" };
  }
  if (isBlockActive(user, now)) {
    return { kind: "blocked", until: user.blockedUntil };
  }
  return { kind: "allow" };
}

/**
 * Оставшееся время блокировки в виде «2 д 03:15:09» или «03:15:09».
 * Отрицательные значения считаются нулём.
 */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  const clock = `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  return days > 0 ? `${days} д ${clock}` : clock;
}

/** «Имя Фамилия» без лишних пробелов. */
export function joinFullName(firstName: string, lastName: string): string {
  return [firstName, lastName]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" ");
}
