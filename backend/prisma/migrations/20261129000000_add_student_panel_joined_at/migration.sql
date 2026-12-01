-- AlterTable: align fresh migration history with Student.panelJoinedAt in schema.prisma
ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "panelJoinedAt" TIMESTAMP(3);
