import type { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import type { CampusAuditEntry } from "./demo-store";

/** Тот, кто сделал изменение. Имя и роль запоминаются на момент действия. */
export type AuditActor = {
  id: string;
  name?: string;
  role?: string;
};

export type AuditEntity = Pick<
  CampusAuditEntry,
  "entityType" | "entityId" | "entityLabel"
>;

export type AuditChange = { field: string; oldValue: unknown; newValue: unknown };

type AuditDb = Pick<Prisma.TransactionClient, "auditLog" | "user" | "category">;

const statusLabels: Record<string, string> = {
  DRAFT: "Черновик",
  PENDING: "На модерации",
  REJECTED: "Отклонено",
  PUBLISHED: "Опубликовано",
  CANCELLED: "Отменено",
  FINISHED: "Завершено",
};

const roleLabels: Record<string, string> = {
  STUDENT: "Студент",
  ORGANIZER: "Организатор",
  ADMIN: "Администратор",
};

/**
 * Значение для журнала — те же подписи, что и в демо-режиме:
 * по ним `src/lib/audit-history.ts` определяет тип действия.
 */
export function formatAuditValue(
  field: string,
  value: unknown,
  categoryNames: ReadonlyMap<string, string> = new Map(),
): string {
  if (value === undefined || value === null || value === "") return "—";
  if (value instanceof Date) return value.toISOString();
  if (field === "status") return statusLabels[String(value)] ?? String(value);
  if (field === "role") return roleLabels[String(value)] ?? String(value);
  if (field === "blocked") return value ? "Заблокирован" : "Активен";
  if (field === "categoryId")
    return categoryNames.get(String(value)) ?? String(value);
  return String(value);
}

/** Изменения, где значение действительно поменялось. Даты сравниваются по времени. */
export function changedFields<T extends Record<string, unknown>>(
  before: T | null,
  after: T,
  fields: readonly (keyof T & string)[],
): AuditChange[] {
  const normalize = (value: unknown) =>
    value instanceof Date ? value.getTime() : (value ?? null);
  return fields.flatMap((field) => {
    const oldValue = before ? before[field] : null;
    const newValue = after[field];
    return normalize(oldValue) === normalize(newValue)
      ? []
      : [{ field, oldValue, newValue }];
  });
}

/**
 * Записать изменения в журнал. Вызывать внутри той же транзакции,
 * что и само изменение: тогда журнал не расходится с данными.
 */
export async function writeAudit(
  db: AuditDb,
  actor: AuditActor,
  entity: AuditEntity,
  changes: AuditChange[],
) {
  if (changes.length === 0) return;
  let { name, role } = actor;
  if (!name || !role) {
    const user = await db.user.findUnique({
      where: { id: actor.id },
      select: { name: true, role: true },
    });
    name ??= user?.name ?? actor.id;
    role ??= user?.role;
  }
  const categoryIds = changes
    .filter((change) => change.field === "categoryId")
    .flatMap((change) => [change.oldValue, change.newValue])
    .filter((value): value is string => typeof value === "string");
  const categoryNames = new Map(
    categoryIds.length
      ? (
          await db.category.findMany({
            where: { id: { in: categoryIds } },
            select: { id: true, name: true },
          })
        ).map((category) => [category.id, category.name] as const)
      : [],
  );
  const actorRole =
    role === "STUDENT" || role === "ORGANIZER" || role === "ADMIN" ? role : null;
  await db.auditLog.createMany({
    data: changes.map((change) => ({
      actorId: actor.id,
      actorName: name ?? actor.id,
      actorRole,
      entityType: entity.entityType,
      entityId: entity.entityId,
      entityLabel: entity.entityLabel,
      field: change.field,
      oldValue: formatAuditValue(change.field, change.oldValue, categoryNames),
      newValue: formatAuditValue(change.field, change.newValue, categoryNames),
    })),
  });
}

/** Последние записи журнала — для страницы «История изменений». */
export async function listAuditEntries(limit = 200) {
  const rows = await getPrisma().auditLog.findMany({
    orderBy: { occurredAt: "desc" },
    take: limit,
  });
  return rows.map((row) => ({
    id: row.id,
    occurredAt: row.occurredAt.toISOString(),
    actorId: row.actorId ?? "",
    actorName: row.actorName,
    actorRole: row.actorRole,
    entityType: row.entityType,
    entityId: row.entityId,
    entityLabel: row.entityLabel,
    field: row.field,
    oldValue: row.oldValue,
    newValue: row.newValue,
  }));
}
