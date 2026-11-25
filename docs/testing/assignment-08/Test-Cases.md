# Lab Assignment 8 - Test Cases

Team T087 · Innovation Challenge Management Portal · UC-007, UC-008, UC-010. See the T087 submission, Sections 64-72.

## TC-01 - System Testing

| Item | Specification |
|---|---|
| Related Requirement ID | FR-035, FR-038; BR-006; AC-07, AC-08 |
| Related Use Case ID | UC-007 |
| Test Scenario | TS-01 |
| Description | An eligible two-member team submits a complete proposal before the submission deadline. |
| Preconditions | Challenge “Campus Ideas” is Published with team size 2 to 4; Team Alpha (2 registered members) has a complete Draft; deadline is 1 minute ahead. |
| Input / Test Data | Team Alpha member student_1; proposal “Smart Hostel Energy Monitor” with https:// proposal, presentation and source-code links. |
| Execution Steps | 1. Log in as a Team Alpha member. 2. Open UI-03 Submission Workspace. 3. Select Submit Proposal (POST /api/submissions/{id}/submit). 4. Reopen the workspace. |
| Expected Result | Status changes from Draft to Submitted; submission date and time are recorded; UI-04 confirmation (MSG-05) is shown; the workspace becomes read-only. |

## TC-02 - Equivalence Partitioning

| Item | Specification |
|---|---|
| Related Requirement ID | FR-033, FR-036; AC-05 |
| Related Use Case ID | UC-007 (alt. 1) |
| Test Scenario | TS-02 |
| Description | Submission with empty required fields is refused and the missing fields are listed. Classes: V1 all required fields filled; I1 one or more required fields empty; I2 a field containing only spaces. |
| Preconditions | Team Alpha Draft saved with only Project title and Proposed solution. |
| Input / Test Data | I1: Problem statement and Proposal link empty. I2: Project title = “   ”. V1: all four required fields filled. |
| Execution Steps | 1. Save the partial draft. 2. Select Submit Proposal. 3. Check the stored submission status. |
| Expected Result | I1 and I2: request refused (422 MISSING_FIELDS) with MSG-01 “Please complete the required fields: Problem statement, Proposal link.”; proposal stays Draft. V1: no missing fields reported. |

## TC-03 - Equivalence Partitioning

| Item | Specification |
|---|---|
| Related Requirement ID | FR-032 |
| Related Use Case ID | UC-007 |
| Test Scenario | TS-02 |
| Description | Link fields accept only valid https:// links. Classes: V1 https:// link; V2 optional link left empty; I1 http:// link; I2 text without a scheme. |
| Preconditions | Team Alpha Draft exists; challenge open for submission. |
| Input / Test Data | I1: http://drive.example/proposal. I2: drive.example/slides. V1: https://drive.example/proposal. V2: Source code link empty. |
| Execution Steps | 1. Save the draft with each value (PUT /api/submissions/{id}). 2. Read the response and the message shown. |
| Expected Result | I1 and I2 are refused (422 INVALID_LINKS) with MSG-02 “Enter a valid link starting with https://.”; V1 and V2 are saved. |

## TC-04 - Boundary Value Analysis

| Item | Specification |
|---|---|
| Related Requirement ID | BR-005, BR-006 |
| Related Use Case ID | UC-007 (alt. 3) |
| Test Scenario | TS-04 |
| Description | Team-size rule 2 to 4 tested at its boundaries: 1 (min − 1), 2 (min), 4 (max) and 5 (max + 1). |
| Preconditions | Team Beta has 1 member, Team Alpha 2, Team Gamma 4; all have complete Drafts; one registered participant has no team. |
| Input / Test Data | Rule: minTeamSize = 2, maxTeamSize = 4; Gamma invite code for the fifth participant. |
| Execution Steps | 1. Team Beta submits. 2. The fifth participant joins Gamma with its invite code. 3. Team Gamma submits. 4. Team Alpha submits (TC-01). |
| Expected Result | 1 member: refused (403 NOT_ELIGIBLE) with MSG-04 “Your team does not meet the team rules (2 to 4 members).”; 5th member: join refused (TEAM_FULL); 2 and 4 members: accepted. |

