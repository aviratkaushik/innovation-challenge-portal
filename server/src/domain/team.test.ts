import { describe, expect, it } from "vitest";
import { isMembershipLocked, isTeamFormationOpen, nextLeader, normalizeInviteCode, teamSizeStatus } from "./team.js";

const deadline = new Date("2026-11-15T23:59:00Z");

describe("team formation window", () => {
  it("is open while published or registration-closed, until the submission deadline", () => {
    const before = new Date("2026-11-10T00:00:00Z");
    expect(isTeamFormationOpen({ status: "PUBLISHED", submissionDeadline: deadline }, before)).toBe(true);
    expect(isTeamFormationOpen({ status: "REGISTRATION_CLOSED", submissionDeadline: deadline }, before)).toBe(true);
    expect(isTeamFormationOpen({ status: "PUBLISHED", submissionDeadline: deadline }, new Date("2026-11-16T00:00:00Z"))).toBe(false);
    expect(isTeamFormationOpen({ status: "UNDER_EVALUATION", submissionDeadline: deadline }, before)).toBe(false);
    expect(isTeamFormationOpen({ status: "CANCELLED", submissionDeadline: deadline }, before)).toBe(false);
  });

  it("freezes membership once the proposal is submitted", () => {
    expect(isMembershipLocked(null)).toBe(false);
    expect(isMembershipLocked("DRAFT")).toBe(false);
    expect(isMembershipLocked("SUBMITTED")).toBe(true);
  });
});

describe("team size status (FR-028, FR-030)", () => {
  const ch = { minTeamSize: 2, maxTeamSize: 4 };

  it("reports how many members are still needed", () => {
    expect(teamSizeStatus(1, ch)).toEqual({ memberCount: 1, complete: false, needed: 1, full: false });
  });

  it("is complete within the limits and full at the maximum", () => {
    expect(teamSizeStatus(3, ch)).toMatchObject({ complete: true, needed: 0, full: false });
    expect(teamSizeStatus(4, ch)).toMatchObject({ complete: true, full: true });
  });
});

describe("leadership hand-over (FR-029)", () => {
  const members = [
    { userId: 7, joinedAt: new Date("2026-10-03") },
    { userId: 5, joinedAt: new Date("2026-10-01") },
    { userId: 9, joinedAt: new Date("2026-10-02") },
  ];

  it("passes to the earliest remaining member", () => {
    expect(nextLeader(members, 5)?.userId).toBe(9);
  });

  it("returns null when nobody is left", () => {
    expect(nextLeader([{ userId: 5, joinedAt: new Date() }], 5)).toBeNull();
  });

  it("normalizes typed invite codes", () => {
    expect(normalizeInviteCode("  38d622b2 ")).toBe("38D622B2");
  });
});
