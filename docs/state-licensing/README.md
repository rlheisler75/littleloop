# State licensing rules (research)

Research notes for adding states beyond Missouri to littleloop's ratio presets, drill rules,
medication log, staff training and staff records (the pieces Missouri has today in
`src/features/daycare/api.js` MO_CHART, `compliance.js` MO_STAFF_REQS / MO_FACILITY_ITEMS and
`emergency.js`).

Status 2026-12-18: research only. Nothing here is wired into the app yet.

| State | File | Center rules | Family/group home rules |
|---|---|---|---|
| Kansas | [KS.md](KS.md) | Mostly done | Ratios cited, not copied |
| Arkansas | [AR.md](AR.md) | Done (2020 rulebook) | Separate manual, not read |
| Oklahoma | [OK.md](OK.md) | Done (2024 rulebook) | Drills + records only |
| Illinois | [IL.md](IL.md) | Done | Not read (Part 406) |

## Rules for using these notes

- Every rule names its citation. Re-check the official source before shipping a preset; states
  amend these rules, and some sources here are mirrors (Cornell LII) of the official text.
- "Not found" means we did not find it, not that the state has no rule.
- Missouri stays the only built-in state until a state's file is checked and marked ready.
