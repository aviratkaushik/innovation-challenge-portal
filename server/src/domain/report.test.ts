import { describe, expect, it } from "vitest";
import { attentionFor, countBy, csvCell, describeAction, monthKey, percent, recentMonths, summarize, toCsv, upcomingDeadline, type AttentionInput } from "./report.js";

describe("report figures (FR-055 to FR-058)", () => {
  it("percent rounds to one decimal and is null with nothing to divide by", () => {
    expect(percent(2, 3)).toBe(66.7);
    expect(percent(3, 3)).toBe(100);
    expect(percent(0, 0)).toBeNull();
  });

  it("summarize gives average, min and max of scores", () => {
    expect(summarize([80, 70, 91.255])).toEqual({ count: 3, average: 80.42, min: 70, max: 91.26 });
    expect(summarize([])).toEqual({ count: 0, average: null, min: null, max: null });
  });

  it("countBy keeps listed keys at zero", () => {
    expect(countBy(["A", "B", "A"], (x) => x, ["A", "B", "C"] as const)).toEqual({ A: 2, B: 1, C: 0 });
  });

  it("months are in campus time and count back across a year boundary", () => {
    expect(monthKey(new Date("2026-11-30T20:00:00Z"))).toBe("2026-12"); // 01:30 IST on 1 Dec
    expect(recentMonths(new Date("2026-02-10T00:00:00Z"), 4)).toEqual(["2025-11", "2025-12", "2026-01", "2026-02"]);
  });
});

describe("CSV export", () => {
  it("quotes commas, quotes and line breaks", () => {
    expect(csvCell('Team "A", Jaipur')).toBe('"Team ""A"", Jaipur"');
    expect(csvCell("two\nlines")).toBe('"two\nlines"');
    expect(csvCell(null)).toBe("");
    expect(csvCell(88.75)).toBe("88.75");
  });

  it("neutralises cells a spreadsheet would run as a formula", () => {
    expect(csvCell("=HYPERLINK(\"x\")")).toBe("\"'=HYPERLINK(\"\"x\"\")\"");
    expect(csvCell("+91 phone")).toBe("'+91 phone");
    expect(csvCell(-5)).toBe("-5"); // numbers are left alone
  });

  it("builds rows with CRLF line endings", () => {
    expect(toCsv(["Team", "Score"], [["Alpha", 80]])).toBe("Team,Score\r\nAlpha,80\r\n");
  });
});

describe("administrative dashboard (FR-059)", () => {
  const now = new Date("2026-11-25T12:00:00Z");
  const days = (d: number) => new Date(now.getTime() + d * 86_400_000);
  const base: AttentionInput = {
    status: "PUBLISHED",
    registrationDeadline: days(3),
    submissionDeadline: days(10),
    hasActiveRubric: true,
    evaluatorsAssigned: 2,
    evaluationsPending: 0,
    submissionsToEvaluate: 0,
    leaderboardStatus: null,
  };

  it("asks to close registration once its deadline has passed", () => {
    expect(attentionFor({ ...base, registrationDeadline: days(-1) }, now)?.message).toBe("Registration deadline has passed: close registration.");
    expect(attentionFor(base, now)).toBeNull();
  });

  it("flags a missing rubric or evaluators before evaluation", () => {
    expect(attentionFor({ ...base, hasActiveRubric: false, evaluatorsAssigned: 0 }, now)?.message).toBe(
      "Before evaluation: no active rubric and no evaluators assigned.",
    );
  });

  it("follows evaluation progress to the leaderboard", () => {
    const ev = { ...base, status: "UNDER_EVALUATION" as const, submissionsToEvaluate: 4 };
    expect(attentionFor({ ...ev, evaluationsPending: 1 }, now)).toEqual({ level: "info", message: "1 evaluation still pending." });
    expect(attentionFor(ev, now)?.message).toBe("All evaluations saved: generate the leaderboard.");
    expect(attentionFor({ ...ev, leaderboardStatus: "RANKED" }, now)?.level).toBe("action");
  });

  it("ignores finished challenges", () => {
    expect(attentionFor({ ...base, status: "COMPLETED" }, now)).toBeNull();
    expect(attentionFor({ ...base, status: "CANCELLED" }, now)).toBeNull();
  });

  it("lists the next deadline within the window", () => {
    expect(upcomingDeadline(base, now, 7)).toEqual({ kind: "registration", at: days(3) });
    expect(upcomingDeadline({ ...base, status: "REGISTRATION_CLOSED" }, now, 14)).toEqual({ kind: "submission", at: days(10) });
    expect(upcomingDeadline({ ...base, status: "REGISTRATION_CLOSED" }, now, 7)).toBeNull();
    expect(upcomingDeadline({ ...base, status: "DRAFT" }, now, 7)).toBeNull();
  });

  it("describes audit actions in plain words", () => {
    expect(describeAction("SUBMISSION_SUBMITTED")).toBe("submitted a proposal");
    expect(describeAction("SOMETHING_NEW")).toBe("something new");
  });
});
