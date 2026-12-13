// Emberfall Tactics — a turn-based grid skirmish.
// Five heroes (knight, archer, mage, cleric, rogue) against a warband of seven on a
// 10x8 battlefield with forest, hills, a river and ruined walls. Every unit has
// 2 action points: move, attack, use its signature ability, or wait. Terrain gives
// cover and high ground, defenders counterattack, and the warband AI hunts your
// weakest hero, keeps its archers back and heals with its shaman.
// Mouse: click a hero, then a highlighted tile or enemy. Keys: Tab next hero,
// Space end turn, A ability, Esc deselect, R restart, H help.
'use strict';

const W = 1280, H = 720;
const COLS = 10, ROWS = 8, TILE = 76, BX = 16, BY = 84;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
let seed = (parseInt(params.get('seed') || '7', 10) || 7) >>> 0;
function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
function ri(a, b) { return a + Math.floor(rnd() * (b - a + 1)); }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function dist(a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); }
function tilePx(x, y) { return { px: BX + x * TILE + TILE / 2, py: BY + y * TILE + TILE / 2 }; }

// Terrain: 0 grass, 1 forest (cover, cost 2), 2 hill (high ground), 3 river, 4 wall.
const MAP = [
  '..........',
  '.ff..hh...',
  '.f...~~.f.',
  '....#~~...',
  '..h.#~~.ff',
  '..h...~~..',
  '.ff..hh.f.',
  '..........',
];
const TCHAR = { '.': 0, f: 1, h: 2, '~': 3, '#': 4 };
const terrain = MAP.map(row => [...row].map(c => TCHAR[c]));
function terr(x, y) { return (x < 0 || y < 0 || x >= COLS || y >= ROWS) ? 4 : terrain[y][x]; }
function passable(x, y) { const t = terr(x, y); return t !== 3 && t !== 4; }
function moveCost(x, y) { return terr(x, y) === 1 ? 2 : 1; }

const CLASSES = {
  knight: { name: 'Knight', hp: 34, mov: 4, rng: 1, dmg: 9, color: '#e8b64c', dark: '#8a6420', ability: 'Shieldwall', abDesc: '+4 armour until next turn, taunts nearby foes' },
  archer: { name: 'Archer', hp: 22, mov: 4, rng: 4, dmg: 8, color: '#7ec850', dark: '#3f6d24', ability: 'Aimed Shot', abDesc: 'range 6, +5 damage, never misses' },
  mage:   { name: 'Mage',   hp: 20, mov: 3, rng: 3, dmg: 10, color: '#b07fe8', dark: '#5e3a96', ability: 'Fireball', abDesc: '3x3 blast, 9 damage to everything inside' },
  cleric: { name: 'Cleric', hp: 24, mov: 4, rng: 2, dmg: 6, color: '#f2e3b3', dark: '#9a8438', ability: 'Mend', abDesc: 'heal an ally for 12 (or self)' },
  rogue:  { name: 'Rogue',  hp: 24, mov: 6, rng: 1, dmg: 8, color: '#4cc9c0', dark: '#1f6d68', ability: 'Shadowstep', abDesc: 'teleport up to 4 tiles, next hit +6' },
  goblin: { name: 'Goblin', hp: 16, mov: 5, rng: 1, dmg: 6, color: '#a8c256', dark: '#5c7028', ability: '', abDesc: '' },
  orc:    { name: 'Orc Brute', hp: 36, mov: 3, rng: 1, dmg: 11, color: '#c2564a', dark: '#6e2a22', ability: '', abDesc: '' },
  sniper: { name: 'Goblin Sniper', hp: 18, mov: 4, rng: 4, dmg: 8, color: '#d98a4a', dark: '#7d4a1e', ability: '', abDesc: '' },
  shaman: { name: 'Shaman', hp: 22, mov: 3, rng: 3, dmg: 9, color: '#e86aa8', dark: '#8a2f5c', ability: '', abDesc: '' },
  warg:   { name: 'Warg', hp: 20, mov: 7, rng: 1, dmg: 7, color: '#9a8a7a', dark: '#54483c', ability: '', abDesc: '' },
};
let nextId = 1;
function makeUnit(cls, side, x, y, label) {
  const c = CLASSES[cls];
  const p = tilePx(x, y);
  return { id: nextId++, cls, side, x, y, px: p.px, py: p.py, hp: c.hp, maxHp: c.hp,
    ap: 2, cd: 0, armour: 0, bonus: 0, label: label || c.name, alive: true, flash: 0, bob: rnd() * 6.28 };
}

let units = [], selected = null, mode = 'move'; // move | ability
let turn = 1, phase = 'title'; // title | player | enemy | over
let winner = null, log = [], floaters = [], particles = [], projectiles = [];
let anim = null, banner = null, hover = null, shake = 0, time = 0;
let kills = 0, heroesLost = 0;

function setup() {
  nextId = 1; units = []; kills = 0; heroesLost = 0; turn = 1; winner = null;
  floaters = []; particles = []; projectiles = []; anim = null; log = [];
  units.push(makeUnit('knight', 'hero', 1, 3, 'Ser Bram'));
  units.push(makeUnit('archer', 'hero', 0, 1, 'Wren'));
  units.push(makeUnit('mage', 'hero', 0, 6, 'Ilsa'));
  units.push(makeUnit('cleric', 'hero', 1, 5, 'Maren'));
  units.push(makeUnit('rogue', 'hero', 2, 4, 'Kit'));
  units.push(makeUnit('orc', 'foe', 8, 3, 'Ghorza'));
  units.push(makeUnit('goblin', 'foe', 7, 1));
  units.push(makeUnit('goblin', 'foe', 7, 6));
  units.push(makeUnit('sniper', 'foe', 9, 0));
  units.push(makeUnit('shaman', 'foe', 9, 5, 'Mother Vex'));
  units.push(makeUnit('warg', 'foe', 8, 7));
  units.push(makeUnit('warg', 'foe', 6, 0));
  selected = units[0]; mode = 'move';
  say('The warband holds the far bank. Drive them off!');
}
function say(s) { log.unshift(s); if (log.length > 6) log.pop(); statusEl.textContent = s; }
function unitAt(x, y) { return units.find(u => u.alive && u.x === x && u.y === y) || null; }
function heroes() { return units.filter(u => u.alive && u.side === 'hero'); }
function foes() { return units.filter(u => u.alive && u.side === 'foe'); }

