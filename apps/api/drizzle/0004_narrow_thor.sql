DROP INDEX `llm_config_user_id_unique`;--> statement-breakpoint
CREATE TABLE `__new_llm_config` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`provider` text NOT NULL,
	`api_key` text NOT NULL,
	`description` text NOT NULL,
	`is_enabled` integer DEFAULT true NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
INSERT INTO `__new_llm_config` (`id`, `user_id`, `provider`, `api_key`, `description`, `is_enabled`, `created_at`, `updated_at`)
SELECT
	`id`,
	`user_id`,
	`provider`,
	`api_key`,
	CASE
		WHEN `description` IS NULL OR trim(`description`) = '' THEN `provider` || ' connection'
		ELSE `description`
	END,
	`is_enabled`,
	`created_at`,
	`updated_at`
FROM `llm_config`;--> statement-breakpoint
DROP TABLE `llm_config`;--> statement-breakpoint
ALTER TABLE `__new_llm_config` RENAME TO `llm_config`;--> statement-breakpoint
CREATE INDEX `llm_config_userId_idx` ON `llm_config` (`user_id`);--> statement-breakpoint
CREATE INDEX `llm_config_userId_provider_idx` ON `llm_config` (`user_id`,`provider`);
