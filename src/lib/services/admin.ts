import { requireRole } from "@/lib/auth";
import { readStore, type CampusAuditEntry } from "./demo-store";
import {
  changeEventStatus,
  recordCampusUserAudit,
  updateStudentGroup,
} from "./campus";
import type { Event } from "@/lib/validators/event";
import { getPrisma } from "@/lib/prisma";
import { ServiceError, USE_MOCKS } from "./errors";
import { getArchivedEvents } from "./events";
import { z } from "zod";
import { toAppRole, type Role } from "@/lib/roles";
import { listAuditEntries, writeAudit } from "./audit";
import { buildAttendanceStats, type AttendanceStats } from "@/lib/admin-stats";
import { isKnownGroup, schoolForGroup, SCHOOLS } from "@/lib/academic-groups";
import {
  buildDetailedStats,
  NO_SCHOOL,
  type DetailedStats,
  type DetailedStatsFilters,
} from "@/lib/admin-detailed-stats";

const adminUserUpdateSchema = z
  .object({
    role: z.enum(["STUDENT", "ORGANIZER", "ADMIN"]),
    blocked: z.boolean().optional(),
    banDuration: z.enum(["keep", "1d", "7d", "30d", "permanent"]).optional(),
  })
  .strict();

function isDatabaseUserBlocked(
  user: { blocked: boolean; blockedUntil: Date | null },
  now = Date.now(),
) {
  return (
    user.blocked &&
    (!user.blockedUntil || user.blockedUntil.getTime() > now)
  );
}

const isActiveEvent = (event: Event) => !event.archivedAt;

export async function getAdminModeration() {
  await requireRole("ADMIN");
  if (!USE_MOCKS) {
    const [events, categories, organizers] = await Promise.all([
      getPrisma().event.findMany({
        where: {
          archivedAt: null,
          status: { in: ["PENDING", "PUBLISHED", "REJECTED"] },
        },
        include: {
          _count: {
            select: { registrations: { where: { status: "CONFIRMED" } } },
          },
        },
        orderBy: [{ startsAt: "asc" }, { createdAt: "desc" }],
      }),
      getPrisma().category.findMany({ orderBy: { name: "asc" } }),
      getPrisma().user.findMany({
        where: { role: "ORGANIZER" },
        select: { id: true, name: true },
      }),
    ]);
    const mappedEvents = events.map((event) => ({
      id: event.id,
      title: event.title,
      description: event.description,
      location: event.location,
      startsAt: event.startsAt.toISOString(),
      endsAt: event.endsAt.toISOString(),
      capacity: event.capacity,
      registeredCount: event._count.registrations,
      categoryId: event.categoryId,
      organizerId: event.organizerId,
      status: event.status,
      rejectionReason: event.rejectionReason ?? undefined,
      imageUrl: event.coverUrl ?? undefined,
      registrationOpensAt:
        event.registrationOpensAt?.toISOString() ?? undefined,
      priorityWindowHours: event.priorityWindowHours,
      archivedAt: null,
    }));
    const pending = mappedEvents.filter((event) => event.status === "PENDING");
    const decisions = mappedEvents.filter(
      (event) => event.status === "PUBLISHED" || event.status === "REJECTED",
    );
    return {
      pending,
      decisions,
      categories: categories.map((category) => ({
        id: category.id,
        name: category.name,
        slug: category.slug,
        archivedAt: category.archivedAt?.toISOString() ?? null,
      })),
      organizers,
      counts: {
        pending: pending.length,
        published: decisions.filter((event) => event.status === "PUBLISHED")
          .length,
        rejected: decisions.filter((event) => event.status === "REJECTED")
          .length,
      },
    };
  }
  const store = readStore();
  const events = store.events.filter(isActiveEvent);
  return {
    pending: events.filter((event) => event.status === "PENDING"),
    decisions: events.filter((event) =>
      ["PUBLISHED", "REJECTED"].includes(event.status),
    ),
    categories: store.categories,
    organizers: store.users.map(({ id, name }) => ({ id, name })),
    counts: {
      pending: events.filter((event) => event.status === "PENDING").length,
      published: events.filter((event) => event.status === "PUBLISHED").length,
      rejected: events.filter((event) => event.status === "REJECTED").length,
    },
  };
}