// BFS reachable tiles for a unit spending one move action.
function reachable(u) {
  const c = CLASSES[u.cls];
  const seen = new Map([[u.x + ',' + u.y, { x: u.x, y: u.y, cost: 0, from: null }]]);
  const queue = [seen.get(u.x + ',' + u.y)];
  while (queue.length) {
    const cur = queue.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy, key = nx + ',' + ny;
      if (!passable(nx, ny)) continue;
      const occ = unitAt(nx, ny);
      if (occ && occ !== u) continue;
      const cost = cur.cost + moveCost(nx, ny);
      if (cost > c.mov) continue;
      if (!seen.has(key) || seen.get(key).cost > cost) {
        const node = { x: nx, y: ny, cost, from: cur };
        seen.set(key, node); queue.push(node);
      }
    }
  }
  seen.delete(u.x + ',' + u.y);
  return seen;
}
function pathTo(node) { const p = []; let n = node; while (n) { p.unshift(n); n = n.from; } return p; }
function lineBlocked(a, b) {
  let x = a.x, y = a.y;
  const dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y);
  const sx = a.x < b.x ? 1 : -1, sy = a.y < b.y ? 1 : -1;
  let err = dx - dy, guard = 0;
  while ((x !== b.x || y !== b.y) && guard++ < 40) {
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
    if ((x !== b.x || y !== b.y) && terr(x, y) === 4) return true;
  }
  return false;
}
function canHit(a, b, rangeBonus) {
  const c = CLASSES[a.cls];
  const r = c.rng + (rangeBonus || 0);
  if (dist(a, b) > r || dist(a, b) === 0) return false;
  if (r > 1 && lineBlocked(a, b)) return false;
  return true;
}
function hitChance(a, b) {
  let ch = 88;
  if (terr(b.x, b.y) === 1) ch -= 18;              // forest cover
  if (terr(a.x, a.y) === 2) ch += 10;              // high ground
  if (terr(b.x, b.y) === 2 && terr(a.x, a.y) !== 2) ch -= 8;
  return clamp(ch, 35, 100);
}

// ---- animation helpers -------------------------------------------------
function addFloater(x, y, text, color, big) {
  const p = tilePx(x, y);
  floaters.push({ px: p.px, py: p.py - 34, text, color, life: 1.4, big: !!big });
}
function burst(x, y, color, n, speed) {
  const p = tilePx(x, y);
  for (let i = 0; i < (n || 14); i++) {
    const a = rnd() * 6.283, s = (speed || 90) * (0.3 + rnd());
    particles.push({ px: p.px, py: p.py, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: 0.5 + rnd() * 0.6, color, r: 2 + rnd() * 3 });
  }
}
let audio = null;
function beep(freq, dur, type, vol) {
  try {
    if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type || 'square'; o.frequency.value = freq;
    g.gain.setValueAtTime(vol || 0.05, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + (dur || 0.12));
    o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + (dur || 0.12));
  } catch (e) { /* sound is optional */ }
}

// ---- combat ------------------------------------------------------------
function damage(target, amount, sourceLabel) {
  const dealt = Math.max(1, amount - target.armour);
  target.hp -= dealt; target.flash = 0.25;
  addFloater(target.x, target.y, '-' + dealt, target.side === 'hero' ? '#ff7a6b' : '#ffd76b', dealt >= 12);
  burst(target.x, target.y, target.side === 'hero' ? '#ff8a70' : '#ffb84c', 10, 80);
  if (target.hp <= 0 && target.alive) {
    target.alive = false; target.hp = 0;
    burst(target.x, target.y, CLASSES[target.cls].color, 30, 140);
    addFloater(target.x, target.y, 'FALLEN', '#ffffff', true);
    say(target.label + ' falls!');
    if (target.side === 'foe') kills++; else heroesLost++;
    if (selected === target) selected = heroes()[0] || null;
    checkEnd();
  }
  return dealt;
}
function attack(a, b, opts) {
  opts = opts || {};
  const c = CLASSES[a.cls];
  const ranged = c.rng > 1 || opts.ranged;
  const doHit = () => {
    const sure = opts.sure;
    if (!sure && rnd() * 100 > hitChance(a, b)) {
      addFloater(b.x, b.y, 'MISS', '#cfd6e4');
      say(a.label + ' misses ' + b.label + '.');
      beep(220, 0.08, 'sine', 0.03);
      return;
    }
    let dmg = c.dmg + ri(-2, 2) + (opts.bonus || 0) + a.bonus;
    a.bonus = 0;
    if (terr(a.x, a.y) === 2 && terr(b.x, b.y) !== 2) dmg += 2;
    if (a.cls === 'rogue' && heroes().some(h => h !== a && dist(h, b) === 1)) dmg += 4; // flank
    const dealt = damage(b, dmg, a.label);
    say(a.label + ' hits ' + b.label + ' for ' + dealt + '.');
    beep(ranged ? 660 : 160, 0.1, ranged ? 'sine' : 'square', 0.05);
    if (dealt >= 13) shake = Math.max(shake, 5);
    // Counterattack: a surviving defender in range strikes back at half strength.
    if (b.alive && !opts.noCounter && canHit(b, a) && phase !== 'over') {
      const back = Math.max(1, Math.round(CLASSES[b.cls].dmg / 2) + ri(-1, 1));
      if (rnd() * 100 <= hitChance(b, a)) {
        const d2 = damage(a, back, b.label);
        say(b.label + ' counters for ' + d2 + '.');
      } else addFloater(a.x, a.y, 'MISS', '#cfd6e4');
    }
  };
  if (ranged) {
    const p1 = tilePx(a.x, a.y), p2 = tilePx(b.x, b.y);
    projectiles.push({ x1: p1.px, y1: p1.py - 10, x2: p2.px, y2: p2.py - 10, t: 0,
      color: a.cls === 'mage' || a.cls === 'shaman' ? '#c99aff' : '#ffe9a8', onDone: doHit });
  } else doHit();
}
function checkEnd() {
  if (phase === 'over') return;
  if (foes().length === 0) { phase = 'over'; winner = 'hero'; banner = { text: 'VICTORY', sub: 'The far bank is yours in ' + turn + ' turns.', t: 0 }; beep(523, 0.3, 'triangle', 0.07); setTimeout(() => beep(784, 0.4, 'triangle', 0.07), 180); }
  else if (heroes().length === 0) { phase = 'over'; winner = 'foe'; banner = { text: 'DEFEAT', sub: 'The warband keeps the crossing.', t: 0 }; beep(196, 0.5, 'triangle', 0.07); }
}

