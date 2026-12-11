// Generated from parts of speech/dangle-point-type/App.tsx by tojs.mjs. Edit the source there.
(function () {

// DANGLE / POINT: an interactive type study.
//
// DANGLE hangs from a line at the top, one letter per string, and sways when
// the cursor moves through it. POINT is pinned in a column on the right.
// Thin arrows (the language of the Draw diagrams) point from letter to letter.
//
//   hover a letter         -> it changes typeface (six faces from the Figma studies)
//   drag from a letter     -> draw a new pointer: "point"
//     ...and let go on nothing -> the arrow leads to "?"  (error/404)
//   click a hanging letter -> its string is cut: the letter falls, lies, fades.
//                             Every arrow to it goes dashed: "dangled-point".
//   click the empty "?"    -> point at it again and it comes back (regenerates)
//   R                      -> reset
//
// ?t=seconds freezes a scripted demo at that time (for keyframes).

// ---------- typefaces (from the Figma file, all Google Fonts) ----------
const FACES = [
  "League Gothic",
  "LINE Seed JP",
  "Rubik 80s Fade",
  "Rubik Pixels",
  "Rubik Scribble",
  "Rubik Puddles",
];
const FONT_CSS =
  "https://fonts.googleapis.com/css2?family=League+Gothic&family=LINE+Seed+JP:wght@400&family=Rubik+80s+Fade&family=Rubik+Pixels&family=Rubik+Puddles&family=Rubik+Scribble&display=block";
const LABEL_FONT = "'Helvetica Neue', Helvetica, Arial, sans-serif";

// ---------- look ----------
const PAPER = "#F5F5F5";
const INK = "#141414";
const FAINT = "#B9B9BE";
const GONE = "#FF2D1F";   // what is missing: the same red as gone cards in List / Web
const LINE_W = 1.25;     // every line is thin; dash vs solid carries the meaning
const DASH = [6, 5];

// ---------- motion ----------
const GRAVITY = 2600;     // px/s^2 for falling letters
const SWING_DAMP = 0.6;   // how fast a swing dies down (per second)
const WIND = 0.0045;      // how much a passing cursor pushes a letter
const WIND_RADIUS = 1.3;  // in letter heights
const LIE_TIME = 1.4;     // seconds a fallen letter lies on the floor
const FADE_TIME = 3.5;    // then fades for this long
const REGROW_TIME = 0.9;  // string grows back when a letter regenerates
const IDLE_DEMO = 25;     // seconds without input before the piece plays by itself

// ---------- the research under the type: what came before ----------
// Pictures are .webp files in IMG_BASE (the repo's visual-research/ folder). The browser passes its own folder.
const IMG_BASE = "https://raw.githubusercontent.com/chloewantsleep/dangle-point/main/visual-research/";
                                                       
// the first inspiration, sorted by verb. DANGLE: things that hang. POINT: lines that join.
const INSP_DANGLE         = [
  { f: "d01", cap: "A lamp you pull along its rail" },
  { f: "d02", cap: "A lamp and a stone on one cord" },
  { f: "d03", cap: "Photographs hanging from a row of hooks" },
  { f: "d04", cap: "Photographs floating in a room" },
  { f: "d05", cap: "A ceiling of paper sheets" },
  { f: "d06", cap: "Paper scrolls hanging to the floor" },
  { f: "d07", cap: "Cards hanging on threads from pins" },
  { f: "d09", cap: "Writing that sags like a line" },
];
const INSP_POINT         = [
  { f: "d08", cap: "Photographs joined by one red line" },
  { f: "p01", cap: "Memory Threads: bundles tied on a thread" },
  { f: "p02", cap: "Words held up by red threads" },
  { f: "p03", cap: "Red threads running out of a typewriter" },
  { f: "p04", cap: "Red threads across a corridor" },
  { f: "p05", cap: "A drawing: points joined by lines" },
  { f: "p06", cap: "Content and diagram: a map of circles" },
  { f: "p07", cap: "A screen of saved things, linked" },
  { f: "p08", cap: "Pictures on a grid of lines" },
  { f: "p09", cap: "A head wired to its pictures" },
  { f: "p10", cap: "Portraits joined by red lines" },
  { f: "p11", cap: "Pictures laid along the years" },
];
// in between: the browser on its way here
const STAGES         = [
  { f: "s3", short: "Nov 27 · Chrome look", cap: "Nov 27 · Chrome look: pages pinned beside red yarn" },
  { f: "s4", short: "Nov 29 · History", cap: "Nov 29 · History: every link a thread; gone pages fall" },
  { f: "s5", short: "Nov 30 · retro + yarn", cap: "Nov 30 · Retro desktop: DANGLE tiles hang, POINT tiles are pinned" },
  { f: "s6", short: "Dec · black and white", cap: "Dec · Black and white: red only for what dangled" },
];

              
             
                     
                                                       
                           
               
               
                                                                    
                                                              
                                             
                                      
                                                           
                                              
                                                                                              
                 
                                                           
  
                                                                                                         

function seeded(seed        ) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// ---------- sound (synthesised, starts on first click) ----------
function makeAudio() {
  let ac                      = null;
  const ctx = () => (ac ??= new (window.AudioContext || (window       ).webkitAudioContext)());
  const tone = (f0        , f1        , dur        , vol        , type                 = "sine") => {
    try {
      const a = ctx(), o = a.createOscillator(), g = a.createGain(), t = a.currentTime;
      o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur);
    } catch {}
  };
  return {
    wake: () => { try { ctx().resume(); } catch {} },
    point: () => tone(1500, 1100, 0.05, 0.05, "triangle"),
    snap: () => tone(420, 90, 0.35, 0.09, "triangle"),
    thud: () => tone(120, 50, 0.18, 0.12),
    back: () => tone(500, 900, 0.25, 0.05),
    face: () => tone(2400, 2200, 0.02, 0.015, "square"),
  };
}

// Mounts the piece on a canvas; returns a function that stops it (loop, listeners).
// Used by App below (Figma Make) and, as plain JS, by the Dangle Point browser.
function mountDanglePoint(cv                   , opts                   = {})             {
  // fonts
  if (!document.querySelector(`link[href="${FONT_CSS}"]`)) {
    const l = document.createElement("link");
    l.rel = "stylesheet"; l.href = FONT_CSS; document.head.appendChild(l);
  }
  // canvas text does not ask for web fonts by itself: load every face up front
  let fontsReady = false;
  const loadFaces = () => Promise.all(FACES.map((f) => document.fonts.load(`80px '${f}'`, "dangle point")));
  (async () => { for (let k = 0; k < 40 && !fontsReady; k++) { await loadFaces(); fontsReady = FACES.every((f) => document.fonts.check(`80px '${f}'`, "dangle")); if (!fontsReady) await new Promise((r) => setTimeout(r, 150)); } fontsReady = true; })();

  const c = cv.getContext("2d") ;
  const audio = makeAudio();
  const params = new URLSearchParams(location.search);
  const FREEZE = params.has("t") ? parseFloat(params.get("t") || "0") : null;
  const base = opts.img ?? params.get("img") ?? IMG_BASE;
  const pics                                   = {};
  [...INSP_DANGLE, ...INSP_POINT, ...STAGES].forEach((it) => { const im = new Image(); im.src = base + it.f + ".webp"; pics[it.f] = im; });
  let lb = -1;          // the picture open in the lightbox
  let swallow = false;  // the click that closes the lightbox does nothing else

  let W = 0, H = 0, DPR = 1;
  let G          = [];
  let P            = [];
  const mouse = { x: -999, y: -999, vx: 0, vy: 0, down: false, drag: -1, moved: 0 };
  let lastInput = 0, now = 0, demoAt = 0, RAIL = 0;

  // ---------- layout ----------
  function build() {
    const r = seeded(7);
    G = []; P = [];
    const S = Math.min(H * 0.2, W / 8.5);
    // DANGLE: hangs from a top line across the left two thirds
    const x0 = W * 0.07, x1 = W * 0.6;
    "dangle".split("").forEach((ch, i) => {
      const ax = x0 + (x1 - x0) * (i / 5);
      G.push(blank(ch, "dangle", i % FACES.length, S * (0.85 + r() * 0.35), {
        ax, ay: H * 0.09, len: H * (0.1 + r() * 0.2), th: (r() - 0.5) * 0.3,
      }));
    });
    // POINT: pinned in a column on the right, stacked tight like the type reference
    const top = H * 0.12, step = (H * 0.78) / 5;
    "point".split("").forEach((ch, i) => {
      G.push(blank(ch, "point", (i + 2) % FACES.length, S * (0.75 + r() * 0.4), {
        px: W * 0.8 + (i % 2 ? 1 : -1) * W * (0.02 + r() * 0.03), py: top + step * i + step * 0.5, rot: (r() - 0.5) * 0.12,
      }));
    });
    // first pointers: each letter of POINT points at a letter of DANGLE
    const map = [[6, 0], [7, 2], [8, 3], [9, 4], [10, 5]];
    map.forEach(([a, b]) => P.push({ from: a, to: b, tx: 0, ty: 0, born: -9 }));

    // the research, bottom left. One rail: the floor of the letters, the ceiling of the pictures
    RAIL = H * 0.6;
    const dS = G.length, dx0 = W * 0.06, dx1 = W * 0.34;
    INSP_DANGLE.forEach((it, i) => G.push(blank("", "dangle", 0, H * 0.09, {
      kind: "img", img: pics[it.f], cap: it.cap,
      ax: dx0 + ((dx1 - dx0) * i) / (INSP_DANGLE.length - 1), ay: RAIL, len: 8 + r() * 42, th: (r() - 0.5) * 0.2,
    })));
    const pS = G.length;
    INSP_POINT.forEach((it, i) => G.push(blank("", "point", 0, H * 0.062, {
      kind: "img", img: pics[it.f], cap: it.cap,
      px: W * (0.43 + (i % 4) * 0.058) + (r() - 0.5) * 14, py: RAIL + H * (0.06 + Math.floor(i / 4) * 0.072) + (r() - 0.5) * 8,
      rot: (r() - 0.5) * 0.14,
    })));
    const sS = G.length;
    STAGES.forEach((it, i) => G.push(blank("", "point", 0, H * 0.075, {
      kind: "img", img: pics[it.f], cap: it.cap, short: it.short, px: W * (0.09 + i * 0.15), py: H * 0.895, rot: 0,
    })));
    // the stages point one to the next; three pictures point at the stage they led to
    for (let i = 0; i < STAGES.length - 1; i++) P.push({ from: sS + i, to: sS + i + 1, tx: 0, ty: 0, born: -9, label: "" });
    [[dS + 6, sS], [dS + 2, sS + 1], [pS + 10, sS + 2]].forEach(([a, b]) => P.push({ from: a, to: b, tx: 0, ty: 0, born: -9, label: "" }));
  }
  function blank(ch        , word               , face        , size        , o                )        {
    return {
      ch, kind: "ch", word, face, size, ax: 0, ay: 0, len: 0, th: 0, om: 0, px: 0, py: 0, rot: 0,
      state: "alive", t: 0, fx: 0, fy: 0, fvx: 0, fvy: 0, frot: 0, fvr: 0, hover: false, wob: 0, ...o,
    };
  }
  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = cv.clientWidth; H = cv.clientHeight;
    cv.width = W * DPR; cv.height = H * DPR;
    build();
  }

  // ---------- glyph geometry ----------
  const font = (g       ) => `${g.size}px '${FACES[g.face]}', ${LABEL_FONT}`;
  function box(g       ) {
    if (g.kind === "img") {
      const im = g.img, ar = im && im.naturalWidth ? im.naturalWidth / im.naturalHeight : 0.75;
      const h = g.size, w = h * ar;
      return { w, h, asc: h, l: 0, rr: w };
    }
    c.font = font(g); c.textBaseline = "alphabetic"; c.textAlign = "left";
    const m = c.measureText(g.ch);
    const asc = m.actualBoundingBoxAscent || g.size * 0.7, dsc = m.actualBoundingBoxDescent || 0;
    const l = m.actualBoundingBoxLeft || 0, rr = m.actualBoundingBoxRight || m.width;
    return { w: l + rr, h: asc + dsc, asc, l, rr };
  }
  // where the glyph is now: centre point + rotation (top-centre is the tie for dangle letters)
  function pose(g       ) {
    const b = box(g);
    if (g.state === "falling" || g.state === "lying" || g.state === "gone")
      return { x: g.fx, y: g.fy, rot: g.frot, b };
    if (g.word === "dangle") {
      const len = g.state === "regrow" ? g.len * ease(Math.min(1, g.t / REGROW_TIME)) : g.len;
      const tx = g.ax + Math.sin(g.th) * len, ty = g.ay + Math.cos(g.th) * len;
      // centre sits half a glyph below the tie, along the string
      return { x: tx + Math.sin(g.th) * b.h / 2, y: ty + Math.cos(g.th) * b.h / 2, rot: -g.th, b, tx, ty };
    }
    return { x: g.px, y: g.py, rot: g.rot + Math.sin(now * 30) * g.wob * 0.06, b };
  }
  // where a dead letter used to hang (for the dashed "?" box)
  function ghost(g       ) {
    const b = box(g);
    return { x: g.ax, y: g.ay + g.len + b.h / 2, b };
  }
  const ease = (t        ) => 1 - Math.pow(1 - t, 3);

  function hit(x        , y        ) {
    for (let i = G.length - 1; i >= 0; i--) {
      const g = G[i];
      if (g.state !== "alive" && g.state !== "regrow") continue;
      const p = pose(g), dx = x - p.x, dy = y - p.y;
      const lx = dx * Math.cos(-p.rot) - dy * Math.sin(-p.rot), ly = dx * Math.sin(-p.rot) + dy * Math.cos(-p.rot);
      if (Math.abs(lx) < p.b.w / 2 + 8 && Math.abs(ly) < p.b.h / 2 + 8) return i;
    }
    return -1;
  }
  function hitGhost(x        , y        ) {
    for (let i = 0; i < G.length; i++) {
      const g = G[i];
      if (g.word !== "dangle" || (g.state !== "gone" && g.state !== "lying" && g.state !== "falling")) continue;
      const q = ghost(g);
      if (Math.abs(x - q.x) < q.b.w / 2 + 10 && Math.abs(y - q.y) < q.b.h / 2 + 10) return i;
    }
    return -1;
  }

  // ---------- actions ----------
  function cut(i        ) {
    const g = G[i], p = pose(g);
    g.state = "falling"; g.t = 0;
    g.fx = p.x; g.fy = p.y; g.frot = p.rot;
    g.fvx = g.om * g.len * Math.cos(g.th) * 0.8; g.fvy = -60; g.fvr = (Math.random() - 0.5) * 3;
    audio.snap();
  }
  function regenerate(i        ) {
    const g = G[i];
    g.state = "regrow"; g.t = 0; g.th = 0; g.om = (Math.random() - 0.5) * 1.5;
    g.face = (g.face + 1 + Math.floor(Math.random() * (FACES.length - 1))) % FACES.length;
    audio.back();
  }
  function nextFace(i        ) {
    const g = G[i];
    g.face = (g.face + 1) % FACES.length; g.wob = 1;
    if (g.word === "dangle") g.om += (Math.random() - 0.5) * 0.8;
    audio.face();
  }
  function addPointer(from        , to               , x        , y        ) {
    if (to === from) return;
    if (to !== null && P.some((p) => p.from === from && p.to === to)) return;
    P.push({ from, to, tx: x, ty: y, born: now });
    if (P.length > 28) P.splice(5, 1); // keep the first five, drop the oldest drawn ones
    audio.point();
  }
  const alive = (g       ) => g.state === "alive" || g.state === "regrow";

  // ---------- input ----------
  const pos = (e              ) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function onMove(e              ) {
    const [x, y] = pos(e);
    mouse.vx = x - mouse.x; mouse.vy = y - mouse.y; mouse.x = x; mouse.y = y;
    if (mouse.down) mouse.moved += Math.hypot(mouse.vx, mouse.vy);
    lastInput = now;
    // hover: change face on entering a letter
    const h = mouse.down ? -1 : hit(x, y);
    G.forEach((g, i) => {
      const on = i === h && lb < 0;
      if (on && !g.hover) { if (g.kind === "ch") nextFace(i); else { g.wob = 1; if (g.word === "dangle") g.om += (Math.random() - 0.5) * 0.6; } }
      g.hover = on;
    });
    // the cursor is wind for hanging letters
    if (Math.abs(mouse.vx) < 200) G.forEach((g) => {
      if (g.word !== "dangle" || !alive(g)) return;
      const p = pose(g), d = Math.hypot(x - p.x, y - p.y), R = p.b.h * WIND_RADIUS;
      if (d < R) g.om += (mouse.vx * WIND * (1 - d / R) * 60) / Math.sqrt(g.len / 100 + 1) / 60 * 6;
    });
    cv.style.cursor = h >= 0 || hitGhost(x, y) >= 0 ? "pointer" : "default";
  }
  function onDown(e              ) {
    audio.wake();
    const [x, y] = pos(e);
    mouse.x = x; mouse.y = y; mouse.down = true; mouse.moved = 0; lastInput = now;
    if (lb >= 0) { lb = -1; swallow = true; mouse.drag = -1; return; }
    swallow = false;
    mouse.drag = hit(x, y);
    cv.setPointerCapture(e.pointerId);
  }
  function onUp(e              ) {
    const [x, y] = pos(e);
    mouse.down = false; lastInput = now;
    if (swallow) { swallow = false; return; }
    const from = mouse.drag; mouse.drag = -1;
    if (from >= 0 && mouse.moved > 14) {
      const to = hit(x, y), gh = hitGhost(x, y);
      if (to >= 0) addPointer(from, to, x, y);
      else if (gh >= 0) { addPointer(from, gh, x, y); regenerate(gh); }
      else addPointer(from, null, x, y);
      return;
    }
    // a click
    const gh = hitGhost(x, y);
    if (gh >= 0) { regenerate(gh); return; }
    if (from >= 0 && G[from].word === "dangle" && alive(G[from])) cut(from);
    else if (from >= 0 && G[from].kind === "img") lb = from;   // a pinned picture opens big
    else if (from >= 0) nextFace(from);
  }
  function onKey(e               ) {
    if (e.key === "r" || e.key === "R") { build(); lb = -1; }
    if (e.key === "Escape" && lb >= 0) { lb = -1; e.stopImmediatePropagation(); }  // close only the picture, not the window around it
  }

  // ---------- demo (idle, and for ?t= keyframes) ----------
  const DEMO                         = [
    [1.2, () => { cut(2); }],                                           // n of dangle falls
    [3.0, () => { nextFace(7); nextFace(4); }],
    [4.2, () => addPointer(8, null, W * 0.64, H * 0.13)],                // i points at nothing: ?
    [5.0, () => { cut(4); }],                                           // l falls
    [6.0, () => { cut(13); }],                                          // a hanging picture falls
    [9.5, () => { regenerate(2); addPointer(6, 2, 0, 0); }],             // pointed at again: n comes back
  ];
  let demoIdx = 0;

  // ---------- step ----------
  function step(dt        ) {
    now += dt;
    if (FREEZE === null && now - lastInput > IDLE_DEMO) {
      if (demoIdx === 0) demoAt = now;
      while (demoIdx < DEMO.length && now - demoAt >= DEMO[demoIdx][0]) DEMO[demoIdx++][1]();
      if (demoIdx >= DEMO.length && now - demoAt > 16) { build(); demoIdx = 0; lastInput = now - IDLE_DEMO; demoAt = now; }
    } else if (FREEZE === null) demoIdx = 0;
    if (FREEZE !== null) while (demoIdx < DEMO.length && now >= DEMO[demoIdx][0]) DEMO[demoIdx++][1]();

    for (const g of G) {
      g.t += dt; g.wob *= Math.pow(0.02, dt);
      if (g.word === "dangle" && alive(g)) {
        const L = Math.max(40, g.len) / 300;
        g.om += (-9.8 / L) * Math.sin(g.th) * dt * 0.35;
        g.om *= Math.pow(1 - SWING_DAMP * 0.5, dt);
        g.th += g.om * dt;
        if (g.state === "regrow" && g.t > REGROW_TIME) { g.state = "alive"; g.t = 0; }
      }
      if (g.state === "falling") {
        g.fvy += GRAVITY * dt; g.fx += g.fvx * dt; g.fy += g.fvy * dt; g.frot += g.fvr * dt;
        // letters land on the research rail; pictures fall to the bottom of the window
        const b = box(g), onRail = g.kind === "ch" && g.fx > W * 0.035 && g.fx < W * 0.645;
        const floor = (onRail ? RAIL - 2 : g.kind === "img" ? H - 6 : H - 18) - b.h / 2;
        if (g.fy > floor) {
          g.fy = floor;
          if (g.fvy > 500) { g.fvy *= -0.28; g.fvx *= 0.5; g.fvr *= 0.4; audio.thud(); }
          else { g.state = "lying"; g.t = 0; g.frot = Math.max(-0.5, Math.min(0.5, g.frot % (Math.PI * 2))); }
        }
        if (g.fx < 20 || g.fx > W - 20) g.fvx *= -0.5;
      } else if (g.state === "lying" && g.t > LIE_TIME + FADE_TIME) { g.state = "gone"; g.t = 0; }
    }
  }

  // ---------- draw ----------
  function arrow(x0        , y0        , x1        , y1        , dashed         , faint = false, label         , col = INK) {
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, d = Math.hypot(x1 - x0, y1 - y0);
    const cx = mx + (y1 - y0) * 0.12, cy = my - (x1 - x0) * 0.12 + d * 0.06; // gentle hand-drawn bow
    c.save();
    c.strokeStyle = faint ? FAINT : col; c.lineWidth = LINE_W; c.setLineDash(dashed ? DASH : []);
    c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(cx, cy, x1, y1); c.stroke();
    c.setLineDash([]);
    const a = Math.atan2(y1 - cy, x1 - cx), k = 10;
    c.beginPath();
    c.moveTo(x1 - k * Math.cos(a - 0.6), y1 - k * Math.sin(a - 0.6)); c.lineTo(x1, y1);
    c.lineTo(x1 - k * Math.cos(a + 0.6), y1 - k * Math.sin(a + 0.6)); c.stroke();
    if (label) {
      // label sits nearer the target, so arrows leaving the same letter do not stack their labels
      const u = 0.68, lx = (1 - u) ** 2 * x0 + 2 * u * (1 - u) * cx + u * u * x1, ly = (1 - u) ** 2 * y0 + 2 * u * (1 - u) * cy + u * u * y1;
      c.font = `12px ${LABEL_FONT}`; c.textAlign = "center"; c.textBaseline = "middle";
      const w = c.measureText(label).width;
      c.fillStyle = PAPER; c.fillRect(lx - w / 2 - 4, ly - 8, w + 8, 16);
      c.fillStyle = faint ? "#8A8A90" : col; c.fillText(label, lx, ly);
    }
    c.restore();
  }
  // a point on the edge of a glyph's box, toward (x, y)
  function edge(p                                                       , x        , y        , pad = 10) {
    const dx = x - p.x, dy = y - p.y, sx = (p.b.w / 2 + pad) / Math.abs(dx || 1e-6), sy = (p.b.h / 2 + pad) / Math.abs(dy || 1e-6);
    const s = Math.min(sx, sy, 1);
    return [p.x + dx * s, p.y + dy * s];
  }
  function target(i        ) {
    const g = G[i];
    if (g.word === "dangle" && !alive(g)) return { ...ghost(g), dead: true };
    return { ...pose(g), dead: false };
  }
  function label(t        , x        , y        ) {
    c.font = `600 10.5px ${LABEL_FONT}`; c.textAlign = "left"; c.textBaseline = "middle"; c.fillStyle = "#5C5C58";
    (c       ).letterSpacing = "0.6px"; c.fillText(t.toUpperCase(), x, y); (c       ).letterSpacing = "0px";
  }
  function smallText(t        , x        , y        , align                  = "left", col = INK) {
    c.font = `12px ${LABEL_FONT}`; c.textAlign = align; c.textBaseline = "middle"; c.fillStyle = col; c.fillText(t, x, y);
  }

  function draw() {
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    c.fillStyle = PAPER; c.fillRect(0, 0, W, H);

    // the line everything hangs from
    const dl = G.filter((g) => g.word === "dangle");
    const tl = dl.filter((g) => g.kind === "ch");
    if (tl.length) {
      c.strokeStyle = INK; c.lineWidth = LINE_W; c.setLineDash([]);
      c.beginPath(); c.moveTo(tl[0].ax - 40, tl[0].ay); c.lineTo(tl[tl.length - 1].ax + 40, tl[0].ay); c.stroke();
      smallText("dangle (v.)  to hang loosely; to be suspended so as to sway", tl[0].ax - 40, tl[0].ay - 16);
    }
    const pl = G.filter((g) => g.word === "point");
    // the research rail and its labels
    c.strokeStyle = INK; c.lineWidth = LINE_W; c.setLineDash([]);
    c.beginPath(); c.moveTo(W * 0.035, RAIL); c.lineTo(W * 0.645, RAIL); c.stroke();
    label("inspiration · dangle", W * 0.035, RAIL - 12);
    label("inspiration · point", W * 0.4, RAIL - 12);
    label("in between · the browser on its way here", W * 0.035, H * 0.895 - H * 0.0375 - 20);
    if (pl.length) smallText("point (v.)  to direct attention toward", W * 0.8, H * 0.05, "center");
    smallText("hover · drag from anything to point · click what hangs to cut it · click ? to point at it again · click a pinned picture to open it · R reset", W - 20, H - 12, "right", "#8A8A90");

    // strings and ghosts
    for (const g of dl) {
      if (alive(g)) {
        const p = pose(g)       ;
        c.strokeStyle = INK; c.lineWidth = LINE_W; c.setLineDash([]);
        c.beginPath(); c.moveTo(g.ax, g.ay); c.lineTo(p.tx, p.ty); c.stroke();
        c.fillStyle = INK; c.beginPath(); c.arc(g.ax, g.ay, 2.5, 0, Math.PI * 2); c.fill();
      } else {
        const q = ghost(g);
        // the cut string stays, short and frayed; the place stays, dashed
        c.strokeStyle = INK; c.lineWidth = LINE_W; c.setLineDash([]);
        c.beginPath(); c.moveTo(g.ax, g.ay); c.lineTo(g.ax + 1, g.ay + 14); c.stroke();
        c.strokeStyle = GONE; c.beginPath(); c.moveTo(g.ax + 1, g.ay + 14); c.lineTo(g.ax + 3, g.ay + 26); c.stroke();
        c.fillStyle = INK; c.beginPath(); c.arc(g.ax, g.ay, 2.5, 0, Math.PI * 2); c.fill();
        c.setLineDash(DASH); c.strokeStyle = GONE;
        c.beginPath(); c.moveTo(g.ax + 3, g.ay + 32); c.lineTo(g.ax, q.y - q.b.h / 2 - 6); c.stroke();
        c.setLineDash([]); c.fillStyle = GONE;
        c.fillRect(q.x - q.b.w / 2 - 6, q.y - q.b.h / 2 - 6, q.b.w + 12, q.b.h + 12);
        c.font = `${Math.round(q.b.h * 0.35)}px ${LABEL_FONT}`; c.textAlign = "center"; c.textBaseline = "middle";
        c.fillStyle = "#FFFFFF"; c.fillText("?", q.x, q.y);
        smallText("not accessible", q.x, q.y + q.b.h / 2 + 20, "center", GONE);
      }
    }

    // pointers
    for (const p of P) {
      const a = G[p.from];
      if (!alive(a) && !(a.word === "point")) continue;
      const pa = pose(a);
      if (p.to === null) {
        const [x0, y0] = edge(pa, p.tx, p.ty);
        arrow(x0, y0, p.tx, p.ty, false, false, "point");
        c.fillStyle = GONE; c.fillRect(p.tx + 6, p.ty - 22, 34, 44);
        smallText("?", p.tx + 23, p.ty, "center", "#FFFFFF"); smallText("error/404", p.tx + 48, p.ty, "left", GONE);
        continue;
      }
      const t = target(p.to);
      const [x0, y0] = edge(pa, t.x, t.y);
      const [x1, y1] = edge(t, x0, y0, 8);
      arrow(x0, y0, x1, y1, t.dead, false, t.dead ? "dangled-point" : p.label ?? "point", t.dead ? GONE : INK);
    }
    // the arrow being drawn
    if (mouse.down && mouse.drag >= 0 && mouse.moved > 14) {
      const pa = pose(G[mouse.drag]);
      const [x0, y0] = edge(pa, mouse.x, mouse.y);
      arrow(x0, y0, mouse.x, mouse.y, false, true, "point");
    }

    // letters
    for (const g of G) {
      if (g.state === "gone") continue;
      const p = pose(g);
      let alpha = 1;
      if (g.state === "lying" && g.t > LIE_TIME) alpha = Math.max(0, 1 - (g.t - LIE_TIME) / FADE_TIME);
      c.save();
      c.globalAlpha = alpha;
      c.translate(p.x, p.y); c.rotate(p.rot);
      const lost = g.state === "falling" || g.state === "lying";
      if (g.kind === "img") {
        const w = p.b.w, h = p.b.h, im = g.img;
        if (im && im.complete && im.naturalWidth) c.drawImage(im, -w / 2, -h / 2, w, h);
        else { c.fillStyle = "#E2E2E4"; c.fillRect(-w / 2, -h / 2, w, h); }
        if (lost) { c.fillStyle = "rgba(255,45,31,.5)"; c.fillRect(-w / 2, -h / 2, w, h); }
        c.strokeStyle = lost ? GONE : INK; c.lineWidth = 1; c.setLineDash([]); c.strokeRect(-w / 2, -h / 2, w, h);
        if (g.word === "point") { c.fillStyle = INK; c.beginPath(); c.arc(0, -h / 2 - 5, 2.5, 0, Math.PI * 2); c.fill(); }
        if (g.short) { c.rotate(-p.rot); smallText(g.short, 0, h / 2 + 14, "center", "#5C5C58"); }
      } else {
        c.font = font(g); c.textAlign = "left"; c.textBaseline = "alphabetic";
        c.fillStyle = lost ? GONE : INK;
        c.fillText(g.ch, -p.b.w / 2 + p.b.l, -p.b.h / 2 + p.b.asc);
        if (g.word === "point") {
          // the pin
          c.fillStyle = INK; c.beginPath(); c.arc(0, -p.b.h / 2 - 10, 3, 0, Math.PI * 2); c.fill();
        }
        if (g.hover) {
          c.strokeStyle = INK; c.lineWidth = 1; c.setLineDash([]);
          c.strokeRect(-p.b.w / 2 - 8, -p.b.h / 2 - 8, p.b.w + 16, p.b.h + 16);
          c.rotate(-p.rot);
          smallText(FACES[g.face], 0, p.b.h / 2 + 22, "center", "#5C5C58");
        }
      }
      c.restore();
    }

    // a picture under the cursor shows itself bigger, with what it is
    const hv = G.findIndex((g) => g.hover && g.kind === "img");
    if (hv >= 0 && lb < 0 && !mouse.down) {
      const p = pose(G[hv]);
      card(G[hv], Math.min(380, W * 0.3), Math.min(300, H * 0.36), p.x, p.y - p.b.h / 2 - 14, p.y + p.b.h / 2 + 14);
    }
    if (lb >= 0) {
      c.fillStyle = "rgba(245,245,245,.94)"; c.fillRect(0, 0, W, H);
      card(G[lb], W * 0.8, H * 0.78, W / 2, -1, -1);
      smallText("click anywhere to close", W / 2, H - 14, "center", "#8A8A90");
    }
  }
  // a framed picture + caption. Above `above` (its bottom edge), or below `below` if it does not fit; centred if both are -1
  function card(g       , maxW        , maxH        , cx        , above        , below        ) {
    const im = g.img; if (!im || !im.naturalWidth) return;
    const s = Math.min(maxW / im.naturalWidth, maxH / im.naturalHeight), w = im.naturalWidth * s, h = im.naturalHeight * s;
    const pad = 8, capH = 26, bw = w + pad * 2, bh = h + pad * 2 + capH;
    let x = Math.max(10, Math.min(W - bw - 10, cx - bw / 2)), y;
    if (above < 0 && below < 0) y = (H - bh) / 2;
    else y = above - bh > 10 ? above - bh : Math.min(H - bh - 10, below);
    c.fillStyle = "#9E9D97"; c.fillRect(x + 5, y + 5, bw, bh);
    c.fillStyle = "#FFFFFF"; c.fillRect(x, y, bw, bh);
    c.strokeStyle = INK; c.lineWidth = 1.5; c.setLineDash([]); c.strokeRect(x, y, bw, bh);
    c.drawImage(im, x + pad, y + pad, w, h);
    smallText(g.cap || "", x + pad, y + pad + h + capH / 2 + 1, "left", INK);
  }

  // ---------- run ----------
  resize();
  const ro = new ResizeObserver(() => { if (cv.clientWidth !== W || cv.clientHeight !== H) resize(); });
  ro.observe(cv);
  cv.addEventListener("pointermove", onMove);
  cv.addEventListener("pointerdown", onDown);
  cv.addEventListener("pointerup", onUp);
  window.addEventListener("keydown", onKey, true);

  let raf = 0, last = performance.now(), simDone = false;
  const loop = (ts        ) => {
    if (FREEZE !== null) {
      // pre-simulate to the requested time, then hold still (keep drawing so fonts can arrive)
      if (!simDone && fontsReady) { build(); now = 0; demoIdx = 0; while (now < FREEZE) step(1 / 120); simDone = true; }
    } else step(Math.min(0.033, (ts - last) / 1000));
    last = ts;
    draw();
    // headless capture may stop rAF; in ?t= mode a timer keeps redrawing
    if (FREEZE !== null) raf = window.setTimeout(() => loop(performance.now()), 50)                     ;
    else raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);

  return () => {
    cancelAnimationFrame(raf); clearTimeout(raf);
    ro.disconnect();
    window.removeEventListener("keydown", onKey, true);
    cv.removeEventListener("pointermove", onMove);
    cv.removeEventListener("pointerdown", onDown);
    cv.removeEventListener("pointerup", onUp);
  };
}


window.mountDanglePoint = mountDanglePoint;
})();
