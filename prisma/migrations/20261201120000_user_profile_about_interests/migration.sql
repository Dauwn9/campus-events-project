-- Профиль: «о себе» и интересы.
ALTER TABLE "User" ADD COLUMN "about" TEXT,
ADD COLUMN "interests" TEXT[] DEFAULT ARRAY[]::TEXT[];
