# CR-001: Shortlisting and multi-round evaluation

| Item | Value |
|---|---|
| Change request | CR-001 |
| Raised by | Team T087 (requirement gap found while reviewing the project topic against SRS v1.0) |
| Affects | SRS v1.0 → v1.1, UC-008, UC-010, A5 state diagrams, A6 data model, A7 UI-05 / UI-06 / UI-07 |
| Priority | Must (named in the project topic: "… evaluation, **shortlisting**, and results") |
| Increment | I6 |
| Process | A2 §26: Change Request → Impact Analysis → Requirement Update → Backlog Update → Prioritization → Sprint Planning → Design Change → Implementation → Testing → Release |

## 1. Problem

The topic asks for a portal that manages *shortlisting*, and A2 §4 describes *multi-stage evaluation*. SRS v1.0 models only one evaluation round: every submitted proposal is scored once and the ranking becomes the final result (A4 model assumption: "one rubric and one leaderboard per challenge … should be revisited if the implementation later supports … review rounds").

## 2. Proposed change

A challenge is evaluated in **one or more rounds**:

1. Round 1 contains every submitted proposal.
2. When a round's ranking is complete and up to date, the administrator either
   - **shortlists the top N** proposals into the next round, or
   - **publishes results**, which makes that round the final one.
3. Shortlisted teams are told they are through; the others are told they were not shortlisted.
4. Judges score the shortlisted proposals again in the new round, with the same rubric.

## 3. New and changed requirements (SRS v1.1)

| ID | Requirement |
|---|---|
| FR-060 | The system shall support evaluating a challenge in one or more numbered rounds; round 1 contains every submitted proposal. |
| FR-061 | The system shall allow an authorized administrator to shortlist the top N submissions of the current round into the next round. |
| FR-062 | When submissions are tied at the shortlist cut-off, the system shall include every submission ranked equal to the N-th one. "Ranked equal" uses the BR-009 tie rule: equal aggregate scores are first separated by earlier submission time, so only submissions equal on both share a rank. |
| FR-063 | The system shall let evaluators score only submissions that belong to the current round, and shall lock evaluations of earlier rounds. |
| FR-064 | The system shall show participants whether their submission was shortlisted for the next round. |
| FR-065 | The system shall publish final results from the leaderboard of the round in which results are published; earlier rounds' rankings remain available to administrators. |
| BR-011 | Only submissions shortlisted into a round can be evaluated in that round. |
| BR-012 | Shortlisting requires a ranked leaderboard for the current round that is complete (not provisional) and up to date. |
| FR-046 (changed) | Leaderboard generation applies to the current round. |
| FR-042 (changed) | Feedback shown to teams after results identifies the round each evaluation belongs to. |

## 4. Impact analysis

| Area | Impact |
|---|---|
| Data model (A6 §56.4) | `challenges.currentRound`; `submissions.round` (highest round reached); `evaluations.round` with the unique key `(submissionId, evaluatorId, round)`; `leaderboards.round` with the unique key `(challengeId, round)`; new leaderboard state `SHORTLISTED`. Existing rows default to round 1, so existing data stays valid. |
| State diagrams (A5) | Submission: new transition *Evaluated → Submitted* when shortlisted (it awaits the next round's evaluation). Leaderboard: new branch *Ranked → Shortlisted* for non-final rounds. |
| CS-02 saveEvaluation | Records the evaluation against the challenge's current round; refuses submissions not in that round (BR-011). "Evaluated" counts only the current round. |
| CS-03 generateLeaderboard | Aggregates only the current round's evaluations of submissions in that round. |
| Publish results | Publishes the current round's leaderboard. |
| New operation | `shortlist(adminId, challengeId, count)` in the Results module. |
| UI-05 / UI-06 | Show the round; list only submissions in the current round. |
| UI-07 | Round selector for earlier rounds; "Shortlist top N" action beside "Publish Results". |
| UI-03 | Shortlisted / not shortlisted banner; feedback grouped by round. |
| Unaffected | Authentication, challenge setup, registration, teams, proposal submission. |

## 5. Design decisions

- **Same rubric in every round.** The rubric is already locked when evaluation starts; a per-round rubric is left for a later change.
- **Same judges in every round.** Assignments are per challenge; the administrator can still change them between rounds.
- **Top-N by rank, ties included.** Objective and auditable; avoids arbitrary cuts between equal scores (FR-062).
- **Shortlist announcement is immediate.** Teams learn whether they progressed as soon as the administrator shortlists; scores stay hidden until final results are published.

## 6. Traceability (new RTM rows)

| Requirement | Code | Test |
|---|---|---|
| FR-060, FR-063, BR-011 | `evaluationService.saveEvaluation()`, `getAssignedSubmissions()` | `rounds.int.test.ts` |
| FR-061, FR-062, BR-012 | `roundService.shortlist()`, `domain/scoring.ts shortlistCut()` | `rounds.int.test.ts`, `evaluation.test.ts` |
| FR-064 | `submissionService.getWorkspace()` | `rounds.int.test.ts` |
| FR-065 | `resultService.publishResults()`, `leaderboardService.getLeaderboard()` | `rounds.int.test.ts` |
