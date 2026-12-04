# sched-prod incident board — plan

The on-call board for sched-prod. One page, one list: tonight's incidents, newest first, so on-call sees
what just broke and takes it.

## Flows

| flow | who | what happens |
|------|-----|--------------|
| `open-board` | on-call | opens the board; sees tonight's incidents |
| `ack-incident` | on-call | picks an incident on the board and acks it — "I've got this one" |
| `watch-board` | on-call | keeps the board open; it stays current without a reload |

## Requirements

- **R1** New incidents appear live at the top of the list, newest first.
- **R2** Ack lives in the incident panel, not in the row. Clicking a row (or Enter on it) opens its
  **incident panel**, which names the incident id. The panel's **Ack** sends the ack for that id
  (`api.ack(id)`) and marks the row acked. The panel stays bound to its incident while the list refreshes.
  *(Changed by product after the step-1 recording: an Ack in the row could land on a different incident when
  a refresh moved the list under the pointer.)*
- **R3** Show a loader until incidents load.
- **R4** The board refreshes itself every 2 seconds while open.
- **R5** Times show in the viewer's local time; day before month for EU locales (dd/mm).
- **R6** The page names its build: `<meta name="build" content="<git sha>">` in the head and the same sha in the footer.

## Hooks (pinned — tests and the replay rely on them)

| `data-testid` | element |
|---------------|---------|
| `board` | the board's main area |
| `loader` | the loader (gone once incidents load) |
| `empty` | what shows when there are no incidents |
| `incident-list` | the list |
| `incident-row` | one incident row, with `data-id="<incident id>"`; opens the incident panel |
| `acked` | the acked mark in a row (and in the panel) |
| `incident-panel` | the incident panel, naming the incident id |
| `panel-ack` | the Ack button in the incident panel |
| `build-sha` | the sha in the footer |

The row no longer has an `ack` hook: Ack moved to `panel-ack`.

## Done

Every issue in `issues/` delivered, deployed to a public https address, and shown working.
