# Lab Assignment 8 - Test Scenarios

Team T087 · Innovation Challenge Management Portal · UC-007, UC-008, UC-010. See the T087 submission, Sections 64-72.

| ID | Use case | Type | Scenario | Source | Test cases |
|---|---|---|---|---|---|
| TS-01 | UC-007 | Positive | Eligible team submits a complete proposal before the deadline | UC-007 main flow; Section 31.1 | TC-01, TC-24 |
| TS-02 | UC-007 | Negative | Required information is missing or a link is invalid | UC-007 alt. 1; MSG-01, MSG-02 | TC-02, TC-03 |
| TS-03 | UC-007 | Boundary / Alternative | Submission at and after the deadline, and after an authorized extension | UC-007 alt. 2; BR-007; MSG-03 | TC-05, TC-06 |
| TS-04 | UC-007 | Negative / Boundary | Participant not registered, not in a team, or team size outside the rule | UC-007 alt. 3; BR-005, BR-006; MSG-04 | TC-04, TC-07 |
| TS-05 | UC-007 | Negative | Team tries to change or resubmit a submitted proposal | AC-04; Submission states (A5) | TC-08 |
| TS-06 | UC-007, UC-010 | Negative (security) | Action without login or with the wrong role | FR-005; NFR-004 to NFR-006; MSG-13 | TC-09, TC-22 |
| TS-07 | UC-008 | Positive | Assigned evaluator scores a submitted proposal and status is updated | UC-008 main flow; Section 31.2 | TC-10, TC-16, TC-17 |
| TS-08 | UC-008 | Exception | Evaluator is not assigned to the challenge | UC-008 alt. 1; BR-008; MSG-06 | TC-13 |
| TS-09 | UC-008 | Exception | Evaluation rubric is unavailable | UC-008 alt. 2; MSG-07 | TC-14 |
| TS-10 | UC-008 | Negative / Boundary | Scores missing, invalid or at the limits of the range | UC-008 alt. 3; AC-05, AC-06; MSG-08 | TC-11, TC-12 |
| TS-11 | UC-008 | Alternative | Evaluator updates a saved evaluation | FR-043 | TC-15 |
| TS-12 | UC-010 | Positive / Boundary | Ranked leaderboard from complete evaluations, including ties | UC-010 main flow; BR-009 | TC-18, TC-21 |
| TS-13 | UC-010 | Alternative | Evaluations are incomplete | UC-010 alt. 1; MSG-10 | TC-19 |
| TS-14 | UC-010 | Exception | No valid evaluation records exist | UC-010 alt. 2; MSG-11 | TC-20 |
| TS-15 | UC-010 | Positive | Results are published and made available to participants | UC-010 step 7; FR-048, FR-053; MSG-12 | TC-23, TC-25 |
| TS-16 | UC-007, UC-008, UC-010 | Positive (end-to-end) | Whole flow from challenge creation to published results | SRS Section 17 lifecycle | TC-24 |
