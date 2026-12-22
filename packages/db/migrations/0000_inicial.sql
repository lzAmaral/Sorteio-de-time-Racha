CREATE TABLE `account` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`user_id` text NOT NULL,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` integer,
	`refresh_token_expires_at` integer,
	`scope` text,
	`password` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `account_user_id_idx` ON `account` (`user_id`);--> statement-breakpoint
CREATE TABLE `rate_limit` (
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`count` integer NOT NULL,
	`last_request` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `rate_limit_key_unique` ON `rate_limit` (`key`);--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`expires_at` integer NOT NULL,
	`token` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`user_id` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `session_token_unique` ON `session` (`token`);--> statement-breakpoint
CREATE INDEX `session_user_id_idx` ON `session` (`user_id`);--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`email_verified` integer DEFAULT false NOT NULL,
	`image` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);--> statement-breakpoint
CREATE TABLE `verification` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `verification_identifier_idx` ON `verification` (`identifier`);--> statement-breakpoint
CREATE TABLE `arenas` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`request_id` text NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`whatsapp` text NOT NULL,
	`city` text NOT NULL,
	`address` text,
	`pix_key` text,
	`pix_key_type` text,
	`pix_receiver_name` text,
	`cancellation_policy` text,
	`min_lead_minutes` integer NOT NULL,
	`hold_minutes` integer NOT NULL,
	`published_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `arenas_slug_unique` ON `arenas` (`slug`);--> statement-breakpoint