## TC-05 - Boundary Value Analysis

| Item | Specification |
|---|---|
| Related Requirement ID | FR-037; BR-007 |
| Related Use Case ID | UC-007 (alt. 2) |
| Test Scenario | TS-03 |
| Description | Submission deadline D tested at D − 1 ms, D and D + 1 ms (isSubmissionOpen) and through the API at 1 minute after and 1 minute before D. |
| Preconditions | Team Alpha has a complete Draft; no extension. |
| Input / Test Data | D = 15/11/2026 23:59 for the rule check; API: deadline set to now − 1 min. |
| Execution Steps | 1. Evaluate isSubmissionOpen() at the three instants. 2. Set the deadline 1 minute in the past. 3. Select Submit Proposal. |
| Expected Result | D − 1 ms and D: open; D + 1 ms: closed. After the deadline: refused (409 DEADLINE_PASSED) with MSG-03 including the deadline; proposal stays Draft. 1 minute before: accepted (TC-01). |

## TC-06 - Integration Testing

| Item | Specification |
|---|---|
| Related Requirement ID | FR-037 |
| Related Use Case ID | UC-007 (alt. 2) |
| Test Scenario | TS-03 |
| Description | Challenge & Team Module and Submission Module: an administrator’s deadline extension re-opens submission. |
| Preconditions | Submission deadline has passed (TC-05). |
| Input / Test Data | New deadline = now + 7 days. |
| Execution Steps | 1. Administrator edits the challenge (PATCH /api/challenges/{id}). 2. Participant reopens UI-03. |
| Expected Result | Extension is saved (200) and the Submission Module uses it: the workspace is editable again. |

## TC-07 - Integration Testing

| Item | Specification |
|---|---|
| Related Requirement ID | FR-031; BR-006; AC-02, AC-03 |
| Related Use Case ID | UC-007 |
| Test Scenario | TS-04 |
| Description | ISubmissionService uses IChallengeQuery.checkEligibility(): unregistered participant and registered participant without a team. |
| Preconditions | Team Alpha Draft exists. |
| Input / Test Data | unregistered_student (not registered); student_7 (registered, no team). |
| Execution Steps | 1. Unregistered participant submits Team Alpha’s proposal. 2. Participant without a team creates a submission. |
| Expected Result | 1: refused (403 NOT_REGISTERED). 2: refused (403 NOT_ELIGIBLE). Team Alpha proposal is unchanged (Draft). |

## TC-08 - System Testing

| Item | Specification |
|---|---|
| Related Requirement ID | FR-034; AC-04 |
| Related Use Case ID | UC-007 |
| Test Scenario | TS-05 |
| Description | A submitted proposal cannot be edited or submitted again. |
| Preconditions | Team Alpha proposal is Submitted (TC-01). |
| Input / Test Data | New project title “Changed after submission”. |
| Execution Steps | 1. Save an edit. 2. Select Submit Proposal again. 3. Count submission audit records. |
| Expected Result | Both refused (409 NOT_EDITABLE); exactly one SUBMISSION_SUBMITTED record exists. |

## TC-09 - System Testing

| Item | Specification |
|---|---|
| Related Requirement ID | FR-005; NFR-004, NFR-005; AC-01 |
| Related Use Case ID | UC-007 |
| Test Scenario | TS-06 |
| Description | Protected submission actions require login and the Participant role. |
| Preconditions | Challenge and Team Alpha Draft exist. |
| Input / Test Data | Request without a session; request from an evaluator account. |
| Execution Steps | 1. Submit without logging in. 2. Evaluator tries to create a submission. |
| Expected Result | 1: 401 UNAUTHENTICATED. 2: 403 with MSG-13 “You do not have permission to perform this action.” |

## TC-10 - System Testing

