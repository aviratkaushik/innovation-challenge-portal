import { describe, expect, it } from "vitest";
import { changedFieldLabels, dedupeKeyFor, reminderDue } from "./notification.js";

describe("deadline reminder window (FR-051)", () => {
  const now = new Date("2026-11-25T12:00:00Z");
  const hours = (h: number) => new Date(now.getTime() + h * 60 * 60 * 1000);

  it("is due when the deadline is ahead and within 48 hours", () => {
    expect(reminderDue(hours(1), now)).toBe(true);
    expect(reminderDue(hours(48), now)).toBe(true); // boundary: exactly 48 h
  });

  it("is not due too early, after the deadline, or without a deadline", () => {
    expect(reminderDue(hours(48.01), now)).toBe(false);
    expect(reminderDue(hours(0), now)).toBe(false); // boundary: deadline is now
    expect(reminderDue(hours(-1), now)).toBe(false);
    expect(reminderDue(null, now)).toBe(false);
  });
});

describe("announced challenge changes (FR-052)", () => {
  it("lists only fields that really changed, in participant wording", () => {
    const before = { title: "Campus Ideas", submissionDeadline: new Date("2026-12-01"), status: "PUBLISHED" };
    const after = { title: "Campus Ideas", submissionDeadline: new Date("2026-12-08"), description: "New text" };
    expect(changedFieldLabels(before, after)).toEqual(["Submission deadline", "Description"]);
    expect(changedFieldLabels(before, { submissionDeadline: new Date("2026-12-01") })).toEqual([]);
  });

  it("makes deduplication keys per user", () => {
    expect(dedupeKeyFor("reminder:submission:4", 12)).toBe("reminder:submission:4:12");
    expect(dedupeKeyFor(undefined, 12)).toBeNull();
  });
});
