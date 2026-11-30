import type { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { changeStore, readStore } from "./demo-store";
import { assertRole, type Actor } from "./campus";
import { ServiceError, USE_MOCKS } from "./errors";

export type NotificationKind = "EVENT_CANCELLED" | "EVENT_UPDATED";

export type MyNotification = {
  id: string;
  kind: NotificationKind;
  title: string;
  message: string;
  createdAt: string;
  readAt: string | null;
  event: { id: string; status: string; title: string; location: string } | null;
};

function assertStudent(actor: Actor) {
  if (actor.role !== "STUDENT")
    throw new ServiceError("FORBIDDEN", "Это действие недоступно вашей роли.");
}

export function notificationTitle(kind: NotificationKind, eventTitle: string) {
  return kind === "EVENT_CANCELLED"
    ? `Событие отменено: ${eventTitle}`
    : `Событие изменилось: ${eventTitle}`;
}

/**
 * Уведомить записавшихся (подтверждённых и из листа ожидания).
 * Вызывать в той же транзакции, что и само изменение события,
 * и до того, как записи будут отменены.
 */
export async function notifyEventParticipantsInDb(
  db: Pick<Prisma.TransactionClient, "registration" | "notification">,
  event: { id: string; title: string },
  kind: NotificationKind,
  message: string,
) {
  const registrations = await db.registration.findMany({
    where: { eventId: event.id, status: { in: ["CONFIRMED", "WAITLIST"] } },
    select: { userId: true },
    distinct: ["userId"],
  });
  if (registrations.length === 0) return 0;
  const title = notificationTitle(kind, event.title);
  const result = await db.notification.createMany({
    data: registrations.map(({ userId }) => ({
      userId,
      eventId: event.id,
      kind,
      title,
      message,
    })),
  });
  return result.count;
}

export async function getMyNotifications(
  actor: Actor,
): Promise<MyNotification[]> {
  if (!USE_MOCKS) {
    assertStudent(actor);
    const rows = await getPrisma().notification.findMany({
      where: { userId: actor.id },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        event: {
          select: { id: true, status: true, title: true, location: true },
        },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      title: row.title,
      message: row.message,
      createdAt: row.createdAt.toISOString(),
      readAt: row.readAt?.toISOString() ?? null,
      event: row.event,
    }));
  }
  const store = readStore();
  assertRole(actor, ["STUDENT"], store);
  return store.notifications
    .filter((notification) => notification.userId === actor.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((notification) => ({
      ...notification,
      event:
        store.events.find((event) => event.id === notification.eventId) ?? null,
    }));
}

export async function markNotificationRead(
  actor: Actor,
  notificationId: string,
) {
  if (!USE_MOCKS) {
    assertStudent(actor);
    const prisma = getPrisma();
    const notification = await prisma.notification.findFirst({
      where: { id: notificationId, userId: actor.id },
      select: { id: true, readAt: true },
    });
    if (!notification) {
      throw new ServiceError("NOT_FOUND", "Уведомление не найдено.");
    }
    if (!notification.readAt) {
      await prisma.notification.update({
        where: { id: notification.id },
        data: { readAt: new Date() },
      });
    }
    return;
  }
  changeStore((store) => {
    assertRole(actor, ["STUDENT"], store);
    const notification = store.notifications.find(
      (item) => item.id === notificationId && item.userId === actor.id,
    );
    if (!notification) {
      throw new ServiceError("NOT_FOUND", "Уведомление не найдено.");
    }
    notification.readAt ??= new Date().toISOString();
    return notification;
  });
}
