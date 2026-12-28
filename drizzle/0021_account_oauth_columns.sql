ALTER TABLE `account` ADD COLUMN `access_token_expires_at` integer;
--> statement-breakpoint
ALTER TABLE `account` ADD COLUMN `refresh_token_expires_at` integer;
--> statement-breakpoint
ALTER TABLE `account` ADD COLUMN `scope` text;
