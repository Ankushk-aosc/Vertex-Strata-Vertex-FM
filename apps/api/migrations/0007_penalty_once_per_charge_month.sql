-- Up Migration
-- VX-025 / BR-ST-09 / FT-ST-13: a monthly penalty charge belongs to one overdue levy charge and one calendar month,
-- and must be charged at most once for that pair, however often the arrears job runs. Additive only.
ALTER TABLE strata.charges ADD COLUMN penalty_of uuid REFERENCES strata.charges(id);
ALTER TABLE strata.charges ADD COLUMN penalty_period date;
-- Both set or both empty; only penalty charges may set them (a penalty without a source charge stays allowed).
ALTER TABLE strata.charges ADD CONSTRAINT charges_penalty_fields CHECK ((penalty_of IS NULL) = (penalty_period IS NULL) AND (type = 'penalty' OR penalty_of IS NULL));
CREATE UNIQUE INDEX charges_penalty_once ON strata.charges (penalty_of, penalty_period) WHERE type = 'penalty' AND penalty_of IS NOT NULL;

-- Down Migration
DROP INDEX IF EXISTS strata.charges_penalty_once;
ALTER TABLE strata.charges DROP CONSTRAINT IF EXISTS charges_penalty_fields;
ALTER TABLE strata.charges DROP COLUMN IF EXISTS penalty_period;
ALTER TABLE strata.charges DROP COLUMN IF EXISTS penalty_of;
