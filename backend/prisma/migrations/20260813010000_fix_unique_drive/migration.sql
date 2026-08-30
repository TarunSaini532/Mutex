-- Drop the previously created date-scoped index
DROP INDEX IF EXISTS "unique_active_drive_per_date";
-- Create a new index on driveStatus alone, ensuring at most one setup drive and at most one live drive globally
CREATE UNIQUE INDEX "unique_active_drive_status" ON "Drive"("driveStatus") WHERE "driveStatus" IN ('setup', 'live');
