# Lab Assignment 8 - Test Execution Report

Team T087 · Innovation Challenge Management Portal · UC-007, UC-008, UC-010. See the T087 submission, Sections 64-72.

Final run: 20/11/2026 16:35 IST (`sh scripts/run-a8-tests.sh`). Raw output in `results/`; first run in `results/run-1/`.

| Test Case ID | Actual Result | Status |
|---|---|---|
| TC-01 | Submitted; status SUBMITTED with submittedAt recorded; workspace read-only (canEdit false). | Pass |
| TC-02 | 422 MISSING_FIELDS with exactly the MSG-01 text; proposal stayed Draft; whitespace-only title reported as missing. | Pass |
| TC-03 | http:// and no-scheme links refused (422 INVALID_LINKS); https:// and empty optional link saved. Message shown: “Enter a valid link starting with https:// for: Proposal link.” | Fail |
| TC-04 | 1 member: 403 NOT_ELIGIBLE with MSG-04 “(2 to 4 members)”; 5th member: 409 TEAM_FULL; 4-member team: 200; 2-member team: 200 (TC-01). | Pass |
| TC-05 | Rule open at D − 1 ms and D, closed at D + 1 ms; API: 409 DEADLINE_PASSED with MSG-03 and date; proposal stayed Draft. | Pass |
| TC-06 | Extension saved (200); workspace editable again (canEdit true). | Pass |
| TC-07 | Unregistered: 403 NOT_REGISTERED; no team: 403 NOT_ELIGIBLE; Alpha proposal still Draft. | Pass |
| TC-08 | Edit and resubmit both 409 NOT_EDITABLE; one SUBMISSION_SUBMITTED audit record. | Pass |
| TC-09 | No session: 401 UNAUTHENTICATED; evaluator: 403 with MSG-13 text. | Pass |
| TC-10 | 200; total 76; status UNDER_EVALUATION; MSG-09 text; comment and 2 criterion scores stored. | Pass |
| TC-11 | −1 and 11 refused with MSG-08 for the right criterion; 0 and 10 accepted, total 40. | Pass |
| TC-12 | Missing: 422 SCORE_MISSING (MSG text as expected); 7.5: 422 SCORE_OUT_OF_RANGE; “eight” and unknown criterion: 400; no evaluation stored. | Pass |
| TC-13 | 403 NOT_ASSIGNED with MSG-06; no evaluation stored. | Pass |
| TC-14 | 409 RUBRIC_UNAVAILABLE with MSG-07 and no evaluation recorded, but no notification is created for the administrator (only an audit entry RUBRIC_UNAVAILABLE_REPORTED). | Fail |
| TC-15 | Total 86; one evaluation record for judge_one. | Pass |
| TC-16 | Draft: 409 NOT_AVAILABLE; Alpha EVALUATED after judge_two; administrator sees 2 of 2. | Pass |
| TC-17 | judge_one sees Alpha and Beta only; judge_unassigned sees an empty list. | Pass |
| TC-18 | RANKED, not provisional, canPublish true; Alpha 1 (80), Beta 2 (80), Gamma 3 (65). | Pass |
| TC-19 | Provisional, 6 required / 5 pending; publish refused 409 PROVISIONAL with MSG-10. | Pass |
| TC-20 | 422 NO_VALID_EVALUATIONS with MSG-11. | Pass |
| TC-21 | Ranks 1, 2, 3, 4, 4 as expected. | Pass |
| TC-22 | Evaluator and participant generate: 403; participant view: 404; administrator view: 200. | Pass |
| TC-23 | Published; participant sees table with Alpha marked as own team; regenerate 409 ALREADY_PUBLISHED with MSG-12. | Pass |
| TC-24 | All steps succeeded; Alpha EVALUATED, rank 1 with 90; teammate sees own team marked. | Pass |
| TC-25 | — | Not Executed |
