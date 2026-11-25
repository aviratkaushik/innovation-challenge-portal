# Lab Assignment 8 - Defect Reports

Team T087 · Innovation Challenge Management Portal · UC-007, UC-008, UC-010. See the T087 submission, Sections 64-72.

## DEF-01 - Administrator is not notified when the evaluation rubric is unavailable

| Field | Value |
|---|---|
| Related Test Case | TC-14 |
| Steps to Reproduce | 1. A challenge is Under Evaluation and its rubric is not available. 2. An assigned evaluator selects Save Evaluation on UI-06. 3. Check the administrator’s notifications. |
| Expected Result | Evaluation is prevented, MSG-07 is shown and the administrator is notified (UC-008 alt. 2; INotificationService.notifyAdministrator(), A7 Section 58.6). |
| Actual Result | Evaluation is prevented and MSG-07 (“… The administrator has been notified.”) is shown, but no notification is sent; only an audit entry is written (TODO for increment I7 in EvaluationService). |
| Severity | Medium |
| Priority | Medium |
| Status | Fixed (25/11/2026) - TC-14 re-run passes |
| Remarks | The message tells the evaluator something that did not happen. Fix with the Notification module in increment I7, then re-run TC-14. **Resolution:** increment I7 added the Notification module; `EvaluationService` now calls `INotificationService.notifyAdministrator()`, which sends the challenge's administrator one “Evaluation blocked: … has no rubric” notification per challenge, in the same transaction as the audit entry. |

## DEF-02 - Invalid-link message on Save Draft differs from MSG-02

| Field | Value |
|---|---|
| Related Test Case | TC-03 |
| Steps to Reproduce | 1. Open UI-03 for a Draft. 2. Enter http://drive.example/proposal as Proposal link. 3. Select Save Draft. |
| Expected Result | Save refused with MSG-02 “Enter a valid link starting with https://.” (A7 Section 58.3). |
| Actual Result | Save refused correctly, but the text is “Enter a valid link starting with https:// for: Proposal link.” (Submit Proposal shows the MSG-02 text). |
| Severity | Low |
| Priority | Low |
| Status | Fixed (25/11/2026) - TC-03 re-run passes |
| Remarks | Behaviour is correct; only the wording differs from the interface design. Either use the MSG-02 text or record the field-specific wording as a change to MSG-02. **Resolution:** Save Draft now returns the exact MSG-02 text, the same as Submit Proposal; the invalid field names are returned in the error `details` and UI-03 outlines those fields with “Must start with https://”. |

