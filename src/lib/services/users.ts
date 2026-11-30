import { changeStore, readStore } from "./demo-store";
import { ServiceError, USE_MOCKS } from "./errors";
import { getPrisma } from "@/lib/prisma";
import { toAppRole, type AuthenticatedRole, type Role } from "@/lib/roles";
import type { Event } from "@/lib/validators/event";
import { getEventById } from "./events";
import { getStudentPriorityStatus } from "./campus";

export type ProfileViewer = { id: string; role: Role };

export type ProfileEvent = {
  id: string;
  title: string;
  startsAt: string;
  location: string;
};

export type PublicProfile = {
  id: string;
  name: string;
  role: AuthenticatedRole;
  isPrivate: boolean;
  isOwn: boolean;
  /** false — закрытый профиль, который смотрит не владелец и не админ. */
  canSeeDetails: boolean;
  group: string;
  isActive: boolean;
  attendedCount: number;
  /** Предстоящие события, на которые человек записан (для студента). */
  upcoming: ProfileEvent[];
  /** Опубликованные предстоящие события организатора. */
  organized: ProfileEvent[];
};

/**
 * Публичный профиль. Email не отдаётся никогда. В закрытом профиле другие
 * видят только имя и роль; сам пользователь и админ видят всё.
 */
export async function getPublicProfile(
  viewer: ProfileViewer,
  userId: string,
): Promise<PublicProfile | null> {
  if (!USE_MOCKS) {
    const prisma = getPrisma();
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        role: true,
        group: true,
        priorityStatus: true,
        attendedCount: true,
        profilePrivate: true,
      },
    });
    const role = user ? toAppRole(user.role) : "GUEST";
    if (!user || role === "GUEST") return null;
    const isOwn = viewer.id === user.id;
    const canSeeDetails =
      !user.profilePrivate || isOwn || viewer.role === "ADMIN";
    const base = {
      id: user.id,
      name: user.name,
      role,
      isPrivate: user.profilePrivate,
      isOwn,
      canSeeDetails,
    };
    if (!canSeeDetails)
      return { ...base, group: "", isActive: false, attendedCount: 0, upcoming: [], organized: [] };

    const now = new Date();
    const visibleEvent = { status: "PUBLISHED" as const, archivedAt: null, startsAt: { gt: now } };
    const [registrations, organized] = await Promise.all([
      prisma.registration.findMany({
        where: { userId: user.id, status: "CONFIRMED", event: visibleEvent },
        select: { event: { select: { id: true, title: true, startsAt: true, location: true } } },
        orderBy: { event: { startsAt: "asc" } },
        take: 20,
      }),
      prisma.event.findMany({
        where: { organizerId: user.id, ...visibleEvent },
        select: { id: true, title: true, startsAt: true, location: true },
        orderBy: { startsAt: "asc" },
        take: 20,
      }),
    ]);
    const toProfileEvent = (event: { id: string; title: string; startsAt: Date; location: string }) => ({
      id: event.id,
      title: event.title,
      startsAt: event.startsAt.toISOString(),
      location: event.location,
    });
    return {
      ...base,
      group: user.group ?? "",
      isActive: user.priorityStatus === "ACTIVE",
      attendedCount: user.attendedCount,
      upcoming: registrations.map((registration) => toProfileEvent(registration.event)),
      organized: organized.map(toProfileEvent),
    };
  }

  const store = readStore();
  const user = store.users.find((item) => item.id === userId);
  if (!user) return null;
  const isPrivate = Boolean(user.profilePrivate);
  const isOwn = viewer.id === user.id;
  const canSeeDetails = !isPrivate || isOwn || viewer.role === "ADMIN";
  const base = { id: user.id, name: user.name, role: user.role, isPrivate, isOwn, canSeeDetails };
  if (!canSeeDetails)
    return { ...base, group: "", isActive: false, attendedCount: 0, upcoming: [], organized: [] };
  const now = new Date().toISOString();
  const visible = (eventId: string) =>
    store.events.find(
      (event) => event.id === eventId && event.status === "PUBLISHED" && !event.archivedAt && event.startsAt > now,
    );
  const toProfileEvent = (event: { id: string; title: string; startsAt: string; location: string }) => ({
    id: event.id,
    title: event.title,
    startsAt: event.startsAt,
    location: event.location,
  });
  return {
    ...base,
    group: user.group,
    isActive: user.priorityStatus === "ACTIVE",
    attendedCount: store.registrations.filter((r) => r.userId === user.id && r.checkedInAt).length,
    upcoming: store.registrations
      .filter((r) => r.userId === user.id && r.status === "CONFIRMED")
      .flatMap((r) => {
        const event = visible(r.eventId);
        return event ? [toProfileEvent(event)] : [];
      })
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
    organized: store.events
      .filter((event) => event.organizerId === user.id && visible(event.id))
      .map(toProfileEvent)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
  };
}

