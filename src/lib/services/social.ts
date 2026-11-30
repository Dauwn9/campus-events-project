import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import {
  changeStore,
  readStore,
  type CampusFriendship,
} from "./demo-store";
import { assertRole, type Actor } from "./campus";
import { ServiceError, USE_MOCKS } from "./errors";

type FriendState = "NONE" | "OUTGOING" | "INCOMING" | "FRIENDS";

type PublicStudent = { id: string; name: string; group: string };

export type FriendsPageData = {
  incoming: { id: string; user: PublicStudent }[];
  outgoing: { id: string; user: PublicStudent }[];
  friends: (PublicStudent & { friendshipId: string })[];
  friendEvents: {
    event: {
      id: string;
      title: string;
      startsAt: string;
      location: string;
      status: string;
    };
    friends: { id: string; name: string }[];
  }[];
  searchResults: (PublicStudent & { state: FriendState })[];
};

type FriendshipLike = Pick<
  CampusFriendship,
  "requesterId" | "recipientId" | "status"
>;

function friendshipBetween<T extends FriendshipLike>(
  friendships: readonly T[],
  firstUserId: string,
  secondUserId: string,
) {
  return friendships.find(
    (friendship) =>
      (friendship.requesterId === firstUserId &&
        friendship.recipientId === secondUserId) ||
      (friendship.requesterId === secondUserId &&
        friendship.recipientId === firstUserId),
  );
}

function friendState(
  friendships: readonly FriendshipLike[],
  actorId: string,
  otherUserId: string,
): FriendState {
  const friendship = friendshipBetween(friendships, actorId, otherUserId);
  if (!friendship) return "NONE";
  if (friendship.status === "ACCEPTED") return "FRIENDS";
  return friendship.requesterId === actorId ? "OUTGOING" : "INCOMING";
}

const SEARCH_MIN_LENGTH = 2;
const SEARCH_LIMIT = 20;

function assertStudent(actor: Actor) {
  if (actor.role !== "STUDENT")
    throw new ServiceError("FORBIDDEN", "Это действие недоступно вашей роли.");
}

// --- База данных ---

/** Студент, которого можно показать другим: не удалённый. */
const visibleStudent = {
  role: "STUDENT",
  deletedAt: null,
} satisfies Prisma.UserWhereInput;

type DbStudent = {
  id: string;
  name: string;
  group: string | null;
  profilePrivate: boolean;
};

const studentSelect = {
  id: true,
  name: true,
  group: true,
  profilePrivate: true,
} satisfies Prisma.UserSelect;

/** Закрытый профиль: другим видно только имя. */
function toPublicStudent(user: DbStudent): PublicStudent {
  return {
    id: user.id,
    name: user.name,
    group: user.profilePrivate ? "" : (user.group ?? ""),
  };
}

