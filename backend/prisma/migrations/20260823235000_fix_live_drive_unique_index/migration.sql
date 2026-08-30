-- Drop the old unique index that blocked both setup and live drives concurrently
DROP INDEX IF EXISTS "unique_active_drive_status";

-- Create a new unique index strictly scoped to 'live' drives only
CREATE UNIQUE INDEX "Drive_driveStatus_live_idx" ON "Drive"("driveStatus") WHERE "driveStatus" = 'live';
