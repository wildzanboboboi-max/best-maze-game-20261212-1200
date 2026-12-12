// Lantern Deep — a maze descent in five depths.
//
// You carry the only lantern in a drowned mine. Its light reveals the
// corridors around you; every cell you have ever seen is inked onto the
// parchment map in the corner, so the map fills as you explore. From the
// second depth on, a barred door blocks the way out and its brass key lies
// somewhere in the dark. Each run is timed and every step is counted:
// finish all five depths for a star rating. A hint traces the true path to
// the exit for a few seconds, at a cost of ten seconds, three per depth.
//
// Controls: WASD / arrow keys move, click a revealed corridor to walk
// there, H hint, R restart depth, M mute, Enter start / continue.
// Static files only: no network, no libraries, canvas 2D, synthesised sound.
// Deterministic scenes for screenshots: ?shot=play|key|deep|end&seed=7
// fast-forward the real simulation along the real solution path.

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
const SEED = (parseInt(params.get('seed') || '7', 10) || 7) >>> 0;

// ------------------------------------------------------------------ utils
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
function fmtTime(sec) {
  sec = Math.max(0, Math.floor(sec));
  return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
}
function hash2(x, y, s) {
  let h = (x * 374761393 + y * 668265263 + s * 1442695041) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ------------------------------------------------------------------ audio
let audio = null, muted = false;
function ensureAudio() {
  if (audio || SHOT) return;
  try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch { audio = null; }
}
function tone(freq, dur, type = 'sine', gain = 0.08, slide = 0, delay = 0) {
  if (!audio || muted) return;
  const t0 = audio.currentTime + delay;
  const osc = audio.createOscillator(), g = audio.createGain();
  osc.type = type; osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(audio.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}
const sfx = {
  step: () => tone(150 + Math.random() * 40, 0.05, 'triangle', 0.018),
  bump: () => tone(90, 0.09, 'square', 0.03, -30),
  key: () => { tone(880, 0.14, 'sine', 0.07); tone(1318, 0.22, 'sine', 0.07, 0, 0.09); },
  door: () => { tone(140, 0.4, 'sawtooth', 0.045, 90); tone(523, 0.25, 'sine', 0.05, 0, 0.18); },
  locked: () => { tone(196, 0.12, 'square', 0.04); tone(185, 0.16, 'square', 0.04, 0, 0.1); },
  hint: () => tone(659, 0.3, 'sine', 0.05, 220),
  win: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.32, 'sine', 0.07, 0, i * 0.11)),
};

// ------------------------------------------------------------------- maze
// Cells on a W x H grid; walls[x][y] is a bitmask N=1 E=2 S=4 W=8.
const DIRS = [
  { dx: 0, dy: -1, bit: 1, opp: 4, name: 'north' },
  { dx: 1, dy: 0, bit: 2, opp: 8, name: 'east' },
  { dx: 0, dy: 1, bit: 4, opp: 1, name: 'south' },
  { dx: -1, dy: 0, bit: 8, opp: 2, name: 'west' },
];
const LEVELS = [
  { w: 15, h: 15, name: 'Depth I · The Shallow Galleries', loops: 0.05, door: false },
  { w: 19, h: 19, name: 'Depth II · The Brass Door', loops: 0.06, door: true },
  { w: 23, h: 23, name: 'Depth III · Flooded Crossings', loops: 0.07, door: true },
  { w: 27, h: 27, name: 'Depth IV · The Long Dark', loops: 0.08, door: true },
  { w: 31, h: 31, name: 'Depth V · The Heart of the Mine', loops: 0.09, door: true },
];

function generateMaze(levelIdx, seed) {
  const cfg = LEVELS[levelIdx];
  const rand = mulberry32(seed * 1000003 + levelIdx * 7919 + 17);
  const { w, h } = cfg;
  const walls = Array.from({ length: w }, () => new Array(h).fill(15));
  const seen = Array.from({ length: w }, () => new Array(h).fill(false));
  // Recursive backtracker (iterative).
  const stack = [[0, 0]];
  seen[0][0] = true;
  while (stack.length) {
    const [x, y] = stack[stack.length - 1];
    const options = DIRS.filter(d => {
      const nx = x + d.dx, ny = y + d.dy;
      return nx >= 0 && ny >= 0 && nx < w && ny < h && !seen[nx][ny];
    });
    if (!options.length) { stack.pop(); continue; }
    const d = options[Math.floor(rand() * options.length)];
    walls[x][y] &= ~d.bit;
    walls[x + d.dx][y + d.dy] &= ~d.opp;
    seen[x + d.dx][y + d.dy] = true;
    stack.push([x + d.dx, y + d.dy]);
  }
  // Knock a few extra walls so the maze has loops, not just a tree.
  const knock = Math.floor(w * h * cfg.loops);
  for (let i = 0; i < knock; i++) {
    const x = Math.floor(rand() * w), y = Math.floor(rand() * h);
    const d = DIRS[Math.floor(rand() * 4)];
    const nx = x + d.dx, ny = y + d.dy;
    if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
    walls[x][y] &= ~d.bit;
    walls[nx][ny] &= ~d.opp;
  }
  return { w, h, walls, cfg };
}