async function getFriendsPageDataFromDb(
  actor: Actor,
  search: string,
): Promise<FriendsPageData> {
  assertStudent(actor);
  const prisma = getPrisma();
  const own = await prisma.friendship.findMany({
    where: {
      OR: [{ requesterId: actor.id }, { recipientId: actor.id }],
      requester: { deletedAt: null },
      recipient: { deletedAt: null },
    },
    include: {
      requester: { select: studentSelect },
      recipient: { select: studentSelect },
    },
    orderBy: { createdAt: "desc" },
  });

  const incoming = own
    .filter((f) => f.status === "PENDING" && f.recipientId === actor.id)
    .map((f) => ({ id: f.id, user: toPublicStudent(f.requester) }));
  const outgoing = own
    .filter((f) => f.status === "PENDING" && f.requesterId === actor.id)
    .map((f) => ({ id: f.id, user: toPublicStudent(f.recipient) }));
  const friends = own
    .filter((f) => f.status === "ACCEPTED")
    .map((f) => ({
      ...toPublicStudent(f.requesterId === actor.id ? f.recipient : f.requester),
      friendshipId: f.id,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "ru"));

  const friendIds = friends.map((friend) => friend.id);
  const registrations = friendIds.length
    ? await prisma.registration.findMany({
        where: {
          userId: { in: friendIds },
          status: "CONFIRMED",
          event: {
            status: "PUBLISHED",
            archivedAt: null,
            startsAt: { gte: new Date() },
          },
        },
        select: {
          user: { select: { id: true, name: true } },
          event: {
            select: {
              id: true,
              title: true,
              startsAt: true,
              location: true,
              status: true,
            },
          },
        },
      })
    : [];
  const eventsById = new Map<string, FriendsPageData["friendEvents"][number]>();
  for (const { user, event } of registrations) {
    const entry = eventsById.get(event.id) ?? {
      event: { ...event, startsAt: event.startsAt.toISOString() },
      friends: [],
    };
    entry.friends.push(user);
    eventsById.set(event.id, entry);
  }
  const friendEvents = [...eventsById.values()].sort((a, b) =>
    a.event.startsAt.localeCompare(b.event.startsAt),
  );

  const query = search.trim();
  const found =
    query.length < SEARCH_MIN_LENGTH
      ? []
      : await prisma.user.findMany({
          where: {
            ...visibleStudent,
            id: { not: actor.id },
            OR: [
              { name: { contains: query, mode: "insensitive" } },
              { email: { contains: query, mode: "insensitive" } },
              { group: { contains: query, mode: "insensitive" } },
            ],
          },
          select: studentSelect,
          orderBy: { name: "asc" },
          take: SEARCH_LIMIT,
        });
  const searchResults = found.map((user) => ({
    ...toPublicStudent(user),
    state: friendState(own, actor.id, user.id),
  }));

  return { incoming, outgoing, friends, friendEvents, searchResults };
}

/**
 * Блокировка пары пользователей до конца транзакции: два встречных
 * запроса (A→B и B→A) одновременно не создадут две записи.
 */
async function lockPair(
  transaction: Prisma.TransactionClient,
  firstUserId: string,
  secondUserId: string,
) {
  const key = [firstUserId, secondUserId].sort().join(":");
  await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
}

// --- Общий интерфейс ---

export async function getFriendsPageData(
  actor: Actor,
  search = "",
): Promise<FriendsPageData> {
  if (!USE_MOCKS) return getFriendsPageDataFromDb(actor, search);
  const store = readStore();
  assertRole(actor, ["STUDENT"], store);
  const usersById = new Map(store.users.map((user) => [user.id, user]));
  const currentUserId = actor.id;
  const ownFriendships = store.friendships.filter(
    (friendship) =>
      friendship.requesterId === currentUserId ||
      friendship.recipientId === currentUserId,
  );
  const publicStudent = (id: string) => {
    const user = usersById.get(id);
    return user
      ? { id: user.id, name: user.name, group: user.group }
      : null;
  };
  const incoming = ownFriendships
    .filter(
      (friendship) =>
        friendship.status === "PENDING" &&
        friendship.recipientId === currentUserId,
    )
    .flatMap((friendship) => {
      const user = publicStudent(friendship.requesterId);
      return user ? [{ id: friendship.id, user }] : [];
    });
  const outgoing = ownFriendships
    .filter(
      (friendship) =>
        friendship.status === "PENDING" &&
        friendship.requesterId === currentUserId,
    )
    .flatMap((friendship) => {
      const user = publicStudent(friendship.recipientId);
      return user ? [{ id: friendship.id, user }] : [];
    });
  const friends = ownFriendships
    .filter((friendship) => friendship.status === "ACCEPTED")
    .flatMap((friendship) => {
      const userId =
        friendship.requesterId === currentUserId
          ? friendship.recipientId
          : friendship.requesterId;
      const user = publicStudent(userId);
      return user ? [{ ...user, friendshipId: friendship.id }] : [];
    })
    .sort((a, b) => a.name.localeCompare(b.name, "ru"));

  const friendIds = new Set(friends.map((friend) => friend.id));
  const eventsById = new Map<string, FriendsPageData["friendEvents"][number]>();
  const now = Date.now();
  for (const registration of store.registrations) {
    if (
      !friendIds.has(registration.userId) ||
      registration.status !== "CONFIRMED"
    )
      continue;
    const event = store.events.find(
      (item) =>
        item.id === registration.eventId &&
        item.status === "PUBLISHED" &&
        !item.archivedAt &&
        Date.parse(item.startsAt) >= now,
    );
    if (!event) continue;
    const friend = usersById.get(registration.userId);
    if (!friend) continue;
    const entry = eventsById.get(event.id) ?? { event, friends: [] };
    entry.friends.push({ id: friend.id, name: friend.name });
    eventsById.set(event.id, entry);
  }
  const friendEvents = [...eventsById.values()].sort((a, b) =>
    a.event.startsAt.localeCompare(b.event.startsAt),
  );

  const query = search.trim().toLocaleLowerCase("ru");
  const searchResults =
    query.length < SEARCH_MIN_LENGTH
      ? []
      : store.users
          .filter(
            (user) =>
              user.role === "STUDENT" &&
              user.id !== currentUserId &&
              `${user.name} ${user.email} ${user.group}`
                .toLocaleLowerCase("ru")
                .includes(query),
          )
          .slice(0, SEARCH_LIMIT)
          .map((user) => ({
            id: user.id,
            name: user.name,
            group: user.group,
            state: friendState(store.friendships, currentUserId, user.id),
          }));

  return { incoming, outgoing, friends, friendEvents, searchResults };
}

export async function sendFriendRequest(
  actor: Actor,
  recipientId: string,
): Promise<{ id: string }> {
  if (actor.id === recipientId) {
    throw new ServiceError("FORBIDDEN", "Нельзя добавить в друзья самого себя.");
  }
  if (!USE_MOCKS) {
    assertStudent(actor);
    return getPrisma().$transaction(async (transaction) => {
      const recipient = await transaction.user.findFirst({
        where: { id: recipientId, ...visibleStudent },
        select: { id: true },
      });
      if (!recipient) throw new ServiceError("NOT_FOUND", "Студент не найден.");
      await lockPair(transaction, actor.id, recipientId);
      const existing = await transaction.friendship.findFirst({
        where: {
          OR: [
            { requesterId: actor.id, recipientId },
            { requesterId: recipientId, recipientId: actor.id },
          ],
        },
        select: { id: true },
      });
      if (existing) {
        throw new ServiceError(
          "ALREADY_EXISTS",
          "Запрос или дружба с этим студентом уже существует.",
        );
      }
      return transaction.friendship.create({
        data: { requesterId: actor.id, recipientId },
        select: { id: true },
      });
    });
  }
  return changeStore((store) => {
    assertRole(actor, ["STUDENT"], store);
    const recipient = store.users.find(
      (user) => user.id === recipientId && user.role === "STUDENT",
    );
    if (!recipient) {
      throw new ServiceError("NOT_FOUND", "Студент не найден.");
    }
    if (friendshipBetween(store.friendships, actor.id, recipientId)) {
      throw new ServiceError(
        "ALREADY_EXISTS",
        "Запрос или дружба с этим студентом уже существует.",
      );
    }
    const friendship: CampusFriendship = {
      id: randomUUID(),
      requesterId: actor.id,
      recipientId,
      status: "PENDING",
      createdAt: new Date().toISOString(),
    };
    store.friendships.push(friendship);
    return friendship;
  });
}

export async function respondToFriendRequest(
  actor: Actor,
  friendshipId: string,
  accept: boolean,
): Promise<{ id: string } | null> {
  if (!USE_MOCKS) {
    assertStudent(actor);
    const prisma = getPrisma();
    const where = {
      id: friendshipId,
      recipientId: actor.id,
      status: "PENDING",
    } satisfies Prisma.FriendshipWhereInput;
    // Условие в самом запросе: чужой или уже обработанный запрос
    // даёт count = 0, и ничего не меняется.
    const result = accept
      ? await prisma.friendship.updateMany({
          where,
          data: { status: "ACCEPTED" },
        })
      : await prisma.friendship.deleteMany({ where });
    if (result.count === 0) {
      throw new ServiceError("NOT_FOUND", "Запрос в друзья не найден.");
    }
    return accept ? { id: friendshipId } : null;
  }
  return changeStore((store) => {
    assertRole(actor, ["STUDENT"], store);
    const friendship = store.friendships.find(
      (item) =>
        item.id === friendshipId &&
        item.recipientId === actor.id &&
        item.status === "PENDING",
    );
    if (!friendship) {
      throw new ServiceError("NOT_FOUND", "Запрос в друзья не найден.");
    }
    if (accept) {
      friendship.status = "ACCEPTED";
      return friendship;
    }
    store.friendships = store.friendships.filter(
      (item) => item.id !== friendshipId,
    );
    return null;
  });
}

export async function removeFriend(actor: Actor, otherUserId: string) {
  if (!USE_MOCKS) {
    assertStudent(actor);
    const result = await getPrisma().friendship.deleteMany({
      where: {
        status: "ACCEPTED",
        OR: [
          { requesterId: actor.id, recipientId: otherUserId },
          { requesterId: otherUserId, recipientId: actor.id },
        ],
      },
    });
    if (result.count === 0) {
      throw new ServiceError("NOT_FOUND", "Друг не найден.");
    }
    return;
  }
  changeStore((store) => {
    assertRole(actor, ["STUDENT"], store);
    const friendship = friendshipBetween(
      store.friendships,
      actor.id,
      otherUserId,
    );
    if (!friendship || friendship.status !== "ACCEPTED") {
      throw new ServiceError("NOT_FOUND", "Друг не найден.");
    }
    store.friendships = store.friendships.filter(
      (item) => item.id !== friendship.id,
    );
  });
}
