// The canvas animation loop. The renderer is kept out of Lustre's virtual DOM:
// Gleam computes the full curve of every path once (whenever the code or
// `shape_slider` changes) and pushes it here via `setDrawing`. A single
// requestAnimationFrame loop owns the clock and, each frame, reveals a growing
// prefix of the precomputed points straight to the 2D context. So per frame
// there is no geometry work and no vdom diffing — just canvas strokes — which
// is what lets many paths animate at high frames per second.
//
// Values cross the Gleam/JS boundary directly — no JSON: a Gleam record arrives
// as an object with named fields, and a Gleam list is iterable.


let canvas = null;
let ctx = null;
// Mouse position in the same world coordinates as Point: (0, 0) is the canvas
// center, and both axes run from -500 to 500. y grows downward. The evaluator
// reads these for the names mx and my, which always mean the mouse.
let mouseX = 0;
let mouseY = 0;
// Latest pointer position, sampled by the animation loop. The loop reports it
// only when it differs from the position the app last grew a drawing from.
let pointerX = 0;
let pointerY = 0;
let mouseCallback = null;
// The app shows a Drop button once the reveal has finished. Physics then owns
// the canvas until the next drawing replaces it.
let readyCallback = null;
let fallReady = false;
let readyNotice = 0;
let falling = false;
let bodies = [];
let dragging = null;
// Walls close the canvas only when the whole drawing starts inside it.
let boxWalls = false;
// { paths: [{ pts: Float64Array [x0,y0,...], thickness, color, start, end }] }
let drawing = null;
let rate = 1; // a multiple of normal speed; negative plays the drawing backward
let clock = 0; // the drawing's time, in tenths of a second, in [0, endClock]
let lastTs = 0;
let running = false;
let framesWithoutCanvas = 0;

const TENTHS_PER_SECOND = 10;
// How many frames (about 10 seconds' worth) to wait for the canvas to appear
// before reporting that it hasn't.
const MAX_FRAMES_WITHOUT_CANVAS = 600;

// Replace the drawing being animated. `pathList` is the List(RenderPath) built
// by render.gleam; each path's points are packed into a flat Float64Array so
// the per-frame draw loop touches only contiguous numbers.
export function setDrawing(pathList) {
  const paths = [];
  for (const p of pathList) {
    const flat = [];
    for (const q of p.points) flat.push(q.x, q.y);
    paths.push({
      pts: new Float64Array(flat),
      thickness: p.thickness,
      color: p.color,
      start: p.start,
      end: p.end,
    });
  }
  // Keep the current clock across drawing swaps: dragging the shape slider on an
  // already-finished drawing shows the new shape complete, rather than restarting.
  // `endClock` is the moment the last path finishes drawing, past which the frame
  // loop holds time still (see frame).
  drawing = { paths, endClock: drawingEndClock(paths) };
  stopFall();
  if (!running) {
    running = true;
    lastTs = performance.now();
    requestAnimationFrame(frame);
  }
}

// The clock at which every path has fully drawn — the largest per-path finish
// time (u = 1). A path finishes at its `end` time, or right at `start` when it
// has no positive duration (end ≤ start, an instant path). An empty drawing
// has nothing to finish, so time runs on unbounded (Infinity).
function drawingEndClock(paths) {
  let end = Infinity;
  for (const p of paths) {
    const finish = Math.max(p.start, p.end);
    end = end === Infinity ? finish : Math.max(end, finish);
  }
  return end;
}

export function setSpeed(r) {
  rate = r;
}

// Jump the animation back to the start (empty canvas).
export function resetClock() {
  clock = 0;
  stopFall();
}

function frame(ts) {
  // Cap dt so a backgrounded/paused tab can't jump the clock far ahead.
  const dt = Math.min((ts - lastTs) / 1000, 0.1);
  lastTs = ts;
  // The clock runs forward, each path drawing in over its window and then
  // staying; there is no loop back to an empty canvas. It is bounded at both
  // ends: reverse rewinds only as far as the start (0), and forward stops the
  // instant the last path has fully drawn (endClock), so time never runs on past
  // a finished drawing.
  clock += dt * rate * TENTHS_PER_SECOND;
  if (!falling) clock = clamp(clock, 0, drawing.endClock);
  if (falling) {
    // The pointer drags a body instead of re-running the drawing.
    stepBodies(Math.min(dt, 0.05));
    renderBodies();
  } else {
    // Every frame, not only when a pointer event happens to land. A move replants
    // a reset-on-move drawing; the callback reads mx and my, so publish them first.
    if (mouseCallback && (pointerX !== mouseX || pointerY !== mouseY)) {
      mouseX = pointerX;
      mouseY = pointerY;
      mouseCallback(mouseX, mouseY);
    }
    const done =
      drawing.paths.length > 0 &&
      Number.isFinite(drawing.endClock) &&
      clock >= drawing.endClock - 1e-4;
    setFallReady(done);
    render();
  }
  requestAnimationFrame(frame);
}