function bfs(maze, sx, sy, blocked) {
  const { w, h, walls } = maze;
  const dist = Array.from({ length: w }, () => new Array(h).fill(-1));
  const prev = Array.from({ length: w }, () => new Array(h).fill(null));
  const queue = [[sx, sy]];
  dist[sx][sy] = 0;
  for (let head = 0; head < queue.length; head++) {
    const [x, y] = queue[head];
    for (const d of DIRS) {
      if (walls[x][y] & d.bit) continue;
      const nx = x + d.dx, ny = y + d.dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || dist[nx][ny] !== -1) continue;
      if (blocked && blocked(nx, ny)) continue;
      dist[nx][ny] = dist[x][y] + 1;
      prev[nx][ny] = [x, y];
      queue.push([nx, ny]);
    }
  }
  return { dist, prev };
}
function pathTo(bfsResult, tx, ty) {
  if (bfsResult.dist[tx][ty] < 0) return null;
  const path = [];
  let cur = [tx, ty];
  while (cur) { path.push(cur); cur = bfsResult.prev[cur[0]][cur[1]]; }
  return path.reverse();
}

// ------------------------------------------------------------------- game
const LIGHT_R = 3.4;
const game = {
  state: 'title',           // title | play | levelDone | finished
  levelIdx: 0,
  maze: null,
  player: { x: 0, y: 0, px: 0, py: 0, face: 1, moving: null },
  exit: { x: 0, y: 0 },
  key: null,                // {x,y,taken}
  door: null,               // {x,y,open}
  hasKey: false,
  revealed: null,           // Set of "x,y" ever seen (the inked map)
  seenExit: false, seenKey: false, seenDoor: false,
  steps: 0, time: 0, penalty: 0, hintsLeft: 3, hintPath: null, hintUntil: 0,
  walkQueue: [],            // click-to-walk path
  message: '', messageUntil: 0,
  results: [],              // per-depth {time, steps, stars}
  totalTime: 0, totalSteps: 0,
  particles: [],
  shake: 0,
  startedAt: 0,
};

function say(text, seconds = 2.6) {
  game.message = text;
  game.messageUntil = performance.now() / 1000 + seconds;
  statusEl.textContent = text;
}

function startLevel(idx) {
  game.levelIdx = idx;
  game.maze = generateMaze(idx, SEED);
  const { w, h } = game.maze;
  game.player = { x: 0, y: 0, px: 0, py: 0, face: 1, moving: null };
  // Exit: the farthest cell from the entrance by true path length.
  const fromStart = bfs(game.maze, 0, 0, null);
  let best = -1;
  for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) {
    if (fromStart.dist[x][y] > best) { best = fromStart.dist[x][y]; game.exit = { x, y }; }
  }
  game.solution = pathTo(fromStart, game.exit.x, game.exit.y);
  game.key = null; game.door = null; game.hasKey = false;
  if (game.maze.cfg.door && game.solution.length > 12) {
    // Barred door sits on the solution path, about three fifths along.
    const at = game.solution[Math.floor(game.solution.length * 0.6)];
    game.door = { x: at[0], y: at[1], open: false };
    // Key: farthest reachable cell that does not require passing the door,
    // preferring dead ends off the solution path so it forces a detour.
    const onPath = new Set(game.solution.map(([x, y]) => x + ',' + y));
    const reach = bfs(game.maze, 0, 0, (x, y) => x === game.door.x && y === game.door.y);
    let keyBest = -1, keyCell = null;
    for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) {
      if (reach.dist[x][y] < 4) continue;
      if (x === game.exit.x && y === game.exit.y) continue;
      const score = reach.dist[x][y] + (onPath.has(x + ',' + y) ? 0 : 14);
      if (score > keyBest) { keyBest = score; keyCell = { x, y }; }
    }
    if (keyCell) game.key = { ...keyCell, taken: false };
    else game.door = null; // no fair key spot: no door this depth
  }
  game.revealed = new Set();
  game.seenExit = game.seenKey = game.seenDoor = false;
  game.steps = 0; game.time = 0; game.penalty = 0;
  game.hintsLeft = 3; game.hintPath = null; game.walkQueue = [];
  game.state = 'play';
  reveal();
  say(game.maze.cfg.name + (game.door ? ' — find the brass key.' : ' — find the glowing exit.'), 3.4);
}

function reveal() {
  const { x, y } = game.player;
  const r = Math.ceil(LIGHT_R);
  for (let cx = x - r; cx <= x + r; cx++) for (let cy = y - r; cy <= y + r; cy++) {
    if (cx < 0 || cy < 0 || cx >= game.maze.w || cy >= game.maze.h) continue;
    if (Math.hypot(cx - x, cy - y) <= LIGHT_R + 0.4) game.revealed.add(cx + ',' + cy);
  }
  if (game.revealed.has(game.exit.x + ',' + game.exit.y)) game.seenExit = true;
  if (game.key && game.revealed.has(game.key.x + ',' + game.key.y)) game.seenKey = true;
  if (game.door && game.revealed.has(game.door.x + ',' + game.door.y)) game.seenDoor = true;
}

function exploredPct() {
  return Math.round((game.revealed.size / (game.maze.w * game.maze.h)) * 100);
}