CREATE UNIQUE INDEX `arenas_owner_request_idx` ON `arenas` (`owner_id`,`request_id`);--> statement-breakpoint
CREATE TABLE `courts` (
	`id` text PRIMARY KEY NOT NULL,
	`arena_id` text NOT NULL,
	`request_id` text NOT NULL,
	`name` text NOT NULL,
	`archived_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`arena_id`) REFERENCES `arenas`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `courts_arena_request_idx` ON `courts` (`arena_id`,`request_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `courts_arena_id_idx` ON `courts` (`arena_id`,`id`);--> statement-breakpoint
CREATE TABLE `opening_hours` (
	`court_id` text NOT NULL,
	`weekday` integer NOT NULL,
	`start_time` text NOT NULL,
	`end_time` text NOT NULL,
	PRIMARY KEY(`court_id`, `weekday`, `start_time`),
	FOREIGN KEY (`court_id`) REFERENCES `courts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `price_rules` (
	`court_id` text NOT NULL,
	`weekday` integer NOT NULL,
	`start_time` text NOT NULL,
	`end_time` text NOT NULL,
	`cents_per_hour` integer NOT NULL,
	PRIMARY KEY(`court_id`, `weekday`, `start_time`),
	FOREIGN KEY (`court_id`) REFERENCES `courts`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "price_rules_positive" CHECK("price_rules"."cents_per_hour" > 0)
);
--> statement-breakpoint
CREATE TABLE `booking_slots` (
	`court_id` text NOT NULL,
	`starts_at` integer NOT NULL,
	`booking_id` text NOT NULL,
	PRIMARY KEY(`court_id`, `starts_at`),
	FOREIGN KEY (`booking_id`) REFERENCES `bookings`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "booking_slots_grid" CHECK("booking_slots"."starts_at" % 1800000 = 0)
);
--> statement-breakpoint
CREATE INDEX `booking_slots_booking_idx` ON `booking_slots` (`booking_id`);--> statement-breakpoint
CREATE TABLE `bookings` (
	`id` text PRIMARY KEY NOT NULL,
	`arena_id` text NOT NULL,
	`court_id` text NOT NULL,
	`request_id` text,
	`token` text NOT NULL,
	`txid` text NOT NULL,
	`status` text NOT NULL,
	`origin` text NOT NULL,
	`recurring_booking_id` text,
	`starts_at` integer NOT NULL,
	`ends_at` integer NOT NULL,
	`customer_name` text NOT NULL,
	`customer_phone` text,
	`note` text,
	`price_cents` integer NOT NULL,
	`expires_at` integer,
	`paid_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`arena_id`) REFERENCES `arenas`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`recurring_booking_id`) REFERENCES `recurring_bookings`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`arena_id`,`court_id`) REFERENCES `courts`(`arena_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "bookings_interval" CHECK("bookings"."ends_at" > "bookings"."starts_at"),
	CONSTRAINT "bookings_price" CHECK("bookings"."price_cents" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bookings_token_unique` ON `bookings` (`token`);--> statement-breakpoint
CREATE UNIQUE INDEX `bookings_txid_unique` ON `bookings` (`txid`);--> statement-breakpoint
CREATE UNIQUE INDEX `bookings_arena_request_idx` ON `bookings` (`arena_id`,`request_id`);--> statement-breakpoint
CREATE INDEX `bookings_arena_starts_idx` ON `bookings` (`arena_id`,`starts_at`);--> statement-breakpoint
CREATE INDEX `bookings_court_starts_idx` ON `bookings` (`court_id`,`starts_at`);--> statement-breakpoint
CREATE INDEX `bookings_arena_status_idx` ON `bookings` (`arena_id`,`status`);--> statement-breakpoint
CREATE INDEX `bookings_recurring_idx` ON `bookings` (`recurring_booking_id`);--> statement-breakpoint
CREATE TABLE `recurring_bookings` (
	`id` text PRIMARY KEY NOT NULL,
	`arena_id` text NOT NULL,
	`court_id` text NOT NULL,
	`request_id` text NOT NULL,
	`weekday` integer NOT NULL,
	`time` text NOT NULL,
	`duration_minutes` integer NOT NULL,
	`from_date` text NOT NULL,
	`until_date` text NOT NULL,
	`customer_name` text NOT NULL,
	`customer_phone` text,
	`note` text,
	`cancelled_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`arena_id`) REFERENCES `arenas`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`arena_id`,`court_id`) REFERENCES `courts`(`arena_id`,`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `recurring_bookings_arena_request_idx` ON `recurring_bookings` (`arena_id`,`request_id`);--> statement-breakpoint
CREATE INDEX `recurring_bookings_court_idx` ON `recurring_bookings` (`arena_id`,`court_id`);--> statement-breakpoint
CREATE TABLE `attendances` (
	`id` text PRIMARY KEY NOT NULL,
	`racha_id` text NOT NULL,
	`device_id` text NOT NULL,
	`name` text NOT NULL,
	`goalkeeper` integer NOT NULL,
	`going` integer NOT NULL,
	`confirmed_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`racha_id`) REFERENCES `rachas`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `attendances_racha_device_idx` ON `attendances` (`racha_id`,`device_id`);--> statement-breakpoint
CREATE INDEX `attendances_racha_confirmed_idx` ON `attendances` (`racha_id`,`confirmed_at`);--> statement-breakpoint
CREATE TABLE `rachas` (
	`id` text PRIMARY KEY NOT NULL,
	`booking_id` text NOT NULL,
	`token` text NOT NULL,
	`max_players` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`booking_id`) REFERENCES `bookings`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `rachas_booking_id_unique` ON `rachas` (`booking_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `rachas_token_unique` ON `rachas` (`token`);--> statement-breakpoint
CREATE TABLE `entitlements` (
	`id` text PRIMARY KEY NOT NULL,
	`arena_id` text NOT NULL,
	`purchase_id` text,
	`starts_at` integer NOT NULL,
	`ends_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`arena_id`) REFERENCES `arenas`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`purchase_id`) REFERENCES `purchases`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "entitlements_interval" CHECK("entitlements"."ends_at" > "entitlements"."starts_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `entitlements_purchase_id_unique` ON `entitlements` (`purchase_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `entitlements_arena_starts_idx` ON `entitlements` (`arena_id`,`starts_at`);--> statement-breakpoint
CREATE INDEX `entitlements_arena_ends_idx` ON `entitlements` (`arena_id`,`ends_at`);--> statement-breakpoint
CREATE TABLE `purchases` (
	`id` text PRIMARY KEY NOT NULL,
	`arena_id` text NOT NULL,
	`request_id` text NOT NULL,
	`plan` text NOT NULL,
	`months` integer NOT NULL,
	`amount_cents` integer NOT NULL,
	`status` text NOT NULL,
	`charge_id` text,
	`pix_code` text,
	`expires_at` integer,
	`paid_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`arena_id`) REFERENCES `arenas`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "purchases_positive" CHECK("purchases"."months" > 0 and "purchases"."amount_cents" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `purchases_charge_id_unique` ON `purchases` (`charge_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `purchases_arena_request_idx` ON `purchases` (`arena_id`,`request_id`);--> statement-breakpoint
CREATE INDEX `purchases_status_idx` ON `purchases` (`status`,`created_at`);--> statement-breakpoint
CREATE TABLE `webhook_events` (
	`id` text PRIMARY KEY NOT NULL,
	`event` text NOT NULL,
	`charge_id` text,
	`received_at` integer NOT NULL,
	`processed_at` integer
);
--> statement-breakpoint
CREATE TABLE `usage_events` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`origin` text,
	`arena_id` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `usage_events_created_idx` ON `usage_events` (`created_at`,`name`);