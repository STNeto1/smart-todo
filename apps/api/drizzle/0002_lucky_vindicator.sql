CREATE TABLE `todo` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`title` text NOT NULL,
	`is_completed` integer DEFAULT false NOT NULL,
	`generation_source` text DEFAULT 'manual' NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `todo_userId_idx` ON `todo` (`user_id`);--> statement-breakpoint
CREATE INDEX `todo_createdAt_idx` ON `todo` (`created_at`);--> statement-breakpoint
CREATE TABLE `todo_tag` (
	`id` text PRIMARY KEY NOT NULL,
	`todo_id` text NOT NULL,
	`tag_id` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`todo_id`) REFERENCES `todo`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`tag_id`) REFERENCES `tag`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `todo_tag_todoId_idx` ON `todo_tag` (`todo_id`);--> statement-breakpoint
CREATE INDEX `todo_tag_tagId_idx` ON `todo_tag` (`tag_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `todo_tag_todo_id_tag_id_unique` ON `todo_tag` (`todo_id`,`tag_id`);