export async function moderateEvent(
  actor: { id: string; role: Role },
  eventId: string,
  decision: "approve" | "reject",
  reason = "",
) {
  await requireRole("ADMIN");
  if (USE_MOCKS) {
    return changeEventStatus(actor, eventId, decision, reason);
  }
  if (decision === "reject" && (reason.trim().length < 5 || reason.length > 1000)) {
    throw new ServiceError(
      "FORBIDDEN",
      "Укажите причину отказа длиной от 5 до 1000 символов.",
    );
  }
  // Как и в демо-режиме: прошедшее событие опубликовать нельзя.
  const result = await getPrisma().event.updateMany({
    where: {
      id: eventId,
      status: "PENDING",
      archivedAt: null,
      ...(decision === "approve" ? { startsAt: { gt: new Date() } } : {}),
    },
    data:
      decision === "approve"
        ? { status: "PUBLISHED", rejectionReason: null }
        : { status: "REJECTED", rejectionReason: reason.trim() },
  });
  if (result.count === 0) {
    const event = await getPrisma().event.findUnique({
      where: { id: eventId },
      select: { id: true, status: true, archivedAt: true, startsAt: true },
    });
    if (!event) throw new ServiceError("NOT_FOUND", "Событие не найдено.");
    if (event.archivedAt)
      throw new ServiceError(
        "FORBIDDEN",
        "Событие находится в архиве. Сначала восстановите его.",
      );
    if (event.status === "PENDING" && event.startsAt <= new Date())
      throw new ServiceError("EVENT_PAST", "Нельзя опубликовать прошедшее событие.");
    throw new ServiceError(
      "MODERATION_CLOSED",
      "Это событие уже обработано.",
    );
  }
  const moderated = await getPrisma().event.findUnique({
    where: { id: eventId },
    select: { title: true },
  });
  await writeAudit(
    getPrisma(),
    actor,
    {
      entityType: "EVENT",
      entityId: eventId,
      entityLabel: `${moderated?.title ?? eventId} (${eventId})`,
    },
    [
      {
        field: "status",
        oldValue: "PENDING",
        newValue: decision === "approve" ? "PUBLISHED" : "REJECTED",
      },
      ...(decision === "reject"
        ? [{ field: "rejectionReason", oldValue: null, newValue: reason.trim() }]
        : []),
    ],
  );
  return {
    id: eventId,
    status: decision === "approve" ? ("PUBLISHED" as const) : ("REJECTED" as const),
    rejectionReason: decision === "reject" ? reason.trim() : null,
  };
}

export async function getAdminUsers() {
  await requireRole("ADMIN");
  const users = await getPrisma().user.findMany({
    orderBy: [{ name: "asc" }, { email: "asc" }],
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      group: true,
      school: true,
      blocked: true,
      blockedUntil: true,
      priorityStatus: true,
      noShowCount: true,
    },
  });
  return users.map((user) => ({
    ...user,
    role: toAppRole(user.role),
    group: user.group ?? "",
    school: user.school ?? "",
    blocked: isDatabaseUserBlocked(user),
    blockedUntil: user.blockedUntil?.toISOString() ?? null,
  }));
}

