import type { Migration } from "../migration.js";

export const userDraftEnds: Migration = {
  name: "2026-12-24-user-draft-ends",
  // Additive: one new table, nothing existing touched. A predecessor build never reads it, and its
  // deletes take these rows along; it keeps and serves the drafts as it always did.
  swapSafe: true,
  up(db) {
    // Frozen copy of the DDL as of the drafts' ended writers; do not re-derive from schema.ts.
    // IF NOT EXISTS because the declarative track may already have created it (RE-RUNNABLE in
    // index.ts).
    db.exec(`
      CREATE TABLE IF NOT EXISTS user_draft_ends ( -- who wrote the words of a draft that were sent or emptied since, so that no late save brings them back; apart from user_drafts, whose rows an earlier build reads as they are; goes with its draft
        user_id    TEXT NOT NULL,
        draft_key  TEXT NOT NULL,
        ended_json TEXT NOT NULL,
        PRIMARY KEY (user_id, draft_key),
        FOREIGN KEY (user_id, draft_key) REFERENCES user_drafts(user_id, draft_key) ON DELETE CASCADE
      );
    `);
  },
  // LOSES which words were sent: a device that still has them can bring them back into its draft.
  // The drafts themselves stay.
  down(db) {
    db.exec("DROP TABLE IF EXISTS user_draft_ends");
  },
};