// Match the backing store to the element's CSS size (× device pixel ratio) so
// the drawing stays crisp; only touched when the size actually changes.
function ensureSize() {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.round(canvas.clientWidth * dpr);
  const h = Math.round(canvas.clientHeight * dpr);
  if (w > 0 && h > 0 && (canvas.width !== w || canvas.height !== h)) {
    canvas.width = w;
    canvas.height = h;
  }
}

// Find the page's canvas, which Lustre can add to the page after the first drawing
// arrives. Returns whether it is there.
function findCanvas() {
  const el = document.getElementById("animation-canvas");
  if (!el) {
    framesWithoutCanvas += 1;
    if (framesWithoutCanvas === MAX_FRAMES_WITHOUT_CANVAS) {
      console.error('The page has no <canvas id="animation-canvas"> element to draw on.');
    }
    return false;
  }
  if (el !== canvas) {
    canvas = el;
    ctx = canvas.getContext("2d");
    bindMouse();
  }
  return true;
}

export function setMouse(x, y) {
  mouseX = x;
  mouseY = y;
}

export function mouseXValue() {
  return mouseX;
}

export function mouseYValue() {
  return mouseY;
}

// 0 keeps a drawing that reads `follow` in the center. 1 plants it on the mouse.
let follow = 0;

export function setFollow(value) {
  follow = value;
}

export function followValue() {
  return follow;
}

// `callback(x, y)` runs from the animation loop when the pointer has moved,
// in world coordinates. The app re-runs the drawing from that.
export function watchMouse(callback) {
  mouseCallback = callback;
  bindMouse();
}

// `callback(ready)` runs when the reveal finishes or is replaced. The app uses
// that to show or hide the Drop button.
export function watchReady(callback) {
  readyCallback = callback;
}

function setFallReady(ready) {
  if (fallReady === ready) return;
  fallReady = ready;
  const token = ++readyNotice;
  // Notify after the current event so this isn't nested inside a Lustre update.
  queueMicrotask(() => {
    if (token !== readyNotice || !readyCallback) return;
    readyCallback(fallReady);
  });
}

function stopFall() {
  falling = false;
  bodies = [];
  dragging = null;
  boxWalls = false;
  setFallReady(false);
  if (canvas) canvas.style.cursor = "crosshair";
}

// Turn the finished drawing into rigid bodies. Gleam already hid the button.
export function dropBodies() {
  if (!drawing || drawing.paths.length === 0 || !Number.isFinite(drawing.endClock)) return;
  bodies = weldBodies(drawing.paths);
  boxWalls = drawingFitsBox(drawing.paths);
  dragging = null;
  falling = true;
  fallReady = false;
  // Drop the pending "show the button" notice. The click already hid it.
  readyNotice++;
}

function bindMouse() {
  if (!canvas || canvas.dataset.mouseBound === "1") return;
  canvas.dataset.mouseBound = "1";
  canvas.addEventListener("pointermove", (ev) => {
    const pos = eventWorld(ev);
    if (!pos) return;
    pointerX = pos[0];
    pointerY = pos[1];
    if (!falling || dragging) return;
    canvas.style.cursor = pickBody(pointerX, pointerY) ? "grab" : "crosshair";
  });
  canvas.addEventListener("pointerdown", (ev) => {
    if (!falling || ev.button !== 0) return;
    const pos = eventWorld(ev);
    if (!pos) return;
    const body = pickBody(pos[0], pos[1]);
    if (!body) return;
    ev.preventDefault();
    canvas.setPointerCapture(ev.pointerId);
    const [lx, ly] = toLocal(body, pos[0], pos[1]);
    body.grabLx = lx;
    body.grabLy = ly;
    body.held = true;
    body.samples = [{ t: performance.now(), x: body.cx, y: body.cy }];
    dragging = body;
    pointerX = pos[0];
    pointerY = pos[1];
    canvas.style.cursor = "grabbing";
  });
  canvas.addEventListener("pointerup", (ev) => releaseDrag(ev));
  canvas.addEventListener("pointercancel", (ev) => releaseDrag(ev));
}