/** Текущая настройка приватности пользователя. */
export async function getProfilePrivacy(userId: string): Promise<boolean> {
  if (!USE_MOCKS) {
    const user = await getPrisma().user.findUnique({
      where: { id: userId },
      select: { profilePrivate: true },
    });
    return Boolean(user?.profilePrivate);
  }
  return Boolean(readStore().users.find((user) => user.id === userId)?.profilePrivate);
}

/** Пользователь сам открывает или закрывает свой профиль. */
export async function setProfilePrivacy(userId: string, isPrivate: boolean) {
  if (!USE_MOCKS) {
    const updated = await getPrisma().user.update({
      where: { id: userId },
      data: { profilePrivate: isPrivate },
      select: { profilePrivate: true },
    });
    return { profilePrivate: updated.profilePrivate };
  }
  return changeStore((store) => {
    const user = store.users.find((item) => item.id === userId);
    if (!user) throw new ServiceError("NOT_FOUND", "Пользователь не найден.");
    user.profilePrivate = isPrivate;
    return { profilePrivate: isPrivate };
  });
}

export type ProfileDetails = { about: string; interests: string[] };

/** «О себе» и интересы пользователя. */
export async function getProfileDetails(userId: string): Promise<ProfileDetails> {
  if (!USE_MOCKS) {
    const user = await getPrisma().user.findUnique({
      where: { id: userId },
      select: { about: true, interests: true },
    });
    return { about: user?.about ?? "", interests: user?.interests ?? [] };
  }
  const user = readStore().users.find((item) => item.id === userId);
  return { about: user?.about ?? "", interests: user?.interests ?? [] };
}

/** Пользователь сам меняет «о себе» и интересы. */
export async function updateProfileDetails(
  userId: string,
  details: ProfileDetails,
): Promise<ProfileDetails> {
  if (!USE_MOCKS) {
    const updated = await getPrisma().user.update({
      where: { id: userId },
      data: { about: details.about || null, interests: details.interests },
      select: { about: true, interests: true },
    });
    return { about: updated.about ?? "", interests: updated.interests };
  }
  return changeStore((store) => {
    const user = store.users.find((item) => item.id === userId);
    if (!user) throw new ServiceError("NOT_FOUND", "Пользователь не найден.");
    user.about = details.about;
    user.interests = details.interests;
    return details;
  });
}

export type StudentAttendance = {
  /** Посещения за всё время. */
  visits: number;
  /** Посещения с последнего сброса — прогресс к «Активному» (нужно 3). */
  progressVisits: number;
  isActive: boolean;
  noShowCount: number;
  activeRegistrations: number;
  history: { event: Event; checkedInAt: string }[];
};

const VISITS_FOR_ACTIVE = 3;
const HISTORY_LIMIT = 12;

/** Посещения, статус «Активный» и история — для личного профиля студента. */
export async function getStudentAttendance(
  userId: string,
): Promise<StudentAttendance | null> {
  if (!USE_MOCKS) {
    const prisma = getPrisma();
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        role: true,
        priorityStatus: true,
        attendedCount: true,
        priorityVisits: true,
        noShowCount: true,
      },
    });
    if (!user || user.role !== "STUDENT") return null;
    const [activeRegistrations, checkedIn] = await Promise.all([
      prisma.registration.count({
        where: { userId, status: { not: "CANCELLED" } },
      }),
      prisma.registration.findMany({
        where: { userId, checkedInAt: { not: null } },
        orderBy: { checkedInAt: "desc" },
        take: HISTORY_LIMIT,
        select: { eventId: true, checkedInAt: true },
      }),
    ]);
    const events = await Promise.all(
      checkedIn.map((registration) => getEventById(registration.eventId)),
    );
    return {
      visits: user.attendedCount,
      progressVisits: user.priorityVisits,
      isActive: user.priorityStatus === "ACTIVE",
      noShowCount: user.noShowCount,
      activeRegistrations,
      history: checkedIn.flatMap((registration, index) => {
        const event = events[index];
        return event && registration.checkedInAt
          ? [{ event, checkedInAt: registration.checkedInAt.toISOString() }]
          : [];
      }),
    };
  }
  const store = readStore();
  const user = store.users.find((item) => item.id === userId);
  if (!user || user.role !== "STUDENT") return null;
  const regs = store.registrations.filter(
    (registration) => registration.userId === userId,
  );
  const checkedIn = regs.filter((registration) => registration.checkedInAt);
  const history = checkedIn
    .flatMap((registration) => {
      const event = store.events.find((item) => item.id === registration.eventId);
      return event ? [{ event, checkedInAt: registration.checkedInAt! }] : [];
    })
    .sort((a, b) => b.checkedInAt.localeCompare(a.checkedInAt))
    .slice(0, HISTORY_LIMIT);
  const isActive = getStudentPriorityStatus(store, userId) === "ACTIVE";
  return {
    visits: checkedIn.length,
    progressVisits: isActive ? VISITS_FOR_ACTIVE : checkedIn.length,
    isActive,
    noShowCount: 0, // в демо-режиме неявки не считаются
    activeRegistrations: regs.filter(
      (registration) => registration.status !== "CANCELLED",
    ).length,
    history,
  };
}
