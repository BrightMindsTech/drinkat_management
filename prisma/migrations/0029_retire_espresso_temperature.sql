-- Retire espresso temperature photo task. Past submissions stay.
-- Does not touch Employee/User rows.

UPDATE "PhotoCheckType"
SET
  "active" = 0,
  "provisional" = 1,
  "updatedAt" = CURRENT_TIMESTAMP
WHERE "code" = 'espresso_temperature';

UPDATE "PhotoCheckSchedule"
SET "active" = 0, "updatedAt" = CURRENT_TIMESTAMP
WHERE "typeId" IN (SELECT "id" FROM "PhotoCheckType" WHERE "code" = 'espresso_temperature');

UPDATE "PhotoCheckTask"
SET
  "status" = 'cancelled',
  "excusedReason" = 'retired_photo_type',
  "updatedAt" = CURRENT_TIMESTAMP
WHERE "typeId" IN (SELECT "id" FROM "PhotoCheckType" WHERE "code" = 'espresso_temperature')
  AND "status" IN ('scheduled', 'due', 'in_progress', 'overdue');

DELETE FROM "PhotoCheckEmployeeType"
WHERE "typeId" IN (SELECT "id" FROM "PhotoCheckType" WHERE "code" = 'espresso_temperature');
