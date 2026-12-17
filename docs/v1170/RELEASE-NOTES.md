# V1.17.0

## Customer journey

- Preserve the shared AVA header and visual style. Return controls sit at the lower right inside the main card. Navigation starts at the page title.
- Lifestyle images use proportional containment. Fixed deposits and stocks/ETF are disclosed on page 08.
- Page 09 introduces one five-year Saving Plan. Page 10 compares the goal with bank and bank + Saving Plan in two color-coded rows.
- Page 11 adds the second and third plans side by side on tablet/desktop. Page 12 displays cumulative results and the compact income/accumulation selector.
- Annual withdrawal, cumulative withdrawals, monthly equivalent and account value use existing official calculation rules. Missing official rows remain unavailable.

## Existing Sheet and GAS

The existing ten-column journey schema and spreadsheet are retained. The reference
journey is in journey.csv. No live data was changed by this release.

After reviewing the PR, the Owner can copy gas/Code.gs to the existing Apps
Script project, retain the existing properties and deployment URL, and update
the existing deployment. Run migrateSavingJourneyV117 from the bound editor
to update only the journey tab. It checks the previous page titles, preserves
custom card content, and stops if the three baseline titles were customized.
Review any conflict in Platform Admin before applying changes manually.
The function takes a snapshot for rollback and clears the bootstrap cache.

Read back page09–page12 and the p09-* comparison text records in 旅程呈現.
Verify the live app and Admin write/read on the Owner's device. The app has
fallback titles and routes while an older journey is cached. Product return
tables, GAS endpoint, platform permissions and financial calculations remain
unchanged.