| Item | Specification |
|---|---|
| Related Requirement ID | FR-040, FR-041, FR-042; AC-07, AC-08 |
| Related Use Case ID | UC-008 |
| Test Scenario | TS-07 |
| Description | An assigned evaluator records a valid rubric evaluation with feedback. |
| Preconditions | Challenge Under Evaluation; rubric Innovation (weight 60, max 10) and Feasibility (weight 40, max 10); judge_one assigned; Alpha submitted. |
| Input / Test Data | Innovation 8, Feasibility 7; comment “Strong problem framing; clarify the sensor cost estimate.” |
| Execution Steps | 1. Open UI-06 for Alpha. 2. Enter scores and comment. 3. Select Save Evaluation. |
| Expected Result | Evaluation saved; weighted total 76.00; submission becomes Under Evaluation; MSG-09 “Evaluation saved for Alpha project.”; comment and both criterion scores stored. |

## TC-11 - Boundary Value Analysis

| Item | Specification |
|---|---|
| Related Requirement ID | FR-040; AC-05 |
| Related Use Case ID | UC-008 (alt. 3) |
| Test Scenario | TS-10 |
| Description | Score range 0 to 10 tested at −1, 0, 10 and 11. |
| Preconditions | As TC-10; Beta submitted. |
| Input / Test Data | (−1, 5), (5, 11), (0, 10) for (Innovation, Feasibility). |
| Execution Steps | 1. Save each score pair for Beta. 2. Read the messages. |
| Expected Result | −1 and 11: refused (422 SCORE_OUT_OF_RANGE) with MSG-08 “Enter a score for <criterion> between 0 and 10.”; 0 and 10: accepted, total 40.00. |

## TC-12 - Equivalence Partitioning

| Item | Specification |
|---|---|
| Related Requirement ID | FR-040; AC-05, AC-06 |
| Related Use Case ID | UC-008 (alt. 3) |
| Test Scenario | TS-10 |
| Description | Score input classes: V1 whole number in range; I1 criterion missing; I2 decimal; I3 non-numeric; I4 criterion not in the rubric. |
| Preconditions | As TC-10; no evaluation saved for Alpha. |
| Input / Test Data | V1: 7. I1: Feasibility omitted. I2: 7.5. I3: “eight”. I4: extra criterion id 999999. |
| Execution Steps | 1. Save each input for Alpha. 2. Check that nothing is stored. |
| Expected Result | I1: 422 SCORE_MISSING “Enter a score for Feasibility.”; I2: 422 SCORE_OUT_OF_RANGE; I3 and I4: request rejected (400); no evaluation stored. V1 is accepted by the range rule. |

## TC-13 - System Testing

| Item | Specification |
|---|---|
| Related Requirement ID | BR-008; AC-02 |
| Related Use Case ID | UC-008 (alt. 1) |
| Test Scenario | TS-08 |
| Description | An evaluator who is not assigned to the challenge cannot evaluate. |
| Preconditions | judge_unassigned is an evaluator without an assignment. |
| Input / Test Data | Innovation 8, Feasibility 7. |
| Execution Steps | 1. Log in as judge_unassigned. 2. Save an evaluation for Alpha. |
| Expected Result | Refused (403 NOT_ASSIGNED) with MSG-06 “You are not assigned to evaluate this challenge.”; no evaluation stored. |

## TC-14 - System Testing

| Item | Specification |
|---|---|
| Related Requirement ID | FR-040; AC-04 |
| Related Use Case ID | UC-008 (alt. 2) |
| Test Scenario | TS-09 |
| Description | When the rubric is unavailable the system prevents completion and notifies the administrator. |
| Preconditions | “Rubric Missing Challenge” is Under Evaluation without a rubric; judge_one assigned; Delta submitted. |
| Input / Test Data | Score 5 for a criterion. |
| Execution Steps | 1. Save an evaluation for Delta. 2. Check the evaluation records. 3. Check for a notification to the administrator. |
| Expected Result | Refused (409 RUBRIC_UNAVAILABLE) with MSG-07; no evaluation recorded; a notification is created for the administrator. |

