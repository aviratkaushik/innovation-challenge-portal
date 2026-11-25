# Final report update (25/11/2026)

`docs/T087.pdf` is the final report: 98 pages, the 89 pages submitted on 20/11/2026 plus 9 new pages.

## What changed

| Page(s) | Change |
|---|---|
| 1 | Course code corrected: CS311 → CS314 |
| 2 (Section 7) | Leftover project name corrected: "CampusHub will initially cover:" → "The portal will initially cover:" |
| 83 (defect reports) | DEF-01 and DEF-02 status: Open → "Fixed and re-tested on 25/11/2026 (see Section 73)" |
| 86 (Section 69) | Note added under the metrics: re-test result 25/25 (100%), see Section 73 |
| 90–98 (new) | Section 73 Re-test after Defect Fixes · 74 Change Request CR-001 · 75 Implementation Status · 76 Screens Added after Assignment 7 · 77 Updated Repository Structure · 78 AI Usage Declaration |

Sections 67–69 are left as the record of the first execution; Section 73 records the re-test.

## Sources

- `source/addendum.html`: Sections 73–78 (pages numbered 26–34, continuing the Assignment 8 numbering). Figures are the `*.jpg` files in this folder.
- `source/overlay.html`: the four page corrections, merged on top of the original pages.

To rebuild: print each HTML file to PDF with headless Chrome (`--print-to-pdf --no-pdf-header-footer`), merge `overlay.pdf` page 1–4 onto report pages 1, 2, 83, 86, and append `addendum.pdf` (pypdf `merge_page` / `append`).
