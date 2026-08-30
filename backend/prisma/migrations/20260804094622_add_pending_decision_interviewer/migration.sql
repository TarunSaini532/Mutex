/*
  Warnings:

  - Added the required column `credentialHash` to the `Interviewer` table without a default value. This is not possible if the table is not empty.
  - Added the required column `driveId` to the `Review` table without a default value. This is not possible if the table is not empty.
  - Added the required column `interviewerId` to the `Review` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "Interviewer" ADD COLUMN     "credentialHash" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "Review" ADD COLUMN     "driveId" TEXT NOT NULL,
ADD COLUMN     "interviewerId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "Student" ADD COLUMN     "pendingDecisionByInterviewerId" TEXT;

-- CreateTable
CREATE TABLE "DriveSummary" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "driveId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DriveSummary_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DriveSummary_studentId_driveId_key" ON "DriveSummary"("studentId", "driveId");

-- AddForeignKey
ALTER TABLE "Student" ADD CONSTRAINT "Student_pendingDecisionByInterviewerId_fkey" FOREIGN KEY ("pendingDecisionByInterviewerId") REFERENCES "Interviewer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_driveId_fkey" FOREIGN KEY ("driveId") REFERENCES "Drive"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_interviewerId_fkey" FOREIGN KEY ("interviewerId") REFERENCES "Interviewer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriveSummary" ADD CONSTRAINT "DriveSummary_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriveSummary" ADD CONSTRAINT "DriveSummary_driveId_fkey" FOREIGN KEY ("driveId") REFERENCES "Drive"("id") ON DELETE CASCADE ON UPDATE CASCADE;
