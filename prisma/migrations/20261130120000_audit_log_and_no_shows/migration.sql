-- Журнал изменений
CREATE TYPE "AuditEntityType" AS ENUM ('EVENT', 'USER', 'CATEGORY');

CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorId" TEXT,
    "actorName" TEXT NOT NULL,
    "actorRole" "Role",
    "entityType" "AuditEntityType" NOT NULL,
    "entityId" TEXT NOT NULL,
    "entityLabel" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "oldValue" TEXT NOT NULL,
    "newValue" TEXT NOT NULL,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AuditLog_occurredAt_idx" ON "AuditLog"("occurredAt");
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

-- Неявки и прогресс к статусу «Активный»
ALTER TABLE "Registration" ADD COLUMN "noShowAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "priorityVisits" INTEGER NOT NULL DEFAULT 0;

-- Текущий прогресс: все уже сделанные посещения.
UPDATE "User" SET "priorityVisits" = "attendedCount";

-- Неявки по уже прошедшим событиям учтены вручную в noShowCount (seed):
-- считаем их обработанными, чтобы не засчитать второй раз.
UPDATE "Registration" r SET "noShowAt" = CURRENT_TIMESTAMP
FROM "Event" e
WHERE e."id" = r."eventId"
  AND r."status" = 'CONFIRMED'
  AND r."checkedInAt" IS NULL
  AND e."endsAt" < CURRENT_TIMESTAMP;
