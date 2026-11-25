import { describe, expect, it } from "vitest";
import { checkUserChange, idsForRole } from "./user.js";

describe("user and role management rules (FR-004, UC-002)", () => {
  const none = { activeRegistrations: 0, activeAssignments: 0 };
  const judge = { id: 7, role: "EVALUATOR" as const, isActive: true };

  it("lets an administrator assign another role to a user who is not taking part in anything", () => {
    expect(checkUserChange(1, judge, { role: "MANAGEMENT" }, none)).toBeNull();
    expect(checkUserChange(1, judge, { isActive: false }, none)).toBeNull();
  });

  it("refuses an administrator changing or deactivating their own account", () => {
    const self = { id: 1, role: "ADMINISTRATOR" as const, isActive: true };
    expect(checkUserChange(1, self, { role: "MANAGEMENT" }, none)?.code).toBe("SELF_CHANGE");
    expect(checkUserChange(1, self, { isActive: false }, none)?.code).toBe("SELF_CHANGE");
    expect(checkUserChange(1, self, { role: "ADMINISTRATOR", isActive: true }, none)).toBeNull(); // no real change
  });

  it("keeps an evaluator assigned to a running challenge in their role", () => {
    const refusal = checkUserChange(1, judge, { role: "PARTICIPANT" }, { ...none, activeAssignments: 2 });
    expect(refusal).toEqual({ code: "USER_IN_USE", message: "Cannot change this user's role: they are assigned to evaluate 2 running challenges." });
  });

  it("keeps a registered participant active", () => {
    const student = { id: 9, role: "PARTICIPANT" as const, isActive: true };
    expect(checkUserChange(1, student, { isActive: false }, { ...none, activeRegistrations: 1 })?.message).toBe(
      "Cannot deactivate this user: they are registered for 1 running challenge.",
    );
  });

  it("always allows reactivating an account", () => {
    expect(checkUserChange(1, { ...judge, isActive: false }, { isActive: true }, { ...none, activeAssignments: 1 })).toBeNull();
  });

  it("keeps only the ID that matches the role", () => {
    expect(idsForRole("PARTICIPANT", { studentId: " 23UCS001 ", staffId: "F9" })).toEqual({ studentId: "23UCS001", staffId: null });
    expect(idsForRole("MANAGEMENT", { studentId: "x", staffId: "y" })).toEqual({ studentId: null, staffId: null });
  });
});