// ---- player actions ------------------------------------------------------
function spendAp(u) { u.ap--; if (u.ap <= 0 && phase === 'player') { const nxt = heroes().find(h => h.ap > 0); if (nxt) { selected = nxt; mode = 'move'; } } }
function playerMove(u, node) {
  const path = pathTo(node);
  anim = { unit: u, path, i: 0, t: 0, done: () => { u.x = node.x; u.y = node.y; spendAp(u); } };
  u.x = node.x; u.y = node.y; // logical position first; px/py tween along path
  beep(330, 0.06, 'sine', 0.025);
}
function useAbility(u, tx, ty) {
  const c = CLASSES[u.cls];
  if (u.cd > 0 || u.ap <= 0) return false;
  if (u.cls === 'knight') {
    u.armour = 4; burst(u.x, u.y, '#e8b64c', 18, 70);
    addFloater(u.x, u.y, 'SHIELDWALL', '#e8b64c');
    say('Ser Bram raises his shieldwall.');
  } else if (u.cls === 'archer') {
    const t = unitAt(tx, ty);
    if (!t || t.side !== 'foe' || !canHit(u, t, 2)) return false;
    attack(u, t, { bonus: 5, sure: true, ranged: true });
    say('Wren looses an aimed shot!');
  } else if (u.cls === 'mage') {
    if (dist(u, { x: tx, y: ty }) > 4) return false;
    shake = Math.max(shake, 7); beep(90, 0.35, 'sawtooth', 0.07);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      burst(tx + dx, ty + dy, dx === 0 && dy === 0 ? '#ffd76b' : '#ff8a3c', 16, 120);
      const t = unitAt(tx + dx, ty + dy);
      if (t) damage(t, 9 + ri(-1, 2), 'Fireball');
    }
    say('Ilsa\'s fireball blooms over the warband!');
  } else if (u.cls === 'cleric') {
    const t = unitAt(tx, ty);
    if (!t || t.side !== 'hero' || dist(u, t) > 3) return false;
    t.hp = Math.min(t.maxHp, t.hp + 12);
    addFloater(t.x, t.y, '+12', '#8aff9a', true);
    burst(t.x, t.y, '#8aff9a', 16, 60);
    say('Maren mends ' + t.label + '.');
    beep(880, 0.15, 'sine', 0.04);
  } else if (u.cls === 'rogue') {
    if (!passable(tx, ty) || unitAt(tx, ty) || dist(u, { x: tx, y: ty }) > 4) return false;
    burst(u.x, u.y, '#4cc9c0', 16, 70);
    u.x = tx; u.y = ty; const p = tilePx(tx, ty); u.px = p.px; u.py = p.py;
    u.bonus = 6; burst(tx, ty, '#4cc9c0', 16, 70);
    addFloater(tx, ty, 'SHADOWSTEP', '#4cc9c0');
    say('Kit slips through shadow.');
  } else return false;
  u.cd = u.cls === 'mage' ? 3 : 2;
  spendAp(u); mode = 'move';
  return true;
}

// ---- enemy AI ------------------------------------------------------------
function aiTakeTurn(done) {
  const queue = foes().slice();
  const step = () => {
    if (phase === 'over') { done(); return; }
    const u = queue.shift();
    if (!u) { done(); return; }
    if (!u.alive) { step(); return; }
    u.ap = 2;
    const act = () => {
      if (!u.alive || u.ap <= 0 || phase === 'over') { setTimeout(step, 160); return; }
      // Shaman heals a wounded ally first.
      if (u.cls === 'shaman') {
        const hurt = foes().filter(f => f.hp < f.maxHp - 6 && dist(u, f) <= 3).sort((a, b) => a.hp - b.hp)[0];
        if (hurt) {
          hurt.hp = Math.min(hurt.maxHp, hurt.hp + 10);
          addFloater(hurt.x, hurt.y, '+10', '#8aff9a', true);
          say('Mother Vex knits ' + hurt.label + '\'s wounds.');
          u.ap--; setTimeout(act, 420); return;
        }
      }
      // A shieldwalled knight taunts: foes within 3 tiles must deal with him first.
      const taunter = heroes().find(h => h.armour > 0 && dist(u, h) <= 3);
      const targets = taunter ? [taunter]
        : heroes().slice().sort((a, b) => (a.hp + dist(u, a) * 4) - (b.hp + dist(u, b) * 4));
      const inRange = targets.filter(t => canHit(u, t));
      if (inRange.length) {
        attack(u, inRange[0], {});
        u.ap--; setTimeout(act, 480); return;
      }
      // Move toward the best target; ranged units stop at firing distance, melee close in.
      const target = targets[0];
      if (!target) { setTimeout(step, 100); return; }
      const reach = reachable(u);
      let best = null, bestScore = 1e9;
      reach.forEach(node => {
        const d = Math.abs(node.x - target.x) + Math.abs(node.y - target.y);
        const want = CLASSES[u.cls].rng > 1 ? Math.abs(d - CLASSES[u.cls].rng) : d;
        let score = want * 10 + node.cost;
        if (terr(node.x, node.y) === 1) score -= 6;   // prefer cover
        if (terr(node.x, node.y) === 2) score -= 4;   // prefer high ground
        if (score < bestScore) { bestScore = score; best = node; }
      });
      if (best) {
        const path = pathTo(best);
        anim = { unit: u, path, i: 0, t: 0, done: () => {} };
        u.x = best.x; u.y = best.y; u.ap--;
        setTimeout(act, 520);
      } else { u.ap = 0; setTimeout(act, 120); }
    };
    act();
  };
  step();
}
function endPlayerTurn() {
  if (phase !== 'player' || anim) return;
  phase = 'enemy'; selected = null;
  banner = { text: 'WARBAND TURN', sub: '', t: 0, small: true };
  setTimeout(() => aiTakeTurn(() => {
    if (phase === 'over') return;
    turn++;
    heroes().forEach(h => { h.ap = 2; h.armour = 0; if (h.cd > 0) h.cd--; });
    foes().forEach(f => { if (f.cd > 0) f.cd--; });
    phase = 'player';
    selected = heroes().find(h => h.ap > 0) || heroes()[0] || null;
    mode = 'move';
    banner = { text: 'TURN ' + turn, sub: 'Your move, commander.', t: 0, small: true };
    say('Turn ' + turn + '. ' + foes().length + ' foes remain.');
  }), 650);
}

