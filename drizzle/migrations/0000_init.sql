CREATE TABLE `docs` (
	`slug` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`type` text DEFAULT 'markdown' NOT NULL,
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
CREATE TABLE `page_views` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`viewer_hash` text,
	`viewer_name` text,
	`viewer_email` text,
	`country` text,
	`city` text,
	`referrer` text,
	`user_agent` text,
	`last_page` integer,
	`started_at` text NOT NULL,
	`last_seen_at` text NOT NULL,
	`active_ms` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_page_views_slug_started` ON `page_views` (`slug`,`started_at`);