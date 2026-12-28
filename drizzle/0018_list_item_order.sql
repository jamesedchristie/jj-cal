-- jj-cal-k3sr: remember the order items are arranged in, per list. JSON array
-- of normalised item names; outlives the items so re-added ones slot back in.

--> statement-breakpoint
ALTER TABLE `list` ADD COLUMN `item_order` text;
