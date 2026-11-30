# Dangle Point

Every link is a pointer. Dangle Point shows which ones still point at something, and what you left hanging.
Two halves of one project:

## extension/ — the tool (Chrome)
- **Hover a link** and a chip drops from it: still there, moved, dangling or locked, without opening it.
  Dangling links show the Wayback Machine's last saved copy; live ones can be saved to the archive.
- **Side panel**: every page hangs from the page whose link pointed you there; what you did on each page dangles under it.
- **Map**: the same trace, one row per tab. Arrows into closed, faded or missing pages turn red: dangling pointers.
- **Fading**: tabs you don't look at move into a grey "Fading" group; optionally they are let go.
- **Exhibition mode**: hang what you do from the cursor on every page.
- `about.html` is the description page (opens on install) and can be published as the website.

Install: `chrome://extensions` → Developer mode → Load unpacked → pick the `extension` folder.
Everything is stored in the browser only. See `about.html` § "What it keeps".

## (root) — the speculation (Electron browser)
A browser with no tab bar where nothing sits side by side. Mode 1 Tabs / Mode 2 Tree, chips hanging from the cursor,
right-click → Show Dangle-Point Map (what you did no longer hangs on the cursor unless you turn on "Hang Things on the Cursor" in the same menu).

    npm install
    npm start                 # or: npm start -- --fade=2   (tabs fade out after 2 minutes)
    npm run kiosk             # fullscreen, resets after 120 s idle

On Node 26 Electron's own unzip can fail silently; if `npm start` says Electron failed to install, unzip the cached
`~/Library/Caches/electron/*/electron-v33*-darwin-arm64.zip` into `node_modules/electron/dist` and write
`Electron.app/Contents/MacOS/Electron` into `node_modules/electron/path.txt`.