function eventWorld(ev) {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  return [
    Math.round(((ev.clientX - rect.left) / rect.width) * 1000 - 500),
    Math.round(((ev.clientY - rect.top) / rect.height) * 1000 - 500),
  ];
}

function render() {
  if (!findCanvas()) return;
  ensureSize();
  const w = canvas.width;
  const h = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  // Draw functions work in a 0..1000 world centred on the origin: scale it to
  // fill the canvas and translate (0, 0) to the middle, so positive coordinates
  // run toward the bottom-right corner.
  ctx.setTransform(w / 1000, 0, 0, h / 1000, w / 2, h / 2);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const p of drawing.paths) {
    // Each path is revealed by a parameter u ∈ [0, 1] that advances at a steady
    // rate. A path is complete once u reaches 1.
    const u = penU(p);
    // `u` clamps to 0 both before a path starts and at the very instant it
    // does, so it can't tell "not yet" from "just begun". Gate on the start
    // time instead, so a just-begun path is shown at rest at u = 0
    // rather than staying hidden until the clock advances.
    if (clock >= p.start) {
      drawUpToU(p, u);
    }
  }
}

// How much of a path is revealed now: its parameter u ∈ [0, 1], advancing
// linearly from its start time to its end time — 0 before it starts, 1 once
// done. A path with no positive duration (end ≤ start) appears complete the
// moment it starts.
function penU(p) {
  const duration = p.end - p.start;
  if (duration <= 0) return clock >= p.start ? 1 : 0;
  const u = (clock - p.start) / duration;
  return u < 0 ? 0 : u > 1 ? 1 : u;
}

function clamp(x, lo, hi) {
  return x < lo ? lo : x > hi ? hi : x;
}

// Stroke the first `u` fraction of a path's polyline, interpolating the final
// partial segment so the curve reveals smoothly rather than a vertex at a time.
function drawUpToU(p, u) {
  const pts = p.pts;
  const count = pts.length / 2;
  if (count < 2) return;
  const segs = count - 1;
  const f = u * segs;
  const k = Math.min(segs, Math.floor(f));
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 1; i <= k; i++) ctx.lineTo(pts[2 * i], pts[2 * i + 1]);
  const frac = f - k;
  if (k < segs && frac > 0) {
    const ax = pts[2 * k];
    const ay = pts[2 * k + 1];
    const bx = pts[2 * k + 2];
    const by = pts[2 * k + 3];
    ctx.lineTo(ax + (bx - ax) * frac, ay + (by - ay) * frac);
  }
  ctx.lineWidth = p.thickness;
  ctx.strokeStyle = p.color;
  ctx.stroke();
}

// ── Free bodies ───────────────────────────────────────────────────────────────
//
// Lines that meet at an endpoint are one rigid body, so a joint does not pull
// apart. Balls bounce off each other and off boxes, and boxes bounce off
// boxes. Gravity pulls +y (down). The ground is always a floor. The other
// three edges are walls only when every point of the drawing starts inside
// the canvas; a drawing that already sticks out is not boxed in. Dragging a
// body and letting go keeps the average velocity of that drag.

const GRAVITY = 1600;
const BOX = 500;
const GROUND = BOX;
const RESTITUTION = 0.32;
const BALL_RESTITUTION = 0.55;
const FRICTION = 0.55;
const GRAB_REACH = 36;
// Endpoints this close are the same joint.
const JOIN = 1.5;

function weldBodies(paths) {
  const strokes = [];
  for (const path of paths) {
    if (!path.pts || path.pts.length < 4) continue;
    strokes.push({ pts: path.pts, thickness: path.thickness, color: path.color });
  }
  const n = strokes.length;
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (i) => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  const ends = strokes.map((stroke) => {
    const last = stroke.pts.length;
    return [
      [stroke.pts[0], stroke.pts[1]],
      [stroke.pts[last - 2], stroke.pts[last - 1]],
    ];
  });
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (endsMeet(ends[i], ends[j])) parent[find(i)] = find(j);
    }
  }
  const groups = new Map();
  for (let i = 0; i < n; i++) {
    const root = find(i);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(strokes[i]);
  }
  return [...groups.values()].map(bodyFromStrokes);
}

