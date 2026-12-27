-- jj-cal-gr8i: meal planning. Meals and the plan belong to a shopping list, so
-- they share its permissions. Plan entries keep their own title so past weeks
-- still read correctly after a meal is deleted.

--> statement-breakpoint
CREATE TABLE `meal` (
    `id` text PRIMARY KEY NOT NULL,
    `list_id` text NOT NULL REFERENCES `list`(`id`) ON DELETE CASCADE,
    `name` text NOT NULL,
    `ingredients` text NOT NULL,
    `created_by_id` text NOT NULL,
    `created_at` integer NOT NULL
);

--> statement-breakpoint
CREATE INDEX `meal_list_idx` ON `meal` (`list_id`);

--> statement-breakpoint
CREATE TABLE `meal_plan_entry` (
    `id` text PRIMARY KEY NOT NULL,
    `list_id` text NOT NULL REFERENCES `list`(`id`) ON DELETE CASCADE,
    `date` text NOT NULL,
    `meal_id` text REFERENCES `meal`(`id`) ON DELETE SET NULL,
    `title` text NOT NULL,
    `created_by_id` text NOT NULL,
    `created_at` integer NOT NULL
);

--> statement-breakpoint
CREATE INDEX `meal_plan_entry_list_date_idx` ON `meal_plan_entry` (`list_id`, `date`);
