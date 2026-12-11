// How roster problems are explained to people. Shared by the rejection email, the upload form
// and the campaign page, so all three say the same thing. No spreadsheet code here, so it is
// safe to use in the browser.
import type { Issue } from "./types";

/** Why one problem stops the whole roster, not just the row it is on. */
export const WHY_HELD =
  "Nothing was sent to any creator, not even the ones whose rows are fine. Outreach only starts once the whole roster passes, " +
  "so that every creator gets the right offer, fee and deadline, and the manager's summary covers everyone. " +
  "Nothing has gone out, so there is nothing to undo: fix the items below and the campaign starts straight away.";

export const WHY_HELD_FORM =
  "Nothing was sent to anyone. Outreach only starts once every creator's details pass, so everyone gets the right offer and the summary covers them all.";

/** "Invitations sheet, row 3", "Creators sheet", "Creator 2" or "The file". */
export function whereOf(i: Issue): string {
  if (i.where) return i.where;
  if (i.sheet && i.row) return `${i.sheet} sheet, row ${i.row}`;
  if (i.sheet) return `${i.sheet} sheet`;
  return "The file";
}

/** Plain-text list for emails. */
export function issuesAsText(issues: Issue[]): string {
  return issues
    .map((i, n) => `${n + 1}. ${whereOf(i)}\n   Problem: ${i.message}${i.fix ? `\n   How to fix: ${i.fix}` : ""}`)
    .join("\n\n");
}

/** Problems that can be corrected by typing a value into the app. */
export const isFixable = (i: Issue) => i.level === "error" && !!i.field && !!i.sheet && !!i.row;
