ALTER TABLE `docs` ADD `status` text DEFAULT 'draft' NOT NULL;--> statement-breakpoint
UPDATE `docs` SET `status` = CASE WHEN `published` = 1 AND `visibility` IN ('unlisted', 'public', 'passcode', 'email') THEN `visibility` WHEN `published` = 1 THEN 'unlisted' ELSE 'draft' END;--> statement-breakpoint
ALTER TABLE `docs` DROP COLUMN `published`;--> statement-breakpoint
ALTER TABLE `docs` DROP COLUMN `visibility`;