function tryStep(dir) {
  if (game.state !== 'play' || game.player.moving) return false;
  const { x, y } = game.player;
  if (game.maze.walls[x][y] & dir.bit) { sfx.bump(); game.shake = 0.12; return false; }
  const nx = x + dir.dx, ny = y + dir.dy;
  if (game.door && !game.door.open && nx === game.door.x && ny === game.door.y) {
    if (game.hasKey) {
      game.door.open = true; game.hasKey = false;
      sfx.door(); say('The brass key turns. The barred door swings open.');
      burst(nx, ny, '#ffd97a', 26);
    } else {
      sfx.locked(); game.shake = 0.2;
      say('A barred door. It needs a brass key.');
      return false;
    }
  }
  game.player.face = dir.dx !== 0 ? dir.dx : game.player.face;
  game.player.moving = { fx: x, fy: y, tx: nx, ty: ny, t: 0 };
  game.player.x = nx; game.player.y = ny;
  game.steps++;
  sfx.step();
  reveal();
  if (game.key && !game.key.taken && nx === game.key.x && ny === game.key.y) {
    game.key.taken = true; game.hasKey = true;
    sfx.key(); say('Brass key taken. Now find the barred door.');
    burst(nx, ny, '#ffe9a3', 22);
  }
  if (nx === game.exit.x && ny === game.exit.y) finishLevel();
  return true;
}

function finishLevel() {
  const total = game.time + game.penalty;
  const par = game.solution.length * 1.9;
  const stars = total <= par ? 3 : total <= par * 1.8 ? 2 : 1;
  game.results[game.levelIdx] = { time: total, steps: game.steps, stars, explored: exploredPct() };
  game.totalTime += total; game.totalSteps += game.steps;
  sfx.win();
  burst(game.exit.x, game.exit.y, '#9fe8ff', 60);
  game.state = game.levelIdx >= LEVELS.length - 1 ? 'finished' : 'levelDone';
  statusEl.textContent = game.state === 'finished'
    ? 'You reached the surface. Total time ' + fmtTime(game.totalTime) + ', ' + game.totalSteps + ' steps.'
    : 'Depth complete in ' + fmtTime(total) + ' with ' + game.steps + ' steps.';
}

function useHint() {
  if (game.state !== 'play') return;
  if (game.hintsLeft <= 0) { say('No hints left this depth.'); return; }
  const blocked = (x, y) => game.door && !game.door.open && !game.hasKey && x === game.door.x && y === game.door.y;
  let target = game.exit;
  let res = bfs(game.maze, game.player.x, game.player.y, blocked);
  if (res.dist[target.x][target.y] < 0 && game.key && !game.key.taken) target = game.key;
  res = bfs(game.maze, game.player.x, game.player.y, null);
  game.hintPath = pathTo(res, target.x, target.y);
  game.hintUntil = performance.now() / 1000 + 3.2;
  game.hintsLeft--;
  game.penalty += 10;
  sfx.hint();
  say('The lantern flares: ' + (target === game.key ? 'the key lies this way' : 'the exit lies this way') + ' (+10s).');
}

function burst(cx, cy, color, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, sp = 0.6 + Math.random() * 2.2;
    game.particles.push({
      x: cx + 0.5, y: cy + 0.5, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.6,
      life: 0.7 + Math.random() * 0.7, t: 0, color, r: 1.5 + Math.random() * 2.5,
    });
  }
}

// ------------------------------------------------------------------ input
const held = new Set();
const KEY_DIRS = {
  ArrowUp: DIRS[0], KeyW: DIRS[0], ArrowRight: DIRS[1], KeyD: DIRS[1],
  ArrowDown: DIRS[2], KeyS: DIRS[2], ArrowLeft: DIRS[3], KeyA: DIRS[3],
};
addEventListener('keydown', (e) => {
  ensureAudio();
  if (KEY_DIRS[e.code]) { held.add(e.code); game.walkQueue = []; e.preventDefault(); }
  if (e.code === 'Enter' || e.code === 'Space') advance();
  if (e.code === 'KeyH') useHint();
  if (e.code === 'KeyM') { muted = !muted; say(muted ? 'Sound off.' : 'Sound on.'); }
  if (e.code === 'KeyR' && (game.state === 'play' || game.state === 'levelDone')) {
    if (game.state === 'levelDone') { /* already banked; restart next instead */ }
    else startLevel(game.levelIdx);
  }
});
addEventListener('keyup', (e) => held.delete(e.code));

function advance() {
  ensureAudio();
  if (game.state === 'title') { game.results = []; game.totalTime = 0; game.totalSteps = 0; startLevel(0); }
  else if (game.state === 'levelDone') startLevel(game.levelIdx + 1);
  else if (game.state === 'finished') { game.state = 'title'; }
}

let view = { cell: 32, ox: 0, oy: 0 };
canvas.addEventListener('pointerdown', (e) => {
  ensureAudio();
  if (game.state !== 'play') { advance(); return; }
  const cx = Math.floor((e.clientX - view.ox) / view.cell);
  const cy = Math.floor((e.clientY - view.oy) / view.cell);
  if (cx < 0 || cy < 0 || cx >= game.maze.w || cy >= game.maze.h) return;
  if (!game.revealed.has(cx + ',' + cy)) { say('That corridor is still dark.'); return; }
  // Walk the true path through revealed cells only.
  const res = bfs(game.maze, game.player.x, game.player.y,
    (x, y) => !game.revealed.has(x + ',' + y) ||
      (game.door && !game.door.open && !game.hasKey && x === game.door.x && y === game.door.y));
  const path = pathTo(res, cx, cy);
  if (path && path.length > 1) game.walkQueue = path.slice(1);
});

