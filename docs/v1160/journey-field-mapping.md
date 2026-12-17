# V1.16.0 journey mapping

The existing ten-column 旅程呈現 schema and stable record IDs are retained.
The Owner's Google Sheet was updated directly for the text changes and read back.
The CSV records the resulting journey. page-content-changes.csv contains the six
changed rows from Saving_Page_Content, for review and recovery.

| Screen | Data |
| --- | --- |
| P01 / P02 | card-work and card-family retain the existing bundled paths. P01, P02, customer view and PNG use the same approved split images. |
| P05 | page05, goal-guide and existing GAP page-content IDs v142-p06-age, v142-goal-age, gap-target, v142-goal-capital |
| P06 | page06, concern-guide and selected concern-cash/fixed_deposit/market/saving_plan records |
| P07 | existing v142-outcome-fixed-note and v142-outcome-market-note; bank and Saving calculations remain official |
| P08 | targetAge minus currentAge selects the official policy year. Missing years use the nearest available year with a notice and no interpolation. |

The Admin page navigator follows the unified customer page order and opens the
corresponding journey or page-content editor. Drafts remain in the existing
editors across navigation, and only changed domains are published together.
Fixed controls, calculation rules and embedded images remain code-owned.