function endsMeet(a, b) {
  for (const p of a) {
    for (const q of b) {
      if (Math.hypot(p[0] - q[0], p[1] - q[1]) <= JOIN) return true;
    }
  }
  return false;
}

function bodyFromStrokes(strokes) {
  const seen = new Set();
  let sx = 0;
  let sy = 0;
  let count = 0;
  for (const stroke of strokes) {
    for (let i = 0; i < stroke.pts.length; i += 2) {
      const key = `${Math.round(stroke.pts[i])},${Math.round(stroke.pts[i + 1])}`;
      if (seen.has(key)) continue;
      seen.add(key);
      sx += stroke.pts[i];
      sy += stroke.pts[i + 1];
      count++;
    }
  }
  const cx = sx / count;
  const cy = sy / count;
  let reach = 1;
  let mass = 0;
  let minR = Infinity;
  let maxR = 0;
  let thick = 0;
  const localStrokes = strokes.map((stroke) => {
    const local = new Float64Array(stroke.pts.length);
    let length = 0;
    for (let i = 0; i < stroke.pts.length; i += 2) {
      const lx = stroke.pts[i] - cx;
      const ly = stroke.pts[i + 1] - cy;
      local[i] = lx;
      local[i + 1] = ly;
      reach = Math.max(reach, lx * lx + ly * ly);
      if (i > 0) {
        length += Math.hypot(lx - local[i - 2], ly - local[i - 1]);
      }
    }
    thick = Math.max(thick, stroke.thickness);
    mass += Math.max(length, 8) * Math.max(stroke.thickness, 1);
    for (let i = 0; i < local.length; i += 2) {
      const r = Math.hypot(local[i], local[i + 1]);
      minR = Math.min(minR, r);
      maxR = Math.max(maxR, r);
    }
    return { local, thickness: stroke.thickness, color: stroke.color };
  });
  const unique = [];
  const seenLocal = new Set();
  for (const stroke of localStrokes) {
    for (let i = 0; i < stroke.local.length; i += 2) {
      const key = `${Math.round(stroke.local[i])},${Math.round(stroke.local[i + 1])}`;
      if (seenLocal.has(key)) continue;
      seenLocal.add(key);
      unique.push({ x: stroke.local[i], y: stroke.local[i + 1] });
    }
  }
  const hullPts = convexHull(unique);
  const hull = new Float64Array(hullPts.length * 2);
  for (let i = 0; i < hullPts.length; i++) {
    hull[2 * i] = hullPts[i].x;
    hull[2 * i + 1] = hullPts[i].y;
  }
  // A ring of many points at one radius is a ball. A square has four corners,
  // all the same distance from the center, so the radius test alone is not enough.
  const round = unique.length >= 8 && maxR > 0 && maxR - minR <= Math.max(2, maxR * 0.25);
  const box = !round && hullPts.length === 4;
  return {
    cx,
    cy,
    angle: 0,
    vx: 0,
    vy: 0,
    omega: (Math.random() - 0.5) * 0.8,
    strokes: localStrokes,
    mass: Math.max(mass, 8),
    inertia: Math.max((Math.max(mass, 8) * reach) / 3, 1),
    round,
    box,
    hull,
    thick,
    radius: maxR + thick / 2,
    held: false,
    grabLx: 0,
    grabLy: 0,
    samples: [],
  };
}

function worldOf(body, lx, ly) {
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  return [body.cx + lx * c - ly * s, body.cy + lx * s + ly * c];
}

function toLocal(body, wx, wy) {
  const dx = wx - body.cx;
  const dy = wy - body.cy;
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  return [dx * c + dy * s, -dx * s + dy * c];
}

function pickBody(wx, wy) {
  for (let i = bodies.length - 1; i >= 0; i--) {
    const body = bodies[i];
    for (const stroke of body.strokes) {
      const count = stroke.local.length / 2;
      const reach = GRAB_REACH + stroke.thickness;
      for (let s = 0; s < count - 1; s++) {
        const [ax, ay] = worldOf(body, stroke.local[2 * s], stroke.local[2 * s + 1]);
        const [bx, by] = worldOf(body, stroke.local[2 * s + 2], stroke.local[2 * s + 3]);
        if (distToSegment(wx, wy, ax, ay, bx, by) <= reach) return body;
      }
    }
  }
  return null;
}

