# Dangle Point · Design system

The browser as an old desktop computer: white paper, thin black lines, pinstriped title bars, hard grey shadows, a little mustard.
**Red is kept for one thing only: what points, and what dangles.**

## Principles

- **Point and dangle are the only verbs with a colour.** Red yarn is a pointer (a link followed). A red dashed outline is a page that is gone.
- **Things hang.** Windows, cards and panels hang from a pin on a length of yarn. They drop in, swing, and settle. Things that dangle tip, fall and fade.
- **One object, many sizes.** The side panel, the History card and the List view are the same thing at different sizes. It grows and shrinks, and it is never swapped out.
- **Thin lines.** No line is thicker than 2px. Yarn never crosses other yarn.

## Colour

| Token | Value | Use |
|---|---|---|
| `--ink` / `--line` | `#141414` | text, outlines, title bar stripes |
| `--muted` | `#5C5C58` | secondary text, labels |
| `--page` / `--active` | `#FFFFFF` | paper: page, cards, windows |
| `--idle` | `#E7E6DF` | tabs in the background |
| `--mustard` | `#F4CF47` | the one action on a card (Expand to all, History), new-card highlight |
| `--hover` | `#FBEAA0` | hover |
| shadow grey | `#9E9D97` | hard drop shadows |
| `--yarn` | `#A8182C` | yarn: a link followed; a dangled page |
| `--yarn-dark` | `#6A0C19` | the twist in the yarn |
| status dots | `#2E9A63` / `#C98A1B` / `#A8182C` | pointed / dangle-pointed / dangled |

## Type

- **UI:** Geneva, "Helvetica Neue", Arial, sans-serif.
- **Labels and section heads:** 11px, weight 600, uppercase, letter-spacing .05em, `--muted` (for example TODAY, BEFORE YOU, KEY).
- **Card title:** 12.5px; **card subline:** 11px `--muted` (`← "via"`, `typed`, `new tab`, `×N`).
- **Dates and codes:** monospace (404 page, timestamps).

## Lines and shadows

- Outlines: `1.5px solid #141414` for windows and cards; 1px for small tags.
- Window shadow: `6px 6px 0 #9E9D97`. Card shadow: `3px 3px 0 #9E9D97`. Buttons: `2px 2px 0 #141414`.
- No rounded corners on windows and cards. Tabs keep a small folder-tab radius.

## Components

- **Title bar:** 21px high, pinstripes (`1px` lines every `3px`), the title centred on a white band.
- **Window / card:** white, 1.5px black outline, hard grey shadow, title bar on top. Profile card, History panel, Key.
- **Pin:** a 10px steel ball (radial grey gradient) with a soft shadow, where yarn meets a window.
- **Yarn:** three strokes on one path. A hairy halo (`--fuzz`, 4.6px, blurred), the red core (3px, roughened) and a dark twist (dashed, 40%). The path always has a little slack, so it reads as hanging and not as ruled.
- **Page card (List):** white box, title and subline, `×N` count on the right. What was done on the page hangs under it as small outlined tags on a grey thread.
- **Dangled card:** red dashed outline, no fill, tilted about 3°.
- **Button (primary):** mustard fill, 1.5px black outline, 2px hard black shadow; white on hover.
- **Key (legend):** small white card at the bottom left of List and Web. A swatch drawn exactly as on the canvas, then a short label.

## Motion

- **Drop and swing:** cards and panels fall onto their yarn and swing to rest (about 0.9s, overshoot, then settle).
- **Grow, don't swap:** Expand to all grows the side panel into the full History card, and its cards fly to the same pages there. Closing shrinks it back.
- **New:** a new card drops in with a mustard highlight that fades.
- **Dangle:** a page that is gone jolts, tips off its pin, falls to the floor of the view, bounces once and fades over about 18s. An empty dashed outline stays.
- Everything respects `prefers-reduced-motion`.

## Voice

Short, plain and literal: *page visited*, *page source*, *dangled page*, *nothing at this address*. Name things after what they do, in the language of pointers.