export async function updateAdminUser(actor: {
  id: string;
  name: string;
  role: Role;
}, id: string, input: unknown) {
  const data = adminUserUpdateSchema.parse(input);
  const updated = await getPrisma().$transaction(
    async (transaction) => {
      const current = await transaction.user.findUnique({
        where: { id },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          blocked: true,
          blockedUntil: true,
        },
      });
      if (!current) throw new ServiceError("NOT_FOUND", "Пользователь не найден.");
      if (actor.id === id && data.role !== current.role) {
        throw new ServiceError(
          "FORBIDDEN",
          "Нельзя изменить собственную роль.",
        );
      }
      if (
        current.role === "ADMIN" &&
        data.role !== "ADMIN" &&
        (await transaction.user.count({ where: { role: "ADMIN" } })) <= 1
      ) {
        throw new ServiceError(
          "FORBIDDEN",
          "Нельзя понизить последнего администратора.",
        );
      }

      const wasBlocked = isDatabaseUserBlocked(current);
      let blocked = current.blocked;
      let blockedUntil = current.blockedUntil;
      if (data.blocked === false) {
        blocked = false;
        blockedUntil = null;
      } else if (data.blocked === true) {
        blocked = true;
        const duration = data.banDuration ?? "keep";
        if (duration === "keep") {
          if (!wasBlocked) {
            throw new ServiceError(
              "FORBIDDEN",
              "Для новой блокировки выберите срок.",
            );
          }
        } else {
          blockedUntil =
            duration === "permanent"
              ? null
              : new Date(Date.now() + Number.parseInt(duration, 10) * 86400000);
        }
      }

      const user = await transaction.user.update({
        where: { id },
        data: { role: data.role, blocked, blockedUntil },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          blocked: true,
          blockedUntil: true,
        },
      });
      const nowBlocked = isDatabaseUserBlocked(user);
      if (!USE_MOCKS)
        await writeAudit(
          transaction,
          actor,
          {
            entityType: "USER",
            entityId: user.id,
            entityLabel: `${user.name} (${user.email})`,
          },
          [
            ...(current.role !== user.role
              ? [{ field: "role", oldValue: current.role, newValue: user.role }]
              : []),
            ...(wasBlocked !== nowBlocked
              ? [{ field: "blocked", oldValue: wasBlocked, newValue: nowBlocked }]
              : []),
            ...(current.blockedUntil?.getTime() !== user.blockedUntil?.getTime()
              ? [
                  {
                    field: "blockedUntil",
                    oldValue: current.blockedUntil,
                    newValue: user.blockedUntil,
                  },
                ]
              : []),
          ],
        );
      return {
        user,
        previousRole: current.role,
        wasBlocked,
        blocked: isDatabaseUserBlocked(user),
        previousBlockedUntil: current.blockedUntil,
        roleChanged: current.role !== user.role,
        blockedUntilChanged:
          current.blockedUntil?.getTime() !== user.blockedUntil?.getTime(),
      };
    },
    { isolationLevel: "Serializable" },
  );

  // В режиме базы журнал записан в транзакции выше.
  if (USE_MOCKS) recordCampusUserAudit(actor, updated.user, [
    ...(updated.roleChanged
      ? [
          {
            field: "role",
            oldValue: updated.previousRole,
            newValue: data.role,
          },
        ]
      : []),
    ...(updated.wasBlocked !== updated.blocked
      ? [
          {
            field: "blocked",
            oldValue: updated.wasBlocked,
            newValue: updated.blocked,
          },
        ]
      : []),
    ...(updated.blockedUntilChanged
      ? [
          {
            field: "blockedUntil",
            oldValue: updated.previousBlockedUntil,
            newValue: updated.user.blockedUntil,
          },
        ]
      : []),
  ]);

  return {
    id: updated.user.id,
    role: updated.user.role,
    blocked: updated.blocked,
    blockedUntil: updated.user.blockedUntil?.toISOString() ?? null,
    roleChanged: updated.roleChanged,
  };
}

export async function getAdminAuditLog(): Promise<Array<CampusAuditEntry & { actorRole?: string | null }>> {
  await requireRole("ADMIN");
  if (!USE_MOCKS) return listAuditEntries();
  const store = readStore();
  return store.auditLog.slice(-200).reverse().map((entry) => ({
    ...entry,
    actorRole: store.users.find((user) => user.id === entry.actorId)?.role ?? null,
  }));
}

export async function getAdminArchivedEvents() {
  await requireRole("ADMIN");
  if (!USE_MOCKS) {
    const events = await getArchivedEvents();
    const [categories, organizers] = await Promise.all([
      getPrisma().category.findMany({
        where: { id: { in: events.map((event) => event.categoryId) } },
        select: { id: true, name: true },
      }),
      getPrisma().user.findMany({
        where: { id: { in: events.map((event) => event.organizerId) } },
        select: { id: true, name: true },
      }),
    ]);
    return events.map((event) => ({
      ...event,
      categoryName:
        categories.find((category) => category.id === event.categoryId)
          ?.name ?? "Без категории",
      organizerName:
        organizers.find((user) => user.id === event.organizerId)?.name ??
        "Неизвестный организатор",
    }));
  }
  const store = readStore();
  return store.events
    .filter((event) => Boolean(event.archivedAt))
    .sort((a, b) => b.archivedAt!.localeCompare(a.archivedAt!))
    .map((event) => ({
      ...event,
      categoryName:
        store.categories.find((category) => category.id === event.categoryId)
          ?.name ?? "Без категории",
      organizerName:
        store.users.find((user) => user.id === event.organizerId)?.name ??
        "Неизвестный организатор",
    }));
}

