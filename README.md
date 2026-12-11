# Dangle Point

**Try it in your browser: [chloewantsleep.github.io/dangle-point](https://chloewantsleep.github.io/dangle-point/)** (a demo with pictures of a few real pages; nothing to install). The full browser runs as an app: see [Running it](#running-it).

![The home page: a search box in the middle; History hangs at the right](docs/screenshots/home.jpg)

## Deliverables

| | |
|---|---|
| **1. Interaction design build and demo** | The browser (this repository) and the [web demo](https://chloewantsleep.github.io/dangle-point/). |
| **2. Visual research catalog** | [Open it](https://dangle-point.vercel.app/visual-research) · [screenshots below](#visual-research-catalog): five pages, turned sideways: the dangle / point type study, inspiration that dangles, inspiration that points, typography and drawing studies, and the steps from those pictures to the interaction. The same thing opens from **Visual research** on the home page. |
| **3. Proposal and critical position** | [Read it online](https://dangle-point.vercel.app/proposal) · [full text below](#proposal-and-critical-position) · [Markdown](docs/proposal.md) · [PDF](docs/proposal.pdf) · [as a page](docs/proposal.html). It is the same text that opens from **Proposal** on the home page. |

---

## Proposal and critical position

**[Read it online](https://dangle-point.vercel.app/proposal)** · [PDF](docs/proposal.pdf) · [Markdown](docs/proposal.md)

Every link is a pointer. It holds an address and promises that something is there. In programming, a *dangling pointer* is a pointer whose target has been freed: the memory is gone, but the pointer keeps the address and points at nothing. The web is full of them. A bookmark, a citation, a tab left open for a week: each points to a place someone else maintains, and nobody tells the pointer when that place stops existing.

![Point, dangled-point and dangle](docs/diagrams/states.svg)

#### Context

Pew Research (2024) found that about 38% of web pages that existed in 2013 were gone by 2023, and that roughly a quarter of all pages that existed at some point in that decade are no longer accessible. More than half of Wikipedia articles have at least one dead reference link. Zittrain et al. (2014) found that about half of the URLs cited in U.S. Supreme Court opinions no longer lead to the original material; in law journals the figure is around 70%. Whole places vanish at once: GeoCities closed in 2009 and survives only in part, because Archive Team saved it, and in 2019 Myspace lost roughly twelve years of uploaded music in a server migration.

This was a choice. Ted Nelson's Xanadu imagined two-way links, where a page knows it is being referenced, so links could not break. The Web chose one-way links: simple and easy to use, with link rot as the price. That is exactly the dangling pointer, a reference that cannot know its object has been freed. In 1998 Tim Berners-Lee asked everyone to keep their addresses ("Cool URIs don't change"). The request did not hold.

#### Critical position

Wendy Hui Kyong Chun (*Programmed Visions*, 2011) calls digital media the *enduring ephemeral*: digital memory is not storage but constant regeneration. A page does not sit somewhere waiting. It exists while it is being regenerated: served, loaded, pointed at. A page nobody opens is, in practice, already fading. A dangling pointer is what happens when regeneration stops.

![A page is there only while it is pointed at](docs/diagrams/regenerate.svg)

Engineers have a name for a system that keeps running with a faulted component or a lost connection: *degraded mode*, persistent reduced operation, as opposed to a momentary error or a complete failure. The web has been in degraded mode for decades. Browsers do not admit it. History is a flat list that treats every page as permanent; tabs sit side by side as if they had no origin; a dead link appears only at the moment of failure, as *page not found*, framed as the user's problem.

I take the position that the web is not a library but a fabric of pointers, and that what matters about a pointer is the relationship it records, not the content it retrieves. When content disappears, the relationship does not. It dangles. Interfaces that hide this produce a false sense of permanence, and a quiet loss of responsibility for what we cite, save and send.

#### The project

Dangle Point is a web browser built around one verb, **dangle**, and its partner, **point**. Every link you follow is drawn as red yarn from the page you were on to the page it led to. When an address leads nowhere, its card loses a pin, hangs crooked, falls and fades; the yarn stays, pointing at the empty place. A history side panel records each pointer as it is made, and expands into List, Web and Page views of twelve years of real addresses, already checked against the live web and the Wayback Machine. Yarn, pins and falling cards make the tension of a link visible at a glance; the interface is deliberately a little slow, because noticing needs time.

Can a browser remember *why* we arrived somewhere, not only *that* we did? Can seeing loss change what we choose to keep? Dangle Point does not fix link rot. It asks us to look at it, and to notice how much of what we know hangs by a thread.

---

## The idea: dangle / point

In programming, a **dangling pointer** is a pointer whose target has been freed. The memory is gone, but the pointer still holds the address and points at nothing.

The web is full of them. A bookmark, a link in a paper, a tab left open: each one is a pointer to an address. Pages move, services shut down, and the pointer keeps the address anyway. Browsers hide this. History is a flat list, tabs sit side by side, and a dead link only shows itself when you click it.

Dangle Point makes the two verbs visible:

- **point**: every link you follow is drawn as a thin line from the page you were on to the page it led to.
- **dangle**: when an address leads nowhere, its card turns red, falls to the floor and fades away. A red dashed outline stays where it was, and the line still points there.

Red means one thing only: something dangled.

The project has two halves:

| | |
|---|---|
| **The browser** (this folder) | An Electron browser: the speculative half, built for the exhibition. |
| **The extension** ([`extension/`](extension/)) | A Chrome extension: the useful half, to bring the same ideas into everyday browsing. |
| **The web demo** ([`web/`](web/)) | The browser as a web page, with pictures of a few real pages: [try it](https://chloewantsleep.github.io/dangle-point/). |

The browser is drawn as an old desktop computer, in black and white (white paper, thin black lines, pinstriped title bars); red is kept for what dangled. The first version, drawn like Chrome, is kept on the [`chrome-style`](https://github.com/chloewantsleep/dangle-point/tree/chrome-style) branch.

---

## A tour of the browser

### Home

Just a search box in the middle of the page. When it is empty, questions roll through it, like *What happened to Google Reader?* or *Where did GeoCities go?*. Click one to ask it.

In the bottom-left corner, **Proposal** opens the project's proposal and critical position (also in [`docs/proposal.md`](docs/proposal.md)), and **Visual research** opens the dangle / point type study: DANGLE hangs on strings, POINT is pinned, and every arrow is a pointer. Cut a string and the letter falls; what is missing turns red, and pointing at it again brings it back.

### Bookmarks that decay

A bookmark folder opens as a thread dropping from the bookmarks bar, with each bookmark threaded on it like a card.

- **Green**: still there.
- **Orange**: moved; it still points somewhere, just not where it did. These hang on a fork of the thread, a little crooked.
- **Grey**: not sure.
- **Red**: points at nothing. These slip off the thread, decay by how many years it has been since the Wayback Machine last saw anything there, and fall to the floor.

### History: one card, three views

![The History side panel, updating as links are followed](docs/screenshots/side-panel.jpg)

History is always open as a side panel at the right of the window, hung from the round **History** button on a thread. It updates as you browse: each page you reach, which link led there (`← "via"`, `typed`, `new tab`), how often it turns up (`×N`), and what you did on it. Pages that lead nowhere turn red.

**Expand to all** (or the History button, or **H**) grows the side panel into a big card over the window, and the History button turns black while it is open; its cards fly to the same pages there, and closing shrinks it back. List and Web are white on black. Every page card says how it was reached: a solid line for a page you typed or opened (green dot), a dashed line for a page reached by a link (yellow dot), and a filled red card for a page that dangled. The same history can be read three ways, switched at the bottom right, each with a **Key** at the bottom left:

![List: every sitting is a trail; pages hang from the page whose link led to them](docs/screenshots/history-list.jpg)

**List**: every sitting is a trail, read left to right one link at a time. A page opened in a new tab branches downward. Each card says which link led there (`← "related work"`) and how many times that page turns up across the years (`×35`). What was done on a page hangs under it on a grey thread. Trails are grouped by year, and the month bar at the bottom chooses which stretch of time is on the wall.

It opens on the newest part: the visitor's own trail (*YOU · TODAY*). Click any card to bring closer every other time that page was opened, each saying where that visit came from.

![Web: each page once, and the ways between them](docs/screenshots/history-web.jpg)

**Web**: each page appears once, and the line between two pages gets thicker the more often that way was followed. A red dashed line means the way always led nowhere. The first time it opens, a cursor shows that the timeline at the bottom can be dragged.

![Page: the same history as a page you can read and search](docs/screenshots/history-page.jpg)

**Page**: the same history as a page you can read and search: pages per year (a red dot marks each time a bookmark led nowhere), the most recent trails as strips on a thread, when each bookmark stopped pointing, and every page, newest first.

Each view remembers where you left it while the card is open, so switching back and forth doesn't lose your place.

### What dangles, falls

In all three views, a page that led nowhere lets go **once it is on screen**: the red card tips, falls to the floor of the view, bounces once, lies there for a moment, and fades away over about eighteen seconds. A red dashed outline stays where it was, with its name faintly in it, and the line still points there. Anything off screen waits until you look at it.

Closing a tab works the same way: the tab lets go of the tab bar at one corner, then falls and is gone.

### Nothing at this address

![Nothing at this address: the source card has fallen; the line points at the error](docs/screenshots/gone.jpg)

When an address leads nowhere, the page shows the pointer itself: the card it came from (the search page, the page with the link, or the address bar), a line to the address, and the address turning into its error (404, 403, *no server answers here*). Then the source card's line goes dashed, it loses its pin, and it falls. One folded line tells how often you reached the page before it went, and **Copies left** opens your own kept copy or the Wayback Machine's last.

### Profile and the Wayback Machine

<img src="docs/screenshots/profile.jpg" alt="The profile card, hung from the avatar" width="49%"> <img src="docs/screenshots/bookmarks.jpg" alt="A bookmark folder opened as a thread of cards" width="49%">

The profile hangs from the avatar by one corner. Each count opens what it counts: **All Bookmarks**, **Browsing History**, and the **Wayback Machine**.

The Wayback Machine page is the visitor's own archive: pages kept while they were still there (**Keep a copy**, saved as MHTML files in `~/Downloads/Dangle Point/`), pinned on threads. A page that has since gone still has its copy here, but its print has lost a pin and swings.

---

## Visual research catalog

**[Open it online](https://dangle-point.vercel.app/visual-research)** (best in a wide window). Five pages, turned sideways: scroll, drag, use ← / →, or click a page name at the bottom. The same catalog opens from **Visual research** on the home page of the browser.

#### 1 · dangle / point

DANGLE hangs on strings; POINT is pinned, and every arrow is a pointer. Drag from a letter to point, click a hanging letter to cut its string: it falls, fades, and leaves a red **?**. Pointing at it again brings it back.

![Page 1: the dangle / point type study](docs/screenshots/vr-1-dangle-point.jpg)

#### 2 · inspiration · dangle

What I looked at first, sorted by verb. Dangle: things that hang and sway. Click a picture to open it; click a hanging one to cut it.

![Page 2: inspiration that dangles](docs/screenshots/vr-2-inspiration-dangle.jpg)

#### 3 · inspiration · point

Point: lines that join one thing to another.

![Page 3: inspiration that points](docs/screenshots/vr-3-inspiration-point.jpg)

#### 4 · typography + drawing

Six faces for one verb (click a row to set page 1 in that face), and the drawing studies from the board.

![Page 4: typography and drawing studies](docs/screenshots/vr-4-typography-drawing.jpg)

#### 5 · interaction

From the pictures to the type study, in three steps: words on cards hung like photographs on threads; the card cut so each letter hangs on its own thread and POINT is pinned; then the paper dropped, so letters hang bare and the thread becomes a pointer.

![Page 5: from the pictures to the interaction, in three steps](docs/screenshots/vr-5-interaction.jpg)

---

## Running it

You need [Node.js](https://nodejs.org/) and macOS (it should also run on Windows and Linux, but it is only tested on a Mac).

```sh
npm install
npm start
```

Or double-click **`Dangle Browser.command`** in the Finder.

The browser opens on two tabs: the home page in front, and this repository behind it (that tab never fades away, and isn't counted as part of the visitor's history).

| Option | What it does |
|---|---|
| `npm start -- --fade=2` | Tabs you don't look at fade out and close themselves after 2 minutes (default 10). |
| `npm run kiosk` | Fullscreen for an exhibition; the browser resets itself after 2 minutes without a touch. |
| `npm start -- --kiosk --idle=60` | Kiosk mode that resets after 60 seconds instead. |

**Keys**: **H** opens and closes History (anywhere, except while typing). In History, **Esc** closes, **+ / −** zoom, **0** fits everything.

> **If `npm start` says Electron failed to install** (this happens on Node 26, where Electron's own unzip fails silently):
> unzip the cached `~/Library/Caches/electron/*/electron-v33*-darwin-arm64.zip` into `node_modules/electron/dist`
> (for example with `ditto -x -k <zip> node_modules/electron/dist`), then write
> `Electron.app/Contents/MacOS/Electron` into `node_modules/electron/path.txt`.

### The web demo

The same browser also runs as a web page, for trying it without installing anything: [chloewantsleep.github.io/dangle-point](https://chloewantsleep.github.io/dangle-point/). A web page can't open other sites the way a browser does, so the demo carries pictures of a few real pages (Wikipedia's *Link rot*, *Wayback Machine*, *GeoCities*, *Project Xanadu*…) with their links laid over them where they were, and a small search over them and the profile's years. Addresses that are gone in the profile lead nowhere, as they do in the app; anything else says plainly that it isn't kept in the demo, and offers the real page.

```sh
npm run web          # build it into web/dist
npm run web:deploy   # build it and publish it on GitHub Pages (the gh-pages branch)
```

`web/host.js` stands in for Electron's main process and its `<webview>`; `web/guest.js` is what `preload-guest.js` does inside each page. The pictures come from `web/tools/capture.mjs` (run against the app with `--remote-debugging-port=9341`).

### The history on the wall

The twelve years of history on the wall belong to a demo profile generated in [`persona/`](persona/), so a visitor's few minutes of browsing land in a history that already has depth.

- **Real**: every bookmarked address, whether it still answers today, and the Wayback Machine captures (from the day each copy was "kept").
- **Made up**: the browsing itself (which pages were opened when, which links were followed), generated with a fixed seed so every run gives the same history.

```sh
node persona/check.mjs     # check every address today
node persona/snaps.mjs     # find Wayback Machine captures
node persona/build.mjs     # write persona/profile.json (and a website in persona/dist/)
```

---

## The Chrome extension

The extension brings Dangle Point into an ordinary browser, drawn the same way as the browser (version 0.2).

- **History in the side panel**: click the toolbar icon. As in the browser, a card hung on a pin: **TODAY**, each page under the page whose link led to it (`← "via"`, `typed`, `new tab`, `×N`), what you did on it on a grey thread, and the days before folded below. It updates as you browse.
- **Expand to all**: History, all of it, in a tab, with the browser's own **List**, **Web** and **Page** views and their **Key**.
- **Nothing at this address**: when an address leads nowhere, the pointer itself instead of Chrome's error page: the page it came from, a line to the address, the source card falling, and **Copies left** (your copy, or the Wayback Machine's last). A page whose server answers 404 gets the same, laid over it, with a button to see the site's own page.
- **Hover a link** and a card drops from it: *still there*, *moved*, *dangling* or *locked*, without opening it.
- **Keep a copy**: a private archive of pages, saved while they are still there.
- **Fading**: tabs you don't look at move into a grey "Fading" group, and can optionally be let go.
- **Load a demo profile** (in the side panel's Settings): `persona/profile.json`, to try it with twelve years of history.

The List, Web and Page views are the browser's own files, copied into `extension/views/` by `npm run extension` (Chrome doesn't allow scripts written inside an extension's pages, so each one's script becomes its own file).

**Install**: open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and choose the `extension` folder. Everything stays in your browser; see `extension/about.html` for what it keeps.

---

## What's where

| | |
|---|---|
| `main.js` | Electron main process: windows, tabs, 404 detection, kept copies, kiosk and fade timers. |
| `index.html`, `app.js` | The browser itself: tabs, address bar, bookmarks, profile, History card, nudges. |
| `preload-host.js`, `preload-guest.js` | Bridges between the browser and the pages it shows. |
| `start.html` | The home page. |
| `wall.trails-version.html` | History: **List**. |
| `wall.html` | History: **Web**. |
| `browsing-page.html` | History: **Page**. |
| `bookmarks-page.html`, `kept-page.html` | All Bookmarks and the Wayback Machine page. |
| `covers/` | Pictures chosen for the home page. |
| `persona/` | The demo profile and the scripts that build it. |
| `site/` | Builds a public website from the copies marked "Publish". |
| `extension/` | The Chrome extension. |
| `web/` | The web demo: Electron's part done in a page, the demo's own pages, and the pictures of real pages. |
| `docs/` | The proposal (`proposal.md`, with diagrams), the design system, and the pictures in this README. |
