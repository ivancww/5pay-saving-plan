# Journey configuration — V1.15

Rows in `旅程呈現` use the existing ten-column schema. Missing, disabled or invalid values fall back safely where a fixed page or comparison element must remain visible. No new Apps Script schema is required.

| Record | Read by App | Scope / limitations |
| --- | --- | --- |
| page01–page11 | subject, content, page_number, next_page | next_page must be a later supported page; otherwise the default applies. enabled=false disables the configuration, not the page. sort_order, condition, image_ref are not page controls. |
| card-enjoy/work/family/future | subject, image_ref, sort_order, enabled | Lifestyle selection, bridge and poster share the same enabled cards and image references. Only the four bundled image paths are accepted. |
| prompt-enjoy/work/family/future | content, condition, sort_order, enabled | Displays lifestyle prompts; subject is informational (the lifestyle card label is reused). Conditions: 全部 or 選擇 enjoy/work/family/future. Invalid/missing conditions fall back to the corresponding selection. |
| confidence-confident/partial/uncertain/uncalculated | subject, sort_order, enabled | P04 response buttons. condition, content, image_ref and next_page are not used. |
| goal-guide | content, enabled | Enabled=false or missing record restores the default text; this does not remove the fixed guide. |
| concern-cash/fixed_deposit/market | subject, content, condition, sort_order, enabled | Conditions: 全部 or 選擇 cash/fixed_deposit/market. Invalid/missing conditions fall back to the corresponding selected tool. |
| p09-auto/passive/target/bank/bank-saving | subject, enabled | Fixed comparison labels; disabled or empty values use the default. They do not hide comparison controls. |
| p09-gap-met/over/short | subject, enabled | Labels for target difference; numeric values remain calculated by the app. |
| p09-note-budget/rate/zero/saving | subject, enabled | Comparison explanation; disabled or empty falls back to default. Preserve the distinction between assumed rates and non-guaranteed values. |

Fixed navigation button labels, conditions on other row types, and page/card creation or deletion through arbitrary IDs are not supported. Official data is reloaded from GAS and cached for offline use; User overrides retain precedence. Existing market data, GAS source and calculation engines are unchanged.