function distToSegment(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const len2 = abx * abx + aby * aby;
  let t = len2 > 0 ? ((px - ax) * abx + (py - ay) * aby) / len2 : 0;
  t = clamp(t, 0, 1);
  const qx = ax + abx * t;
  const qy = ay + aby * t;
  return Math.hypot(px - qx, py - qy);
}

function releaseDrag() {
  const body = dragging;
  if (!body) return;
  const now = performance.now();
  const recent = body.samples.filter((sample) => now - sample.t <= 150);
  const seq = recent.length >= 2 ? recent : body.samples;
  if (seq.length >= 2) {
    const first = seq[0];
    const last = seq[seq.length - 1];
    const dt = Math.max((last.t - first.t) / 1000, 0.016);
    body.vx = clamp((last.x - first.x) / dt, -2200, 2200);
    body.vy = clamp((last.y - first.y) / dt, -2200, 2200);
  }
  body.held = false;
  body.samples = [];
  dragging = null;
  if (canvas) canvas.style.cursor = "grab";
}

function drawingFitsBox(paths) {
  for (const path of paths) {
    const pts = path.pts;
    if (!pts) continue;
    for (let i = 0; i < pts.length; i += 2) {
      if (pts[i] < -BOX || pts[i] > BOX || pts[i + 1] < -BOX || pts[i + 1] > BOX) {
        return false;
      }
    }
  }
  return true;
}

function stepBodies(dt) {
  for (const body of bodies) {
    if (body.held) {
      const [gx, gy] = worldOf(body, body.grabLx, body.grabLy);
      body.cx += pointerX - gx;
      body.cy += pointerY - gy;
      contain(body);
      body.samples.push({ t: performance.now(), x: body.cx, y: body.cy });
      if (body.samples.length > 24) body.samples.shift();
      continue;
    }
    body.vy += GRAVITY * dt;
    body.cx += body.vx * dt;
    body.cy += body.vy * dt;
    body.angle += body.omega * dt;
    body.vx *= Math.exp(-0.12 * dt);
    body.omega *= Math.exp(-0.2 * dt);
  }
  // A few passes so a pile separates and then meets the walls.
  for (let pass = 0; pass < 8; pass++) {
    collideBodies();
    for (const body of bodies) contain(body);
  }
}

function contain(body) {
  if (body.round) {
    if (boxWalls) collideCircleBox(body);
    else collideCircleGround(body);
  } else if (boxWalls) {
    collideGround(body);
    collideVerticalWall(body, -1, -BOX);
    collideVerticalWall(body, 1, BOX);
    collideTop(body);
  } else {
    collideGround(body);
  }
}

// Balls push balls, balls push boxes, and boxes push boxes. A body being
// dragged does not get moved, but it still shoves the others.
function collideBodies() {
  for (let i = 0; i < bodies.length; i++) {
    const a = bodies[i];
    for (let j = i + 1; j < bodies.length; j++) {
      const b = bodies[j];
      if (a.round && b.round) collideBalls(a, b);
      else if (a.round && b.box) collideCircleHull(a, b);
      else if (b.round && a.box) collideCircleHull(b, a);
      else if (a.box && b.box) collideHulls(a, b);
    }
  }
}

function collideBalls(a, b) {
  let dx = b.cx - a.cx;
  let dy = b.cy - a.cy;
  let dist = Math.hypot(dx, dy);
  const minDist = a.radius + b.radius;
  if (dist >= minDist) return;
  if (dist < 0.001) {
    dx = 1;
    dy = 0;
    dist = 1;
  }
  const nx = dx / dist;
  const ny = dy / dist;
  const pen = minDist - dist;
  const invA = a.held ? 0 : 1 / a.mass;
  const invB = b.held ? 0 : 1 / b.mass;
  const inv = invA + invB;
  if (inv === 0) return;
  a.cx -= nx * pen * (invA / inv);
  a.cy -= ny * pen * (invA / inv);
  b.cx += nx * pen * (invB / inv);
  b.cy += ny * pen * (invB / inv);
  const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rv >= 0) return;
  const impulse = (-(1 + BALL_RESTITUTION) * rv) / inv;
  a.vx -= impulse * nx * invA;
  a.vy -= impulse * ny * invA;
  b.vx += impulse * nx * invB;
  b.vy += impulse * ny * invB;
}