export async function getAdminOverview() {
  await requireRole("ADMIN");
  if (!USE_MOCKS) {
    const prisma = getPrisma();
    const [totalEvents, publishedEvents, totalRegistrations, totalUsers, events] =
      await Promise.all([
        prisma.event.count(),
        prisma.event.count({ where: { status: "PUBLISHED", archivedAt: null } }),
        prisma.registration.count({ where: { status: "CONFIRMED" } }),
        prisma.user.count(),
        prisma.event.findMany({
          where: { status: "PUBLISHED", archivedAt: null },
          select: { id: true, title: true },
        }),
      ]);
    const registrationCounts = events.length
      ? await prisma.registration.groupBy({
          by: ["eventId"],
          where: {
            eventId: { in: events.map((event) => event.id) },
            status: "CONFIRMED",
          },
          _count: { _all: true },
        })
      : [];
    const countByEvent = new Map(
      registrationCounts.map((item) => [item.eventId, item._count._all]),
    );

    return {
      totalEvents,
      publishedEvents,
      totalRegistrations,
      totalUsers,
      popularEvents: events
        .map((event) => ({
          id: event.id,
          title: event.title,
          registeredCount: countByEvent.get(event.id) ?? 0,
        }))
        .sort((a, b) => b.registeredCount - a.registeredCount)
        .slice(0, 5),
    };
  }

  const store = readStore();
  return {
    totalEvents: store.events.filter(isActiveEvent).length,
    publishedEvents: store.events.filter(
      (e) => isActiveEvent(e) && e.status === "PUBLISHED",
    )
      .length,
    totalRegistrations: store.registrations.filter(
      (r) => r.status === "CONFIRMED",
    ).length,
    totalUsers: store.users.length,
    popularEvents: store.events
      .filter(isActiveEvent)
      .sort((a, b) => b.registeredCount - a.registeredCount)
      .slice(0, 5)
      .map(({ id, title, registeredCount }) => ({
        id,
        title,
        registeredCount,
      })),
  };
}

/** Статистика посещаемости, неявок, категорий и записей по неделям. */
export async function getAdminAttendanceStats(): Promise<AttendanceStats> {
  await requireRole("ADMIN");
  if (!USE_MOCKS) {
    const prisma = getPrisma();
    const [events, categories, registrations, activeStudents] =
      await Promise.all([
        prisma.event.findMany({
          where: { archivedAt: null, status: { in: ["PUBLISHED", "FINISHED"] } },
          select: { id: true, title: true, categoryId: true, endsAt: true },
        }),
        prisma.category.findMany({ select: { id: true, name: true } }),
        prisma.registration.findMany({
          where: { event: { archivedAt: null, status: { in: ["PUBLISHED", "FINISHED"] } } },
          select: { eventId: true, status: true, createdAt: true, checkedInAt: true },
        }),
        prisma.user.count({ where: { role: "STUDENT", priorityStatus: "ACTIVE" } }),
      ]);
    return buildAttendanceStats({
      events: events.map((event) => ({ ...event, endsAt: event.endsAt.toISOString() })),
      categories,
      registrations: registrations.map((registration) => ({
        ...registration,
        createdAt: registration.createdAt.toISOString(),
        checkedInAt: registration.checkedInAt?.toISOString() ?? null,
      })),
      activeStudents,
    });
  }
  const store = readStore();
  const events = store.events.filter(
    (event) => isActiveEvent(event) && ["PUBLISHED", "FINISHED"].includes(event.status),
  );
  return buildAttendanceStats({
    events,
    categories: store.categories,
    registrations: store.registrations.map((registration) => ({
      ...registration,
      checkedInAt: registration.checkedInAt ?? null,
    })),
    activeStudents: store.users.filter(
      (user) => user.role === "STUDENT" && user.priorityStatus === "ACTIVE",
    ).length,
  });
}

export type AdminDetailedStats = DetailedStats & {
  options: {
    categories: { id: string; name: string }[];
    organizers: { id: string; name: string }[];
    schools: string[];
  };
};

/**
 * Данные для вкладки «Статистика»: опубликованные и завершённые события,
 * включая архивные, — это история кампуса, а не афиша.
 */