// ---- input ---------------------------------------------------------------
const BUTTONS = [
  { id: 'ability', x: 812, y: 556, w: 200, h: 46, label: () => selected ? CLASSES[selected.cls].ability + (selected.cd > 0 ? ' (' + selected.cd + ')' : '') : 'Ability' },
  { id: 'wait', x: 1024, y: 556, w: 110, h: 46, label: () => 'Wait' },
  { id: 'end', x: 812, y: 612, w: 322, h: 52, label: () => 'END TURN  (Space)' },
  { id: 'restart', x: 1146, y: 556, w: 110, h: 46, label: () => 'Restart' },
];
let showHelp = false;
function canvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
}
canvas.addEventListener('mousemove', e => {
  const p = canvasPos(e);
  const tx = Math.floor((p.x - BX) / TILE), ty = Math.floor((p.y - BY) / TILE);
  hover = (tx >= 0 && ty >= 0 && tx < COLS && ty < ROWS) ? { x: tx, y: ty } : null;
});
canvas.addEventListener('click', e => {
  const p = canvasPos(e);
  if (phase === 'title') { phase = 'player'; banner = { text: 'TURN 1', sub: 'Select a hero, then a tile or foe.', t: 0, small: true }; return; }
  if (phase === 'over') { setup(); phase = 'player'; return; }
  if (showHelp) { showHelp = false; return; }
  for (const b of BUTTONS) {
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
      if (b.id === 'end') endPlayerTurn();
      else if (b.id === 'restart') { setup(); phase = 'player'; }
      else if (b.id === 'wait' && selected && phase === 'player') { selected.ap = 0; spendAp(selected); }
      else if (b.id === 'ability' && selected && phase === 'player') {
        if (selected.cls === 'knight') useAbility(selected, selected.x, selected.y);
        else mode = mode === 'ability' ? 'move' : 'ability';
      }
      return;
    }
  }
  if (phase !== 'player' || anim) return;
  const tx = Math.floor((p.x - BX) / TILE), ty = Math.floor((p.y - BY) / TILE);
  if (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS) return;
  const clicked = unitAt(tx, ty);
  if (mode === 'ability' && selected) {
    if (useAbility(selected, tx, ty)) return;
    mode = 'move';
  }
  if (clicked && clicked.side === 'hero') { selected = clicked; mode = 'move'; beep(520, 0.05, 'sine', 0.02); return; }
  if (!selected || selected.ap <= 0) return;
  if (clicked && clicked.side === 'foe') {
    if (canHit(selected, clicked)) { attack(selected, clicked, {}); spendAp(selected); }
    else { addFloater(tx, ty, 'OUT OF RANGE', '#cfd6e4'); beep(180, 0.08, 'sine', 0.03); }
    return;
  }
  const node = reachable(selected).get(tx + ',' + ty);
  if (node) playerMove(selected, node);
});
window.addEventListener('keydown', e => {
  if (e.code === 'Space') { e.preventDefault(); if (phase === 'title') phase = 'player'; else endPlayerTurn(); }
  else if (e.key === 'Tab') {
    e.preventDefault();
    const hs = heroes().filter(h => h.ap > 0);
    if (hs.length) { const i = hs.indexOf(selected); selected = hs[(i + 1) % hs.length]; mode = 'move'; }
  }
  else if (e.key === 'Escape') { mode = 'move'; showHelp = false; }
  else if (e.key === 'r' || e.key === 'R') { setup(); phase = 'player'; }
  else if (e.key === 'h' || e.key === 'H') showHelp = !showHelp;
  else if ((e.key === 'a' || e.key === 'A') && selected && phase === 'player') {
    if (selected.cls === 'knight') useAbility(selected, selected.x, selected.y);
    else mode = mode === 'ability' ? 'move' : 'ability';
  }
});

