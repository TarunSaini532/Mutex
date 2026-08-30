-- Create a partial unique index on date for drives that are setup or live.
-- This prevents multiple active drives for the same date,
-- while allowing multiple ended drives for the same date.
CREATE UNIQUE INDEX "unique_active_drive_per_date" ON "Drive"("date") WHERE "driveStatus" IN ('setup', 'live');