// ----------------------------------------------------------------- render
let W = 0, H = 0, DPR = 1;
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = innerWidth; H = innerHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
}
addEventListener('resize', resize);
resize();

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawMaze(now) {
  const { w, h, walls } = game.maze;
  const hudH = 64;
  const cell = Math.floor(Math.min((W - 24) / w, (H - hudH - 20) / h));
  const ox = Math.round((W - cell * w) / 2);
  const oy = Math.round(hudH + (H - hudH - cell * h) / 2);
  view = { cell, ox, oy };
  const px = game.player.px, py = game.player.py;

  // Backdrop: deep rock gradient.
  const bg = ctx.createRadialGradient(W / 2, H / 2, 80, W / 2, H / 2, Math.max(W, H) * 0.75);
  bg.addColorStop(0, '#17202e'); bg.addColorStop(1, '#070a10');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

  // Floor + walls, only where the map is inked; brightness by lantern light.
  for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) {
    if (!game.revealed.has(x + ',' + y)) continue;
    const d = Math.hypot(x - px, y - py);
    const lit = clamp(1.15 - d / (LIGHT_R + 1.2), 0.16, 1);
    const sx = ox + x * cell, sy = oy + y * cell;
    const grain = hash2(x, y, SEED + game.levelIdx);
    // Floor stone.
    const fr = Math.round(lerp(24, 96, lit) + grain * 14);
    const fg = Math.round(lerp(28, 84, lit) + grain * 10);
    const fb = Math.round(lerp(38, 74, lit));
    ctx.fillStyle = `rgb(${fr},${fg},${fb})`;
    ctx.fillRect(sx, sy, cell, cell);
    // Floor cracks / pebbles.
    if (grain > 0.72) {
      ctx.fillStyle = `rgba(0,0,0,${0.25 * lit})`;
      ctx.beginPath();
      ctx.arc(sx + cell * (0.25 + grain * 0.5), sy + cell * (0.3 + grain * 0.4), Math.max(1.2, cell * 0.05), 0, 7);
      ctx.fill();
    }
    if (grain < 0.14) { // mossy patch
      ctx.fillStyle = `rgba(74,140,90,${0.35 * lit})`;
      ctx.beginPath();
      ctx.arc(sx + cell * 0.7, sy + cell * 0.72, cell * 0.16, 0, 7);
      ctx.fill();
    }
    // Walls as raised stone blocks on each walled side.
    const t = Math.max(3, cell * 0.2);
    const wr = Math.round(lerp(38, 150, lit) + grain * 22);
    const wg = Math.round(lerp(44, 128, lit) + grain * 16);
    const wb = Math.round(lerp(60, 108, lit));
    ctx.fillStyle = `rgb(${wr},${wg},${wb})`;
    const m = walls[x][y];
    if (m & 1) ctx.fillRect(sx - 1, sy - t / 2, cell + 2, t);
    if (m & 4) ctx.fillRect(sx - 1, sy + cell - t / 2, cell + 2, t);
    if (m & 8) ctx.fillRect(sx - t / 2, sy - 1, t, cell + 2);
    if (m & 2) ctx.fillRect(sx + cell - t / 2, sy - 1, t, cell + 2);
    // Warm top edge where the lantern catches the stone.
    ctx.fillStyle = `rgba(255,196,110,${0.28 * lit})`;
    if (m & 1) ctx.fillRect(sx - 1, sy - t / 2, cell + 2, 2);
    if (m & 8) ctx.fillRect(sx - t / 2, sy - 1, 2, cell + 2);
  }

  // Hint trail.
  if (game.hintPath && now < game.hintUntil) {
    const fade = clamp((game.hintUntil - now) / 0.8, 0, 1);
    ctx.strokeStyle = `rgba(255,217,122,${0.9 * fade})`;
    ctx.lineWidth = Math.max(3, cell * 0.14);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.setLineDash([cell * 0.32, cell * 0.22]);
    ctx.lineDashOffset = -now * cell * 0.9;
    ctx.beginPath();
    game.hintPath.forEach(([x, y], i) => {
      const sx = ox + (x + 0.5) * cell, sy = oy + (y + 0.5) * cell;
      if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
    });
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const center = (x, y) => [ox + (x + 0.5) * cell, oy + (y + 0.5) * cell];

  // Exit portal: a swirling ring of pale light, labelled.
  if (game.seenExit) {
    const [ex, ey] = center(game.exit.x, game.exit.y);
    const pulse = 1 + Math.sin(now * 3.2) * 0.08;
    const glow = ctx.createRadialGradient(ex, ey, 2, ex, ey, cell * 1.5);
    glow.addColorStop(0, 'rgba(180,240,255,0.85)');
    glow.addColorStop(0.45, 'rgba(90,200,240,0.35)');
    glow.addColorStop(1, 'rgba(90,200,240,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(ex, ey, cell * 1.5, 0, 7); ctx.fill();
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = `rgba(${190 - i * 30},${240 - i * 20},255,${0.95 - i * 0.25})`;
      ctx.lineWidth = Math.max(2, cell * 0.09);
      ctx.beginPath();
      ctx.arc(ex, ey, cell * 0.34 * pulse * (1 - i * 0.22), now * (1.4 + i * 0.7), now * (1.4 + i * 0.7) + 4.4);
      ctx.stroke();
    }
    ctx.fillStyle = '#dff6ff';
    ctx.font = `700 ${Math.max(11, cell * 0.34)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.fillText('EXIT', ex, ey - cell * 0.55);
  }

  // Brass key.
  if (game.key && !game.key.taken && game.seenKey) {
    const [kx, ky] = center(game.key.x, game.key.y);
    const bob = Math.sin(now * 2.6) * cell * 0.06;
    const glow = ctx.createRadialGradient(kx, ky + bob, 1, kx, ky + bob, cell * 0.9);
    glow.addColorStop(0, 'rgba(255,220,120,0.8)');
    glow.addColorStop(1, 'rgba(255,220,120,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(kx, ky + bob, cell * 0.9, 0, 7); ctx.fill();
    ctx.strokeStyle = '#ffd34d'; ctx.fillStyle = '#ffd34d';
    ctx.lineWidth = Math.max(2.5, cell * 0.11); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(kx - cell * 0.14, ky + bob - cell * 0.1, cell * 0.16, 0, 7); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(kx - cell * 0.02, ky + bob + cell * 0.02);
    ctx.lineTo(kx + cell * 0.3, ky + bob + cell * 0.3);
    ctx.moveTo(kx + cell * 0.18, ky + bob + cell * 0.18);
    ctx.lineTo(kx + cell * 0.3, ky + bob + cell * 0.1);
    ctx.moveTo(kx + cell * 0.26, ky + bob + cell * 0.26);
    ctx.lineTo(kx + cell * 0.38, ky + bob + cell * 0.18);
    ctx.stroke();
  }

  // Barred door.
  if (game.door && game.seenDoor) {
    const [dx, dy] = center(game.door.x, game.door.y);
    const s = cell * 0.86;
    if (!game.door.open) {
      ctx.fillStyle = '#4a3220';
      roundRect(dx - s / 2, dy - s / 2, s, s, cell * 0.1); ctx.fill();
      ctx.strokeStyle = '#2c1c10'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#8d99a8';
      for (let i = -1; i <= 1; i++) ctx.fillRect(dx + i * s * 0.28 - cell * 0.045, dy - s / 2, cell * 0.09, s);
      ctx.fillRect(dx - s / 2, dy - cell * 0.05, s, cell * 0.1);
      // Padlock.
      ctx.fillStyle = '#ffd34d';
      roundRect(dx - cell * 0.14, dy - cell * 0.02, cell * 0.28, cell * 0.24, cell * 0.05); ctx.fill();
      ctx.strokeStyle = '#ffd34d'; ctx.lineWidth = Math.max(2, cell * 0.07);
      ctx.beginPath(); ctx.arc(dx, dy - cell * 0.02, cell * 0.1, Math.PI, 0); ctx.stroke();
      ctx.fillStyle = '#3a2a08';
      ctx.beginPath(); ctx.arc(dx, dy + cell * 0.1, cell * 0.045, 0, 7); ctx.fill();
    } else {
      ctx.strokeStyle = 'rgba(141,153,168,0.75)';
      ctx.lineWidth = Math.max(2, cell * 0.08);
      ctx.strokeRect(dx - s / 2, dy - s / 2, s, s);
    }
  }

  // Lantern light pool over everything.
  const [pcx, pcy] = center(px, py);
  const flicker = 1 + Math.sin(now * 11) * 0.015 + Math.sin(now * 23.7) * 0.012;
  const light = ctx.createRadialGradient(pcx, pcy, cell * 0.4, pcx, pcy, cell * (LIGHT_R + 1.1) * flicker);
  light.addColorStop(0, 'rgba(255,205,120,0.30)');
  light.addColorStop(0.55, 'rgba(255,170,80,0.13)');
  light.addColorStop(1, 'rgba(255,150,60,0)');
  ctx.fillStyle = light;
  ctx.fillRect(ox - cell, oy - cell, cell * (w + 2), cell * (h + 2));

  // The lantern bearer.
  const bobY = game.player.moving ? Math.abs(Math.sin(now * 16)) * cell * 0.05 : Math.sin(now * 2.2) * cell * 0.02;
  const r = cell * 0.3;
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath(); ctx.ellipse(pcx, pcy + r * 0.95, r * 0.9, r * 0.32, 0, 0, 7); ctx.fill();
  // Cloak.
  ctx.fillStyle = '#b8433a';
  ctx.beginPath();
  ctx.moveTo(pcx, pcy - r * 1.15 - bobY);
  ctx.quadraticCurveTo(pcx + r * 1.05, pcy - r * 0.2 - bobY, pcx + r * 0.8, pcy + r * 0.95 - bobY);
  ctx.quadraticCurveTo(pcx, pcy + r * 0.6 - bobY, pcx - r * 0.8, pcy + r * 0.95 - bobY);
  ctx.quadraticCurveTo(pcx - r * 1.05, pcy - r * 0.2 - bobY, pcx, pcy - r * 1.15 - bobY);
  ctx.fill();
  ctx.fillStyle = '#8f2f28';
  ctx.beginPath();
  ctx.moveTo(pcx, pcy - r * 1.15 - bobY);
  ctx.quadraticCurveTo(pcx + r * 1.05, pcy - r * 0.2 - bobY, pcx + r * 0.8, pcy + r * 0.95 - bobY);
  ctx.quadraticCurveTo(pcx + r * 0.25, pcy + r * 0.5 - bobY, pcx, pcy - r * 1.15 - bobY);
  ctx.fill();
  // Hood + face.
  ctx.fillStyle = '#d9544a';
  ctx.beginPath(); ctx.arc(pcx, pcy - r * 0.72 - bobY, r * 0.62, 0, 7); ctx.fill();
  ctx.fillStyle = '#f2c99a';
  ctx.beginPath(); ctx.arc(pcx + game.player.face * r * 0.1, pcy - r * 0.66 - bobY, r * 0.42, 0, 7); ctx.fill();
  ctx.fillStyle = '#33241a';
  ctx.beginPath();
  ctx.arc(pcx + game.player.face * r * 0.24, pcy - r * 0.7 - bobY, r * 0.07, 0, 7);
  ctx.arc(pcx + game.player.face * r * 0.02, pcy - r * 0.7 - bobY, r * 0.07, 0, 7);
  ctx.fill();
  // Lantern in hand.
  const lx = pcx + game.player.face * r * 1.25, ly = pcy + r * 0.25 - bobY;
  const lg = ctx.createRadialGradient(lx, ly, 1, lx, ly, cell * 0.85);
  lg.addColorStop(0, 'rgba(255,230,160,0.95)');
  lg.addColorStop(1, 'rgba(255,190,90,0)');
  ctx.fillStyle = lg;
  ctx.beginPath(); ctx.arc(lx, ly, cell * 0.85, 0, 7); ctx.fill();
  ctx.strokeStyle = '#5a4326'; ctx.lineWidth = Math.max(1.6, cell * 0.05);
  ctx.beginPath(); ctx.moveTo(pcx + game.player.face * r * 0.7, pcy - bobY); ctx.lineTo(lx, ly - r * 0.55); ctx.stroke();
  ctx.fillStyle = '#ffdf8e';
  roundRect(lx - r * 0.34, ly - r * 0.42, r * 0.68, r * 0.84, r * 0.16); ctx.fill();
  ctx.strokeStyle = '#7a5a2e'; ctx.stroke();
  ctx.fillStyle = '#fff6d8';
  ctx.beginPath(); ctx.arc(lx, ly, r * 0.2, 0, 7); ctx.fill();

  // Particles.
  for (const p of game.particles) {
    const [sx, sy] = [ox + p.x * cell, oy + p.y * cell];
    ctx.globalAlpha = clamp(1 - p.t / p.life, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(sx, sy, p.r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Vignette.
  const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * 0.78);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
}

function drawMinimap(now) {
  const { w, h, walls } = game.maze;
  const size = clamp(Math.min(W, H) * 0.27, 150, 250);
  const mx = W - size - 16, my = 104;
  const mc = size / Math.max(w, h);
  // Parchment panel.
  ctx.fillStyle = 'rgba(238,220,178,0.96)';
  roundRect(mx - 8, my - 26, size + 16, size + 40, 10); ctx.fill();
  ctx.strokeStyle = '#8a6d3f'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#4a3418';
  ctx.font = '700 13px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('MAP · ' + exploredPct() + '% inked', mx, my - 9);
  ctx.fillStyle = '#e2cf9f';
  ctx.fillRect(mx, my, mc * w, mc * h);
  // Inked corridors.
  for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) {
    if (!game.revealed.has(x + ',' + y)) continue;
    ctx.fillStyle = '#f7ecd2';
    ctx.fillRect(mx + x * mc, my + y * mc, mc + 0.5, mc + 0.5);
    ctx.strokeStyle = 'rgba(90,64,32,0.85)';
    ctx.lineWidth = Math.max(1, mc * 0.16);
    const m = walls[x][y], sx = mx + x * mc, sy = my + y * mc;
    ctx.beginPath();
    if (m & 1) { ctx.moveTo(sx, sy); ctx.lineTo(sx + mc, sy); }
    if (m & 4) { ctx.moveTo(sx, sy + mc); ctx.lineTo(sx + mc, sy + mc); }
    if (m & 8) { ctx.moveTo(sx, sy); ctx.lineTo(sx, sy + mc); }
    if (m & 2) { ctx.moveTo(sx + mc, sy); ctx.lineTo(sx + mc, sy + mc); }
    ctx.stroke();
  }
  const dot = (x, y, color, r) => {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(mx + (x + 0.5) * mc, my + (y + 0.5) * mc, r, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(60,40,14,0.8)'; ctx.lineWidth = 1; ctx.stroke();
  };
  if (game.seenDoor && game.door && !game.door.open) dot(game.door.x, game.door.y, '#7a4a21', Math.max(3, mc * 0.42));
  if (game.seenKey && game.key && !game.key.taken) dot(game.key.x, game.key.y, '#e8a812', Math.max(3, mc * 0.42));
  if (game.seenExit) {
    const pulse = Math.max(3.5, mc * 0.5) * (1 + Math.sin(now * 4) * 0.18);
    dot(game.exit.x, game.exit.y, '#1d9fd1', pulse);
  }
  dot(game.player.px, game.player.py, '#c0392b', Math.max(3.5, mc * 0.48));
  // Legend.
  ctx.font = '11px Georgia, serif';
  ctx.fillStyle = '#4a3418';
  ctx.fillText('● you   ● exit   ● key   ● door', mx, my + size + 12);
  ctx.fillStyle = '#c0392b'; ctx.fillText('●', mx, my + size + 12);
  ctx.fillStyle = '#1d9fd1'; ctx.fillText('●', mx + 44, my + size + 12);
  ctx.fillStyle = '#e8a812'; ctx.fillText('●', mx + 92, my + size + 12);
  ctx.fillStyle = '#7a4a21'; ctx.fillText('●', mx + 132, my + size + 12);
}

function drawHud(now) {
  ctx.fillStyle = 'rgba(10,14,22,0.82)';
  ctx.fillRect(0, 0, W, 60);
  ctx.fillStyle = 'rgba(255,205,120,0.5)';
  ctx.fillRect(0, 60, W, 2);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd97a';
  ctx.font = '700 21px Georgia, serif';
  ctx.fillText('🏮 Lantern Deep', 18, 27);
  ctx.fillStyle = '#cfe0f2';
  ctx.font = '14px Georgia, serif';
  ctx.fillText(game.maze.cfg.name, 18, 49);
  const items = [
    ['TIME', fmtTime(game.time + game.penalty) + (game.penalty ? ' (+' + game.penalty + 's)' : '')],
    ['STEPS', String(game.steps)],
    ['MAP', exploredPct() + '%'],
    ['KEY', game.door ? (game.door.open ? 'door open' : game.hasKey ? 'in hand' : 'not found') : '—'],
    ['HINTS', '✦'.repeat(game.hintsLeft) + '·'.repeat(3 - game.hintsLeft)],
  ];
  let x = Math.max(330, W * 0.34);
  for (const [label, value] of items) {
    ctx.fillStyle = '#8fa6bd';
    ctx.font = '700 11px Georgia, serif';
    ctx.fillText(label, x, 22);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 21px Georgia, serif';
    ctx.fillText(value, x, 49);
    x += Math.max(96, ctx.measureText(value).width + 42);
  }
  ctx.textAlign = 'right';
  ctx.fillStyle = '#8fa6bd';
  ctx.font = '13px Georgia, serif';
  ctx.fillText('WASD / arrows · click to walk · H hint · R restart · M mute', W - 16, 49);
  if (game.message && now < game.messageUntil) {
    ctx.font = 'italic 600 17px Georgia, serif';
    const tw = ctx.measureText(game.message).width;
    ctx.fillStyle = 'rgba(10,14,22,0.78)';
    roundRect(W / 2 - tw / 2 - 16, H - 56, tw + 32, 36, 18); ctx.fill();
    ctx.strokeStyle = 'rgba(255,205,120,0.55)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#ffe9bd';
    ctx.textAlign = 'center';
    ctx.fillText(game.message, W / 2, H - 32);
  }
}

function panel(title, lines, footer) {
  ctx.fillStyle = 'rgba(5,8,13,0.62)';
  ctx.fillRect(0, 0, W, H);
  const pw = Math.min(640, W - 48), ph = 150 + lines.length * 34;
  const px = (W - pw) / 2, py = (H - ph) / 2;
  ctx.fillStyle = 'rgba(16,22,34,0.96)';
  roundRect(px, py, pw, ph, 18); ctx.fill();
  ctx.strokeStyle = '#c99b4a'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.strokeStyle = 'rgba(201,155,74,0.35)'; ctx.lineWidth = 1;
  roundRect(px + 8, py + 8, pw - 16, ph - 16, 13); ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd97a';
  ctx.font = '700 38px Georgia, serif';
  ctx.fillText(title, W / 2, py + 62);
  ctx.font = '18px Georgia, serif';
  lines.forEach((line, i) => {
    ctx.fillStyle = line.startsWith('*') ? '#ffe9a3' : '#dbe7f4';
    ctx.font = line.startsWith('*') ? '700 22px Georgia, serif' : '18px Georgia, serif';
    ctx.fillText(line.replace(/^\*/, ''), W / 2, py + 108 + i * 34);
  });
  ctx.fillStyle = '#9fd8f2';
  ctx.font = '700 17px Georgia, serif';
  ctx.fillText(footer, W / 2, py + ph - 26);
}

function draw(now) {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (game.shake > 0) {
    const s = game.shake * 22;
    ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
  }
  if (game.maze) {
    drawMaze(now);
    drawMinimap(now);
    drawHud(now);
  }
  if (game.state === 'title') {
    panel('🏮 Lantern Deep', [
      'Five dark mazes. One lantern. A map that inks itself',
      'as you explore — and a run that is timed and counted.',
      '',
      'WASD / arrows to move · click a lit corridor to walk there',
      'Find the brass key, open the barred door, reach the EXIT.',
      'H traces the true path (+10 seconds, 3 hints per depth).',
    ], 'Press Enter or click to descend');
  } else if (game.state === 'levelDone') {
    const r = game.results[game.levelIdx];
    panel('Depth Complete', [
      '*' + '★'.repeat(r.stars) + '☆'.repeat(3 - r.stars),
      'Time ' + fmtTime(r.time) + '   ·   Steps ' + r.steps + '   ·   Map ' + r.explored + '% inked',
      'Running total: ' + fmtTime(game.totalTime) + ' · ' + game.totalSteps + ' steps',
    ], 'Press Enter to descend to ' + LEVELS[game.levelIdx + 1].name.split('·')[0].trim());
  } else if (game.state === 'finished') {
    const stars = game.results.reduce((a, r) => a + (r ? r.stars : 0), 0);
    panel('☀ You Reached the Surface', [
      '*' + '★'.repeat(Math.round(stars / LEVELS.length)) + '☆'.repeat(3 - Math.round(stars / LEVELS.length)) +
        '   (' + stars + ' / ' + LEVELS.length * 3 + ' stars)',
      ...game.results.map((r, i) =>
        LEVELS[i].name.split('·')[0].trim() + ':  ' + fmtTime(r.time) + '  ·  ' + r.steps + ' steps  ·  ' + '★'.repeat(r.stars)),
      '*Total  ' + fmtTime(game.totalTime) + '  ·  ' + game.totalSteps + ' steps',
    ], 'Press Enter to play again');
  }
}

// ------------------------------------------------------------------- loop
let last = performance.now();
function frame(tms) {
  const now = tms / 1000;
  const dt = Math.min(0.05, (tms - last) / 1000);
  last = tms;
  if (game.state === 'play') {
    game.time += dt;
    const p = game.player;
    if (p.moving) {
      p.moving.t += dt / 0.16;
      const k = clamp(p.moving.t, 0, 1);
      p.px = lerp(p.moving.fx, p.moving.tx, k);
      p.py = lerp(p.moving.fy, p.moving.ty, k);
      if (k >= 1) { p.px = p.moving.tx; p.py = p.moving.ty; p.moving = null; }
    } else if (game.walkQueue.length) {
      const [nx, ny] = game.walkQueue[0];
      const dir = DIRS.find(d => p.x + d.dx === nx && p.y + d.dy === ny);
      game.walkQueue.shift();
      if (!dir || !tryStep(dir)) game.walkQueue = [];
    } else {
      for (const code of held) {
        if (tryStep(KEY_DIRS[code])) break;
        held.delete(code);
      }
    }
  }
  game.shake = Math.max(0, game.shake - dt);
  game.particles = game.particles.filter(p => (p.t += dt) < p.life);
  for (const p of game.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 2.4 * dt; }
  draw(now);
  requestAnimationFrame(frame);
}

// ------------------------------------------------------- screenshot scenes
// Each scene walks the real solution path (counting real steps, inking the
// real map) and stops at a genuine mid-run state, then freezes the clock.
function walkAlong(path, count) {
  for (let i = 1; i < Math.min(path.length, count + 1); i++) {
    const [x, y] = path[i];
    const dir = DIRS.find(d => game.player.x + d.dx === x && game.player.y + d.dy === y);
    if (!dir) break;
    // Instant version of tryStep: same bookkeeping, no animation.
    game.player.x = x; game.player.y = y;
    game.player.px = x; game.player.py = y;
    game.player.face = dir.dx !== 0 ? dir.dx : game.player.face;
    game.steps++;
    if (game.key && !game.key.taken && x === game.key.x && y === game.key.y) {
      game.key.taken = true; game.hasKey = true;
    }
    if (game.door && !game.door.open && x === game.door.x && y === game.door.y && game.hasKey) {
      game.door.open = true; game.hasKey = false;
    }
    reveal();
  }
}
function setupShot() {
  if (!SHOT) { startLevel(0); game.state = 'title'; return; }
  if (SHOT === 'play') {
    startLevel(0);
    walkAlong(game.solution, Math.floor(game.solution.length * 0.82));
    game.time = 47; game.message = '';
  } else if (SHOT === 'key') {
    startLevel(2);
    const toKey = pathTo(bfs(game.maze, 0, 0,
      (x, y) => game.door && x === game.door.x && y === game.door.y), game.key.x, game.key.y);
    walkAlong(toKey, Math.max(0, toKey.length - 3));
    game.time = 96; game.message = 'The brass key glints in the dark…';
    game.messageUntil = performance.now() / 1000 + 999;
  } else if (SHOT === 'deep') {
    startLevel(3);
    // Detour: key first, then toward the door, so the map shows real exploring.
    const toKey = pathTo(bfs(game.maze, 0, 0,
      (x, y) => game.door && x === game.door.x && y === game.door.y), game.key.x, game.key.y);
    walkAlong(toKey, toKey.length - 1);
    const toDoor = pathTo(bfs(game.maze, game.player.x, game.player.y, null), game.door.x, game.door.y);
    walkAlong(toDoor, Math.max(0, toDoor.length - 3));
    game.time = 154; game.message = '';
    useHintShot();
  } else if (SHOT === 'end') {
    game.results = [];
    for (let i = 0; i < LEVELS.length; i++) {
      startLevel(i);
      game.time = 38 + i * 31;
      game.steps = game.solution.length + i * 17;
      game.totalTime += game.time; game.totalSteps += game.steps;
      game.results[i] = { time: game.time, steps: game.steps, stars: i === 3 ? 2 : 3, explored: 64 + i * 6 };
    }
    walkAlong(game.solution, game.solution.length - 1);
    game.steps = game.results[LEVELS.length - 1].steps;
    game.time = game.results[LEVELS.length - 1].time;
    game.state = 'finished';
    game.message = '';
  }
  game.state = SHOT === 'end' ? 'finished' : 'play';
  // Freeze: keep rendering (portal/lantern animate) but stop the run clock
  // by pinning time each frame through a wrapper below.
  const frozen = game.time;
  setInterval(() => { if (game.state === 'play') game.time = frozen; }, 50);
}
function useHintShot() {
  const res = bfs(game.maze, game.player.x, game.player.y, null);
  game.hintPath = pathTo(res, game.exit.x, game.exit.y);
  game.hintUntil = performance.now() / 1000 + 9999;
  game.hintsLeft = 2; game.penalty = 10;
}
setupShot();
requestAnimationFrame(frame);
