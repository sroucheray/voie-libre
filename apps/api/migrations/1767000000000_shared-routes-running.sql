-- Up Migration
-- The running profile joins road, gravel and trail.
ALTER TABLE shared_routes DROP CONSTRAINT shared_routes_profile_check;
ALTER TABLE shared_routes ADD CONSTRAINT shared_routes_profile_check
  CHECK (profile IN ('road', 'gravel', 'running', 'trail'));

-- Down Migration
-- A route shared as running becomes a trail one: a foot profile, and nothing is lost.
UPDATE shared_routes SET profile = 'trail' WHERE profile = 'running';
ALTER TABLE shared_routes DROP CONSTRAINT shared_routes_profile_check;
ALTER TABLE shared_routes ADD CONSTRAINT shared_routes_profile_check
  CHECK (profile IN ('road', 'gravel', 'trail'));