// nx, ny is the direction the first body is pushed. px, py is the contact.
function resolve(a, b, nx, ny, pen, px, py) {
  if (pen <= 0) return;
  const invA = a.held ? 0 : 1 / a.mass;
  const invB = b.held ? 0 : 1 / b.mass;
  const invPos = invA + invB;
  if (invPos === 0) return;
  a.cx += nx * pen * (invA / invPos);
  a.cy += ny * pen * (invA / invPos);
  b.cx -= nx * pen * (invB / invPos);
  b.cy -= ny * pen * (invB / invPos);
  const rax = px - a.cx;
  const ray = py - a.cy;
  const rbx = px - b.cx;
  const rby = py - b.cy;
  const raN = rax * ny - ray * nx;
  const rbN = rbx * ny - rby * nx;
  const invIA = a.held ? 0 : (raN * raN) / a.inertia;
  const invIB = b.held ? 0 : (rbN * rbN) / b.inertia;
  const inv = invA + invB + invIA + invIB;
  if (inv === 0) return;
  const vax = a.vx - a.omega * ray;
  const vay = a.vy + a.omega * rax;
  const vbx = b.vx - b.omega * rby;
  const vby = b.vy + b.omega * rbx;
  const rv = (vax - vbx) * nx + (vay - vby) * ny;
  if (rv >= 0) return;
  const impulse = (-(1 + BALL_RESTITUTION) * rv) / inv;
  if (!a.held) {
    a.vx += impulse * nx * invA;
    a.vy += impulse * ny * invA;
    a.omega += (impulse * raN) / a.inertia;
  }
  if (!b.held) {
    b.vx -= impulse * nx * invB;
    b.vy -= impulse * ny * invB;
    b.omega -= (impulse * rbN) / b.inertia;
  }
}

function worldHull(body) {
  const out = new Float64Array(body.hull.length);
  for (let i = 0; i < body.hull.length; i += 2) {
    const [x, y] = worldOf(body, body.hull[i], body.hull[i + 1]);
    out[i] = x;
    out[i + 1] = y;
  }
  return out;
}

function collideCircleHull(ball, box) {
  const poly = worldHull(box);
  const count = poly.length / 2;
  const cx = ball.cx;
  const cy = ball.cy;
  const pad = ball.radius + box.thick / 2;
  let inside = true;
  let exitPen = Infinity;
  let exitNx = 0;
  let exitNy = -1;
  let closest = Infinity;
  let qx = cx;
  let qy = cy;
  let cnx = 0;
  let cny = -1;
  for (let i = 0; i < count; i++) {
    const ax = poly[2 * i];
    const ay = poly[2 * i + 1];
    const j = (i + 1) % count;
    const bx = poly[2 * j];
    const by = poly[2 * j + 1];
    const ex = bx - ax;
    const ey = by - ay;
    const len = Math.hypot(ex, ey);
    if (len < 1e-6) continue;
    let nx = ey / len;
    let ny = -ex / len;
    const mx = (ax + bx) / 2 - box.cx;
    const my = (ay + by) / 2 - box.cy;
    if (nx * mx + ny * my < 0) {
      nx = -nx;
      ny = -ny;
    }
    const signed = (cx - ax) * nx + (cy - ay) * ny;
    if (signed < 0) {
      if (-signed < exitPen) {
        exitPen = -signed;
        exitNx = nx;
        exitNy = ny;
      }
    } else {
      inside = false;
    }
    const len2 = len * len;
    let t = ((cx - ax) * ex + (cy - ay) * ey) / len2;
    t = clamp(t, 0, 1);
    const px = ax + ex * t;
    const py = ay + ey * t;
    const d = Math.hypot(cx - px, cy - py);
    if (d < closest) {
      closest = d;
      qx = px;
      qy = py;
      cnx = nx;
      cny = ny;
    }
  }
  if (inside) {
    resolve(ball, box, exitNx, exitNy, exitPen + pad, qx, qy);
    return;
  }
  if (closest >= pad) return;
  let nx = cnx;
  let ny = cny;
  if (closest >= 1e-4) {
    nx = (cx - qx) / closest;
    ny = (cy - qy) / closest;
  }
  resolve(ball, box, nx, ny, pad - closest, qx, qy);
}