export async function getAdminDetailedStats(
  filters: DetailedStatsFilters,
): Promise<AdminDetailedStats> {
  await requireRole("ADMIN");
  const schools = [...SCHOOLS.map((school) => school.name), NO_SCHOOL];

  if (!USE_MOCKS) {
    const prisma = getPrisma();
    const [events, registrations, reviews] = await Promise.all([
      prisma.event.findMany({
        where: { status: { in: ["PUBLISHED", "FINISHED"] } },
        select: {
          id: true,
          title: true,
          startsAt: true,
          endsAt: true,
          capacity: true,
          categoryId: true,
          category: { select: { name: true } },
          organizerId: true,
          organizer: { select: { name: true } },
        },
      }),
      prisma.registration.findMany({
        where: { event: { status: { in: ["PUBLISHED", "FINISHED"] } } },
        select: {
          eventId: true,
          status: true,
          createdAt: true,
          checkedInAt: true,
          user: { select: { school: true } },
        },
      }),
      prisma.eventReview.findMany({
        where: { event: { status: { in: ["PUBLISHED", "FINISHED"] } } },
        select: { eventId: true, rating: true },
      }),
    ]);
    const statsEvents = events.map((event) => ({
      id: event.id,
      title: event.title,
      startsAt: event.startsAt.toISOString(),
      endsAt: event.endsAt.toISOString(),
      capacity: event.capacity,
      categoryId: event.categoryId,
      categoryName: event.category.name,
      organizerId: event.organizerId,
      organizerName: event.organizer.name,
    }));
    return {
      ...buildDetailedStats({
        events: statsEvents,
        registrations: registrations.map((registration) => ({
          eventId: registration.eventId,
          status: registration.status,
          createdAt: registration.createdAt.toISOString(),
          checkedInAt: registration.checkedInAt?.toISOString() ?? null,
          school: registration.user.school || null,
        })),
        reviews,
        filters,
      }),
      options: detailedStatsOptions(statsEvents, schools),
    };
  }

  const store = readStore();
  const userById = new Map(store.users.map((user) => [user.id, user]));
  const categoryName = new Map(store.categories.map((category) => [category.id, category.name]));
  const statsEvents = store.events
    .filter((event) => ["PUBLISHED", "FINISHED"].includes(event.status))
    .map((event) => ({
      id: event.id,
      title: event.title,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      capacity: event.capacity,
      categoryId: event.categoryId,
      categoryName: categoryName.get(event.categoryId) ?? "Без категории",
      organizerId: event.organizerId,
      organizerName:
        userById.get(event.organizerId)?.name ?? event.organizerName ?? "Организатор",
    }));
  return {
    ...buildDetailedStats({
      events: statsEvents,
      registrations: store.registrations.map((registration) => ({
        eventId: registration.eventId,
        status: registration.status,
        createdAt: registration.createdAt,
        checkedInAt: registration.checkedInAt ?? null,
        school: userById.get(registration.userId)?.school || null,
      })),
      reviews: store.reviews,
      filters,
    }),
    options: detailedStatsOptions(statsEvents, schools),
  };
}

function detailedStatsOptions(
  events: { categoryId: string; categoryName: string; organizerId: string; organizerName: string }[],
  schools: string[],
) {
  const unique = (pairs: [string, string][]) =>
    [...new Map(pairs).entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, "ru"));
  return {
    categories: unique(events.map((event) => [event.categoryId, event.categoryName])),
    organizers: unique(events.map((event) => [event.organizerId, event.organizerName])),
    schools,
  };
}

/**
 * Админ меняет учебную группу студента. Группа — из справочника
 * (`src/lib/academic-groups.ts`), высшая школа подставляется по группе.
 * Пустая строка снимает группу.
 */
export async function updateStudentGroupByAdmin(
  actor: { id: string; name: string; role: Role },
  id: string,
  rawGroup: string,
) {
  const group = rawGroup.trim().toUpperCase();
  if (group && !isKnownGroup(group))
    throw new ServiceError("FORBIDDEN", "Выберите группу из списка.");
  const school = group ? schoolForGroup(group) : null;
  if (USE_MOCKS) {
    updateStudentGroup(actor, id, group);
    return { group, school };
  }
  return getPrisma().$transaction(async (transaction) => {
    const current = await transaction.user.findUnique({
      where: { id },
      select: { id: true, name: true, email: true, role: true, group: true, school: true },
    });
    if (!current) throw new ServiceError("NOT_FOUND", "Пользователь не найден.");
    if (current.role !== "STUDENT")
      throw new ServiceError(
        "FORBIDDEN",
        "Учебную группу можно изменить только студенту.",
      );
    await transaction.user.update({
      where: { id },
      data: { group: group || null, school },
    });
    await writeAudit(
      transaction,
      actor,
      {
        entityType: "USER",
        entityId: current.id,
        entityLabel: `${current.name} (${current.email})`,
      },
      [
        ...(current.group !== (group || null)
          ? [{ field: "group", oldValue: current.group, newValue: group }]
          : []),
        ...(current.school !== school
          ? [{ field: "school", oldValue: current.school, newValue: school }]
          : []),
      ],
    );
    return { group, school };
  });
}
