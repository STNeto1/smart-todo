CREATE TABLE `todo_comment` (
	`id` text PRIMARY KEY NOT NULL,
	`todo_id` text NOT NULL,
	`content` text NOT NULL,
	`generation_source` text DEFAULT 'manual' NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`todo_id`) REFERENCES `todo`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `todo_comment_todoId_idx` ON `todo_comment` (`todo_id`);--> statement-breakpoint
CREATE INDEX `todo_comment_createdAt_idx` ON `todo_comment` (`created_at`);