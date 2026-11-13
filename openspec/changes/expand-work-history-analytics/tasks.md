# Tasks

## 1. Period Aggregation

- [x] 1.1 Add pure helpers for Monday-based weekly ranges, calendar-month ranges, period totals, prior-period comparisons, and weekday averages using saved daily entries only; verify empty periods, month/year boundaries, and leap years with unit tests.
- [x] 1.2 Add tests distinguishing missing days from recorded zero-work days and verifying that no intraday values are inferred from daily totals.

## 2. History Analytics UI

- [x] 2.1 Add week/month selection and previous/next navigation; verify all summaries and charts update to the same selected date range in HTA runtime tests.
- [x] 2.2 Add period summary/comparison, daily calendar heatmap, and weekday-average chart using accessible HTML/CSS; verify labels, no-data states, and amount masking with HTA runtime tests.
- [x] 2.3 Preserve the daily detail table and JSON/CSV export controls; verify existing history and export tests continue to pass.

## 3. Documentation and Integration

- [x] 3.1 Update `README.md` with the new weekly/monthly analysis dimensions and explicitly state that hourly-of-day analysis is unavailable because the ledger stores daily summaries only.
- [x] 3.2 Run `node --test tests/*.test.js` and verify weekly/monthly navigation, privacy masking, and the existing history/export experience in the application.
