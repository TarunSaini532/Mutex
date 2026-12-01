-- CreateTable
CREATE TABLE "InterviewerEligibility" (
    "id" TEXT NOT NULL,
    "interviewerId" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "roundId" TEXT,

    CONSTRAINT "InterviewerEligibility_pkey" PRIMARY KEY ("id")
);

-- Partial unique index for round-specific eligibility
CREATE UNIQUE INDEX "InterviewerEligibility_interviewerId_roleId_roundId_key" ON "InterviewerEligibility"("interviewerId", "roleId", "roundId") WHERE "roundId" IS NOT NULL;

-- Partial unique index for all-rounds eligibility (Postgres treats NULLs as distinct otherwise)
CREATE UNIQUE INDEX "InterviewerEligibility_interviewerId_roleId_null_round_key" ON "InterviewerEligibility"("interviewerId", "roleId") WHERE "roundId" IS NULL;

-- AddForeignKey
ALTER TABLE "InterviewerEligibility" ADD CONSTRAINT "InterviewerEligibility_interviewerId_fkey" FOREIGN KEY ("interviewerId") REFERENCES "Interviewer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InterviewerEligibility" ADD CONSTRAINT "InterviewerEligibility_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InterviewerEligibility" ADD CONSTRAINT "InterviewerEligibility_roundId_fkey" FOREIGN KEY ("roundId") REFERENCES "Round"("id") ON DELETE CASCADE ON UPDATE CASCADE;

