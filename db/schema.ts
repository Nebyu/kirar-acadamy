import { index, integer, pgTable, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';

export const progressEntries = pgTable('progress_entries', {
  learner: text('learner').notNull(),
  kind: text('kind').notNull(),
  item: text('item').notNull(),
  day: text('day').notNull(),
  minutes: integer('minutes').notNull().default(0),
  note: text('note').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  primaryKey({ columns: [table.learner, table.kind, table.item] }),
  index('progress_learner_day_idx').on(table.learner, table.day),
]);
