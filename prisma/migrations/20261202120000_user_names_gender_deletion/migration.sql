-- Пол пользователя.
CREATE TYPE "Gender" AS ENUM ('MALE', 'FEMALE');

-- Имя и фамилия отдельными полями, пол, мягкое удаление аккаунта.
ALTER TABLE "User" ADD COLUMN "firstName" TEXT;
ALTER TABLE "User" ADD COLUMN "lastName" TEXT;
ALTER TABLE "User" ADD COLUMN "gender" "Gender";
ALTER TABLE "User" ADD COLUMN "deletedAt" TIMESTAMP(3);

CREATE INDEX "User_deletedAt_idx" ON "User"("deletedAt");
