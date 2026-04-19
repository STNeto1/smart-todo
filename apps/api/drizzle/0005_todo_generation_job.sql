CREATE TABLE `todo_generation_job` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`status` text NOT NULL,
	`error` text,
	`request_json` text NOT NULL,
	`bull_job_id` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `todo_generation_job_userId_idx` ON `todo_generation_job` (`user_id`);--> statement-breakpoint
CREATE INDEX `todo_generation_job_createdAt_idx` ON `todo_generation_job` (`created_at`);--> statement-breakpoint
CREATE INDEX `todo_generation_job_status_idx` ON `todo_generation_job` (`status`);