## TC-15 - Integration Testing

| Item | Specification |
|---|---|
| Related Requirement ID | FR-043 |
| Related Use Case ID | UC-008 |
| Test Scenario | TS-11 |
| Description | Evaluation Module and Data Access: saving again updates the existing evaluation instead of creating a new one. |
| Preconditions | judge_one has saved an evaluation for Alpha (TC-10). |
| Input / Test Data | Innovation 9, Feasibility 8; comment “Revised after second read.” |
| Execution Steps | 1. Save the evaluation again. 2. Count judge_one’s evaluations of Alpha. |
| Expected Result | Total 86.00; still exactly one evaluation record. |

## TC-16 - Integration Testing

| Item | Specification |
|---|---|
| Related Requirement ID | FR-044; AC-03 |
| Related Use Case ID | UC-008 |
| Test Scenario | TS-07 |
| Description | Evaluation Module updates submission status through ISubmissionService; drafts are not available for evaluation. |
| Preconditions | Two evaluators assigned; Gamma is a Draft; judge_one has evaluated Alpha. |
| Input / Test Data | Gamma (5, 5); judge_two scores Alpha (7, 7). |
| Execution Steps | 1. Evaluate the Gamma draft. 2. judge_two evaluates Alpha. 3. Administrator views Alpha’s evaluations. |
| Expected Result | 1: refused (409 NOT_AVAILABLE). 2: Alpha becomes Evaluated. 3: 2 of 2 evaluations shown. |

## TC-17 - System Testing

| Item | Specification |
|---|---|
| Related Requirement ID | FR-039 |
| Related Use Case ID | UC-008 |
| Test Scenario | TS-07 |
| Description | UI-05 lists only submitted proposals of the challenges assigned to the evaluator. |
| Preconditions | Alpha and Beta submitted, Gamma Draft; judge_unassigned has no assignment. |
| Input / Test Data | judge_one, judge_unassigned. |
| Execution Steps | 1. Open Assigned Submissions as judge_one. 2. Repeat as judge_unassigned. |
| Expected Result | judge_one sees Alpha and Beta, not the Gamma draft; judge_unassigned sees an empty list. |

## TC-18 - System Testing

| Item | Specification |
|---|---|
| Related Requirement ID | FR-045, FR-046; BR-009 |
| Related Use Case ID | UC-010 |
| Test Scenario | TS-12 |
| Description | Complete evaluations are averaged and ranked, applying the tie rule. |
| Preconditions | Challenge Under Evaluation; one criterion (max 10); two evaluators; Alpha submitted before Beta. |
| Input / Test Data | Alpha 9 and 7; Beta 8 and 8; Gamma 6 and 7. |
| Execution Steps | 1. Both evaluators save all scores. 2. Administrator selects Generate / Refresh Leaderboard on UI-07. |
| Expected Result | Ranked, not provisional; Alpha 1 (80.00), Beta 2 (80.00, later submission), Gamma 3 (65.00); Publish Results enabled. |

## TC-19 - System Testing

| Item | Specification |
|---|---|
| Related Requirement ID | FR-046, FR-048 |
| Related Use Case ID | UC-010 (alt. 1) |
| Test Scenario | TS-13 |
| Description | With evaluations incomplete the leaderboard is provisional and cannot be published. |
| Preconditions | Only one of six required evaluations saved. |
| Input / Test Data | Alpha scored 9 by judge_one. |
| Execution Steps | 1. Generate the leaderboard. 2. Select Publish Results. |
| Expected Result | Provisional leaderboard (6 required, 5 pending); publication refused (409 PROVISIONAL) with MSG-10. |

## TC-20 - System Testing

| Item | Specification |
|---|---|
| Related Requirement ID | FR-046 |
| Related Use Case ID | UC-010 (alt. 2) |
| Test Scenario | TS-14 |
| Description | With no valid evaluations a ranked leaderboard is not generated. |
| Preconditions | Challenge Under Evaluation; no evaluations saved. |
| Input / Test Data | None. |
| Execution Steps | 1. Administrator selects Generate / Refresh Leaderboard. |
| Expected Result | Refused (422 NO_VALID_EVALUATIONS) with MSG-11; no table shown. |

