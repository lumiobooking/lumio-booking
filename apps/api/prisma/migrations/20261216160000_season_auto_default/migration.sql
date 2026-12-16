-- rt433: the seasonal look is on for every salon (follows the calendar).
-- Until now 'off' was the default and was saved with any branding change, so
-- a stored 'off' (or nothing) was not a choice anyone made. Every such salon
-- moves to 'auto'; a fixed season someone picked stays. From here on, a salon
-- that turns it off in Settings › Branding keeps 'off'.
UPDATE "tenants"
SET "branding" = jsonb_set(COALESCE("branding", '{}'::jsonb), '{seasonalTheme}', '"auto"', true)
WHERE COALESCE("branding"->>'seasonalTheme', 'off') IN ('off', '');