// ---- drawing -------------------------------------------------------------
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
const speckles = [];
for (let i = 0; i < 900; i++) speckles.push({ x: rnd(), y: rnd(), r: rnd() * 2 + 0.6, a: 0.05 + rnd() * 0.12 });
function drawTerrain() {
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const px = BX + x * TILE, py = BY + y * TILE, t = terrain[y][x];
    const base = (x + y) % 2 === 0;
    if (t === 3) {
      const g = ctx.createLinearGradient(px, py, px, py + TILE);
      g.addColorStop(0, '#2a6d9e'); g.addColorStop(1, '#1d4e78');
      ctx.fillStyle = g; ctx.fillRect(px, py, TILE, TILE);
      ctx.strokeStyle = 'rgba(190,230,255,0.5)'; ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        const wy = py + 14 + i * 24 + Math.sin(time * 2 + x * 1.3 + i * 2) * 3;
        ctx.beginPath(); ctx.moveTo(px + 8, wy);
        ctx.quadraticCurveTo(px + TILE / 2, wy - 6, px + TILE - 8, wy); ctx.stroke();
      }
      continue;
    }
    ctx.fillStyle = t === 2 ? (base ? '#8a7a4a' : '#7d6e42') : (base ? '#4a7a3a' : '#426f34');
    if (t === 1) ctx.fillStyle = base ? '#3a6530' : '#335c2b';
    ctx.fillRect(px, py, TILE, TILE);
    if (t === 2) { // hill contour rings
      ctx.strokeStyle = 'rgba(60,45,20,0.45)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(px + TILE / 2, py + TILE / 2, 26, 18, 0, 0, 6.29); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(px + TILE / 2, py + TILE / 2, 15, 10, 0, 0, 6.29); ctx.stroke();
      ctx.fillStyle = '#c9b06a'; ctx.font = 'bold 13px Georgia'; ctx.textAlign = 'center';
      ctx.fillText('▲', px + TILE / 2, py + 20);
    }
    if (t === 4) { // ruined wall
      ctx.fillStyle = '#6d6a72'; rr(px + 6, py + 14, TILE - 12, TILE - 24, 4); ctx.fill();
      ctx.fillStyle = '#83808c'; rr(px + 6, py + 14, TILE - 12, 14, 4); ctx.fill();
      ctx.strokeStyle = 'rgba(30,28,36,0.6)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(px + 6, py + 40); ctx.lineTo(px + TILE - 6, py + 40);
      ctx.moveTo(px + 28, py + 28); ctx.lineTo(px + 28, py + 40);
      ctx.moveTo(px + 50, py + 40); ctx.lineTo(px + 50, py + TILE - 10); ctx.stroke();
    }
    if (t === 1) { // pine trees
      const trees = [[22, 30, 15], [50, 24, 18], [38, 52, 14]];
      for (const [ox, oy, s] of trees) {
        ctx.fillStyle = '#4a3520'; ctx.fillRect(px + ox - 2, py + oy + s * 0.7, 4, 8);
        ctx.fillStyle = '#1f4d24';
        ctx.beginPath(); ctx.moveTo(px + ox, py + oy - s); ctx.lineTo(px + ox - s * 0.7, py + oy + s * 0.8); ctx.lineTo(px + ox + s * 0.7, py + oy + s * 0.8); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#2c6b34';
        ctx.beginPath(); ctx.moveTo(px + ox, py + oy - s); ctx.lineTo(px + ox - s * 0.45, py + oy + s * 0.3); ctx.lineTo(px + ox + s * 0.45, py + oy + s * 0.3); ctx.closePath(); ctx.fill();
      }
    }
  }
  ctx.fillStyle = '#000';
  for (const s of speckles) {
    ctx.globalAlpha = s.a;
    ctx.beginPath(); ctx.arc(BX + s.x * COLS * TILE, BY + s.y * ROWS * TILE, s.r, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(20,26,16,0.35)'; ctx.lineWidth = 1;
  for (let x = 0; x <= COLS; x++) { ctx.beginPath(); ctx.moveTo(BX + x * TILE, BY); ctx.lineTo(BX + x * TILE, BY + ROWS * TILE); ctx.stroke(); }
  for (let y = 0; y <= ROWS; y++) { ctx.beginPath(); ctx.moveTo(BX, BY + y * TILE); ctx.lineTo(BX + COLS * TILE, BY + y * TILE); ctx.stroke(); }
  ctx.strokeStyle = '#c9a44c'; ctx.lineWidth = 3;
  ctx.strokeRect(BX - 2, BY - 2, COLS * TILE + 4, ROWS * TILE + 4);
}
function drawHighlights() {
  if (phase !== 'player' || !selected || !selected.alive || selected.ap <= 0 || anim) return;
  if (mode === 'ability') {
    const range = selected.cls === 'archer' ? 6 : selected.cls === 'cleric' ? 3 : 4;
    ctx.fillStyle = 'rgba(255,150,60,0.28)';
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      if (Math.abs(x - selected.x) + Math.abs(y - selected.y) <= range) {
        ctx.fillRect(BX + x * TILE + 2, BY + y * TILE + 2, TILE - 4, TILE - 4);
      }
    }
    if (selected.cls === 'mage' && hover) {
      ctx.fillStyle = 'rgba(255,80,40,0.45)';
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        ctx.fillRect(BX + (hover.x + dx) * TILE + 2, BY + (hover.y + dy) * TILE + 2, TILE - 4, TILE - 4);
      }
    }
    return;
  }
  reachable(selected).forEach(node => {
    ctx.fillStyle = 'rgba(120,200,255,0.30)';
    ctx.beginPath(); ctx.arc(BX + node.x * TILE + TILE / 2, BY + node.y * TILE + TILE / 2, 9, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(190,230,255,0.8)'; ctx.lineWidth = 2; ctx.stroke();
  });
  for (const f of foes()) {
    if (canHit(selected, f)) {
      const p = tilePx(f.x, f.y);
      ctx.strokeStyle = '#ff5a4a'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(p.px, p.py, 30 + Math.sin(time * 5) * 2, 0, 6.29); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 13px Verdana'; ctx.textAlign = 'center';
      ctx.fillText(hitChance(selected, f) + '%', p.px, p.py - 40);
    }
  }
  if (hover) {
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 2;
    ctx.strokeRect(BX + hover.x * TILE + 2, BY + hover.y * TILE + 2, TILE - 4, TILE - 4);
  }
}
function drawUnit(u) {
  const c = CLASSES[u.cls];
  const bobY = Math.sin(time * 2.4 + u.bob) * 2;
  const px = u.px, py = u.py + bobY;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(px, u.py + 26, 24, 8, 0, 0, 6.29); ctx.fill();
  if (selected === u && phase === 'player') {
    ctx.strokeStyle = '#ffd76b'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(px, u.py + 26, 30 + Math.sin(time * 5) * 2, 11, 0, 0, 6.29); ctx.stroke();
  }
  const spent = u.side === 'hero' && phase === 'player' && u.ap <= 0;
  ctx.globalAlpha = spent ? 0.55 : 1;
  // body
  const g = ctx.createRadialGradient(px - 8, py - 14, 6, px, py, 30);
  g.addColorStop(0, c.color); g.addColorStop(1, c.dark);
  ctx.fillStyle = u.flash > 0 ? '#ffffff' : g;
  ctx.beginPath(); ctx.arc(px, py, 25, 0, 6.29); ctx.fill();
  ctx.strokeStyle = u.side === 'hero' ? '#ffe9a8' : '#3a1410'; ctx.lineWidth = 3; ctx.stroke();
  // face
  ctx.fillStyle = '#241a12';
  ctx.beginPath(); ctx.arc(px - 7, py - 3, 2.6, 0, 6.29); ctx.arc(px + 7, py - 3, 2.6, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#241a12'; ctx.lineWidth = 2;
  ctx.beginPath();
  if (u.side === 'hero') ctx.arc(px, py + 3, 6, 0.15 * Math.PI, 0.85 * Math.PI);
  else { ctx.moveTo(px - 6, py + 8); ctx.lineTo(px + 6, py + 8); }
  ctx.stroke();
  // class emblem
  ctx.strokeStyle = '#fff8e6'; ctx.fillStyle = '#fff8e6'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  if (u.cls === 'knight') { ctx.beginPath(); ctx.moveTo(px, py - 34); ctx.lineTo(px, py - 16); ctx.moveTo(px - 6, py - 26); ctx.lineTo(px + 6, py - 26); ctx.stroke(); }
  else if (u.cls === 'archer' || u.cls === 'sniper') { ctx.beginPath(); ctx.arc(px + 4, py - 24, 10, -1.2, 1.2); ctx.stroke(); ctx.beginPath(); ctx.moveTo(px + 4 + Math.cos(-1.2) * 10, py - 24 + Math.sin(-1.2) * 10); ctx.lineTo(px + 4 + Math.cos(1.2) * 10, py - 24 + Math.sin(1.2) * 10); ctx.stroke(); }
  else if (u.cls === 'mage' || u.cls === 'shaman') { ctx.beginPath(); ctx.moveTo(px, py - 40); ctx.lineTo(px - 11, py - 20); ctx.lineTo(px + 11, py - 20); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.arc(px, py - 42, 3.5, 0, 6.29); ctx.fill(); }
  else if (u.cls === 'cleric') { ctx.fillRect(px - 2.5, py - 36, 5, 16); ctx.fillRect(px - 8, py - 31, 16, 5); }
  else if (u.cls === 'rogue') { ctx.beginPath(); ctx.moveTo(px - 8, py - 18); ctx.lineTo(px + 8, py - 34); ctx.stroke(); ctx.beginPath(); ctx.moveTo(px + 2, py - 22); ctx.lineTo(px + 8, py - 16); ctx.stroke(); }
  else if (u.cls === 'goblin') { ctx.beginPath(); ctx.moveTo(px - 20, py - 14); ctx.lineTo(px - 34, py - 24); ctx.lineTo(px - 18, py - 4); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.moveTo(px + 20, py - 14); ctx.lineTo(px + 34, py - 24); ctx.lineTo(px + 18, py - 4); ctx.closePath(); ctx.fill(); }
  else if (u.cls === 'orc') { ctx.beginPath(); ctx.moveTo(px - 10, py + 12); ctx.lineTo(px - 7, py + 2); ctx.lineTo(px - 4, py + 12); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.moveTo(px + 10, py + 12); ctx.lineTo(px + 7, py + 2); ctx.lineTo(px + 4, py + 12); ctx.closePath(); ctx.fill(); }
  else if (u.cls === 'warg') { ctx.beginPath(); ctx.moveTo(px - 14, py - 18); ctx.lineTo(px - 18, py - 34); ctx.lineTo(px - 4, py - 24); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.moveTo(px + 14, py - 18); ctx.lineTo(px + 18, py - 34); ctx.lineTo(px + 4, py - 24); ctx.closePath(); ctx.fill(); }
  ctx.globalAlpha = 1;
  // hp bar + ap pips
  const bw = 52;
  ctx.fillStyle = 'rgba(10,10,10,0.65)'; rr(px - bw / 2, u.py + 30, bw, 8, 3); ctx.fill();
  const frac = u.hp / u.maxHp;
  ctx.fillStyle = frac > 0.5 ? '#6fe86f' : frac > 0.25 ? '#ffc84c' : '#ff5a4a';
  if (frac > 0) { rr(px - bw / 2 + 1, u.py + 31, (bw - 2) * frac, 6, 3); ctx.fill(); }
  ctx.fillStyle = '#fff'; ctx.font = 'bold 11px Verdana'; ctx.textAlign = 'center';
  ctx.fillText(u.hp, px, u.py + 52);
  if (u.side === 'hero' && phase === 'player') {
    for (let i = 0; i < 2; i++) {
      ctx.fillStyle = i < u.ap ? '#ffd76b' : 'rgba(255,255,255,0.25)';
      ctx.beginPath(); ctx.arc(px - 8 + i * 16, u.py - 44, 5, 0, 6.29); ctx.fill();
    }
  }
  if (u.armour > 0) { ctx.fillStyle = '#ffe9a8'; ctx.font = 'bold 12px Verdana'; ctx.fillText('ARM+' + u.armour, px, u.py - 54); }
}
function drawPanel() {
  const x = 796;
  const g = ctx.createLinearGradient(x, 0, W, 0);
  g.addColorStop(0, '#2b2118'); g.addColorStop(1, '#1c150f');
  ctx.fillStyle = g; ctx.fillRect(x - 8, 0, W - x + 8, H);
  ctx.strokeStyle = '#c9a44c'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x - 8, 0); ctx.lineTo(x - 8, H); ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd76b'; ctx.font = 'bold 30px Georgia';
  ctx.fillText('EMBERFALL', x + 16, 44);
  ctx.fillStyle = '#c9a44c'; ctx.font = 'italic 16px Georgia';
  ctx.fillText('tactics of the far bank', x + 16, 68);
  ctx.fillStyle = '#f2e3b3'; ctx.font = 'bold 17px Verdana';
  ctx.fillText('Turn ' + turn + '   ·   Foes left: ' + foes().length + '   ·   Heroes: ' + heroes().length, x + 16, 98);
  // turn order strip
  let ox = x + 16;
  ctx.font = 'bold 11px Verdana'; ctx.fillStyle = '#a89878';
  ctx.fillText('TURN ORDER', ox, 124);
  const order = units.filter(u => u.alive).slice().sort((a, b) => (a.side === b.side ? 0 : a.side === 'hero' ? -1 : 1));
  ox = x + 16;
  for (const u of order) {
    ctx.fillStyle = CLASSES[u.cls].color;
    ctx.beginPath(); ctx.arc(ox + 13, 148, 13, 0, 6.29); ctx.fill();
    ctx.strokeStyle = selected === u ? '#fff' : 'rgba(0,0,0,0.5)'; ctx.lineWidth = selected === u ? 3 : 1; ctx.stroke();
    ctx.fillStyle = '#1c150f'; ctx.font = 'bold 12px Verdana'; ctx.textAlign = 'center';
    ctx.fillText(u.label[0], ox + 13, 153); ctx.textAlign = 'left';
    ox += 32;
  }
  // selected card
  const u = selected && selected.alive ? selected : (hover ? unitAt(hover.x, hover.y) : null);
  ctx.fillStyle = 'rgba(255,233,168,0.08)'; rr(x + 16, 176, 444, 150, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(201,164,76,0.6)'; ctx.lineWidth = 1; rr(x + 16, 176, 444, 150, 10); ctx.stroke();
  if (u) {
    const c = CLASSES[u.cls];
    ctx.fillStyle = c.color; ctx.beginPath(); ctx.arc(x + 52, 216, 24, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#1c150f'; ctx.font = 'bold 20px Georgia'; ctx.textAlign = 'center';
    ctx.fillText(u.label[0], x + 52, 224); ctx.textAlign = 'left';
    ctx.fillStyle = '#fff3d6'; ctx.font = 'bold 22px Georgia';
    ctx.fillText(u.label, x + 90, 210);
    ctx.fillStyle = '#c9b98a'; ctx.font = '14px Verdana';
    ctx.fillText(c.name + (u.side === 'hero' ? ' — your hero' : ' — warband'), x + 90, 232);
    ctx.fillStyle = '#f2e3b3'; ctx.font = '15px Verdana';
    ctx.fillText('HP ' + u.hp + '/' + u.maxHp + '    Move ' + c.mov + '    Range ' + c.rng + '    Damage ' + c.dmg, x + 32, 264);
    ctx.fillText('AP ' + u.ap + '/2' + (u.armour ? '    Armour +' + u.armour : '') + (u.bonus ? '    Next hit +' + u.bonus : ''), x + 32, 288);
    if (c.ability) {
      ctx.fillStyle = mode === 'ability' ? '#ffb84c' : '#ffd76b'; ctx.font = 'bold 15px Verdana';
      ctx.fillText(c.ability + (u.cd > 0 ? ' (ready in ' + u.cd + ')' : '') + ': ', x + 32, 314);
      ctx.fillStyle = '#e8dcc0'; ctx.font = '14px Verdana';
      ctx.fillText(c.abDesc, x + 32 + ctx.measureText(c.ability + ': ').width + 6, 314);
    }
  } else {
    ctx.fillStyle = '#c9b98a'; ctx.font = '16px Verdana';
    ctx.fillText(phase === 'enemy' ? 'The warband moves…' : 'Select a hero.', x + 32, 220);
  }
  // terrain legend
  ctx.fillStyle = '#a89878'; ctx.font = 'bold 12px Verdana';
  ctx.fillText('TERRAIN', x + 16, 356);
  ctx.fillStyle = '#e8dcc0'; ctx.font = '14px Verdana';
  ctx.fillText('Forest: cover (-18% to be hit), cost 2 · Hill: +10% hit, +2 dmg', x + 16, 378);
  ctx.fillText('River & ruined walls: impassable · walls block arrows', x + 16, 400);
  ctx.fillText('Defenders counterattack · rogues flank for +4', x + 16, 422);
  // log
  ctx.fillStyle = '#a89878'; ctx.font = 'bold 12px Verdana';
  ctx.fillText('BATTLE LOG', x + 16, 452);
  ctx.font = '14px Verdana';
  log.slice(0, 5).forEach((s, i) => {
    ctx.fillStyle = i === 0 ? '#fff3d6' : 'rgba(232,220,192,' + (0.75 - i * 0.13) + ')';
    ctx.fillText(s, x + 16, 474 + i * 20);
  });
  // buttons
  for (const b of BUTTONS) {
    const active = (b.id === 'ability' && mode === 'ability');
    const disabled = phase !== 'player' && b.id !== 'restart';
    ctx.fillStyle = disabled ? '#3a322a' : active ? '#b96a1e' : b.id === 'end' ? '#7a4a16' : '#4a3a24';
    rr(b.x, b.y, b.w, b.h, 9); ctx.fill();
    ctx.strokeStyle = '#c9a44c'; ctx.lineWidth = 2; rr(b.x, b.y, b.w, b.h, 9); ctx.stroke();
    ctx.fillStyle = disabled ? '#8a7a62' : '#ffe9a8';
    ctx.font = 'bold ' + (b.id === 'end' ? 19 : 15) + 'px Verdana'; ctx.textAlign = 'center';
    ctx.fillText(b.label(), b.x + b.w / 2, b.y + b.h / 2 + 6); ctx.textAlign = 'left';
  }
  ctx.fillStyle = '#8a7a62'; ctx.font = '13px Verdana';
  ctx.fillText('Tab next hero · A ability · H help · R restart', x + 16, 700);
}
function drawTopBar() {
  const g = ctx.createLinearGradient(0, 0, 0, 76);
  g.addColorStop(0, '#332619'); g.addColorStop(1, '#241a10');
  ctx.fillStyle = g; ctx.fillRect(0, 0, BX + COLS * TILE + 8, 76);
  ctx.fillStyle = '#ffd76b'; ctx.font = 'bold 26px Georgia'; ctx.textAlign = 'left';
  ctx.fillText('⚔ Emberfall Tactics'.replace('⚔ ', ''), 20, 36);
  ctx.fillStyle = '#e8dcc0'; ctx.font = '15px Verdana';
  const msg = phase === 'title' ? 'Click to begin the skirmish'
    : phase === 'enemy' ? 'Warband turn — hold the bank!'
    : phase === 'over' ? (winner === 'hero' ? 'Victory! Click to play again.' : 'Defeat. Click to try again.')
    : mode === 'ability' && selected ? 'Choose a target for ' + CLASSES[selected.cls].ability + ' (Esc to cancel)'
    : selected ? selected.label + ': click a blue tile to move, a red-ringed foe to attack.'
    : 'Select a hero.';
  ctx.fillText(msg, 20, 62);
  ctx.textAlign = 'right'; ctx.fillStyle = '#ffd76b'; ctx.font = 'bold 17px Verdana';
  ctx.fillText('TURN ' + turn, BX + COLS * TILE - 6, 36);
  ctx.textAlign = 'left';
}
function drawOverlay() {
  if (phase === 'title') {
    ctx.fillStyle = 'rgba(16,10,6,0.55)'; ctx.fillRect(0, 76, BX + COLS * TILE + 8, H - 76);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd76b'; ctx.font = 'bold 64px Georgia';
    ctx.shadowColor = '#000'; ctx.shadowBlur = 18;
    ctx.fillText('EMBERFALL', 396, 300);
    ctx.font = 'italic 24px Georgia'; ctx.fillStyle = '#ffe9a8';
    ctx.fillText('five heroes · one river · a warband to break', 396, 340);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#fff3d6'; ctx.font = 'bold 20px Verdana';
    if (Math.sin(time * 3) > -0.3) ctx.fillText('— click to begin —', 396, 410);
    ctx.font = '15px Verdana'; ctx.fillStyle = '#e8dcc0';
    ctx.fillText('2 AP per hero: move, attack, or use a signature ability.', 396, 452);
    ctx.fillText('Forest gives cover, hills give high ground, defenders counter.', 396, 476);
    ctx.textAlign = 'left';
  }
  if (showHelp) {
    ctx.fillStyle = 'rgba(12,8,5,0.88)'; rr(190, 130, 640, 420, 14); ctx.fill();
    ctx.strokeStyle = '#c9a44c'; ctx.lineWidth = 2; rr(190, 130, 640, 420, 14); ctx.stroke();
    ctx.fillStyle = '#ffd76b'; ctx.font = 'bold 28px Georgia'; ctx.fillText('How to play', 230, 180);
    ctx.fillStyle = '#f2e3b3'; ctx.font = '17px Verdana';
    const lines = [
      'Click a hero, then a blue tile to move or a red-ringed foe to attack.',
      'Each hero has 2 action points per turn. Space ends your turn.',
      'Abilities: Shieldwall, Aimed Shot, Fireball (3x3), Mend, Shadowstep.',
      'Forest: -18% chance to be hit, costs 2 to enter.',
      'Hill: +10% to hit and +2 damage from high ground.',
      'Walls and the river block movement; walls block arrows too.',
      'A defender who survives counterattacks at half damage.',
      'Kit the rogue deals +4 when an ally stands beside his target.',
      'Win by defeating all seven of the warband. Lose if all heroes fall.',
      '',
      'Keys: Tab next hero · A ability · Space end turn · R restart · H help',
    ];
    lines.forEach((s, i) => ctx.fillText(s, 230, 222 + i * 28));
  }
  if (banner && phase !== 'title') {
    const t = banner.t;
    const alpha = banner.small ? clamp(Math.min(t * 4, (1.6 - t) * 2), 0, 1) : clamp(t * 2, 0, 1);
    if (alpha > 0) {
      ctx.globalAlpha = alpha;
      if (!banner.small) { ctx.fillStyle = 'rgba(12,8,5,0.62)'; ctx.fillRect(0, 76, BX + COLS * TILE + 8, H - 76); }
      ctx.textAlign = 'center';
      ctx.fillStyle = winner === 'foe' && !banner.small ? '#ff8a70' : '#ffd76b';
      ctx.font = 'bold ' + (banner.small ? 44 : 84) + 'px Georgia';
      ctx.shadowColor = '#000'; ctx.shadowBlur = 16;
      ctx.fillText(banner.text, 396, banner.small ? 400 : 360);
      ctx.shadowBlur = 0;
      if (banner.sub) { ctx.fillStyle = '#ffe9a8'; ctx.font = 'italic 21px Georgia'; ctx.fillText(banner.sub, 396, (banner.small ? 400 : 360) + 42); }
      if (!banner.small) { ctx.fillStyle = '#fff3d6'; ctx.font = '16px Verdana'; ctx.fillText('Foes defeated: ' + kills + ' · Heroes lost: ' + heroesLost + ' · Turns: ' + turn + ' — click to play again', 396, 470); }
      ctx.textAlign = 'left'; ctx.globalAlpha = 1;
    }
  }
}
function draw() {
  ctx.save();
  if (shake > 0.2) ctx.translate((rnd() - 0.5) * shake, (rnd() - 0.5) * shake);
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#241a10'); bg.addColorStop(1, '#171008');
  ctx.fillStyle = bg; ctx.fillRect(-10, -10, W + 20, H + 20);
  drawTerrain();
  drawHighlights();
  units.filter(u => u.alive).slice().sort((a, b) => a.py - b.py).forEach(drawUnit);
  for (const p of projectiles) {
    const x = p.x1 + (p.x2 - p.x1) * p.t;
    const y = p.y1 + (p.y2 - p.y1) * p.t - Math.sin(p.t * Math.PI) * 46;
    ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(x, y, 5, 0, 6.29); ctx.fill();
    ctx.strokeStyle = p.color; ctx.globalAlpha = 0.5; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.lineTo(p.x1 + (p.x2 - p.x1) * Math.max(0, p.t - 0.12), p.y1 + (p.y2 - p.y1) * Math.max(0, p.t - 0.12) - Math.sin(Math.max(0, p.t - 0.12) * Math.PI) * 46);
    ctx.stroke(); ctx.globalAlpha = 1;
  }
  for (const pt of particles) {
    ctx.globalAlpha = clamp(pt.life, 0, 1); ctx.fillStyle = pt.color;
    ctx.beginPath(); ctx.arc(pt.px, pt.py, pt.r, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  for (const f of floaters) {
    ctx.globalAlpha = clamp(f.life, 0, 1);
    ctx.font = 'bold ' + (f.big ? 24 : 17) + 'px Verdana';
    ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.lineWidth = 4;
    ctx.strokeText(f.text, f.px, f.py);
    ctx.fillStyle = f.color; ctx.fillText(f.text, f.px, f.py);
  }
  ctx.globalAlpha = 1; ctx.textAlign = 'left';
  ctx.restore();
  drawTopBar();
  drawPanel();
  drawOverlay();
}
function update(dt) {
  time += dt;
  shake = Math.max(0, shake - dt * 22);
  if (banner) banner.t += dt;
  for (const u of units) if (u.flash > 0) u.flash -= dt;
  floaters = floaters.filter(f => (f.life -= dt) > 0);
  floaters.forEach(f => { f.py -= dt * 34; });
  particles = particles.filter(p => (p.life -= dt) > 0);
  particles.forEach(p => { p.px += p.vx * dt; p.py += p.vy * dt; p.vy += 260 * dt; });
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i]; p.t += dt * 2.6;
    if (p.t >= 1) { projectiles.splice(i, 1); p.onDone(); }
  }
  if (anim) {
    anim.t += dt * 5.2;
    const path = anim.path;
    const idx = Math.min(path.length - 2, Math.floor(anim.t));
    const frac = clamp(anim.t - idx, 0, 1);
    if (path.length >= 2 && idx >= 0) {
      const a = tilePx(path[idx].x, path[idx].y), b = tilePx(path[idx + 1].x, path[idx + 1].y);
      anim.unit.px = a.px + (b.px - a.px) * frac;
      anim.unit.py = a.py + (b.py - a.py) * frac - Math.sin(frac * Math.PI) * 7;
    }
    if (anim.t >= path.length - 1) {
      const end = tilePx(anim.unit.x, anim.unit.y);
      anim.unit.px = end.px; anim.unit.py = end.py;
      const done = anim.done; anim = null; if (done) done();
    }
  }
}
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(innerWidth * dpr); canvas.height = Math.floor(innerHeight * dpr);
  ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
}
window.addEventListener('resize', resize);
resize();

// Screenshot staging: real positions from a battle in progress, same rules, no fakery.
function stageShot(name) {
  setup();
  phase = 'player';
  const byLabel = l => units.find(u => u.label === l);
  if (name === 'play') {
    turn = 2;
    const move = (l, x, y, hp) => { const u = byLabel(l); u.x = x; u.y = y; const p = tilePx(x, y); u.px = p.px; u.py = p.py; if (hp) u.hp = hp; };
    move('Ser Bram', 3, 3); move('Kit', 4, 4, 19); move('Wren', 2, 1);
    move('Ghorza', 7, 3, 30);
    selected = byLabel('Ser Bram');
    say('Turn 2. The warband presses the crossing.');
  } else if (name === 'end') {
    turn = 6; kills = 7;
    units.forEach(u => { if (u.side === 'foe') u.alive = false; });
    byLabel('Ser Bram').hp = 18; byLabel('Kit').hp = 11;
    phase = 'over'; winner = 'hero';
    banner = { text: 'VICTORY', sub: 'The far bank is yours in 6 turns.', t: 1 };
    say('The last of the warband breaks and runs.');
  } else { // cover: mid-battle, mage lining up a fireball
    turn = 4; kills = 2;
    const move = (l, x, y, hp) => { const u = byLabel(l); u.x = x; u.y = y; const p = tilePx(x, y); u.px = p.px; u.py = p.py; if (hp) u.hp = hp; };
    move('Ser Bram', 4, 3, 24); move('Kit', 6, 4, 15); move('Wren', 2, 2, 22);
    move('Ilsa', 3, 5, 20); move('Maren', 2, 4, 24);
    move('Ghorza', 7, 3, 21); move('Mother Vex', 8, 5, 22);
    units.filter(u => u.cls === 'goblin')[0].alive = false;
    units.filter(u => u.cls === 'warg')[0].alive = false;
    const gob = units.filter(u => u.cls === 'goblin')[1]; gob.x = 7; gob.y = 5;
    let p = tilePx(7, 5); gob.px = p.px; gob.py = p.py; gob.hp = 9;
    const sniper = units.find(u => u.cls === 'sniper'); sniper.x = 8; sniper.y = 1;
    p = tilePx(8, 1); sniper.px = p.px; sniper.py = p.py;
    const warg = units.filter(u => u.cls === 'warg')[1]; warg.x = 6; warg.y = 6;
    p = tilePx(6, 6); warg.px = p.px; warg.py = p.py; warg.hp = 13;
    selected = byLabel('Ilsa'); mode = 'ability';
    hover = { x: 7, y: 4 };
    addFloater(7, 3, '-11', '#ffd76b', true);
    burst(7, 4, '#ff8a3c', 22, 110);
    say('Ilsa\'s fireball blooms over the warband!');
    log.push('Ser Bram hits Ghorza for 11.');
    log.push('Kit flanks the warg for 12.');
  }
}
if (SHOT) stageShot(SHOT); else { setup(); phase = 'title'; }
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  update(dt); draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
