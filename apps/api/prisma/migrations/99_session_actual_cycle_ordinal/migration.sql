-- AlterTable
ALTER TABLE "SessionActual" ADD COLUMN "cycleOrdinal" INTEGER NOT NULL DEFAULT 0;

-- DropIndex
DROP INDEX "SessionActual_athleteId_week_sessionIdx_order_key";

-- CreateIndex
CREATE INDEX "SessionActual_athleteId_cycleOrdinal_week_idx" ON "SessionActual"("athleteId", "cycleOrdinal", "week");

-- CreateIndex
CREATE UNIQUE INDEX "SessionActual_athleteId_cycleOrdinal_week_sessionIdx_order_key" ON "SessionActual"("athleteId", "cycleOrdinal", "week", "sessionIdx", "order");
