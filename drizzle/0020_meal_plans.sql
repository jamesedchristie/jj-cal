-- jj-cal-gr8i: a plan is a list of dinners with its own start day, rather than a
-- page of the calendar. Dinners planned under 0019 become Monday to Sunday plans.

--> statement-breakpoint
CREATE TABLE `meal_plan` (
    `id` text PRIMARY KEY NOT NULL,
    `list_id` text NOT NULL REFERENCES `list`(`id`) ON DELETE CASCADE,
    `start_date` text NOT NULL,
    `days` integer NOT NULL,
    `created_by_id` text NOT NULL,
    `created_at` integer NOT NULL
);

--> statement-breakpoint
CREATE INDEX `meal_plan_list_idx` ON `meal_plan` (`list_id`);

--> statement-breakpoint
CREATE TABLE `meal_plan_dinner` (
    `id` text PRIMARY KEY NOT NULL,
    `plan_id` text NOT NULL REFERENCES `meal_plan`(`id`) ON DELETE CASCADE,
    `day` integer NOT NULL,
    `meal_id` text REFERENCES `meal`(`id`) ON DELETE SET NULL,
    `title` text NOT NULL,
    `created_by_id` text NOT NULL,
    `created_at` integer NOT NULL
);

--> statement-breakpoint
CREATE INDEX `meal_plan_dinner_plan_idx` ON `meal_plan_dinner` (`plan_id`);

--> statement-breakpoint
INSERT INTO `meal_plan`
SELECT `list_id` || ':' || date(`date`, 'weekday 0', '-6 days'), `list_id`,
    date(`date`, 'weekday 0', '-6 days'), 7, min(`created_by_id`), min(`created_at`)
FROM `meal_plan_entry`
GROUP BY `list_id`, date(`date`, 'weekday 0', '-6 days');

--> statement-breakpoint
INSERT INTO `meal_plan_dinner`
SELECT `id`, `list_id` || ':' || date(`date`, 'weekday 0', '-6 days'),
    CAST(julianday(`date`) - julianday(`date`, 'weekday 0', '-6 days') AS integer),
    `meal_id`, `title`, `created_by_id`, `created_at`
FROM `meal_plan_entry`;

--> statement-breakpoint
DROP TABLE `meal_plan_entry`;
