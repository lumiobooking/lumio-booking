-- rt585: light is the default for everyone. Accounts saved as dark before
-- this (most from the old dark default, pushed up from the device) start light again;
-- anyone who wants dark switches once more.
UPDATE "users" SET "theme" = NULL WHERE "theme" = 'dark';