function collideHulls(a, b) {
  const pa = worldHull(a);
  const pb = worldHull(b);
  const pad = a.thick / 2 + b.thick / 2;
  let minPen = Infinity;
  let nx = 0;
  let ny = 1;
  if (!hullAxes(pa, pb, a, b, true, pad, (pen, x, y) => {
    if (pen < minPen) {
      minPen = pen;
      nx = x;
      ny = y;
    }
  })) return;
  if (!hullAxes(pb, pa, b, a, false, pad, (pen, x, y) => {
    if (pen < minPen) {
      minPen = pen;
      nx = x;
      ny = y;
    }
  })) return;
  if (minPen === Infinity) return;
  // nx points from a toward b. Push a the other way.
  const [sx, sy] = supportPoint(pa, nx, ny);
  const [tx, ty] = supportPoint(pb, -nx, -ny);
  resolve(a, b, -nx, -ny, minPen, (sx + tx) / 2, (sy + ty) / 2);
}

// Outward edges of `owner`. The normal passed to `keep` points from the
// caller’s body a toward body b. Returns false when the shapes are apart.
function hullAxes(owner, other, ownerBody, otherBody, ownerIsA, pad, keep) {
  const count = owner.length / 2;
  for (let i = 0; i < count; i++) {
    const ax = owner[2 * i];
    const ay = owner[2 * i + 1];
    const j = (i + 1) % count;
    const bx = owner[2 * j];
    const by = owner[2 * j + 1];
    const ex = bx - ax;
    const ey = by - ay;
    const len = Math.hypot(ex, ey);
    if (len < 1e-6) continue;
    let nx = ey / len;
    let ny = -ex / len;
    const mx = (ax + bx) / 2 - ownerBody.cx;
    const my = (ay + by) / 2 - ownerBody.cy;
    if (nx * mx + ny * my < 0) {
      nx = -nx;
      ny = -ny;
    }
    const towardOther = (otherBody.cx - ownerBody.cx) * nx + (otherBody.cy - ownerBody.cy) * ny;
    if (towardOther < 0) {
      nx = -nx;
      ny = -ny;
    }
    if (!ownerIsA) {
      nx = -nx;
      ny = -ny;
    }
    const [amin, amax] = projectPoly(owner, nx, ny);
    const [bmin, bmax] = projectPoly(other, nx, ny);
    const gap = Math.max(amin, bmin) - Math.min(amax, bmax);
    const pen = pad - gap;
    if (pen <= 0) return false;
    keep(pen, nx, ny);
  }
  return true;
}

function projectPoly(poly, nx, ny) {
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < poly.length; i += 2) {
    const d = poly[i] * nx + poly[i + 1] * ny;
    min = Math.min(min, d);
    max = Math.max(max, d);
  }
  return [min, max];
}

function supportPoint(poly, nx, ny) {
  let best = -Infinity;
  let x = 0;
  let y = 0;
  for (let i = 0; i < poly.length; i += 2) {
    const d = poly[i] * nx + poly[i + 1] * ny;
    if (d > best) {
      best = d;
      x = poly[i];
      y = poly[i + 1];
    }
  }
  return [x, y];
}

