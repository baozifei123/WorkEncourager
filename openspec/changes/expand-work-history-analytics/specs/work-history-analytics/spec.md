# Spec Delta

## Purpose

Lets users analyze locally stored daily work records across selectable periods and visual summaries without requiring more detailed tracking or uploading ledger data.

## ADDED Requirements

### Requirement: Select a weekly or monthly history period
The history view SHALL let the user inspect a calendar week or month and navigate to adjacent periods using the user's local dates.

#### Scenario: View a week
- **WHEN** the user selects weekly history
- **THEN** the view shows the seven-day period beginning on Monday that contains the selected date

#### Scenario: Navigate between periods
- **WHEN** the user moves to the previous or next period
- **THEN** the selected week or calendar month and all displayed analysis update together

### Requirement: Summarize and compare period totals
For the selected period, the history view SHALL show active work time, overtime, earned amount, and recorded days, and SHALL compare those totals with the immediately preceding period of the same length or calendar type.

#### Scenario: A period has records
- **WHEN** the selected period contains saved daily records
- **THEN** its summary and comparison are calculated from those records and the prior period

#### Scenario: A period has no records
- **WHEN** the selected period has no saved daily records
- **THEN** the view shows zero or an explicit no-data state without treating missing days as recorded work

### Requirement: Visualize daily and weekday patterns
The history view SHALL provide a calendar overview of daily activity and a weekday comparison based on saved daily totals.

#### Scenario: Inspect daily activity
- **WHEN** the user views a week or month with saved records
- **THEN** a calendar-style visualization distinguishes days by their recorded active work time and exposes the exact daily value accessibly

#### Scenario: Compare weekdays
- **WHEN** the selected analysis range contains records on one or more weekdays
- **THEN** a weekday chart shows the average active work time per recorded occurrence of each weekday

### Requirement: Respect local-only data and amount privacy
History analysis SHALL derive only from the local daily ledger, SHALL NOT upload record data, and SHALL apply the existing amount-masking preference to every displayed earned amount.

#### Scenario: Amounts are masked
- **WHEN** the user's amount privacy mode is enabled
- **THEN** period earnings, comparison values, and chart labels do not reveal exact amounts

#### Scenario: Only daily summaries exist
- **WHEN** the ledger contains daily totals but no intraday work intervals
- **THEN** the history view does not infer or present hourly-of-day work patterns
