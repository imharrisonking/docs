PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_docs` (
	`slug` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`type` text DEFAULT 'doc' NOT NULL,
	`asset_format` text,
	`r2_key` text NOT NULL,
	`is_bundle` integer DEFAULT 0 NOT NULL,
	`entry_file` text,
	`source_files_json` text DEFAULT '[]' NOT NULL,
	`published` integer DEFAULT 0 NOT NULL,
	`visibility` text DEFAULT 'unlisted' NOT NULL,
	`passcode_hash` text,
	`tags_json` text DEFAULT '[]' NOT NULL,
	`doc_date` text,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_docs`("slug", "title", "description", "type", "asset_format", "r2_key", "is_bundle", "entry_file", "source_files_json", "published", "visibility", "passcode_hash", "tags_json", "doc_date", "updated_at") SELECT "slug", "title", "description", CASE "type" WHEN 'markdown' THEN 'doc' WHEN 'html' THEN 'deck' WHEN 'component' THEN 'asset' ELSE "type" END, CASE WHEN "type" = 'component' AND "is_bundle" = 0 THEN 'html' WHEN "type" = 'component' AND instr("source_files_json", '.tsx') > 0 THEN 'tsx' WHEN "type" = 'component' AND instr("source_files_json", '.jsx') > 0 THEN 'jsx' WHEN "type" = 'component' AND instr("source_files_json", '.css') > 0 THEN 'css' WHEN "type" = 'component' THEN 'html' ELSE NULL END, "r2_key", "is_bundle", "entry_file", "source_files_json", "published", "visibility", "passcode_hash", "tags_json", "doc_date", "updated_at" FROM `docs`;--> statement-breakpoint
DROP TABLE `docs`;--> statement-breakpoint
ALTER TABLE `__new_docs` RENAME TO `docs`;--> statement-breakpoint
PRAGMA foreign_keys=ON;