function convexHull(points) {
  const pts = points.slice().sort((a, b) => a.x - b.x || a.y - b.y);
  if (pts.length <= 2) return pts;
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

function collideCircleGround(body) {
  if (body.cy + body.radius <= GROUND) return;
  body.cy = GROUND - body.radius;
  if (body.vy > 0) body.vy = body.vy < 40 ? 0 : -body.vy * RESTITUTION;
}

function collideCircleBox(body) {
  const r = body.radius;
  if (body.cx - r < -BOX) {
    body.cx = -BOX + r;
    if (body.vx < 0) body.vx = -body.vx * RESTITUTION;
  }
  if (body.cx + r > BOX) {
    body.cx = BOX - r;
    if (body.vx > 0) body.vx = -body.vx * RESTITUTION;
  }
  if (body.cy - r < -BOX) {
    body.cy = -BOX + r;
    if (body.vy < 0) body.vy = -body.vy * RESTITUTION;
  }
  collideCircleGround(body);
}

// Push the body up so its lowest point sits on the ground.
function liftOffGround(body) {
  const pen = lowest(body) - GROUND;
  if (pen > 0) body.cy -= pen;
}

function lowest(body) {
  let maxY = -Infinity;
  for (const stroke of body.strokes) {
    for (let i = 0; i < stroke.local.length; i += 2) {
      const [, y] = worldOf(body, stroke.local[i], stroke.local[i + 1]);
      if (y > maxY) maxY = y;
    }
  }
  return maxY;
}

// A non-round body meets a side wall with whichever points cross it.
// sign is -1 for the left edge and 1 for the right edge.
function collideVerticalWall(body, sign, edge) {
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  const contacts = [];
  let deepest = 0;
  for (const stroke of body.strokes) {
    for (let i = 0; i < stroke.local.length; i += 2) {
      const ox = stroke.local[i] * c - stroke.local[i + 1] * s;
      const oy = stroke.local[i] * s + stroke.local[i + 1] * c;
      const wx = body.cx + ox;
      const past = (wx - edge) * sign;
      if (past > 0) {
        contacts.push({ ox, oy });
        deepest = Math.max(deepest, past);
      }
    }
  }
  if (contacts.length === 0) return;
  body.cx -= deepest * sign;
  for (const contact of contacts) {
    const vpx = body.vx - body.omega * contact.oy;
    if (vpx * sign <= 0) continue;
    const bounce = Math.abs(vpx) < 40 ? 0 : RESTITUTION;
    const denom = 1 / body.mass + (contact.oy * contact.oy) / body.inertia;
    const impulse = ((1 + bounce) * vpx * sign) / denom;
    body.vx -= impulse * sign / body.mass;
    body.omega += (impulse * sign * contact.oy) / body.inertia;
  }
}

function collideTop(body) {
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  const contacts = [];
  let deepest = 0;
  for (const stroke of body.strokes) {
    for (let i = 0; i < stroke.local.length; i += 2) {
      const ox = stroke.local[i] * c - stroke.local[i + 1] * s;
      const oy = stroke.local[i] * s + stroke.local[i + 1] * c;
      const wy = body.cy + oy;
      if (wy < -BOX) {
        contacts.push({ ox, oy });
        deepest = Math.max(deepest, -BOX - wy);
      }
    }
  }
  if (contacts.length === 0) return;
  body.cy += deepest;
  for (const contact of contacts) {
    const vpy = body.vy + body.omega * contact.ox;
    if (vpy >= 0) continue;
    const bounce = -vpy < 40 ? 0 : RESTITUTION;
    const denom = 1 / body.mass + (contact.ox * contact.ox) / body.inertia;
    const impulse = ((1 + bounce) * -vpy) / denom;
    body.vy += impulse / body.mass;
    body.omega += (impulse * contact.ox) / body.inertia;
  }
}

// Points below the ground are the body's bottom hitbox.
function collideGround(body) {
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  const contacts = [];
  let deepest = 0;
  for (const stroke of body.strokes) {
    for (let i = 0; i < stroke.local.length; i += 2) {
      const lx = stroke.local[i];
      const ly = stroke.local[i + 1];
      const ox = lx * c - ly * s;
      const oy = lx * s + ly * c;
      const wy = body.cy + oy;
      if (wy > GROUND) {
        contacts.push({ ox, oy });
        deepest = Math.max(deepest, wy - GROUND);
      }
    }
  }
  if (contacts.length === 0) return;
  body.cy -= deepest;
  for (const contact of contacts) {
    const vpy = body.vy + body.omega * contact.ox;
    if (vpy <= 0) continue;
    const bounce = vpy < 50 ? 0 : RESTITUTION;
    const denom = 1 / body.mass + (contact.ox * contact.ox) / body.inertia;
    const impulse = ((1 + bounce) * vpy) / denom;
    body.vy -= impulse / body.mass;
    body.omega -= (impulse * contact.ox) / body.inertia;
    const vpx = body.vx - body.omega * contact.oy;
    const denomX = 1 / body.mass + (contact.oy * contact.oy) / body.inertia;
    let friction = -vpx / denomX;
    const limit = FRICTION * impulse;
    friction = clamp(friction, -limit, limit);
    body.vx += friction / body.mass;
    body.omega -= (friction * contact.oy) / body.inertia;
  }
}

function renderBodies() {
  if (!findCanvas()) return;
  ensureSize();
  const w = canvas.width;
  const h = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.setTransform(w / 1000, 0, 0, h / 1000, w / 2, h / 2);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const body of bodies) {
    for (const stroke of body.strokes) {
      const count = stroke.local.length / 2;
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const [x, y] = worldOf(body, stroke.local[2 * i], stroke.local[2 * i + 1]);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.lineWidth = stroke.thickness;
      ctx.strokeStyle = stroke.color;
      ctx.stroke();
    }
  }
}

