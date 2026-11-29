import { verifyPassword } from "better-auth/crypto";
import { getPrisma } from "@/lib/prisma";
import { ServiceError } from "@/lib/services/errors";
import {
  ACCOUNT_RESTORE_DAYS,
  decideLogin,
  type LoginDecision,
} from "@/lib/account-status";

/** Хэш пароля из аккаунта email+пароль (providerId = "credential"). */
async function findCredential(email: string) {
  return getPrisma().user.findUnique({
    where: { email: email.trim().toLowerCase() },
    select: {
      id: true,
      blocked: true,
      blockedUntil: true,
      deletedAt: true,
      accounts: {
        where: { providerId: "credential" },
        select: { password: true },
        take: 1,
      },
    },
  });
}

async function passwordMatches(hash: string | null | undefined, password: string) {
  if (!hash) return false;
  try {
    return await verifyPassword({ hash, password });
  } catch {
    return false;
  }
}

/**
 * Проверка перед входом. Блокировку и удаление показываем только тому,
 * кто ввёл верный пароль, чтобы по одному email нельзя было узнать
 * статус чужого аккаунта.
 *
 * - "allow" — дальше обычный вход через Better Auth;
 * - "restore" — пароль верный, аккаунт восстановлен (deletedAt очищен);
 * - "deleted" / "blocked" — входить нельзя, показываем причину;
 * - "expired" — 30 дней прошли, аккаунт стёрт; для пользователя это
 *   выглядит как обычная ошибка «неверный email или пароль».
 */
export async function checkLoginAccess(
  email: string,
  password: string,
  options: { restore: boolean },
): Promise<LoginDecision> {
  const user = await findCredential(email);
  if (!user) return { kind: "allow" };
  if (!(await passwordMatches(user.accounts[0]?.password, password))) {
    // Неверный пароль — пусть Better Auth вернёт свою обычную ошибку.
    return { kind: "allow" };
  }

  const decision = decideLogin(user, { restore: options.restore });
  if (decision.kind === "restore") {
    await getPrisma().user.update({
      where: { id: user.id },
      data: { deletedAt: null },
    });
  }
  if (decision.kind === "expired") {
    await purgeExpiredDeletedUsers();
  }
  return decision;
}

/**
 * Пользователь сам удаляет аккаунт. Аккаунт помечается удалённым,
 * все сессии завершаются. Окончательно данные стираются через 30 дней.
 */
export async function deleteOwnAccount(userId: string, password: string) {
  const prisma = getPrisma();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      role: true,
      deletedAt: true,
      _count: { select: { organizedEvents: true } },
      accounts: {
        where: { providerId: "credential" },
        select: { password: true },
        take: 1,
      },
    },
  });
  if (!user || user.deletedAt) {
    throw new ServiceError("NOT_FOUND", "Аккаунт не найден.");
  }
  if (user.role === "ADMIN") {
    throw new ServiceError(
      "FORBIDDEN",
      "Аккаунт администратора нельзя удалить самостоятельно.",
    );
  }
  if (user._count.organizedEvents > 0) {
    throw new ServiceError(
      "FORBIDDEN",
      "У вас есть созданные события. Чтобы удалить аккаунт, обратитесь к администратору.",
    );
  }
  if (!(await passwordMatches(user.accounts[0]?.password, password))) {
    throw new ServiceError("UNAUTHORIZED", "Пароль неверен.");
  }

  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: { deletedAt: new Date() },
    }),
    prisma.session.deleteMany({ where: { userId } }),
  ]);
}

/**
 * Окончательно стирает аккаунты, удалённые больше 30 дней назад.
 * Регистрации, избранное, комментарии и сессии удаляются каскадом.
 * Пользователей с созданными событиями не трогаем: событие нельзя
 * оставить без организатора (onDelete: Restrict).
 */
export async function purgeExpiredDeletedUsers(now = new Date()) {
  const threshold = new Date(
    now.getTime() - ACCOUNT_RESTORE_DAYS * 24 * 60 * 60 * 1000,
  );
  const result = await getPrisma().user.deleteMany({
    where: {
      deletedAt: { lte: threshold },
      organizedEvents: { none: {} },
    },
  });
  return result.count;
}