## TC-21 - Boundary Value Analysis

| Item | Specification |
|---|---|
| Related Requirement ID | BR-009; FR-046 |
| Related Use Case ID | UC-010 |
| Test Scenario | TS-12 |
| Description | Tie rule at its boundaries: equal aggregate with different submission times; aggregates differing by the smallest step (0.25); equal aggregate and equal time. |
| Preconditions | Ranking rule of CS-03 (Leaderboard.applyTieRule()). |
| Input / Test Data | 78.50 at 15:00; 78.25 at 10:00; 78.25 at 12:00; 70.00 at 09:00 (twice). |
| Execution Steps | 1. Rank the five entries. |
| Expected Result | 78.50 rank 1; 78.25 (10:00) rank 2; 78.25 (12:00) rank 3; both 70.00 share rank 4. |

## TC-22 - Equivalence Partitioning

| Item | Specification |
|---|---|
| Related Requirement ID | FR-047; NFR-005, NFR-006 |
| Related Use Case ID | UC-010 |
| Test Scenario | TS-06 |
| Description | Role classes for the leaderboard: V1 Administrator; I1 Evaluator; I2 Participant; and participant view before publication. |
| Preconditions | Challenge Under Evaluation; leaderboard not published. |
| Input / Test Data | admin, judge_one, student_alpha. |
| Execution Steps | 1. Evaluator and participant select Generate. 2. Participant opens the leaderboard. 3. Administrator opens it. |
| Expected Result | Evaluator and participant: 403 (MSG-13); participant view: not available (404); administrator view: 200. |

## TC-23 - System Testing

| Item | Specification |
|---|---|
| Related Requirement ID | FR-047, FR-048 |
| Related Use Case ID | UC-010 (with UC-011) |
| Test Scenario | TS-15 |
| Description | After publication the leaderboard is visible to participants and can no longer be regenerated. |
| Preconditions | Ranked, complete leaderboard (TC-18). |
| Input / Test Data | Administrator; student_alpha. |
| Execution Steps | 1. Select Publish Results. 2. Participant opens the leaderboard. 3. Administrator selects Generate again. |
| Expected Result | Published; participant sees the table with their team marked; regeneration refused (409 ALREADY_PUBLISHED) with MSG-12. |

## TC-24 - System Testing

| Item | Specification |
|---|---|
| Related Requirement ID | FR-031, FR-035, FR-040, FR-046, FR-048 |
| Related Use Case ID | UC-007, UC-008, UC-010 |
| Test Scenario | TS-16 |
| Description | End-to-end flow through the REST API only, from challenge creation to published results. |
| Preconditions | Empty test database; one administrator, one evaluator, two participants. |
| Input / Test Data | Challenge “Campus Ideas” (team size 2 to 4, one criterion out of 10); evaluator score 9. |
| Execution Steps | 1. Administrator creates the challenge, rubric and evaluator, then publishes. 2. Participants register, create and join Team Alpha. 3. Team submits. 4. Administrator closes registration and starts evaluation. 5. Evaluator scores. 6. Administrator generates the leaderboard and publishes results. 7. Teammate views results. |
| Expected Result | Every step succeeds; submission Evaluated; leaderboard Alpha rank 1 with 90.00; teammate sees results with own team marked. |

## TC-25 - System Testing

| Item | Specification |
|---|---|
| Related Requirement ID | FR-053 |
| Related Use Case ID | UC-010 (with UC-011) |
| Test Scenario | TS-15 |
| Description | Team members are notified when results are published (INotificationService.notifyResultsPublished(), A7 Section 58.6). |
| Preconditions | Results published (TC-23). |
| Input / Test Data | Team Alpha members. |
| Execution Steps | 1. Publish results. 2. Check the notifications of each team member. |
| Expected Result | Each member of every participating team receives a result notification. |

