# Design

The web UI is drawn from one design system: the shared components in `web/src/components/` and the
tokens in `web/src/styles/tokens.css`. A page composes components; it never invents a control or a
color.

## Tokens

Every color in the UI comes from a token in `web/src/styles/tokens.css` (`var(--…)`). No component or
page names a color of its own.

## Components

Shared components live in `web/src/components/`: **Checkbox** (every checkbox: label click, keyboard,
focus ring, disabled and indeterminate states), **Switch** (on/off options), **Segmented** (one of a
few modes), **Select** (dropdowns, searchable over 12 options), Dialog and Confirm (modal forms and
confirmations), Menu, Popover and Tooltip (overlays), **Table** (every data table; with contestant
columns it fills its card, the row label taking a bounded share and the contestant columns splitting
the rest equally, scrolling inside the card below a minimum per column: `web/src/table-grid.ts`;
`NoValue` is its empty cell, a muted dash with *not run* on hover and for screen readers), Tabs, KpiTile, Badge, ErrorBox and
Loading (`ui.tsx`), **ContestantName** (a contestant column header: color dot inline before the
short name, the model on a second line, full name in the tooltip and accessible name; `contestantHeads` gives the Table columns),
**RankBadge** (`#1`, `=2` for a shared rank, focusable with its explanation), Shell, SuitePicker,
TaskFlagBadge and Toast (app frame and shared pieces), and the charts in `web/src/components/charts/`, imported through its `index.ts`.

A page never uses a native checkbox, select or a color of its own. When the UI needs a control that
does not exist, add it to `web/src/components/` following the existing components — keyboard, focus
and disabled states — instead of inlining it in a page.