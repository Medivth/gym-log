'use strict';
const APP_VERSION = '2.4.0';

/* ============================== helpers ============================== */
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const clone = o => JSON.parse(JSON.stringify(o));
const num = v => { if (v === '' || v == null) return null; const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };
const r1 = n => Math.round(n * 10) / 10;
const fmt = n => (n == null || n === '' || !Number.isFinite(+n)) ? '–' : String(r1(+n));
const DAY = 86400000;
const isoDate = (d = new Date()) => { const z = new Date(d); z.setMinutes(z.getMinutes() - z.getTimezoneOffset()); return z.toISOString().slice(0, 10); };
const dateFromISO = s => new Date(s + 'T00:00:00');
const shiftISO = (iso, days) => { const d = dateFromISO(iso); d.setDate(d.getDate() + days); return isoDate(d); };
const fmtDate = ts => new Date(ts).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const shortDate = ts => new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const fmtTime = ts => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const fmtDur = ms => { const m = Math.max(1, Math.round(ms / 60000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${m % 60}m`; };
const fmtClock = s => {
  s = Math.max(0, Math.round(s));
  const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
};
const daysAgo = ts => {
  const d = Math.round((dateFromISO(isoDate()) - dateFromISO(isoDate(new Date(ts)))) / DAY);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
};
const e1rm = (w, r) => (w > 0 && r > 0) ? (r === 1 ? w : w * (1 + r / 30)) : 0; // Epley
const moveItem = (arr, i, d) => { const k = i + d; if (k < 0 || k >= arr.length) return false; [arr[i], arr[k]] = [arr[k], arr[i]]; return true; };

let toastTimer;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

// Small drawn icons, used instead of emoji so they look the same on every phone.
const icon = p => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const IC = {
  swords: icon('<path d="M4 4l11 11M20 4L9 15M13 17l4-4M7 13l4 4M4 20l4-4M20 20l-4-4"/>'),
  scroll: icon('<path d="M8 4h10v13a3 3 0 0 1-3 3H6a2 2 0 0 1-2-2v-1h9v1a2 2 0 0 0 2 2M8 4a2 2 0 0 0-2 2v11M11 9h4M11 12.5h4"/>'),
  trophy: icon('<path d="M8 4h8v5a4 4 0 0 1-8 0V4zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M9 20h6M10 17h4"/>'),
  check: icon('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  x: icon('<path d="M6 6l12 12M18 6L6 18"/>'),
  chart: icon('<path d="M3 17l5-5 4 4 8-8M14 8h6v6"/>')
};

/* ============================== state ============================== */
const S = { settings: null, exercises: null, routines: null, sessions: [], weights: [], draft: null };
const KEYS = Object.keys(S);
let V = { screen: 'today' };     // current screen
const stack = [];                // screens to go back to
let persisted = null;
let pickerCb = null;

function applyDefaults() {
  S.settings = { ...clone(DEFAULT_SETTINGS), ...(S.settings || {}) };
  S.settings.inc = { ...DEFAULT_SETTINGS.inc, ...(S.settings.inc || {}) };
  if (!Array.isArray(S.exercises)) S.exercises = clone(DEFAULT_EXERCISES);
  else for (const e of DEFAULT_EXERCISES) if (!S.exercises.some(x => x.id === e.id)) S.exercises.push(clone(e));
  if (!Array.isArray(S.routines)) S.routines = clone(DEFAULT_ROUTINES);
  if (!Array.isArray(S.sessions)) S.sessions = [];
  if (!Array.isArray(S.weights)) S.weights = [];
  S.sessions.sort((a, b) => a.start - b.start);
}

async function load() {
  try {
    for (const k of KEYS) { const v = await DB.get(k); if (v !== undefined) S[k] = v; }
    applyPack(await DB.get('pack'));
  } catch (e) { toast('Storage unavailable: ' + e.message); }
  applyDefaults();
}

function save(...keys) {
  return Promise.all(keys.map(k => DB.set(k, S[k]))).catch(e => toast('Could not save: ' + e.message));
}
const pending = new Set(); let pendTimer;
function saveSoon(k) { pending.add(k); clearTimeout(pendTimer); pendTimer = setTimeout(flush, 400); }
function flush() { clearTimeout(pendTimer); const ks = [...pending]; pending.clear(); if (ks.length) save(...ks); }

/* ============================== lookups ============================== */
const exById = id => S.exercises.find(e => e.id === id) || { id, name: '(deleted exercise)', equip: 'dumbbell', muscle: 'Other' };
const routineById = id => S.routines.find(r => r.id === id);
const uW = () => S.settings.unit;
const uS = () => S.settings.unit === 'lb' ? 'mph' : 'km/h';
const uD = () => S.settings.unit === 'lb' ? 'mi' : 'km';
const EQUIP = { barbell: 'Barbell', dumbbell: 'Dumbbell · per hand', machine: 'Machine', bodyweight: 'Bodyweight' };
const MUSCLES = ['Chest', 'Shoulders', 'Triceps', 'Back', 'Traps', 'Biceps', 'Quads', 'Hamstrings', 'Glutes', 'Calves', 'Abs', 'Other'];

const doneSets = x => (x.sets || []).filter(s => s.done && num(s.r) > 0);

function lastPerformance(exId, before = Infinity) {
  for (let i = S.sessions.length - 1; i >= 0; i--) {
    const s = S.sessions[i];
    if (s.start >= before) continue;
    const x = s.exercises && s.exercises.find(y => y.exId === exId);
    if (x && doneSets(x).length) return { date: s.start, sets: doneSets(x) };
  }
  return null;
}

function lastSessionOf(routineId) {
  for (let i = S.sessions.length - 1; i >= 0; i--) if (S.sessions[i].routineId === routineId) return S.sessions[i];
  return null;
}

function nextRoutineId() {
  const rot = S.settings.rotation.filter(id => routineById(id));
  if (!rot.length) return S.routines[0] && S.routines[0].id;
  const last = [...S.sessions].reverse().find(s => rot.includes(s.routineId));
  if (!last) return rot[0];
  return rot[(rot.indexOf(last.routineId) + 1) % rot.length];
}

/* ============================== body weight ============================== */
function weightStats() {
  const W = [...S.weights].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  const avgAt = iso => {
    const from = shiftISO(iso, -6);
    const xs = W.filter(x => x.date >= from && x.date <= iso);
    return xs.length ? xs.reduce((s, x) => s + x.w, 0) / xs.length : null;
  };
  if (!W.length) return { W, avgAt };
  const latest = W[W.length - 1];
  const avg = avgAt(latest.date);
  const prev = avgAt(shiftISO(latest.date, -7));
  return { W, avgAt, latest, avg, prev, weekChange: (avg != null && prev != null) ? avg - prev : null };
}

function weightAdvice(ws) {
  if (ws.weekChange == null) return 'Weigh in daily for a week or two to see your trend. Do it in the morning, after the bathroom and before eating.';
  const pct = ws.weekChange / ws.avg * 100;
  if (pct < -1) return `Losing ${fmt(-pct)}% a week. That's fast. To protect your muscle, consider eating about 100–200 kcal more per day.`;
  if (pct <= -0.25) return `Losing ${fmt(-pct)}% a week. That's in the target range of 0.25–1%, so keep going.`;
  if (pct < 0.25) return 'About flat this week. If it stays flat for 2–3 weeks, cut about 150 kcal a day or add 10–15 treadmill minutes. Building muscle while losing fat can also hide progress on the scale.';
  return `Up ${fmt(pct)}% this week. That's often water or salt, so wait another week before changing anything.`;
}

function upsertWeight(date, w) {
  const i = S.weights.findIndex(x => x.date === date);
  if (i >= 0) S.weights[i].w = w; else S.weights.push({ date, w });
  S.weights.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  save('weights');
}
const validBodyW = w => w != null && w >= 20 && w <= 700;

function bodyKg() {
  const ws = weightStats();
  if (!ws.latest) return { kg: 80, logged: false };
  return { kg: uW() === 'lb' ? ws.latest.w / 2.20462 : ws.latest.w, logged: true };
}

/* ============================== treadmill ============================== */
// ACSM metabolic equations (walking < 8 km/h, running above).
function treadmillKcal(minutes, speed, incline) {
  const kmh = uW() === 'lb' ? speed * 1.60934 : speed;
  const mpm = kmh * 1000 / 60, g = incline / 100;
  const vo2 = kmh < 8 ? 3.5 + 0.1 * mpm + 1.8 * mpm * g : 3.5 + 0.2 * mpm + 0.9 * mpm * g;
  return Math.max(0, vo2 * bodyKg().kg / 1000 * 5 * minutes);
}

/* ============================== progression ============================== */
function makeHint(e, it, last) {
  const lo = it.repMin, hi = it.repMax;
  if (!last) {
    return { text: e.equip === 'bodyweight'
      ? `First time: do as many clean reps as you can. The target is ${lo}–${hi}.`
      : `First time: pick a weight you can lift for ${lo}–${hi} reps with 1–2 reps left in the tank.` };
  }
  const allTop = last.sets.length >= it.sets && last.sets.every(s => num(s.r) >= hi);
  const topW = Math.max(...last.sets.map(s => num(s.w) || 0));
  if (allTop) {
    const inc = S.settings.inc[e.equip] || 2.5;
    const nw = r1(topW + inc);
    if (e.equip === 'bodyweight' && topW === 0) {
      return { text: `You hit ${hi}+ reps on every set.Time to add weight: hold ${fmt(inc)} ${uW()}.`, applyW: nw };
    }
    return { text: `You hit ${hi} reps on every set last time.Move up to ${fmt(nw)} ${uW()}.`, applyW: nw };
  }
  return { text: `Beat last time: same weight, and add a rep to at least one set (up to ${hi}).` };
}

function buildExercise(it) {
  const e = exById(it.exId);
  const repMin = Math.min(it.repMin, it.repMax), repMax = Math.max(it.repMin, it.repMax);
  const item = { ...it, repMin, repMax };
  const last = lastPerformance(it.exId);
  const sets = [];
  for (let i = 0; i < it.sets; i++) {
    const ls = last ? (last.sets[i] || last.sets[last.sets.length - 1]) : null;
    sets.push({ w: ls && num(ls.w) ? String(ls.w) : '', r: ls ? String(ls.r) : '', done: false });
  }
  return { exId: it.exId, sets, repMin, repMax, rest: it.rest || 90, hint: makeHint(e, item, last) };
}

function findPRs(exercises, before) {
  const prs = [];
  for (const x of exercises) {
    const prevSets = [];
    for (const s of S.sessions) {
      if (s.start >= before || !s.exercises) continue;
      const px = s.exercises.find(y => y.exId === x.exId);
      if (px) prevSets.push(...px.sets);
    }
    if (!prevSets.length) continue; // first time is not a PR
    let best = null;
    for (const st of x.sets) { const v = e1rm(st.w, st.r); if (v > 0 && (!best || v > best.e1)) best = { w: st.w, r: st.r, e1: v }; }
    if (best) {
      const prev = Math.max(0, ...prevSets.map(st => e1rm(num(st.w) || 0, num(st.r) || 0)));
      if (best.e1 > prev + 0.01) prs.push({ exId: x.exId, w: best.w, r: best.r, e1: r1(best.e1) });
    } else {
      const reps = Math.max(...x.sets.map(st => st.r));
      const prevReps = Math.max(0, ...prevSets.filter(st => !(num(st.w) > 0)).map(st => num(st.r) || 0));
      if (reps > prevReps) prs.push({ exId: x.exId, w: 0, r: reps, e1: 0 });
    }
  }
  return prs;
}

/* ============================== theme ============================== */
// Wording that belongs to a setting lives in the theme. A theme pack, loaded from a file
// in Settings, can replace any of it and add a story mode. The pack stays on this device.
const BASE_THEME = {
  house: 'Your House',
  standingIntro: 'Your house honors those who keep their word. Complete your first session to earn standing.',
  report: `Steward's report`,
  reportEmpty: 'Not enough to report yet. Complete a session first.',
  holds: { push: 'Army', pull: 'Supply lines', legs: 'Fortifications', cardio: 'Scouting range' },
  ranks: [[0, 'Recruit'], [4, 'Trooper'], [10, 'Lance Corporal'], [20, 'Corporal'], [30, 'Sergeant']], // rank once this many workouts are done
  units: [[0, 'Recruit depot'], [4, 'Third Company']],
  mentor: [
    'A blade is kept sharp by daily use. So are you.',
    'Honor is built in the hours no one is watching.',
    'The weather does not care how you feel. Train anyway.',
    'Small, faithful efforts raise great houses.',
    'Strength is a promise you keep to your future self.',
    'Do the work in front of you. The rest is noise.',
    'Rest is part of the plan. Quitting is not.',
    'Patience is a weapon. So is the next rep.',
    'The first thing you command is your own body.',
    'Those who train in calm endure in the storm.',
    'One more clean rep. That is how houses rise.',
    'Keep your word to yourself first.'
  ],
  gear: {},   // item id -> { name, desc, how, future }
  medals: {}, // medal id -> { name, desc, how }
  squad: {}   // squad member id -> { name, role, bio, lines, from, until, fate }; a new id adds a member
};
let T = BASE_THEME, PACK = null, STORY = null;
const STEPS = []; // story missions in order: workout number n (in date order) plays mission n

function packProblem(p) { // returns what is wrong with a pack file, or '' if it is usable
  if (!p || p.app !== 'gymlog-pack') return 'That file is not a Gym Log theme pack';
  if (p.theme != null && typeof p.theme !== 'object') return 'The theme pack is damaged';
  if (p.story != null) {
    const s = p.story, texts = o => o && typeof o === 'object' && Object.values(o).every(a => Array.isArray(a) && a.length);
    const ok = Array.isArray(s.chapters) && s.chapters.length && texts(s.roles) && texts(s.outcomes) && s.chapters.every(c =>
      c.title && typeof c.intro === 'string' && c.end && c.end.id && typeof c.end.text === 'string' &&
      Array.isArray(c.steps) && c.steps.length && c.steps.every(st => st.t && typeof st.brief === 'string' && typeof st.after === 'string'));
    if (!ok) return 'The story in that theme pack is damaged';
  }
  return '';
}
function applyPack(p) {
  PACK = p && !packProblem(p) ? p : null;
  const th = (PACK && PACK.theme) || {}, list = k => Array.isArray(th[k]) && th[k].length ? th[k] : BASE_THEME[k];
  T = { ...BASE_THEME, ...th, holds: { ...BASE_THEME.holds, ...(th.holds || {}) }, gear: th.gear || {}, medals: th.medals || {}, squad: th.squad || {},
    ranks: list('ranks'), units: list('units'), mentor: list('mentor') };
  STORY = (PACK && PACK.story) || null;
  STEPS.length = 0;
  if (STORY) STORY.chapters.forEach((c, ci) => {
    c.first = STEPS.length + 1;
    c.steps.forEach(st => STEPS.push({ ...st, ci, n: STEPS.length + 1 }));
    c.last = STEPS.length;
  });
}
const themed = (kind, it) => ({ ...it, ...(T[kind][it.id] || {}) }); // a gear item or medal with the pack's wording

/* ============================== the House ============================== */
// Everything here is calculated from the workout history, never stored,
// so it always matches the log and the rules can be rebalanced later.
const HAWK = '<svg viewBox="0 0 512 512" aria-hidden="true"><polygon fill="currentColor" points="256,140 276,170 270,200 300,190 450,150 430,215 385,225 395,275 345,275 345,320 300,305 285,335 296,400 256,380 216,400 227,335 212,305 167,320 167,275 117,275 127,225 82,215 62,150 212,190 242,200 236,170"/></svg>';

const mentorLine = () => T.mentor[Math.floor(dateFromISO(isoDate()).getTime() / DAY) % T.mentor.length];

const addDays = (ts, n) => { const d = new Date(ts); d.setDate(d.getDate() + n); return d.getTime(); };
const weekStartTs = (d = new Date()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return x.getTime(); };
const weeklyGoal = () => Math.max(1, S.settings.weeklyGoal || 4);

/* ---- duels: every exercise is a duel against the last time you did it ---- */
function setsScore(sets) {
  const s = sets.map(st => ({ w: num(st.w) || 0, r: num(st.r) || 0 })).filter(st => st.r > 0);
  return {
    n: s.length,
    top: Math.max(0, ...s.map(st => e1rm(st.w, st.r))),   // best estimated 1-rep max
    maxReps: Math.max(0, ...s.map(st => st.r)),
    reps: s.reduce((a, st) => a + st.r, 0)
  };
}
// Win by a better top set (heavier or more reps). If the top sets match, total reps decide.
// "live" is used mid-exercise, when comparing total reps would be unfair.
function duelOutcome(nowSets, prevSets, live = false) {
  const a = setsScore(nowSets), b = setsScore(prevSets);
  if (!b.n) return 'new';
  const cmp = (x, y) => x > y * 1.001 ? 1 : x < y * 0.999 ? -1 : 0;
  let c = (a.top > 0 || b.top > 0) ? cmp(a.top, b.top) : cmp(a.maxReps, b.maxReps);
  if (c === 0 && !live) c = cmp(a.reps, b.reps);
  return c > 0 ? 'win' : c < 0 ? 'loss' : 'draw';
}
const duelCache = new Map();
function sessionDuels(s) {
  if (!s.exercises) return [];
  if (!duelCache.has(s.id)) {
    duelCache.set(s.id, s.exercises.map(x => {
      const prev = lastPerformance(x.exId, s.start);
      return { exId: x.exId, result: prev ? duelOutcome(x.sets, prev.sets) : 'new' };
    }));
  }
  return duelCache.get(s.id);
}
function duelRecord(duels) {
  const r = { win: 0, draw: 0, loss: 0 };
  duels.forEach(d => { if (r[d.result] != null) r[d.result]++; });
  return r;
}
const recordText = r => `${r.win}–${r.draw}–${r.loss}`;
const DUEL_LABEL = { win: 'Duel won', draw: 'Duel drawn', loss: 'Duel lost', new: 'New opponent' };
const duelInner = d => (d.cls === 'new' ? '' : IC.swords + ' ') + esc(d.text); // badge contents: crossed swords + label
function duelBit(s) {
  const r = duelRecord(sessionDuels(s));
  return r.win + r.draw + r.loss ? ` · ${IC.swords} ${recordText(r)}` : '';
}
function liveDuel(x) {
  const last = lastPerformance(x.exId);
  if (!last) return { cls: 'new', text: 'New opponent: set the mark to beat' };
  const done = doneSets(x);
  if (!done.length) return { cls: 'pending', text: 'Not yet engaged' };
  const finished = x.sets.every(s => s.done);
  const r = duelOutcome(done, last.sets, !finished && done.length < last.sets.length);
  if (finished) return { cls: r, text: DUEL_LABEL[r] };
  return { win: { cls: 'win', text: 'Winning the duel' }, draw: { cls: 'draw', text: 'Level with last time' }, loss: { cls: 'loss', text: 'Behind last time' } }[r];
}
function updateDuel(i) { // refresh one exercise's fight, and the enemy line at the top, without redrawing the screen
  const el = $('#duel-' + i), x = S.draft && S.draft.exercises && S.draft.exercises[i];
  if (!el || !x) return;
  const f = foeState(x);
  if (!f) return;
  const d = liveDuel(x);
  el.className = 'duel small ' + d.cls; el.textContent = d.text;
  $('#foe-' + i).classList.toggle('beaten', f.beaten);
  $('#foe-hp-' + i).style.width = Math.round(f.hp * 100) + '%';
  $('#foe-log-' + i).textContent = foeLog(f);
  const b = battleTop(S.draft), c = $('#bt-count'), bar = $('#bt-bar');
  if (c) c.textContent = `${b.down} of ${b.foes} beaten`;
  if (bar) bar.style.width = b.pct + '%';
}

/* ---- the oath (weekly goal) and standing in the house ---- */
function oath() {
  const goal = weeklyGoal(), thisWeek = weekStartTs();
  const count = from => { const to = addDays(from, 7); return S.sessions.filter(s => s.start >= from && s.start < to).length; };
  const done = count(thisWeek);
  let streak = done >= goal ? 1 : 0;
  if (S.sessions.length) {
    const first = weekStartTs(new Date(S.sessions[0].start));
    for (let w = addDays(thisWeek, -7); w >= first; w = addDays(w, -7)) { if (count(w) >= goal) streak++; else break; }
  }
  return { goal, done, streak };
}
function standing() {
  if (!S.sessions.length) return null;
  const today0 = dateFromISO(isoDate()).getTime();
  const first = dateFromISO(isoDate(new Date(S.sessions[0].start))).getTime();
  const windowDays = Math.max(1, Math.min(28, Math.round((today0 - first) / DAY) + 1));
  const from = addDays(today0, -(windowDays - 1));
  const done = S.sessions.filter(s => s.start >= from).length;
  const pct = Math.min(100, Math.round(done / Math.max(1, weeklyGoal() * windowDays / 7) * 100));
  const [title, cls] = pct >= 90 ? ['Honored', 'strong'] : pct >= 70 ? ['Trusted', 'strong'] : pct >= 40 ? ['Tested', 'neglected'] : ['Wavering', 'crumbling'];
  return { pct, title, cls, done, windowDays };
}

/* ---- the stronghold: each workout type builds one part of it ---- */
const ico = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const HOLDS = [
  { id: 'push', name: 'Army', icon: ico('<path d="M4 4l11 11M20 4L9 15M13 17l4-4M7 13l4 4M4 20l4-4M20 20l-4-4"/>') },
  { id: 'pull', name: 'Supply lines', icon: ico('<path d="M12 3l7 6-7 12L5 9l7-6zM5 9h14M12 3v18"/>') },
  { id: 'legs', name: 'Fortifications', icon: ico('<path d="M4 21V8h4V5h3v3h2V5h3v3h4v13H4zM10 21v-5h4v5"/>') },
  { id: 'cardio', name: 'Scouting range', icon: ico('<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5 5-2z"/>') }
];
const HOLD_STATUS = { strong: 'Strong', neglected: 'Neglected', crumbling: 'Crumbling', none: 'Unclaimed' };
const holdTier = lvl => lvl >= 10 ? 'Citadel' : lvl >= 6 ? 'Stronghold' : lvl >= 3 ? 'Garrison' : lvl >= 1 ? 'Outpost' : 'Bare sand';
function holdLevel(points) { // reaching level n takes 20 × n(n+1)/2 points in total
  const lvl = Math.floor((Math.sqrt(1 + 8 * points / 20) - 1) / 2);
  const cur = 20 * lvl * (lvl + 1) / 2, next = 20 * (lvl + 1) * (lvl + 2) / 2;
  return { lvl, into: points - cur, need: next - cur };
}
function sessionYield(s) {
  if (s.type === 'cardio') return Math.round(Math.min(60, num(s.cardio.minutes) || 0) * 0.75);
  const sets = Math.min(20, s.exercises.reduce((a, x) => a + x.sets.length, 0));
  return sets + 3 * duelRecord(sessionDuels(s)).win; // sets done, plus a bonus for each duel won
}
function stronghold() {
  const today0 = dateFromISO(isoDate()).getTime();
  return HOLDS.map(h => {
    const ss = S.sessions.filter(s => s.routineId === h.id);
    const points = ss.reduce((a, s) => a + sessionYield(s), 0);
    const last = ss.length ? ss[ss.length - 1].start : null;
    const idle = last == null ? null : Math.max(0, Math.round((today0 - dateFromISO(isoDate(new Date(last))).getTime()) / DAY));
    const status = last == null ? 'none' : idle <= 8 ? 'strong' : idle <= 14 ? 'neglected' : 'crumbling';
    return { ...h, name: T.holds[h.id] || h.name, points, idle, status, count: ss.length, ...holdLevel(points) };
  });
}

/* ---- the weekly report: last 7 days against the 7 before ---- */
function weeklyReport() {
  if (!S.sessions.length) return null;
  const now = Date.now(), t7 = now - 7 * DAY, t14 = now - 14 * DAY;
  const cur = S.sessions.filter(s => s.start >= t7), prev = S.sessions.filter(s => s.start >= t14 && s.start < t7);
  const mins = a => Math.round(a.filter(s => s.type === 'cardio').reduce((n, s) => n + (num(s.cardio.minutes) || 0), 0));
  const lines = [];
  lines.push(`<b>${cur.length}</b> session${cur.length === 1 ? '' : 's'} in the last 7 days (${prev.length} the week before): ${cur.filter(s => s.type !== 'cardio').length} lifting, ${mins(cur)} treadmill minutes.`);
  const rec = duelRecord(cur.flatMap(sessionDuels));
  if (rec.win + rec.draw + rec.loss) lines.push(`Duels: <b>${rec.win}</b> won, ${rec.draw} drawn, ${rec.loss} lost.`);

  const improved = [], stalled = [], seen = new Set();
  for (const s of cur) for (const x of (s.exercises || [])) {
    if (seen.has(x.exId)) continue;
    seen.add(x.exId);
    const vals = S.sessions.filter(q => q.exercises && q.exercises.some(y => y.exId === x.exId))
      .map(q => { const sc = setsScore(q.exercises.find(y => y.exId === x.exId).sets); return sc.top > 0 ? sc.top : sc.maxReps; });
    const n = vals.length;
    if (n >= 2) {
      const before = Math.max(...vals.slice(0, n - 1));
      if (before > 0 && vals[n - 1] > before * 1.001) improved.push({ name: exById(x.exId).name, pct: (vals[n - 1] / before - 1) * 100 });
    }
    if (n >= 3 && Math.max(vals[n - 1], vals[n - 2]) <= vals[n - 3] * 1.001) stalled.push(exById(x.exId).name);
  }
  improved.sort((a, b) => b.pct - a.pct);
  if (improved.length) lines.push(`Stronger than ever: ${improved.slice(0, 3).map(i => `${esc(i.name)} (+${fmt(i.pct)}%)`).join(', ')}.`);
  if (stalled.length) lines.push(`No progress in 3 sessions: ${stalled.slice(0, 2).map(esc).join(', ')}.`);
  const ws = weightStats();
  if (ws.avg != null) lines.push(`Body weight: 7-day average ${fmt(ws.avg)} ${uW()}${ws.weekChange != null ? `, ${ws.weekChange > 0 ? '+' : ''}${fmt(ws.weekChange)} vs last week` : ''}.`);

  // One directive, the most important thing first.
  const weak = stronghold().filter(h => h.status === 'neglected' || h.status === 'crumbling').sort((a, b) => b.idle - a.idle)[0];
  const pct = ws.weekChange != null ? ws.weekChange / ws.avg * 100 : null;
  const goal = weeklyGoal();
  let directive;
  if (!cur.length) {
    const r = routineById(nextRoutineId());
    directive = `No training in 7 days. Return with ${r ? r.name : 'your next session'}. One session restores momentum.`;
  } else if (weak) {
    const r = routineById(weak.id);
    directive = `${weak.name} ${weak.status}: no ${r ? r.name : weak.id} day in ${weak.idle} days. Make it your next session.`;
  } else if (pct != null && pct < -1) {
    directive = `You are losing ${fmt(-pct)}% of your body weight a week. That is too fast to hold on to muscle. Eat about 100–200 kcal more per day.`;
  } else if (stalled.length) {
    directive = `${stalled[0]} has stalled. Next session, take 10% off the weight and rebuild with clean reps.`;
  } else if (cur.length < goal) {
    directive = `${cur.length} of ${goal} sworn sessions in the last 7 days. Protect the schedule first. Progress follows consistency.`;
  } else if (pct != null && pct > -0.25) {
    directive = 'Body weight is not falling. Add 10 minutes to each treadmill session, or trim about 150 kcal a day.';
  } else {
    directive = 'Hold the course. Add one rep wherever you can.';
  }
  return { lines, directive };
}

/* ============================== story mode ============================== */
// The story comes from a theme pack, if one is loaded. Workout number n (in date order) plays
// mission n, so the story, like everything else in the House, is worked out from the history.
const storyDone = () => S.sessions.length;
const soldierName = () => (S.settings.soldier || '').trim() || 'Soldier';
const lastAt = (table, n) => { let r = table[0][1]; for (const [at, v] of table) if (n >= at) r = v; return r; };
const rankAt = n => lastAt(T.ranks, n);
const isTraining = n => STEPS[n - 1] ? !!STEPS[n - 1].training : n <= 4; // the first workouts set your baselines
const storyText = t => esc(t).replace(/\{name\}/g, esc(soldierName()));
const storyParas = t => t.split(/\n\s*\n/).map(p => `<p>${storyText(p.trim())}</p>`).join('');
const pickLine = (arr, n) => arr[n % arr.length];
const GRADE = { decisive: 'Decisive victory', win: 'Victory', hard: 'Hard-won victory', training: 'Baseline recorded' };
const GRADE_CLS = { decisive: 'win', win: 'win', hard: 'draw', training: 'new' };

// The story always advances. A better workout than last time gives a better result.
function battleGrade(s) {
  if (s.type === 'cardio') {
    let prev = null;
    for (const q of S.sessions) { if (q.start >= s.start) break; if (q.type === 'cardio') prev = q; }
    if (!prev) return 'win';
    const a = s.cardio.kcal || 0, b = prev.cardio.kcal || 0; // kcal reflects time, speed and incline together
    return a > b * 1.03 ? 'decisive' : a < b * 0.9 ? 'hard' : 'win';
  }
  const r = duelRecord(sessionDuels(s));
  if (!(r.win + r.draw + r.loss)) return 'win';
  return r.win > r.loss ? 'decisive' : r.win < r.loss ? 'hard' : 'win';
}
function roleLine(routineId, type, n) {
  const key = type === 'cardio' ? 'cardio' : (routineId === 'pull' || routineId === 'legs') ? routineId : 'push';
  return pickLine(STORY.roles[key], n);
}
function stepResult(n) {
  const s = S.sessions[n - 1], st = STEPS[n - 1];
  if (!s || !st) return null;
  const grade = st.training ? 'training' : battleGrade(s);
  return { s, st, grade,
    line: st.training ? '' : pickLine(STORY.outcomes[grade], n),
    role: st.training ? '' : roleLine(s.routineId, s.type, n) };
}
function commendations() {
  let c = 0;
  for (let n = 1; n <= storyDone(); n++) {
    if (!isTraining(n) && battleGrade(S.sessions[n - 1]) === 'decisive') c++;
  }
  return c;
}
function longEntries() { // interludes and chapter endings, with whether each is unlocked and read
  const N = storyDone(), read = S.settings.storyRead || {}, out = [];
  if (!STORY) return out;
  STORY.chapters.forEach((c, ci) => {
    (c.beats || []).forEach(b => out.push({ ...b, ci, kind: 'beat', unlocked: N >= b.at, read: !!read[b.id] }));
    out.push({ ...c.end, ci, at: c.last, kind: 'end', unlocked: N >= c.last, read: !!read[c.end.id] });
  });
  return out.sort((a, b) => a.at - b.at);
}
const stepKind = st => st.training ? 'Training' : 'Mission';

function todayStoryHTML() {
  if (!STORY) return '';
  if (S.settings.soldier == null) {
    return `<section class="card story"><div class="house">Story mode</div><h3>Enlist</h3>
      <div class="prose small">${storyParas(STORY.chapters[0].intro)}</div>
      <div class="row" style="margin-top:10px"><input id="enlist-name" placeholder="Name your soldier" autocomplete="off" maxlength="24">
      <button class="btn primary" data-act="enlist">Enlist</button></div></section>`;
  }
  let h = '';
  const unread = longEntries().filter(e => e.unlocked && !e.read);
  if (unread.length) {
    h += `<button class="card resume" data-act="entry" data-kind="long" data-id="${unread[0].id}"><div class="house">New in the archive</div>
      <div class="big">${IC.scroll} ${esc(unread[0].title)}</div><div class="small">Tap to read</div></button>`;
  }
  const n = storyDone() + 1, st = STEPS[n - 1];
  if (st) {
    h += `<section class="card story"><div class="row between"><div class="house">${stepKind(st)} ${n} · ${esc(STORY.chapters[st.ci].title)}</div>
      <button class="link" data-act="archive" style="padding:0 4px">Archive ›</button></div>
      <h3>${esc(st.t)}</h3><div class="small muted">${esc(st.loc)}</div>
      <div class="prose small">${storyParas(st.brief)}</div>
      <div class="small muted">${st.training ? 'Complete a workout below to set your baseline.' : 'Complete a workout below to prepare. How you train decides how the battle goes.'}</div></section>`;
  } else {
    h += `<section class="card story"><div class="row between"><div class="house">Story mode</div><button class="link" data-act="archive" style="padding:0 4px">Archive ›</button></div>
      <h3>To be continued</h3><div class="small muted">You have reached the end of the chapters written so far. Keep training. Every workout still counts, and the story will pick up from here.</div></section>`;
  }
  return h;
}
function workoutStoryHTML(d) {
  const n = storyDone() + 1, st = STEPS[n - 1];
  if (!st) return '';
  return `<section class="card story small"><div class="house">${st.training ? 'Training' : 'Preparing for mission'} ${n}</div><b>${esc(st.t)}</b>
    ${st.training ? '' : `<div class="muted">${esc(roleLine(d.routineId, d.type, n))}</div>`}</section>`;
}
function sessionStoryHTML(s) {
  const n = S.sessions.indexOf(s) + 1, r = stepResult(n);
  if (!r) return '';
  const opened = longEntries().filter(e => e.at === n && e.unlocked);
  return `<section class="card story"><div class="row between"><div class="house">${stepKind(r.st)} ${n}</div>
    <span class="duel small ${GRADE_CLS[r.grade]}" style="margin:0">${GRADE[r.grade]}</span></div>
    <h3>${esc(r.st.t)}</h3>
    <div class="prose small">${r.line ? `<p>${storyText(r.line)}</p>` : ''}${storyParas(r.st.after)}</div>
    ${opened.map(e => `<button class="btn block" data-act="entry" data-kind="long" data-id="${e.id}" style="margin-top:8px">${IC.scroll} Read: ${esc(e.title)}</button>`).join('')}</section>`;
}
function campaignCardHTML() {
  const N = storyDone(), com = commendations();
  if (!STORY) {
    return `<section class="card story"><div class="house">Your character</div>
      <h3>${esc(rankAt(N))} ${esc(soldierName())}</h3>
      <div class="small muted">${N} workout${N === 1 ? '' : 's'} completed · ${com} commendation${com === 1 ? '' : 's'} for decisive victories</div>
      <button class="btn sm block" data-act="sheet" style="margin-top:10px">Character sheet</button></section>`;
  }
  const next = STEPS[N], c = STORY.chapters[(next || STEPS[STEPS.length - 1]).ci];
  const len = c.last - c.first + 1, done = Math.max(0, Math.min(len, N - c.first + 1));
  return `<section class="card story"><div class="row between"><div class="house">Campaign · Act ${c.act}</div>
    <button class="link" data-act="archive" style="padding:0 4px">Archive ›</button></div>
    <h3>${esc(rankAt(N))} ${esc(soldierName())}</h3>
    <div class="small muted">${esc(c.title)} · ${esc(c.place)}</div>
    <div class="meter"><i style="width:${Math.round(done / len * 100)}%"></i></div>
    <div class="small muted">${done} of ${len} missions in this chapter · ${com} commendation${com === 1 ? '' : 's'} for decisive victories</div>
    <button class="btn sm block" data-act="sheet" style="margin-top:10px">Character sheet</button></section>`;
}

/* ============================== the squad ============================== */
// Six soldiers who serve beside you. What has happened to them is worked out from the workout
// history, like everything else: a hard-won battle wounds one of them for three missions,
// and a decisive victory earns a commendation and brings the wounded back a mission sooner.
// A theme pack can rename them and say when one joins ("from") or is lost ("until", "fate").
const SQUAD = [
  { id: 'lead', post: 'lead', name: 'Captain Maren Holt', role: 'Company captain',
    bio: `Twenty years in the house colours. Has never once raised her voice, and has never needed to.`,
    face: { skin: '#b98d6b', hair: '#3a2a22', style: 'bun', brow: 'stern', mouth: 'flat' },
    lines: {
      welcome: [`New to the section? Good. Your first four sessions set your marks. After that, we fight.`],
      before: [`Kit checked, straps tight. I want you in the line early.`, `Same drill as always. Do it properly and you will not need luck.`, `I do not need heroes. I need you where I put you, every time.`],
      decisive: [`That was clean work. Do not let it go to your head.`, `I wrote your name in the report. Twice, by mistake. I left it.`],
      win: [`The line held. That is the job.`, `Good enough to do again tomorrow. So we will.`],
      hard: [`We got through. We will not get through like that twice.`, `Ugly, but we are all still answering roll. Mostly.`],
      training: [`Your marks are on my slate now. That is what you have to beat.`, `Recorded. I will be watching whether the numbers move.`],
      idle: [`{n} days since I saw you at muster. The section noticed.`, `Your place in the line has stood empty for {n} days. Fill it.`, `Rest is one thing. {n} days is another. Come back.`] } },
  { id: 'push', post: 'push', name: 'Dace Merrow', role: 'Front rank',
    bio: `A blacksmith's son who enlisted on a dare. Loud, generous, and first through every door.`,
    face: { skin: '#e0c2a2', hair: '#b5651d', style: 'tuft', mouth: 'smile', beard: true },
    lines: {
      before: [`I am on your left today. Try to keep up.`, `Bet you my bread ration I break through before you do.`, `Shoulders loose, chin down. Let us go and lean on them.`],
      decisive: [`Did you see them fold? Tell me you saw it.`, `You hit like a siege ram today. I am almost jealous.`],
      win: [`Not pretty, but they moved and we did not.`, `I will take it. First round is on whoever counted fewest.`],
      hard: [`They pushed back harder than I liked. Next time we push first.`, `My arms are finished. Yours looked worse.`] } },
  { id: 'pull', post: 'pull', name: 'Ilsa Venn', role: 'Climber',
    bio: `Grew up on the sea cliffs gathering eggs. Trusts rope more than people, and says so.`,
    face: { skin: '#8d6a4f', hair: '#1a1a1a', style: 'long', mouth: 'wry' },
    lines: {
      before: [`Rope is coiled. I go first, you haul. Do not drop me.`, `Check your grip before you need it.`, `Quiet hands today. The wall hears everything.`],
      decisive: [`You pulled the whole line up that wall. I noticed.`, `Nothing slipped. That is the highest praise I have.`],
      win: [`We got up and over. Nobody fell. Fine.`, `Adequate. I mean that kindly.`],
      hard: [`Your grip went before the top. Work on it.`, `I carried more rope than I should have. Next time, more pull.`] } },
  { id: 'legs', post: 'legs', name: 'Bram Oake', role: 'Anchor',
    bio: `A farmer before the levy. The oldest trooper in the section, and the hardest to move.`,
    face: { skin: '#cbb394', hair: '#5a4634', style: 'bald', mouth: 'smile', beard: true },
    lines: {
      before: [`I will plant on your right. Lean on me if you must.`, `Feet first, friend. Everything else follows the feet.`, `Long day ahead. Eat something.`],
      decisive: [`Nothing moved you today. I would know. I tried once.`, `That is how a wall stands. Well done.`],
      win: [`We held our ground. A good day's holding.`, `Steady enough. Steady wins more than people think.`],
      hard: [`Your legs went early. No shame in it. We build them back.`, `They shifted us a pace. Only a pace.`] } },
  { id: 'cardio', post: 'cardio', name: 'Tamsin Reyl', role: 'Runner',
    bio: `The youngest in the section. Carries messages faster than most people can read them.`,
    face: { skin: '#d9b08c', hair: '#2a211c', style: 'crop', mouth: 'smile' },
    lines: {
      before: [`Race you to the ridge. I will give you a head start.`, `I have run the route twice already. It is longer than it looks.`, `Breathe through the nose. The captain says so. I never manage it.`],
      decisive: [`You kept pace with me! Nobody keeps pace with me.`, `The message got there before they had finished writing the reply.`],
      win: [`We made the time. That barely counts as sweating.`, `Not our fastest. Not our slowest either.`],
      hard: [`You were blowing hard by halfway. I slowed down. A bit.`, `We got there late. The captain's face said plenty.`] } },
  { id: 'medic', post: 'medic', name: 'Jory Ashdown', role: 'Medic',
    bio: `Has patched up three generations of soldiers and has opinions about all of them.`,
    face: { skin: '#c9a88a', hair: '#c9c9c4', style: 'side', brow: 'stern', mouth: 'wry', scar: true },
    lines: {
      before: [`Try to bring everyone back in one piece. It saves me thread.`, `I have packed extra bandages. That is not an opinion on you.`, `Drink water. Sleep. Nobody listens.`],
      decisive: [`Nothing to stitch. I hardly know what to do with myself.`, `A quiet tent tonight. Keep doing whatever that was.`],
      win: [`Scrapes and bruises. I have had worse mornings.`, `Everyone walked back. I call that a good day.`],
      hard: [`A busy night for me. Train harder and I sleep more.`, `I am running low on thread. Think about that.`],
      tending: [`{name} is mending. {n} more mission{s} and I will sign the release.`, `{name} keeps asking when. I keep saying {n} more mission{s}.`] } }
];
const postOf = s => s.type === 'cardio' ? 'cardio' : (s.routineId === 'pull' || s.routineId === 'legs') ? s.routineId : 'push';
const say = (m, key, n, v = {}) => { const a = (m.lines && m.lines[key]) || []; return a.length ? a[Math.abs(n) % a.length].replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '') : ''; };
let squadMemo = null; // cleared on every render
function squad() {
  if (squadMemo) return squadMemo;
  const N = S.sessions.length;
  const merge = (m, o) => ({ ...m, ...o, face: { ...m.face, ...(o.face || {}) }, lines: { ...m.lines, ...(o.lines || {}) } });
  const members = SQUAD.map(m => merge(m, T.squad[m.id] || {}));
  for (const [id, o] of Object.entries(T.squad)) { // members a theme pack adds: they borrow the voice of whoever holds the same post
    const like = SQUAD.find(m => m.post === o.post);
    if (!SQUAD.some(m => m.id === id) && like && o.name) members.push({ ...merge(like, o), id });
  }
  const st = {};
  members.forEach(m => { st[m.id] = { out: 0, down: false, wounds: 0, commend: 0, beside: 0 }; });
  const serving = (m, n) => n >= (m.from || 1) && !(m.until && n > m.until);
  const fit = (m, n) => serving(m, n) && st[m.id].out < n; // "out" is the last mission they miss
  const mateFor = (post, n) => members.find(m => m.post === post && fit(m, n)) || null;
  const events = [];
  for (let n = 1; n <= N; n++) {
    const s = S.sessions[n - 1];
    const ev = { grade: isTraining(n) ? 'training' : battleGrade(s), returned: [], wounded: null, commended: null, beside: null,
      lost: members.filter(m => m.until === n).map(m => m.id) };
    members.forEach(m => { const q = st[m.id]; if (q.down && q.out < n) { q.down = false; if (serving(m, n)) ev.returned.push(m.id); } });
    const mate = mateFor(postOf(s), n);
    if (mate) { ev.beside = mate.id; st[mate.id].beside++; }
    if (ev.grade === 'hard') {
      const pool = members.filter(m => fit(m, n) && m.until !== n);
      const hit = (mate && mate.until !== n ? mate : null) || (pool.length ? pool[n % pool.length] : null);
      if (hit) { const q = st[hit.id]; q.out = n + 3; q.down = true; q.wounds++; ev.wounded = hit.id; }
    } else if (ev.grade === 'decisive') {
      const who = mate || mateFor('lead', n);
      if (who) { st[who.id].commend++; ev.commended = who.id; }
      members.forEach(m => { const q = st[m.id]; if (q.down && q.out > n) q.out--; });
    }
    events.push(ev);
  }
  members.forEach(m => {
    const q = st[m.id];
    m.stats = q;
    m.status = m.until && N >= m.until ? 'gone' : (m.from || 1) > N + 1 ? 'later' : q.out > N ? 'wounded' : 'fit';
    m.backIn = Math.max(0, q.out - N);
  });
  squadMemo = { members, events, byId: id => members.find(m => m.id === id),
    mate: post => members.find(m => m.post === post && m.status === 'fit') || null };
  return squadMemo;
}
function squadNotes(ev, q) { // what happened to the section in one mission, as plain sentences
  if (!ev) return [];
  const name = id => q.byId(id).name, out = [];
  ev.returned.forEach(id => out.push(`${name(id)} is back in the line.`));
  if (ev.wounded) out.push(`${name(ev.wounded)} was wounded and will miss the next three missions.`);
  if (ev.commended) out.push(`${name(ev.commended)} was commended for the day's work.`);
  (ev.lost || []).forEach(id => out.push(`${name(id)} is gone. ${q.byId(id).fate || ''}`.trim()));
  return out;
}
function comradeRemark() { // who speaks to you on the Today screen, and what they say
  const q = squad(), N = S.sessions.length, day = Math.floor(dateFromISO(isoDate()).getTime() / DAY);
  const lead = q.members.find(m => m.post === 'lead' && m.status === 'fit');
  if (!N) return lead ? { m: lead, text: say(lead, 'welcome', 0) } : null;
  const idle = Math.floor((Date.now() - S.sessions[N - 1].start) / DAY);
  if (idle >= 3 && lead) return { m: lead, text: say(lead, 'idle', day, { n: idle }) };
  const hurt = q.members.find(m => m.status === 'wounded'), medic = q.mate('medic');
  if (hurt && medic && day % 2 === 0) return { m: medic, text: say(medic, 'tending', day, { name: hurt.name, n: hurt.backIn, s: hurt.backIn === 1 ? '' : 's' }) };
  const r = routineById(nextRoutineId());
  const m = (r && q.mate(postOf({ type: r.type, routineId: r.id }))) || lead || q.members.find(x => x.status === 'fit');
  return m ? { m, text: say(m, 'before', day) } : null;
}

// Drawn portraits. Each face is built from a few parts so that no two soldiers look alike.
function portraitSVG(m) {
  const f = m.face, dark = '#1a1a1a', eye = f.eye || dark;
  const cap = `<path d="M20.5 27c-1-9 4-14 11.5-14s12.5 5 11.5 14c-2-5-6-7-11.5-7s-9.5 2-11.5 7z"/>`;
  const hair = {
    crop: cap,
    bun: cap + `<circle cx="32" cy="10.5" r="4.5"/>`,
    long: `<path d="M20 28c-2-10 4-16 12-16s14 6 12 16l1 20h-6l1-19c-2-4-5-6-8-6s-6 2-8 6l1 19h-6z"/>`,
    tuft: `<path d="M20.5 27c-1-6 1-10 3-12l2 3 2-6 3 4 3-5 2 5 4-3 1 6 3-1c1 3 1 6 0 9-2-5-6-7-11.5-7s-9.5 2-11.5 7z"/>`,
    side: `<path d="M20.6 31c-1.8-5-.8-10 1.6-12.5l.8 7zM43.4 31c1.8-5 .8-10-1.6-12.5l-.8 7z"/>`,
    bald: ''
  }[f.style] || '';
  const brow = f.brow === 'stern' ? 'M25 24.4l5 1.7M39 24.4l-5 1.7' : 'M25 25.4l5-.4M39 25.4l-5-.4';
  const mouth = { smile: 'M28.5 36q3.5 2.6 7 0', flat: 'M29 36.6h6', wry: 'M28.5 36.8q4 .8 7-1.2' }[f.mouth] || 'M29 36.6h6';
  return `<svg class="face ${m.status || 'fit'}" viewBox="0 0 64 64" role="img" aria-label="${esc(m.name)}">
    <rect width="64" height="64" fill="#16211b"/>
    <path d="M6 64c1-13 9-17 26-17s25 4 26 17z" fill="#1d4a32"/><rect x="27.5" y="39" width="9" height="10" fill="${f.skin}"/>
    <path d="M26 47l6 7 6-7" fill="none" stroke="#0f1a14" stroke-width="2.5"/>
    ${f.style === 'long' ? `<g fill="${f.hair}">${hair}</g>` : ''}
    <ellipse cx="32" cy="29" rx="11.5" ry="13.5" fill="${f.skin}"/>
    ${f.beard ? `<path d="M21.5 31c0 9 4 13 10.500 13s10.500-4 10.500-13c-2 5-5 6-10.500 6s-8.500-1-10.500-6z" fill="${f.hair}"/>` : ''}
    ${f.style === 'long' ? `<path d="M20.5 27c-1-9 4-14 11.5-14s12.500 5 11.500 14c-2-5-6-7-11.500-7s-9.500 2-11.500 7z" fill="${f.hair}"/>` : `<g fill="${f.hair}">${hair}</g>`}
    <circle cx="27.5" cy="29" r="1.4" fill="${eye}"/><circle cx="36.5" cy="29" r="1.4" fill="${eye}"/>
    <path d="${brow}" stroke="${dark}" stroke-width="1.4" stroke-linecap="round" fill="none"/>
    <path d="${mouth}" stroke="${f.beard ? '#f0e6d8' : '#5a2f28'}" stroke-width="1.4" stroke-linecap="round" fill="none"/>
    ${f.scar ? '<path d="M38.500 21.500l2.500 8" stroke="#7a3b32" stroke-width="1.2" stroke-linecap="round"/>' : ''}
    ${m.status === 'wounded' ? '<path d="M20.300 22.600l23.400-3v4.600l-23.400 3z" fill="#e6dfcf"/>' : ''}</svg>`;
}
const comradeHTML = (m, text, note = '') => `<div class="comrade">${portraitSVG(m)}<div class="grow">
  <div><b>${esc(m.name)}</b> <span class="small muted">${esc(m.role)}${note ? ' · ' + esc(note) : ''}</span></div>
  ${text ? `<div class="small said">“${esc(text)}”</div>` : ''}</div></div>`;

/* ============================== the battle (a workout in progress) ============================== */
// While you lift, each exercise is a fight with your last session. Every set you tick lands a blow
// on it, and the bar only empties when the duel is truly won under the duel rules.
const bestMemo = new Map(); // cleared on every render
function bestEver(exId) { // best estimated 1-rep max in any finished workout
  if (!bestMemo.has(exId)) {
    let b = 0;
    for (const s of S.sessions) for (const x of (s.exercises || [])) if (x.exId === exId) for (const st of x.sets) b = Math.max(b, e1rm(num(st.w) || 0, num(st.r) || 0));
    bestMemo.set(exId, b);
  }
  return bestMemo.get(exId);
}
function cmpSet(a, b) { // 1 if set a beats set b, -1 if it falls short, 0 if they are level
  const aw = num(a.w) || 0, ar = num(a.r) || 0, bw = num(b.w) || 0, br = num(b.r) || 0;
  const [x, y] = aw > 0 && bw > 0 ? [e1rm(aw, ar), e1rm(bw, br)] : aw > 0 || bw > 0 ? [aw * 1000 + ar, bw * 1000 + br] : [ar, br];
  return x > y * 1.001 ? 1 : x < y * 0.999 ? -1 : 0;
}
// kind of blow: [what to call it, what it tells you, damage in "sets"]
const BLOW = {
  heavy: ['Heavy blow', 'Your best ever on this lift.', 1.5],
  hit: ['Clean hit', 'Better than the same set last time.', 1],
  extra: ['Extra strike', 'A set you did not do last time.', 1],
  clash: ['Blades lock', 'You matched the same set last time.', 0.5],
  glance: ['Glancing blow', 'That set fell short of last time.', 0.25]
};
function foeState(x) {
  const last = lastPerformance(x.exId);
  if (!last) return null;
  const best = bestEver(x.exId), max = last.sets.length;
  let dmg = 0;
  const blows = x.sets.map((s, j) => {
    if (!(s.done && num(s.r) > 0)) return null;
    const opp = last.sets[j], c = opp ? cmpSet(s, opp) : 2;
    const kind = c === 2 ? 'extra' : c > 0 ? (best > 0 && e1rm(num(s.w) || 0, num(s.r)) > best + 0.01 ? 'heavy' : 'hit') : c === 0 ? 'clash' : 'glance';
    dmg += BLOW[kind][2];
    return kind;
  });
  const done = doneSets(x), finished = x.sets.every(s => s.done);
  const beaten = done.length > 0 && (finished || done.length >= max) && duelOutcome(done, last.sets) === 'win';
  return { last, blows, beaten, result: finished && done.length ? duelOutcome(done, last.sets) : null, hp: beaten ? 0 : Math.max(0.08, 1 - dmg / max), lastKind: [...blows].reverse().find(Boolean) || null };
}
const foeLog = f => f.beaten ? 'Beaten. This duel is yours.' : f.result === 'draw' ? 'It held. Honours even.' : f.result === 'loss' ? 'It stood its ground this time.' : f.lastKind ? `${BLOW[f.lastKind][0]}. ${BLOW[f.lastKind][1]}` : 'Tick a set to strike.';
function foeHTML(x, i) {
  const f = foeState(x), dl = liveDuel(x);
  if (!f) return `<div class="foe new"><div class="foe-row"><span class="foe-name">First time here</span><span class="duel small new" id="duel-${i}">Set the mark to beat</span></div></div>`;
  return `<div class="foe${f.beaten ? ' beaten' : ''}" id="foe-${i}">
    <div class="foe-row"><span class="foe-name">${IC.swords} Your last session</span><span class="duel small ${dl.cls}" id="duel-${i}">${esc(dl.text)}</span></div>
    <div class="foe-bar"><i id="foe-hp-${i}" style="width:${Math.round(f.hp * 100)}%"></i></div>
    <div class="small muted" id="foe-log-${i}">${foeLog(f)}</div></div>`;
}
function battleTop(d) {
  let foes = 0, down = 0, hp = 0;
  d.exercises.forEach(x => { const f = foeState(x); if (f) { foes++; hp += f.hp; if (f.beaten) down++; } });
  return { foes, down, pct: foes ? Math.round(hp / foes * 100) : 0 };
}
function battleTopHTML(d) {
  const mate = squad().mate(postOf(d)), n = S.sessions.length + 1;
  let h = '<section class="card battle">';
  if (d.type !== 'cardio') {
    const b = battleTop(d);
    h += b.foes
      ? `<div class="row between"><div class="house">The enemy line</div><span class="small" id="bt-count">${b.down} of ${b.foes} beaten</span></div>
         <div class="foe-bar big"><i id="bt-bar" style="width:${b.pct}%"></i></div>`
      : `<div class="house">First muster</div><div class="small muted">Nothing to beat yet. What you do today becomes the mark for next time.</div>`;
  }
  if (mate) h += comradeHTML(mate, say(mate, 'before', n), 'beside you today');
  return (d.type === 'cardio' && !mate) ? '' : h + '</section>';
}
function strike(i, kind) { // the foe flinches and the phone taps when a blow lands
  const box = $('#foe-' + i);
  if (box) { box.classList.remove('struck'); void box.offsetWidth; box.classList.add('struck'); }
  if (S.settings.vibrate && navigator.vibrate) navigator.vibrate(kind === 'heavy' ? [40, 50, 90] : kind === 'hit' || kind === 'extra' ? 35 : 15);
}

/* ============================== the after-action report ============================== */
const OUTCOME = {
  decisive: ['Stronger than last time, and it told. They broke before you tired.', 'You won more duels than you lost. The field is yours.'],
  win: ['You matched your last showing. The line held.', 'Level with last time. Ground kept, nothing given.'],
  hard: ['You fell short of last time, and the line paid for it. But you were there, and it held.', 'A hard day. Showing up is what kept it from being worse.'],
  training: ['Your marks are recorded. From now on, this is what you have to beat.']
};
function snapshot() { // what you hold right now, so a finished workout can show what changed
  squadMemo = null; duelCache.clear(); bestMemo.clear();
  const g = gameStats(), eq = equipped(g);
  return { g, rank: rankAt(g.n), eq: Object.fromEntries(Object.entries(eq).map(([k, it]) => [k, it.id])),
    medals: MEDALS.filter(m => earnedBy(g, m)).map(m => m.id), holds: g.holds.map(h => h.lvl) };
}
function nextUnlock(g) { // the locked item or medal you are closest to
  const all = [...GEAR.flatMap(slotTiers), ...MEDALS.map(m => themed('medals', m))].filter(it => it.stat && !it.future && !earnedBy(g, it));
  all.sort((a, b) => g[b.stat] / b.target - g[a.stat] / a.target);
  return all[0] || null;
}
function openReport(s, before, after) {
  const n = S.sessions.indexOf(s) + 1, q = squad(), ev = q.events[n - 1] || { grade: 'win', returned: [], lost: [] };
  const st = STEPS[n - 1], res = stepResult(n);
  const steps = []; // [html, how long to wait before the next block appears]
  if (s.type === 'cardio') {
    let prev = null;
    for (const p of S.sessions) { if (p.start >= s.start) break; if (p.type === 'cardio') prev = p; }
    steps.push([`<div class="rp-row"><span>The march</span><b>${s.cardio.kcal} kcal</b></div>
      <div class="small muted">${prev ? `Last march: ${prev.cardio.kcal} kcal.` : 'Your first march. This is now the mark to beat.'}</div>`, 700]);
  } else {
    const duels = sessionDuels(s);
    steps.push([s.exercises.map((x, k) => `<div class="rp-row" style="animation-delay:${350 + k * 220}ms"><span>${esc(exById(x.exId).name)}</span>
      <span class="duel small ${duels[k].result}" style="margin:0">${DUEL_LABEL[duels[k].result]}</span></div>`).join(''), s.exercises.length * 220 + 500]);
  }
  steps.push([`<div class="rp-grade ${GRADE_CLS[ev.grade]}">${GRADE[ev.grade]}</div>
    <div class="small">${res && res.line ? storyText(res.line) : esc(pickLine(OUTCOME[ev.grade], n))}</div>`, 900]);

  const speaker = (ev.beside && q.byId(ev.beside)) || q.mate('lead') || q.mate('medic');
  const notes = squadNotes(ev, q);
  if (speaker || notes.length) {
    steps.push([`<div class="house">Your section</div>${speaker ? comradeHTML(speaker, say(speaker, ev.grade, n) || say(speaker, 'win', n)) : ''}
      ${notes.map(t => `<div class="small rp-note">${esc(t)}</div>`).join('')}`, 900]);
  }

  const won = [];
  if (after.rank !== before.rank) won.push(`<div class="rp-won">${SLOT_ICON.shield}<span>Promoted to <b>${esc(after.rank)}</b></span></div>`);
  GEAR.forEach(sl => {
    if (after.eq[sl.slot] !== before.eq[sl.slot]) won.push(`<div class="rp-won">${SLOT_ICON[sl.slot]}<span>New kit: <b>${esc(slotTiers(sl).find(it => it.id === after.eq[sl.slot]).name)}</b></span></div>`);
  });
  MEDALS.filter(m => after.medals.includes(m.id) && !before.medals.includes(m.id)).map(m => themed('medals', m))
    .forEach(m => won.push(`<div class="rp-won medal-won">${medalSVG(m, true)}<span>Medal: <b>${esc(m.name)}</b><br><span class="muted">${esc(m.desc)}</span></span></div>`));
  (s.prs || []).forEach(p => won.push(`<div class="rp-won">${IC.trophy}<span>Personal best: <b>${esc(exById(p.exId).name)}</b> ${p.w ? `${fmt(p.w)} ${uW()} × ${p.r}` : `${p.r} reps`}</span></div>`));
  after.g.holds.forEach((hd, k) => { if (after.holds[k] > before.holds[k]) won.push(`<div class="rp-won">${hd.icon}<span><b>${esc(hd.name)}</b> reached level ${hd.lvl}</span></div>`); });
  const nx = nextUnlock(after.g);
  steps.push([`<div class="house">${won.length ? 'Earned today' : 'Next in reach'}</div>${won.join('')}
    ${nx ? `<div class="small muted rp-note">${won.length ? 'Next' : 'Closest'}: ${esc(nx.name)}. ${esc(nx.how)}: ${progressText(after.g, nx)}.</div>` : ''}`, 700]);

  let at = 350;
  const blocks = steps.map(([html, wait]) => { const b = `<div class="rp-step" style="animation-delay:${at}ms">${html}</div>`; at += wait; return b; }).join('');
  let el = $('#report');
  if (!el) { el = document.createElement('div'); el.id = 'report'; document.body.appendChild(el); }
  el.innerHTML = `<div class="rp" data-act="skipreport"><div class="rp-head"><div class="house">After-action report · ${isTraining(n) ? 'Training' : 'Mission'} ${n}</div>
    <h2>${st ? esc(st.t) : esc(s.name)}</h2></div>${blocks}
    <button class="btn primary block rp-step" style="animation-delay:${at}ms" data-act="closereport">Continue</button>
    <div class="small muted center rp-step" style="animation-delay:${at}ms">Tap anywhere to skip ahead.</div></div>`;
  el.hidden = false; el.scrollTop = 0;
  document.body.classList.add('reporting');
}
function closeReport() { const el = $('#report'); if (el) { el.hidden = true; el.innerHTML = ''; } document.body.classList.remove('reporting'); }

/* ============================== the roster ============================== */
const POST_LABEL = { lead: 'Leads the section', push: 'Beside you on Push days', pull: 'Beside you on Pull days', legs: 'Beside you on Legs days', cardio: 'Beside you on Treadmill days', medic: 'Tends the wounded' };
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
function mateStatus(m) { // [tag colour, tag text, longer line]
  if (m.status === 'gone') return ['', 'Lost', m.fate || 'No longer with the section.'];
  if (m.status === 'wounded') return ['crumbling', 'Wounded', `Back in the line after ${plural(m.backIn, 'more mission')}. A decisive victory brings that a mission closer.`];
  return ['strong', 'Fit for duty', ''];
}
const mateRecord = m => [m.post === 'lead' || m.post === 'medic' ? '' : `${plural(m.stats.beside, 'mission')} beside you`, plural(m.stats.commend, 'commendation'),
  m.stats.wounds ? `wounded ${m.stats.wounds === 1 ? 'once' : m.stats.wounds + ' times'}` : 'never wounded'].filter(Boolean).join(' · ');
function squadCardHTML() { // the small card on the House tab
  const q = squad(), serving = q.members.filter(m => m.status === 'fit' || m.status === 'wounded');
  if (!serving.length) return '';
  const fitN = serving.filter(m => m.status === 'fit').length, hurt = serving.filter(m => m.status === 'wounded');
  return `<button class="card section-card" data-act="squad"><div class="row between"><h3>Your section</h3><span class="link">Roster ›</span></div>
    <div class="faces">${serving.map(portraitSVG).join('')}</div>
    <div class="small muted">${fitN} of ${serving.length} fit for duty${hurt.length ? ` · ${hurt.map(m => esc(m.name)).join(', ')} wounded` : ''}</div></button>`;
}
function renderSquad() {
  const q = squad(), N = S.sessions.length;
  const serving = q.members.filter(m => m.status === 'fit' || m.status === 'wounded'), gone = q.members.filter(m => m.status === 'gone');
  const row = m => { const [cls, label] = mateStatus(m);
    return `<button class="card mate ${m.status}" data-act="comrade" data-id="${esc(m.id)}">${portraitSVG(m)}<div class="grow">
      <div class="row between"><b>${esc(m.name)}</b><span class="tag ${cls}">${label}${m.status === 'wounded' ? ` · ${m.backIn}` : ''}</span></div>
      <div class="small muted">${esc(m.role)} · ${POST_LABEL[m.post]}</div>
      <div class="small muted">${m.status === 'gone' && m.fate ? esc(m.fate) : mateRecord(m)}</div></div></button>`; };
  let h = head('Your section', `${serving.filter(m => m.status === 'fit').length} of ${serving.length} fit for duty`) + '<main>';
  h += `<p class="small muted" style="margin-top:0">These are the soldiers who fight beside you. How you train decides what happens to them. A decisive victory earns one of them a commendation.
    A hard-won one leaves somebody wounded for three missions.</p>`;
  h += serving.map(row).join('');
  if (gone.length) h += '<div class="grp">Lost</div>' + gone.map(row).join('');
  const log = [];
  for (let n = N; n >= 1 && log.length < 6; n--) squadNotes(q.events[n - 1], q).forEach(t => log.push(`<div class="entry"><span class="small muted" style="white-space:nowrap">Mission ${n}</span><span class="small" style="text-align:right">${esc(t)}</span></div>`));
  h += `<section class="card"><h3>Section log</h3>${log.length ? log.join('') : '<div class="small muted">Nothing to report yet. The log fills in once your baselines are set and the missions begin.</div>'}</section>`;
  return h + '</main>';
}
function openComradeSheet(id) {
  const m = squad().byId(id);
  if (!m) return;
  const [cls, label, more] = mateStatus(m), day = Math.floor(Date.now() / DAY);
  const line = m.status === 'fit' ? say(m, 'before', day + m.name.length) : '';
  openSheet(`<div class="center"><div class="face-big">${portraitSVG(m)}</div><h3>${esc(m.name)}</h3>
    <div class="small muted">${esc(m.role)} · ${POST_LABEL[m.post]}</div>
    <div style="margin:8px 0"><span class="tag ${cls}">${label}</span></div></div>
    ${m.bio ? `<p class="small">${esc(m.bio)}</p>` : ''}
    ${more ? `<p class="small" style="color:var(--gold)">${esc(more)}</p>` : ''}
    ${line ? `<p class="small said">“${esc(line)}”</p>` : ''}
    <p class="small muted">${mateRecord(m)}</p>
    <button class="btn ghost block" data-act="closesheet">Close</button>`);
}

/* ============================== character sheet ============================== */
// Gear and medals are earned from real training and from story progress.
// Like the rest of the House, they are worked out from the history, not stored.
function oathBestStreak() { // most weeks in a row with the weekly oath kept
  if (!S.sessions.length) return 0;
  const goal = weeklyGoal(), end = weekStartTs();
  let best = 0, run = 0;
  for (let w = weekStartTs(new Date(S.sessions[0].start)); w <= end; w = addDays(w, 7)) {
    const to = addDays(w, 7);
    const c = S.sessions.filter(s => s.start >= w && s.start < to).length;
    if (c >= goal) { run++; best = Math.max(best, run); }
    else if (w < end) run = 0; // the week in progress does not break a streak
  }
  return best;
}
function strengthGain() { // average rise in best estimated 1-rep max since the first session of each lift
  const first = {}, best = {}, count = {};
  for (const s of S.sessions) for (const x of (s.exercises || [])) {
    const t = setsScore(x.sets).top;
    if (!(t > 0)) continue;
    if (first[x.exId] == null) first[x.exId] = t;
    best[x.exId] = Math.max(best[x.exId] || 0, t);
    count[x.exId] = (count[x.exId] || 0) + 1;
  }
  const ids = Object.keys(first).filter(id => count[id] >= 2);
  if (!ids.length) return null;
  return ids.reduce((a, id) => a + (best[id] / first[id] - 1), 0) / ids.length * 100;
}
function gameStats() {
  const duels = duelRecord(S.sessions.flatMap(sessionDuels));
  const holds = stronghold();
  const grades = { decisive: 0, win: 0, hard: 0 };
  for (let n = 1; n <= storyDone(); n++) if (!isTraining(n)) grades[battleGrade(S.sessions[n - 1])]++;
  return {
    n: S.sessions.length, duels, duelsWon: duels.win, grades, commend: grades.decisive, holds,
    cardioMin: Math.round(S.sessions.filter(s => s.type === 'cardio').reduce((a, s) => a + (num(s.cardio.minutes) || 0), 0)),
    bestStreak: oathBestStreak(),
    prs: S.sessions.reduce((a, s) => a + (s.prs ? s.prs.length : 0), 0),
    weighIns: S.weights.length,
    minHold: Math.min(...holds.map(h => h.lvl))
  };
}
const earnedBy = (g, it) => !it.future && (!it.stat || g[it.stat] >= it.target);

const SLOT_ICON = {
  head: icon('<path d="M5 14a7 7 0 0 1 14 0v2H5v-2zM4 16h16v3H4zM12 7v4"/>'),
  body: icon('<path d="M8 4l4 2 4-2 4 4-3 3v9H7v-9L4 8l4-4z"/>'),
  cloak: icon('<path d="M9 4h6l4 16H5L9 4zM9 4c1 2 5 2 6 0"/>'),
  weapon: icon('<path d="M20 3L9 14M20 3v4M20 3h-4M6 11l7 7M8 16l-4 4"/>'),
  ranged: icon('<path d="M3 8h15v4h-6l-1 2H8v5H5v-7H3V8zM18 9h3"/>'),
  shield: icon('<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6l7-3z"/>')
};
// Each slot lists its items from first to best. You carry the best one you have earned.
// A theme pack can rename and re-describe any item, and reveal the ones marked "pack".
const GEAR = [
  { slot: 'head', label: 'Head', tiers: [
    { id: 'cap', name: `Recruit's cap`, desc: `Issued on your first day. It fits nobody.` },
    { id: 'helmet', name: `Trooper's helmet`, desc: `Dark steel, with a green band and the house crest on the brow.`, stat: 'n', target: 4, how: 'Complete 4 workouts' },
    { id: 'hood', name: 'Field hood and mask', desc: `Keeps the dust out on a long march.`, stat: 'n', target: 35, how: 'Complete 35 workouts' } ] },
  { slot: 'body', label: 'Body', tiers: [
    { id: 'fatigues', name: 'Drill fatigues', desc: `Grey, shapeless, and never quite dry.` },
    { id: 'uniform', name: 'House uniform', desc: `Green and black, with the house crest on the chest.`, stat: 'n', target: 4, how: 'Complete 4 workouts' },
    { id: 'armour', name: 'Line armour', desc: `A chest plate and shoulder guards, worn over the uniform by soldiers who have seen action.`, stat: 'n', target: 10, how: 'Complete 10 workouts' },
    { id: 'fieldsuit', name: 'Field suit', desc: `Hard-wearing kit for long campaigns far from home.`, stat: 'n', target: 22, how: 'Complete 22 workouts' } ] },
  { slot: 'cloak', label: 'Cloak', tiers: [
    { id: 'none', empty: true, name: 'Nothing yet', desc: `Recruits do not get capes.` },
    { id: 'cape', name: 'House cape', desc: `Dark green, for parades and for cold watches on the wall.`, stat: 'n', target: 10, how: 'Complete 10 workouts' },
    { id: 'fieldcloak', name: 'Field cloak', desc: `Dust-coloured and loose. Good for lying under through the heat of the day.`, stat: 'n', target: 35, how: 'Complete 35 workouts' } ] },
  { slot: 'weapon', label: 'Blade', tiers: [
    { id: 'practice', name: 'Practice blade', desc: `Blunt, heavy, and honest about your mistakes.` },
    { id: 'service', name: 'Service blade', desc: `The short sword issued to every sworn soldier of the house.`, stat: 'n', target: 4, how: 'Complete 4 workouts' },
    { id: 'short', name: 'Fighting sword', desc: `Double-edged and quick, made for close work.`, stat: 'duelsWon', target: 10, how: 'Win 10 duels' },
    { id: 'officer', name: `Officer's blade`, desc: `A long blade. The right to draw one has to be earned.`, stat: 'duelsWon', target: 50, how: 'Win 50 duels' },
    { id: 'relic', pack: true, name: 'Relic blade', desc: '', future: 'Not available yet.' } ] },
  { slot: 'ranged', label: 'Sidearm', tiers: [
    { id: 'none', empty: true, name: 'Nothing yet', desc: `Sidearms go to scouts and runners first.` },
    { id: 'pistol', name: 'Dart pistol', desc: `Spring-loaded and quiet. Issued to scouts.`, stat: 'cardioMin', target: 150, how: 'Log 150 treadmill minutes' },
    { id: 'rifle', name: 'Long rifle', desc: `For open ground. Carried slung across the back.`, stat: 'cardioMin', target: 600, how: 'Log 600 treadmill minutes' } ] },
  { slot: 'shield', label: 'Shield', tiers: [
    { id: 'none', empty: true, name: 'Nothing yet', desc: `Shields go to soldiers who can be relied on.` },
    { id: 'belt', name: 'Field shield', desc: `A belt-worn energy shield, issued to soldiers who can be relied on.`, stat: 'bestStreak', target: 1, how: 'Keep your weekly oath for one week' },
    { id: 'belt2', name: `Officer's shield`, desc: `A stronger, steadier field, issued to those who never miss a muster.`, stat: 'bestStreak', target: 4, how: 'Keep your weekly oath 4 weeks in a row' } ] }
];
const slotTiers = sl => sl.tiers.filter(it => !it.pack || T.gear[it.id]).map(it => themed('gear', it));
function equipped(g) { // best earned item in each slot
  const eq = {};
  GEAR.forEach(sl => { const tiers = slotTiers(sl); eq[sl.slot] = [...tiers].reverse().find(it => earnedBy(g, it)) || tiers[0]; });
  return eq;
}

const METAL = { bronze: '#b0764a', silver: '#c3cbd0', gold: '#d4b469' };
const MEDALS = [
  { id: 'sworn', name: 'Sworn In', metal: 'bronze', rib: ['#1d4a32', '#0c0f0d'], stat: 'n', target: 4, desc: 'Completed basic training and took the oath.', how: 'Complete 4 workouts' },
  { id: 'home', name: 'Home Service', metal: 'bronze', rib: ['#2b5f8a', '#e9efea'], stat: 'n', target: 10, desc: 'Ten workouts in the service of your house.', how: 'Complete 10 workouts' },
  { id: 'campaign', name: 'Campaign Service', metal: 'silver', rib: ['#c58a3a', '#7a4a1c'], stat: 'n', target: 30, desc: 'Thirty workouts. You have held the line through a hard season.', how: 'Complete 30 workouts' },
  { id: 'veteran', name: 'Veteran', metal: 'gold', rib: ['#0c0f0d', '#e5604d'], stat: 'n', target: 40, desc: 'Forty workouts. Few who enlist get this far.', how: 'Complete 40 workouts' },
  { id: 'blood', name: 'First Blood', metal: 'bronze', rib: ['#8a2f25', '#e9efea'], stat: 'duelsWon', target: 1, desc: 'Beat your own last session on an exercise.', how: 'Win a duel' },
  { id: 'duellist', name: 'Duellist', metal: 'silver', rib: ['#8a2f25', '#d4b469'], stat: 'duelsWon', target: 25, desc: 'Twenty-five duels won against your past self.', how: 'Win 25 duels' },
  { id: 'master', name: 'Blade Master', metal: 'gold', rib: ['#8a2f25', '#0c0f0d'], stat: 'duelsWon', target: 100, desc: 'A hundred duels won. Your past self has stopped expecting to win.', how: 'Win 100 duels' },
  { id: 'oath1', name: 'Oathkeeper', metal: 'bronze', rib: ['#46b377', '#e9efea'], stat: 'bestStreak', target: 1, desc: 'Kept the weekly oath.', how: 'Keep your weekly oath for one week' },
  { id: 'oath4', name: 'Steadfast', metal: 'silver', rib: ['#46b377', '#d4b469'], stat: 'bestStreak', target: 4, desc: 'Kept the weekly oath four weeks running.', how: 'Keep your weekly oath 4 weeks in a row' },
  { id: 'oath12', name: 'Unbroken', metal: 'gold', rib: ['#46b377', '#0c0f0d'], stat: 'bestStreak', target: 12, desc: 'Twelve weeks without a broken oath.', how: 'Keep your weekly oath 12 weeks in a row' },
  { id: 'com1', name: 'Commendation', metal: 'bronze', rib: ['#d4b469', '#1d4a32'], stat: 'commend', target: 1, desc: 'Mentioned in dispatches for a decisive victory: a workout where you won more duels than you lost.', how: 'Win a decisive victory' },
  { id: 'com10', name: 'Star of Valour', metal: 'silver', rib: ['#d4b469', '#8a2f25'], stat: 'commend', target: 10, desc: 'Ten decisive victories.', how: 'Win 10 decisive victories' },
  { id: 'com25', name: 'Hero of the House', metal: 'gold', rib: ['#d4b469', '#0c0f0d'], stat: 'commend', target: 25, desc: 'Twenty-five decisive victories.', how: 'Win 25 decisive victories' },
  { id: 'walk', name: 'Pathfinder', metal: 'bronze', rib: ['#7a6845', '#e9efea'], stat: 'cardioMin', target: 300, desc: 'Three hundred minutes on the march.', how: 'Log 300 treadmill minutes' },
  { id: 'march', name: 'Long March', metal: 'silver', rib: ['#7a6845', '#d4b469'], stat: 'cardioMin', target: 1000, desc: 'A thousand minutes on the march.', how: 'Log 1,000 treadmill minutes' },
  { id: 'records', name: 'Record Breaker', metal: 'silver', rib: ['#6fd6c0', '#0c0f0d'], stat: 'prs', target: 10, desc: 'Ten personal records.', how: 'Set 10 personal records' },
  { id: 'water', name: 'True Measure', metal: 'bronze', rib: ['#2b5f8a', '#6fd6c0'], stat: 'weighIns', target: 30, desc: 'Thirty weigh-ins logged. You know your own measure.', how: 'Log 30 weigh-ins' },
  { id: 'hold', name: 'Master of the Hold', metal: 'silver', rib: ['#d4b469', '#46b377'], stat: 'minHold', target: 3, desc: 'Every part of your stronghold at level 3 or higher.', how: 'Raise all four holdings to level 3' }
];

const HAWK_PTS = '256,140 276,170 270,200 300,190 450,150 430,215 385,225 395,275 345,275 345,320 300,305 285,335 296,400 256,380 216,400 227,335 212,305 167,320 167,275 117,275 127,225 82,215 62,150 212,190 242,200 236,170';
const hawkAt = (x, y, scale, fill) => `<g transform="translate(${x} ${y}) scale(${scale}) translate(-256 -270)"><polygon fill="${fill}" points="${HAWK_PTS}"/></g>`;

function medalSVG(m, earned) {
  const metal = earned ? METAL[m.metal] : '#3a463f', c1 = earned ? m.rib[0] : '#2a332e', c2 = earned ? m.rib[1] : '#222a25';
  return `<svg viewBox="0 0 44 62" aria-hidden="true"><path d="M11 2h22v22l-11 8-11-8z" fill="${c1}"/><path d="M19 2h6v28l-3 2-3-2z" fill="${c2}"/>
    <circle cx="22" cy="44" r="15" fill="${metal}"/><circle cx="22" cy="44" r="11.5" fill="none" stroke="rgba(0,0,0,.35)" stroke-width="1.2"/>
    ${hawkAt(22, 44, 0.045, 'rgba(0,0,0,.55)')}</svg>`;
}

// The paper doll: a drawn soldier who wears whatever is equipped.
function dollSVG(eq, chevrons, ribbons) {
  const head = eq.head.id, body = eq.body.id, cloak = eq.cloak.id, weapon = eq.weapon.id, ranged = eq.ranged.id, shield = eq.shield.id;
  const skin = '#cbb394', gold = '#d4b469', dark = '#0f1a14';
  const [cT, cL, cB] = { fatigues: ['#5b635e', '#4a514d', '#2a2f2c'], uniform: ['#1d4a32', '#141a17', '#0c0f0d'], armour: ['#1d4a32', '#141a17', '#0c0f0d'], fieldsuit: ['#57554b', '#4b4940', '#2c2a24'] }[body];
  let s = '';
  if (shield !== 'none') {
    s += `<ellipse cx="100" cy="152" rx="90" ry="140" fill="rgba(111,214,192,.06)" stroke="#6fd6c0" stroke-opacity=".5" stroke-width="1.5" stroke-dasharray="3 5"/>`;
    if (shield === 'belt2') s += `<ellipse cx="100" cy="152" rx="96" ry="146" fill="none" stroke="#6fd6c0" stroke-opacity=".3"/>`;
  }
  if (cloak !== 'none') s += `<path d="M64 78h72l28 164q-64 14-128 0z" fill="${cloak === 'cape' ? '#12301f' : '#7a6845'}"/>`;
  if (ranged === 'rifle') s += `<path d="M154 46L60 200" stroke="#2c3531" stroke-width="8" stroke-linecap="round"/><path d="M154 46l8-13" stroke="#8a9b91" stroke-width="4" stroke-linecap="round"/>`;
  // legs and boots
  s += `<path d="M76 164h23l-2 98H80z" fill="${cL}"/><path d="M101 164h23l-4 98h-17z" fill="${cL}"/>`;
  s += `<rect x="77" y="254" width="22" height="24" rx="4" fill="${cB}"/><rect x="70" y="267" width="29" height="11" rx="5" fill="${cB}"/>
        <rect x="101" y="254" width="22" height="24" rx="4" fill="${cB}"/><rect x="101" y="267" width="29" height="11" rx="5" fill="${cB}"/>`;
  // arms, then torso
  s += `<path d="M66 80L52 86 38 150l12 4 18-52z" fill="${cT}"/><path d="M134 80l14 6 14 64-12 4-18-52z" fill="${cT}"/>`;
  s += `<rect x="93" y="62" width="14" height="18" fill="${body === 'fieldsuit' ? cT : skin}"/><path d="M66 78h68l-9 86H75z" fill="${cT}"/>`;
  if (body === 'uniform' || body === 'armour') s += `<rect x="97" y="80" width="6" height="80" fill="${dark}"/><path d="M88 78l12 11 12-11" fill="none" stroke="${dark}" stroke-width="4"/>`;
  if (body === 'armour') {
    s += `<path d="M72 86h56l-5 42q-23 10-46 0z" fill="#2a5a40" stroke="${dark}" stroke-width="1.5"/>
          <ellipse cx="62" cy="84" rx="13" ry="8" fill="#2a5a40" stroke="${gold}"/><ellipse cx="138" cy="84" rx="13" ry="8" fill="#2a5a40" stroke="${gold}"/>`;
  }
  if (body === 'fieldsuit') {
    s += `<path d="M73 98q27 12 54 0M75 124q25 10 50 0M86 172v62M114 172v62M46 110l10 3M144 113l10-3" fill="none" stroke="#8c8672" stroke-width="2"/>
          <rect x="79" y="206" width="18" height="12" rx="3" fill="#3a382f"/><rect x="103" y="206" width="18" height="12" rx="3" fill="#3a382f"/>`;
  }
  if (body !== 'fatigues') s += hawkAt(84, 108, 0.05, gold);
  else s += `<rect x="78" y="100" width="14" height="6" fill="#3a403c"/>`;
  ribbons.slice(0, 6).forEach((c, k) => { s += `<rect x="${107 + (k % 3) * 7}" y="${101 + Math.floor(k / 3) * 5}" width="6" height="4" fill="${c}"/>`; });
  for (let k = 0; k < chevrons; k++) s += `<path d="M137 ${106 + k * 6}l6-4 6 4" fill="none" stroke="${gold}" stroke-width="2"/>`;
  // belt, sidearm
  s += `<rect x="74" y="157" width="52" height="9" fill="#0c0f0d"/>`;
  s += shield !== 'none' ? `<rect x="93" y="156" width="14" height="11" rx="2" fill="#6fd6c0"/>` : `<rect x="95" y="158" width="10" height="7" fill="#8a9b91"/>`;
  if (ranged !== 'none') s += `<path d="M121 166h15v10h-6l-1 13h-7z" fill="#2c3531" stroke="#8a9b91"/>`;
  // blade in the right hand
  const blade = { practice: [28, 90, '#8a6a45', '#6b5236'], service: [24, 72, '#cfd8dc', '#8a9b91'], short: [21, 58, '#dfe7ea', gold], officer: [15, 36, '#eef3f5', gold], relic: [27, 84, '#efe9da', '#7a6845'] }[weapon];
  s += `<path d="M39 150l9 2L${blade[0]} ${blade[1]}z" fill="${blade[2]}"/><path d="M34 153l19-6" stroke="${blade[3]}" stroke-width="4" stroke-linecap="round"/>
        <path d="M44 152l4 17" stroke="${blade[3]}" stroke-width="4" stroke-linecap="round"/>`;
  if (weapon === 'officer') s += `<circle cx="48.5" cy="171" r="3.5" fill="${gold}"/>`;
  const hand = body === 'fieldsuit' ? '#2c2a24' : skin;
  s += `<circle cx="44" cy="154" r="7" fill="${hand}"/><circle cx="156" cy="154" r="7" fill="${hand}"/>`;
  // head and headgear
  s += `<circle cx="100" cy="46" r="19" fill="${skin}"/><circle cx="93" cy="47" r="1.9" fill="#1a1a1a"/><circle cx="107" cy="47" r="1.9" fill="#1a1a1a"/>`;
  if (head === 'cap') s += `<path d="M81 42a19 19 0 0 1 38 0z" fill="#4a514d"/><rect x="79" y="39" width="46" height="5" rx="2" fill="#3a403c"/>`;
  if (head === 'helmet') s += `<path d="M78 44a22 22 0 0 1 44 0v2H78z" fill="#16241c"/><path d="M78 44h44" stroke="#46b377" stroke-width="3"/><path d="M80 46v12M120 46v12" stroke="#16241c" stroke-width="5" stroke-linecap="round"/>${hawkAt(100, 33, 0.028, gold)}`;
  if (head === 'hood') s += `<path d="M70 84Q64 24 100 20q36 4 30 64l-11-8q5-36-19-38-24 2-19 38z" fill="#8a7650"/><path d="M83 53q17 8 34 0v9q-17 11-34 0z" fill="#4b4940"/>`;
  return `<svg class="doll" viewBox="0 0 200 290" role="img" aria-label="Your soldier">${s}</svg>`;
}

function renderSheet() {
  const g = gameStats(), eq = equipped(g), N = g.n;
  const rankIdx = T.ranks.filter(([at]) => N >= at).length - 1;
  const earned = MEDALS.filter(m => earnedBy(g, m));
  const place = STEPS[N] || STEPS[STEPS.length - 1], posting = place ? STORY.chapters[place.ci].place : '';
  const posted = [lastAt(T.units, N), T.house, posting].filter(Boolean).map(esc).join(' · ');
  const slotBtn = sl => {
    const it = eq[sl.slot];
    return `<button class="slot${it.empty ? ' empty' : ''}" data-act="slot" data-id="${sl.slot}">${SLOT_ICON[sl.slot]}<b>${sl.label}</b><span>${esc(it.name)}</span></button>`;
  };
  let h = head('Character', `${esc(rankAt(N))} ${esc(soldierName())}`) + '<main>';
  h += `<section class="card story"><div class="doll-wrap"><div class="slots">${GEAR.slice(0, 3).map(slotBtn).join('')}</div>
    ${dollSVG(eq, Math.max(0, Math.min(3, rankIdx - 1)), earned.map(m => m.rib[0]))}
    <div class="slots">${GEAR.slice(3).map(slotBtn).join('')}</div></div>
    <div class="center" style="margin-top:8px"><div class="big">${esc(rankAt(N))} ${esc(soldierName())}</div>
    <div class="small muted">${posted}</div>
    <div class="small muted">Tap a slot to see the item and what comes next.</div></div>
    <button class="btn sm block" data-act="squad" style="margin-top:10px">Your section</button></section>`;

  const gain = strengthGain(), ws = weightStats();
  const firstW = ws.W && ws.W.length > 1 ? ws.W[0].w : null;
  const row = (k, v) => `<div class="entry"><span class="small muted">${k}</span><span class="small" style="text-align:right">${v}</span></div>`;
  h += `<section class="card"><h3>Service record</h3>
    ${row('Enlisted', N ? fmtDate(S.sessions[0].start) + ', ' + daysAgo(S.sessions[0].start) : 'Not yet')}
    ${row('Missions completed', N)}
    ${row('Battles', `${g.grades.decisive} decisive · ${g.grades.win} won · ${g.grades.hard} hard-won`)}
    ${row('Duels', `${g.duels.win} won · ${g.duels.draw} drawn · ${g.duels.loss} lost`)}
    ${row('Stronger than at enlistment', gain == null ? 'Train each lift twice to measure' : `${gain >= 0 ? '+' : ''}${fmt(gain)}%`)}
    ${row('Body weight', ws.avg == null ? 'No weigh-ins yet' : `${fmt(ws.avg)} ${uW()}${firstW != null ? ` (${ws.avg - firstW > 0 ? '+' : ''}${fmt(ws.avg - firstW)} since first weigh-in)` : ''}`)}
  </section>`;

  const st = standing();
  const attrs = [['Might', g.holds[0].lvl, 'Push days'], ['Grip', g.holds[1].lvl, 'Pull days'], ['Stance', g.holds[2].lvl, 'Legs days'],
    ['Endurance', g.holds[3].lvl, 'Treadmill days'], ['Discipline', st ? Math.round(st.pct / 10) : 0, 'keeping your oath']];
  h += `<section class="card"><h3>Attributes</h3>${attrs.map(([name, v, src]) => `<div class="attr"><span>${name}<br><span class="small muted">${src}</span></span>
    <div class="meter"><i style="width:${Math.min(100, v * 10)}%"></i></div><b>${v}</b></div>`).join('')}</section>`;

  h += `<section class="card"><div class="row between"><h3>Medals</h3><span class="small muted">${earned.length} of ${MEDALS.length} earned</span></div>
    <div class="medals">${MEDALS.map(m => themed('medals', m)).map(m => { const e = earnedBy(g, m); return `<button class="medal${e ? '' : ' locked'}" data-act="medal" data-id="${m.id}">${medalSVG(m, e)}<span>${esc(m.name)}</span></button>`; }).join('')}</div></section>`;
  return h + '</main>';
}
const progressText = (g, it) => `${Math.min(g[it.stat], it.target)} of ${it.target}`;
function openSlotSheet(slot) {
  const g = gameStats(), sl = GEAR.find(x => x.slot === slot), cur = equipped(g)[slot];
  openSheet(`<h3>${sl.label}</h3>` + slotTiers(sl).map(it => {
    const have = earnedBy(g, it);
    const status = it.id === cur.id ? '<span class="tag strong">Equipped</span>' : have ? '<span class="tag">Earned</span>' : '<span class="tag neglected">Locked</span>';
    const how = have ? '' : it.future ? it.future : `${it.how}: ${progressText(g, it)}.`;
    return `<div class="gear${have ? '' : ' locked'}"><div class="row between"><b>${esc(it.name)}</b>${status}</div>
      <div class="small muted">${esc(it.desc)}</div>${how ? `<div class="small" style="color:var(--gold)">${esc(how)}</div>` : ''}</div>`;
  }).join('') + '<button class="btn ghost block" data-act="closesheet">Close</button>');
}
function openMedalSheet(id) {
  const g = gameStats(), m = themed('medals', MEDALS.find(x => x.id === id)), e = earnedBy(g, m);
  openSheet(`<div class="center"><div class="medal-big${e ? '' : ' locked'}">${medalSVG(m, e)}</div><h3>${esc(m.name)}</h3>
    <div class="small muted">${esc(m.desc)}</div>
    <div class="small" style="margin-top:8px;color:var(--${e ? 'accent' : 'gold'})">${e ? 'Earned' : `${esc(m.how)}: ${progressText(g, m)}.`}</div></div>
    <button class="btn ghost block" data-act="closesheet">Close</button>`);
}

/* ============================== rest timer / wake lock / sound ============================== */
let rest = null;
function startRest(sec) { rest = { end: Date.now() + sec * 1000, total: sec, fired: false }; tick(); }

let actx;
function unlockAudio() {
  try {
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
  } catch { /* no audio */ }
}
function beep() {
  if (!actx) return;
  const t0 = actx.currentTime;
  // Three low drum hits. The higher layer keeps it audible on a phone speaker.
  [0, 0.42, 0.84].forEach(dt => {
    const t = t0 + dt;
    [[170, 55, 'sine', 0.9], [340, 110, 'triangle', 0.35]].forEach(([f0, f1, type, vol]) => {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + 0.16);
      o.connect(g); g.connect(actx.destination);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      o.start(t); o.stop(t + 0.32);
    });
  });
}
function restDone() {
  if (S.settings.vibrate && navigator.vibrate) navigator.vibrate([200, 220, 200, 220, 200]);
  if (S.settings.sound) beep();
}

function tick() {
  const el = $('#elapsed');
  if (el && S.draft) el.textContent = fmtClock((Date.now() - S.draft.start) / 1000);
  const tb = $('#timer');
  if (!rest) { if (!tb.hidden) { tb.hidden = true; document.body.classList.remove('timer-on'); } return; }
  const left = (rest.end - Date.now()) / 1000;
  if (left <= 0 && !rest.fired) { rest.fired = true; restDone(); }
  if (left <= -5) { rest = null; return tick(); }
  tb.hidden = false; document.body.classList.add('timer-on');
  $('#timer-time').textContent = left > 0 ? fmtClock(left) : 'Go!';
  $('#timer-bar').style.transform = `scaleX(${Math.max(0, Math.min(1, left / rest.total))})`;
  tb.classList.toggle('over', left <= 0);
}
setInterval(tick, 250);

let wakeLock = null;
async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator && !wakeLock && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch { /* not allowed / unsupported */ }
}
function releaseWakeLock() { if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; } }

/* ============================== navigation ============================== */
function go(nv) {
  stack.push({ ...V, y: window.scrollY });
  history.pushState({ n: stack.length }, '');
  V = nv; render(); window.scrollTo(0, 0);
}
function goBack() {
  if (stack.length) history.back();
  else { V = { screen: 'today' }; render(); }
}
window.addEventListener('popstate', () => {
  if (document.body.classList.contains('reporting')) { closeReport(); history.pushState({ n: stack.length }, ''); return; }
  if (!$('#sheet').hidden) { hideSheet(); history.pushState({ n: stack.length }, ''); return; }
  if (stack.length) { V = stack.pop(); render(); window.scrollTo(0, V.y || 0); }
});

/* ============================== bottom sheet ============================== */
function openSheet(html) {
  const m = $('#sheet');
  m.innerHTML = `<div class="sheet-bg" data-act="closesheet"></div><div class="sheet-body">${html}</div>`;
  m.hidden = false;
}
function hideSheet() { const m = $('#sheet'); m.hidden = true; m.innerHTML = ''; }
function closeSheet() { hideSheet(); }

function openPicker(title, cb) {
  pickerCb = cb;
  openSheet(`<h3>${esc(title)}</h3>
    <input id="pick-q" placeholder="Search exercises or muscles…" autocomplete="off">
    <div id="pick-list">${pickerList('')}</div>
    <button class="btn block" data-act="newex">+ Create my own exercise</button>`);
}
function pickerList(q) {
  q = q.trim().toLowerCase();
  const list = S.exercises.filter(e => !q || e.name.toLowerCase().includes(q) || (e.muscle || '').toLowerCase().includes(q));
  const groups = {};
  list.forEach(e => (groups[e.muscle || 'Other'] = groups[e.muscle || 'Other'] || []).push(e));
  const order = Object.keys(groups).sort((a, b) => MUSCLES.indexOf(a) - MUSCLES.indexOf(b));
  return order.map(g => `<div class="grp">${esc(g)}</div>` + groups[g].map(e =>
    `<button class="pick" data-act="pick" data-ex="${esc(e.id)}"><span>${esc(e.name)}</span><span class="muted small">${esc(EQUIP[e.equip] || '')}</span></button>`
  ).join('')).join('') || '<p class="muted">No matches. Create it below.</p>';
}
function openNewExercise() {
  openSheet(`<h3>New exercise</h3>
    <label>Name<input id="nx-name" autocomplete="off" placeholder="e.g. Cable fly"></label>
    <label>Equipment<select id="nx-equip">${Object.keys(EQUIP).map(k => `<option value="${k}">${EQUIP[k]}</option>`).join('')}</select></label>
    <label>Muscle<select id="nx-muscle">${MUSCLES.map(m => `<option>${m}</option>`).join('')}</select></label>
    <button class="btn primary block" data-act="savenewex">Save exercise</button>
    <button class="btn ghost block" data-act="closesheet">Cancel</button>`);
  setTimeout(() => $('#nx-name') && $('#nx-name').focus(), 50);
}

/* ============================== workout flow ============================== */
function startWorkout(rid) {
  if (S.draft) {
    if (S.draft.routineId === rid) return go({ screen: 'workout' });
    if (!confirm(`You have a ${S.draft.name} workout in progress. Discard it and start a new one?`)) return;
  }
  const r = routineById(rid);
  const d = { id: uid(), routineId: r.id, name: r.name, type: r.type, start: Date.now() };
  if (r.type === 'cardio') d.cardio = { minutes: String(r.cardio.minutes), speed: String(r.cardio.speed), incline: String(r.cardio.incline), distance: '' };
  else d.exercises = r.items.map(buildExercise);
  S.draft = d; save('draft');
  go({ screen: 'workout' });
}

function discardDraft() {
  S.draft = null; rest = null; save('draft');
  stack.length = 0; V = { screen: 'today' }; render(); window.scrollTo(0, 0);
}

function finishWorkout() {
  const d = S.draft;
  let sess;
  if (d.type === 'cardio') {
    const c = d.cardio, minutes = num(c.minutes);
    if (!(minutes > 0)) return toast('Enter how many minutes you did');
    const speed = num(c.speed) || 0, incline = num(c.incline) || 0;
    const distance = num(c.distance) ?? Math.round(speed * minutes / 60 * 100) / 100;
    sess = { id: d.id, routineId: d.routineId, name: d.name, type: 'cardio', start: d.start, end: Date.now(),
      cardio: { minutes, speed, incline, distance, kcal: Math.round(treadmillKcal(minutes, speed, incline)) } };
  } else {
    const exercises = d.exercises
      .map(x => ({ exId: x.exId, sets: x.sets.filter(s => s.done && num(s.r) > 0).map(s => ({ w: num(s.w) || 0, r: num(s.r), done: true })) }))
      .filter(x => x.sets.length);
    if (!exercises.length) {
      if (confirm('No sets are ticked, so there is nothing to save. Discard this workout?')) discardDraft();
      return;
    }
    const undone = d.exercises.reduce((n, x) => n + x.sets.filter(s => !s.done).length, 0);
    if (undone && !confirm(`${undone} set(s) aren't ticked and won't be saved. Finish anyway?`)) return;
    sess = { id: d.id, routineId: d.routineId, name: d.name, type: 'strength', start: d.start, end: Date.now(), exercises };
    sess.prs = findPRs(exercises, d.start);
  }
  const before = snapshot();
  S.sessions.push(sess); S.sessions.sort((a, b) => a.start - b.start);
  S.draft = null; rest = null;
  save('sessions', 'draft');
  const after = snapshot();
  V = { screen: 'session', id: sess.id, fresh: true };
  render(); window.scrollTo(0, 0);
  openReport(sess, before, after);
}

function sessionSummary(s) {
  if (s.type === 'cardio') {
    const c = s.cardio;
    return `${fmt(c.minutes)} min · ${fmt(c.speed)} ${uS()} · ${fmt(c.incline)}% incline · ~${c.kcal} kcal`;
  }
  const sets = s.exercises.reduce((a, x) => a + x.sets.length, 0);
  return `${fmtDur(s.end - s.start)} · ${s.exercises.length} exercise${s.exercises.length === 1 ? '' : 's'} · ${sets} set${sets === 1 ? '' : 's'}${s.prs && s.prs.length ? ` · ${IC.trophy} ${s.prs.length} PR` : ''}${duelBit(s)}`;
}

function weekSummary() {
  const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7);
  const ss = S.sessions.filter(s => s.start >= d.getTime());
  return {
    lifts: ss.filter(s => s.type !== 'cardio').length,
    cardioMin: Math.round(ss.filter(s => s.type === 'cardio').reduce((a, s) => a + (num(s.cardio.minutes) || 0), 0)),
    sets: ss.reduce((a, s) => a + (s.exercises || []).reduce((b, x) => b + x.sets.length, 0), 0)
  };
}

/* ============================== chart ============================== */
function lineChart(series, height = 170) {
  const pts = series.flatMap(s => s.points).filter(p => Number.isFinite(p.y));
  if (pts.length < 2) return '<p class="muted small">Not enough data for a chart yet.</p>';
  const W = 340, H = height, L = 36, R = 8, T = 10, B = 22;
  let x0 = Math.min(...pts.map(p => p.x)), x1 = Math.max(...pts.map(p => p.x));
  let y0 = Math.min(...pts.map(p => p.y)), y1 = Math.max(...pts.map(p => p.y));
  if (x1 === x0) x1 = x0 + DAY;
  const pad = (y1 - y0) * 0.12 || 1; y0 -= pad; y1 += pad;
  const X = x => (L + (x - x0) / (x1 - x0) * (W - L - R)).toFixed(1);
  const Y = y => (T + (1 - (y - y0) / (y1 - y0)) * (H - T - B)).toFixed(1);
  let g = '';
  for (let k = 0; k <= 3; k++) {
    const v = y0 + (y1 - y0) * k / 3, yy = Y(v);
    g += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" class="gl"/><text x="${L - 5}" y="${+yy + 3}" text-anchor="end" class="axis">${fmt(v)}</text>`;
  }
  g += `<text x="${L}" y="${H - 5}" class="axis">${shortDate(x0)}</text><text x="${W - R}" y="${H - 5}" text-anchor="end" class="axis">${shortDate(x1)}</text>`;
  for (const s of series) {
    const p = s.points.filter(q => Number.isFinite(q.y)).sort((a, b) => a.x - b.x);
    if (s.line && p.length > 1) g += `<polyline fill="none" stroke="${s.color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="${p.map(q => `${X(q.x)},${Y(q.y)}`).join(' ')}"/>`;
    if (s.dots) g += p.map(q => `<circle cx="${X(q.x)}" cy="${Y(q.y)}" r="${s.r || 3.5}" fill="${s.color}"${s.faint ? ' opacity=".55"' : ''}/>`).join('');
  }
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">${g}</svg>`;
}

/* ============================== screens ============================== */
const head = (title, sub = '', right = '', back = true) =>
  `<header class="bar${back ? ' sticky' : ''}">${back ? '<button class="icon" data-act="back" aria-label="Back">‹</button>' : ''}
   <div class="grow"><div class="title">${esc(title)}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>${right}</header>`;

function renderToday() {
  const next = nextRoutineId();
  let h = `<header class="bar"><button class="crest" data-act="sheet" aria-label="Character sheet">${HAWK}</button><div class="grow"><div class="house">${esc(T.house)}</div>
    <div class="title">Today</div><div class="sub">${new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</div></div></header><main>
    <p class="quote">“${esc(mentorLine())}”</p>`;
  h += todayStoryHTML();
  const rm = S.settings.soldier == null && STORY ? null : comradeRemark();
  if (rm && rm.text) h += `<button class="card section-card" data-act="squad">${comradeHTML(rm.m, rm.text)}</button>`;

  if (S.draft) {
    h += `<button class="card resume" data-act="resume"><div class="small muted">In progress · started ${fmtTime(S.draft.start)}</div>
      <div class="big">${esc(S.draft.name)}</div><div class="small">Tap to continue</div></button>`;
  }
  if (!S.sessions.length && !S.draft) {
    h += `<section class="card banner small"><b>Your plan:</b> Push → Pull → Legs → Treadmill, then repeat. Tap the highlighted day to start.
      Each time, the app fills in what you lifted last time and tells you when to add weight. Every exercise is a <b>duel</b> against your last session,
      and each workout builds your stronghold on the <b>House</b> tab. To change exercises, go to <b>Settings → Workouts</b>.</section>`;
  }
  const lastB = S.settings.lastBackup || 0;
  if (S.sessions.length >= 5 && Date.now() - lastB > 14 * DAY) {
    h += `<button class="card banner small" data-act="tab" data-tab="settings">Your data only lives on this phone. <b>Back it up</b> (Settings → Backup) ›</button>`;
  }

  h += '<div class="grid">' + S.routines.map(r => {
    const last = lastSessionOf(r.id);
    const isNext = r.id === next;
    return `<button class="card day${isNext ? ' next' : ''}" data-act="start" data-id="${esc(r.id)}">
      ${isNext ? '<span class="badge">Up next</span>' : ''}
      <div class="big">${esc(r.name)}</div><div class="small muted">${esc(r.subtitle || '')}</div>
      <div class="small">${last ? 'Last: ' + daysAgo(last.start) : 'Not done yet'}</div></button>`;
  }).join('') + '</div>';

  const ws = weightStats();
  const todayW = S.weights.find(x => x.date === isoDate());
  h += `<section class="card"><div class="row between"><h3>Body weight</h3><button class="link" data-act="tab" data-tab="weight">Trend ›</button></div>
    <div class="row"><input id="qw" inputmode="decimal" placeholder="${ws.latest ? fmt(ws.latest.w) : 'Today’s weight'}" value="${todayW ? fmt(todayW.w) : ''}">
    <span class="muted">${uW()}</span><button class="btn primary" data-act="qweight">Save</button></div>
    <div class="small muted" style="margin-top:6px">${ws.avg != null
      ? `7-day average <b>${fmt(ws.avg)} ${uW()}</b>${ws.weekChange != null ? ` · ${ws.weekChange > 0 ? '+' : ''}${fmt(ws.weekChange)} vs last week` : ''}`
      : 'Weigh in each morning, after the bathroom and before eating.'}</div></section>`;

  const wk = weekSummary();
  const o = oath();
  h += `<section class="card"><div class="row between"><h3>This week</h3><button class="link" data-act="tab" data-tab="house">House ›</button></div>
    <div class="oath" style="margin:0 0 10px"><div class="pips">${Array.from({ length: o.goal }, (_, k) => `<i class="pip${k < o.done ? ' on' : ''}"></i>`).join('')}</div>
    <div class="small">${o.done >= o.goal ? 'Oath kept' : `${o.done} of ${o.goal} sworn sessions done`}${o.streak > 1 ? ` · ${o.streak} weeks running` : ''}</div></div>
    <div class="stats">
    <div><b>${wk.lifts}</b><span>lifting sessions</span></div>
    <div><b>${wk.cardioMin}</b><span>treadmill min</span></div>
    <div><b>${wk.sets}</b><span>working sets</span></div></div></section>`;
  return h + '</main>';
}

function renderWorkout() {
  const d = S.draft;
  if (d.type === 'cardio') return renderCardio(d);
  let h = head(d.name, `<span id="elapsed">${fmtClock((Date.now() - d.start) / 1000)}</span>`, '<button class="btn primary" data-act="finish">Finish</button>');
  h += '<main>' + workoutStoryHTML(d) + battleTopHTML(d);
  d.exercises.forEach((x, i) => {
    const e = exById(x.exId);
    const last = lastPerformance(x.exId);
    const allDone = x.sets.length && x.sets.every(s => s.done);
    const bw = e.equip === 'bodyweight';
    h += `<section class="card ex${allDone ? ' complete' : ''}" id="ex-${i}">
      <div class="ex-head"><div class="grow"><h3 class="tap" data-act="exinfo" data-ex="${esc(x.exId)}">${esc(e.name)}</h3>
      <div class="muted small">${EQUIP[e.equip] || ''} · ${x.sets.length} × ${x.repMin}–${x.repMax} · rest ${fmtClock(x.rest)}</div></div>
      <button class="icon" data-act="exmenu" data-i="${i}" aria-label="Exercise options">⋯</button></div>
      ${e.tip ? `<div class="tip small">${esc(e.tip)}</div>` : ''}
      ${last ? `<div class="last small">Last (${shortDate(last.date)}): ${last.sets.map(s => `${num(s.w) ? fmt(s.w) + '×' : ''}${s.r}`).join(', ')}</div>` : ''}
      ${foeHTML(x, i)}
      ${x.hint ? `<div class="hint small${x.hint.applyW != null ? ' tap' : ''}"${x.hint.applyW != null ? ` data-act="applyhint" data-i="${i}"` : ''}>${esc(x.hint.text)}${x.hint.applyW != null ? ' <b>Tap to apply.</b>' : ''}</div>` : ''}
      <div class="sets"><div class="set head"><span>Set</span><span>${bw ? '+' + uW() : uW()}</span><span>Reps</span><span>Done</span></div>
      ${x.sets.map((s, j) => `<div class="set${s.done ? ' done' : ''}"><span class="n">${j + 1}</span>
        <input inputmode="decimal" data-f="w" data-i="${i}" data-j="${j}" value="${esc(s.w)}" placeholder="${bw ? 'BW' : '–'}" aria-label="Weight set ${j + 1}">
        <input inputmode="numeric" data-f="r" data-i="${i}" data-j="${j}" value="${esc(s.r)}" placeholder="${x.repMin}–${x.repMax}" aria-label="Reps set ${j + 1}">
        <button class="check" data-act="toggle" data-i="${i}" data-j="${j}" aria-label="Mark set ${j + 1} done">${IC.check}</button></div>`).join('')}
      </div>
      <div class="row"><button class="btn ghost sm" data-act="addset" data-i="${i}">+ Set</button><button class="btn ghost sm" data-act="delset" data-i="${i}">− Set</button></div>
    </section>`;
  });
  h += `<button class="btn block" data-act="addex">+ Add exercise</button>
    <button class="btn block primary" data-act="finish">Finish workout</button>
    <button class="btn block danger ghost" data-act="discard">Discard workout</button></main>`;
  return h;
}

function cardioCalcHTML(c) {
  const m = num(c.minutes) || 0, sp = num(c.speed) || 0, inc = num(c.incline) || 0;
  const dist = num(c.distance) ?? sp * m / 60;
  const bk = bodyKg();
  const shownW = uW() === 'lb' ? bk.kg * 2.20462 : bk.kg;
  return `≈ <b>${Math.round(treadmillKcal(m, sp, inc))} kcal</b> · ${fmt(Math.round(dist * 100) / 100)} ${uD()}
    <div class="small muted">Estimated for ${fmt(shownW)} ${uW()} body weight${bk.logged ? '' : '. Log your weight for a better estimate'}.</div>`;
}

function renderCardio(d) {
  const c = d.cardio;
  let h = head(d.name, 'Cardio', '<button class="btn primary" data-act="finish">Finish</button>');
  h += `<main>${workoutStoryHTML(d)}${battleTopHTML(d)}<section class="card"><div class="small muted center">Time on treadmill</div><div class="hero-clock" id="elapsed">${fmtClock((Date.now() - d.start) / 1000)}</div>
    <button class="btn ghost sm block" data-act="usetime">Use this time as minutes</button></section>
    <section class="card"><div class="fields">
      <label>Minutes<input inputmode="decimal" data-cf="minutes" value="${esc(c.minutes)}"></label>
      <label>Speed (${uS()})<input inputmode="decimal" data-cf="speed" value="${esc(c.speed)}"></label>
      <label>Incline (%)<input inputmode="decimal" data-cf="incline" value="${esc(c.incline)}"></label>
      <label>Distance (${uD()})<input inputmode="decimal" data-cf="distance" value="${esc(c.distance)}" placeholder="auto"></label>
    </div><div id="cardio-calc" class="calc">${cardioCalcHTML(c)}</div></section>
    <section class="card small"><b>Fat-loss tips</b><ul>
      <li>An incline walk at 8–12% and 4.5–6 km/h (3–3.7 mph) burns a lot of calories and won't wear out your legs for leg day.</li>
      <li>Let go of the handrails. Holding on cuts the work a lot.</li>
      <li>Aim for 3–4 sessions of 30–45 minutes a week. After lifting works well.</li></ul></section>
    <button class="btn block danger ghost" data-act="discard">Discard</button></main>`;
  return h;
}

function renderSession() {
  const s = S.sessions.find(x => x.id === V.id);
  if (!s) return head('Workout') + '<main><p class="muted">This workout was deleted.</p></main>';
  let h = head(s.name, `${fmtDate(s.start)} · ${fmtTime(s.start)}`) + '<main>';
  h += sessionStoryHTML(s);
  const sq = squad(), notes = squadNotes(sq.events[S.sessions.indexOf(s)], sq);
  if (notes.length) h += `<section class="card small"><div class="house">Your section</div>${notes.map(t => `<div>${esc(t)}</div>`).join('')}</section>`;
  if (s.type === 'cardio') {
    const c = s.cardio;
    if (V.fresh) h += `<section class="card celebrate"><div class="big">March complete</div><div class="small muted">Saved to your history.</div></section>`;
    h += `<section class="card"><div class="stats">
      <div><b>${fmt(c.minutes)}</b><span>minutes</span></div><div><b>${fmt(c.distance)}</b><span>${uD()}</span></div><div><b>${c.kcal}</b><span>≈ kcal</span></div></div>
      <div class="small muted center">${fmt(c.speed)} ${uS()} · ${fmt(c.incline)}% incline</div></section>`;
  } else {
    const sets = s.exercises.reduce((a, x) => a + x.sets.length, 0);
    const duels = sessionDuels(s), rec = duelRecord(duels);
    const verdict = rec.win > rec.loss ? 'The day is yours.' : rec.win < rec.loss ? 'You showed up. That is how the next duel is won.' : 'You held your ground.';
    h += `<section class="card${V.fresh ? ' celebrate' : ''}">${V.fresh ? `<div class="big">Well fought</div><div class="small muted">${verdict} Saved to your history.</div>` : ''}
      <div class="stats"><div><b>${fmtDur(s.end - s.start)}</b><span>duration</span></div><div><b>${sets}</b><span>sets</span></div><div><b>${recordText(rec)}</b><span>won–drawn–lost</span></div></div>
      ${(s.prs || []).map(p => `<div class="pr small">${IC.trophy} <b>${esc(exById(p.exId).name)}</b>: ${p.w ? `${fmt(p.w)} ${uW()} × ${p.r} (est. 1-rep max ${fmt(p.e1)})` : `${p.r} reps, your best yet`}</div>`).join('')}
    </section>`;
    h += s.exercises.map((x, k) => {
      const e = exById(x.exId), dr = duels[k].result;
      return `<section class="card"><h3 class="tap" data-act="exinfo" data-ex="${esc(x.exId)}">${esc(e.name)} <span class="muted">›</span></h3>
        <div class="duel small ${dr}" style="margin-top:0">${duelInner({ cls: dr, text: DUEL_LABEL[dr] })}</div>
        <div class="chips">${x.sets.map(st => `<span class="chip">${st.w ? `${fmt(st.w)} ${uW()} × ` : e.equip === 'bodyweight' ? 'BW × ' : ''}${st.r}</span>`).join('')}</div></section>`;
    }).join('');
  }
  return h + `<button class="btn block danger ghost" data-act="delsession" data-id="${esc(s.id)}">Delete this workout</button></main>`;
}

function renderExercise() {
  const e = exById(V.id);
  const hist = S.sessions.filter(s => s.exercises && s.exercises.some(x => x.exId === e.id))
    .map(s => ({ s, x: s.exercises.find(x => x.exId === e.id) }));
  const weighted = hist.some(hh => hh.x.sets.some(st => num(st.w) > 0));
  const pts = hist.map(hh => ({
    x: hh.s.start,
    y: weighted ? Math.max(...hh.x.sets.map(st => e1rm(num(st.w) || 0, num(st.r) || 0))) : hh.x.sets.reduce((a, st) => a + (num(st.r) || 0), 0)
  }));
  let h = head(e.name, `${esc(EQUIP[e.equip] || '')}${e.muscle ? ' · ' + esc(e.muscle) : ''}`) + '<main>';
  if (e.tip) h += `<div class="tip small">${esc(e.tip)}</div>`;
  if (!hist.length) return h + '<p class="muted">No history yet. Do this exercise once and your progress will show here.</p></main>';
  const best = Math.max(...pts.map(p => p.y));
  h += `<section class="card"><div class="row between"><h3>${weighted ? 'Estimated 1-rep max' : 'Total reps per workout'}</h3><span class="small muted">best ${fmt(best)}${weighted ? ' ' + uW() : ''}</span></div>
    ${lineChart([{ points: pts, color: '#46b377', line: true, dots: true }])}</section>`;
  h += `<section class="card"><h3>Sessions</h3>${[...hist].reverse().slice(0, 30).map(hh =>
    `<div class="entry"><span class="small muted">${fmtDate(hh.s.start)}</span><span class="small">${hh.x.sets.map(st => `${st.w ? fmt(st.w) + '×' : ''}${st.r}`).join(', ')}</span></div>`).join('')}</section>`;
  return h + '</main>';
}

function renderHistory() {
  let h = head('History', `${S.sessions.length} workout${S.sessions.length === 1 ? '' : 's'} logged`, '', false) + '<main>';
  if (!S.sessions.length) return h + '<p class="muted">No workouts yet. Finished workouts will show up here.</p></main>';
  let month = '';
  for (const s of [...S.sessions].reverse()) {
    const m = new Date(s.start).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    if (m !== month) { h += `<div class="grp">${esc(m)}</div>`; month = m; }
    h += `<button class="card" data-act="opensession" data-id="${esc(s.id)}"><div class="row between"><b>${esc(s.name)}</b><span class="small muted">${fmtDate(s.start)}</span></div>
      <div class="small muted">${sessionSummary(s)}</div></button>`;
  }
  return h + '</main>';
}

function renderWeight() {
  const ws = weightStats();
  let h = head('Body weight', '', '', false) + '<main>';
  h += `<section class="card"><div class="fields">
    <label>Date<input type="date" id="w-date" value="${isoDate()}" max="${isoDate()}"></label>
    <label>Weight (${uW()})<input id="w-val" inputmode="decimal" placeholder="${ws.latest ? fmt(ws.latest.w) : ''}"></label></div>
    <button class="btn primary block" data-act="saveweight" style="margin-top:10px">Save</button></section>`;
  if (!ws.latest) return h + `<p class="small muted">${esc(weightAdvice(ws))}</p></main>`;
  h += `<section class="card"><div class="stats">
    <div><b>${fmt(ws.latest.w)}</b><span>latest</span></div>
    <div><b>${fmt(ws.avg)}</b><span>7-day avg</span></div>
    <div><b>${ws.weekChange == null ? '–' : (ws.weekChange > 0 ? '+' : '') + fmt(ws.weekChange)}</b><span>vs last week</span></div></div>
    <p class="small" style="margin:8px 0 0">${esc(weightAdvice(ws))}</p></section>`;
  const from = shiftISO(isoDate(), -90);
  const recent = ws.W.filter(x => x.date >= from);
  h += `<section class="card"><h3>Last 90 days</h3>${lineChart([
    { points: recent.map(x => ({ x: dateFromISO(x.date).getTime(), y: x.w })), color: '#8b93a1', dots: true, r: 2.5, faint: true },
    { points: recent.map(x => ({ x: dateFromISO(x.date).getTime(), y: ws.avgAt(x.date) })), color: '#46b377', line: true }
  ])}<div class="small muted legend"><span class="dot"></span>daily <span class="ln"></span>7-day average</div></section>`;
  h += `<section class="card"><h3>Entries</h3>${[...ws.W].reverse().slice(0, 60).map(x => `<div class="entry">
    <span class="small">${dateFromISO(x.date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</span>
    <span class="row"><b>${fmt(x.w)} ${uW()}</b><button class="icon small" data-act="delweight" data-date="${x.date}" aria-label="Delete entry">${IC.x}</button></span></div>`).join('')}</section>`;
  return h + '</main>';
}

let shareSupported = null;
function backupFile() {
  const json = JSON.stringify({ app: 'gymlog', version: 1, exported: new Date().toISOString(), data: S });
  const name = `gymlog-backup-${isoDate()}`;
  const f = new File([json], name + '.json', { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [f] })) return f;
  return new File([json], name + '.txt', { type: 'text/plain' }); // Android share sheet accepts .txt
}
function canShareBackup() {
  if (shareSupported == null) {
    try { shareSupported = !!(navigator.canShare && navigator.canShare({ files: [backupFile()] })); } catch { shareSupported = false; }
  }
  return shareSupported;
}

function renderSettings() {
  const st = S.settings;
  let h = head('Settings', '', '', false) + '<main>';
  h += `<section class="card"><h3>${esc(T.house)}</h3>
    <label style="margin-bottom:10px">Your soldier's name<input data-soldier value="${esc(st.soldier || '')}" placeholder="Soldier" autocomplete="off" maxlength="24"></label>
    <label>Your oath: training sessions per week<input inputmode="numeric" data-goal value="${esc(st.weeklyGoal)}"></label>
    <p class="small muted" style="margin:8px 0 0">Your weekly oath and your standing in the house are measured against this number.</p></section>`;
  h += `<section class="card"><h3>Units</h3><div class="seg">
    <button data-act="setunit" data-u="kg" class="${st.unit === 'kg' ? 'on' : ''}">kg · km/h</button>
    <button data-act="setunit" data-u="lb" class="${st.unit === 'lb' ? 'on' : ''}">lb · mph</button></div></section>`;
  const incLabels = { barbell: 'Barbell', dumbbell: 'Dumbbell (per hand)', machine: 'Machine', bodyweight: 'Added to pull-ups etc.' };
  h += `<section class="card"><h3>Weight jumps</h3><p class="small muted" style="margin:0 0 8px">How much to add once you hit the top of the rep range on every set.</p>
    <div class="fields">${Object.keys(incLabels).map(k => `<label>${incLabels[k]} (${uW()})<input inputmode="decimal" data-inc="${k}" value="${esc(st.inc[k])}"></label>`).join('')}</div></section>`;
  h += `<section class="card"><h3>Rest timer</h3>
    <label class="check-row"><input type="checkbox" data-setting="sound"${st.sound ? ' checked' : ''}> Beep when rest is over</label>
    <label class="check-row"><input type="checkbox" data-setting="vibrate"${st.vibrate ? ' checked' : ''}> Vibrate when a blow lands and when rest is over</label>
    <p class="small muted" style="margin:4px 0 0">You set the rest length for each exercise under Workouts below.</p></section>`;
  h += `<section class="card"><h3>Workouts</h3>${S.routines.map(r => `<button class="pick" data-act="editroutine" data-id="${esc(r.id)}">
      <span>${esc(r.name)}</span><span class="muted small">${r.type === 'cardio' ? 'cardio' : r.items.length + ' exercises'} ›</span></button>`).join('')}
    <button class="pick" data-act="customs"><span>Exercise library</span><span class="muted small">${S.exercises.length} exercises ›</span></button></section>`;
  h += `<section class="card"><h3>Backup</h3><p class="small muted" style="margin:0 0 10px">Your data is stored only in this browser on this phone. If you clear the browser's data or uninstall it, the data is deleted.
      ${st.lastBackup ? 'Last backup: ' + fmtDate(st.lastBackup) + '.' : 'No backup yet.'}</p>
    <div class="fields"><button class="btn" data-act="export">Download backup</button><button class="btn" data-act="import">Restore backup</button></div>
    ${canShareBackup() ? '<button class="btn block" data-act="share" style="margin-top:10px">Send backup to Drive, email…</button>' : ''}
    <p class="small muted" style="margin:10px 0 0">Storage protection: ${persisted === true ? 'on. The browser won’t clear your data automatically.' : persisted === false ? 'not granted yet. It usually turns on once the app is installed to your home screen.' : 'unknown'}</p></section>`;
  h += `<section class="card"><h3>Theme pack</h3>
    <p class="small muted" style="margin:0 0 10px">A theme pack is a file you keep yourself. It can rename the house, gear and medals and add a story mode. It is stored only on this phone and is not part of your backup.
      ${PACK ? `Loaded: <b>${esc(PACK.name || 'Unnamed pack')}</b>${STORY ? `, with a story of ${STEPS.length} missions` : ''}.` : 'None loaded.'}</p>
    <div class="fields"><button class="btn" data-act="loadpack">${PACK ? 'Replace pack' : 'Load pack file'}</button>
      ${PACK ? '<button class="btn" data-act="removepack">Remove pack</button>' : ''}</div></section>`;
  h += `<section class="card"><h3>Danger zone</h3><button class="btn danger block" data-act="erase">Erase all data</button></section>
    <p class="small muted center">Gym Log v${APP_VERSION}</p>`;
  return h + '</main>';
}

function renderRoutine() {
  const r = routineById(V.id);
  if (!r) return head('Workout') + '<main><p class="muted">Not found.</p></main>';
  let h = head('Edit ' + r.name, 'Changes save automatically') + '<main>';
  h += `<section class="card"><div class="fields"><label>Name<input data-rf="name" value="${esc(r.name)}"></label>
    <label>Description<input data-rf="subtitle" value="${esc(r.subtitle || '')}"></label></div></section>`;
  if (r.type === 'cardio') {
    h += `<section class="card"><h3>Starting values</h3><div class="fields">
      <label>Minutes<input inputmode="decimal" data-rc="minutes" value="${esc(r.cardio.minutes)}"></label>
      <label>Speed (${uS()})<input inputmode="decimal" data-rc="speed" value="${esc(r.cardio.speed)}"></label>
      <label>Incline (%)<input inputmode="decimal" data-rc="incline" value="${esc(r.cardio.incline)}"></label></div></section>`;
  } else {
    h += r.items.map((it, k) => `<section class="card"><div class="row between"><b class="grow">${esc(exById(it.exId).name)}</b>
        <span class="row" style="gap:0"><button class="icon small" data-act="ri-up" data-i="${k}" aria-label="Move up">↑</button>
        <button class="icon small" data-act="ri-down" data-i="${k}" aria-label="Move down">↓</button>
        <button class="icon small" data-act="ri-swap" data-i="${k}" aria-label="Swap exercise">⇄</button>
        <button class="icon small" data-act="ri-del" data-i="${k}" aria-label="Remove">${IC.x}</button></span></div>
      <div class="fields4">
        <label>Sets<input inputmode="numeric" data-ri="${k}" data-rk="sets" value="${it.sets}"></label>
        <label>Min reps<input inputmode="numeric" data-ri="${k}" data-rk="repMin" value="${it.repMin}"></label>
        <label>Max reps<input inputmode="numeric" data-ri="${k}" data-rk="repMax" value="${it.repMax}"></label>
        <label>Rest (s)<input inputmode="numeric" data-ri="${k}" data-rk="rest" value="${it.rest}"></label></div></section>`).join('');
    h += '<button class="btn block" data-act="ri-add">+ Add exercise</button>';
  }
  if (DEFAULT_ROUTINES.some(d => d.id === r.id)) h += '<button class="btn block ghost" data-act="ri-reset">Reset to default</button>';
  return h + '</main>';
}

function renderCustoms() {
  let h = head('Exercise library', `${S.exercises.length} exercises`) + '<main>';
  h += '<button class="btn primary block" data-act="newex">+ New exercise</button>';
  const groups = {};
  S.exercises.forEach(e => (groups[e.muscle || 'Other'] = groups[e.muscle || 'Other'] || []).push(e));
  for (const g of Object.keys(groups).sort((a, b) => MUSCLES.indexOf(a) - MUSCLES.indexOf(b))) {
    h += `<div class="grp">${esc(g)}</div><section class="card" style="padding:4px 14px">` + groups[g].map(e => `<div class="entry">
      <button class="pick" style="border:0" data-act="exinfo" data-ex="${esc(e.id)}"><span>${esc(e.name)}</span><span class="muted small">${esc(EQUIP[e.equip] || '')}</span></button>
      ${e.custom ? `<button class="icon small" data-act="delcustom" data-ex="${esc(e.id)}" aria-label="Delete">${IC.x}</button>` : ''}</div>`).join('') + '</section>';
  }
  return h + '</main>';
}

function renderHouse() {
  const st = standing(), o = oath(), holds = stronghold(), rep = weeklyReport();
  const all = duelRecord(S.sessions.flatMap(sessionDuels));
  let h = `<header class="bar"><button class="crest" data-act="sheet" aria-label="Character sheet">${HAWK}</button><div class="grow"><div class="house">${esc(T.house)}</div>
    <div class="title">Stronghold</div><div class="sub">${esc(rankAt(storyDone()))} ${esc(soldierName())}</div></div></header><main>`;
  h += campaignCardHTML() + squadCardHTML();

  h += `<section class="card"><div class="row between"><h3>Standing</h3><span class="tag ${st ? st.cls : 'none'}">${st ? st.title : 'Unproven'}</span></div>
    <div class="meter"><i style="width:${st ? st.pct : 0}%"></i></div>
    <div class="small muted">${st
      ? `You kept ${st.pct}% of your sworn sessions over the last ${st.windowDays} day${st.windowDays === 1 ? '' : 's'}.`
      : esc(T.standingIntro)}</div>
    <div class="oath"><div class="pips">${Array.from({ length: o.goal }, (_, k) => `<i class="pip${k < o.done ? ' on' : ''}"></i>`).join('')}</div>
    <div class="small">${o.done >= o.goal ? 'This week’s oath is kept' : `${o.done} of ${o.goal} sessions this week`}${o.streak > 0 ? ` · kept ${o.streak} week${o.streak === 1 ? '' : 's'} running` : ''}</div></div></section>`;

  h += `<section class="card"><h3>Duels</h3><div class="stats"><div><b>${all.win}</b><span>won</span></div><div><b>${all.draw}</b><span>drawn</span></div><div><b>${all.loss}</b><span>lost</span></div></div>
    <div class="small muted">Every exercise is a duel against your last session. Lift heavier or add a rep to win. Each win strengthens your stronghold.</div></section>`;

  h += '<div class="grp">Your holdings</div>';
  h += holds.map(hd => {
    const r = routineById(hd.id);
    return `<section class="card hold"><div class="hold-icon">${hd.icon}</div><div class="grow">
      <div class="row between"><b>${esc(hd.name)}</b><span class="tag ${hd.status}">${HOLD_STATUS[hd.status]}</span></div>
      <div class="small muted">${holdTier(hd.lvl)} · level ${hd.lvl} · built by ${esc(r ? r.name : hd.id)} days</div>
      <div class="meter"><i style="width:${Math.round(hd.into / hd.need * 100)}%"></i></div>
      <div class="small muted">${hd.into} / ${hd.need} to level ${hd.lvl + 1}${hd.idle != null ? ` · last trained ${hd.idle === 0 ? 'today' : hd.idle === 1 ? 'yesterday' : hd.idle + ' days ago'}` : ''}</div>
    </div></section>`;
  }).join('');

  h += `<section class="card"><div class="row between"><h3>${esc(T.report)}</h3><span class="small muted">last 7 days</span></div>`;
  h += rep
    ? `<ul class="small">${rep.lines.map(l => `<li>${l}</li>`).join('')}</ul><div class="hint small"><b>Directive:</b> ${esc(rep.directive)}</div>`
    : `<div class="small muted">${esc(T.reportEmpty)}</div>`;
  return h + '</section></main>';
}

const noStory = () => head('Archive') + '<main><p class="muted">No story is loaded. A theme pack with a story can be added in Settings.</p></main>';
function renderArchive() {
  if (!STORY) return noStory();
  const N = storyDone(), longs = longEntries();
  let h = head('Archive', `${esc(rankAt(N))} ${esc(soldierName())}`) + '<main>';
  STORY.chapters.forEach(c => {
    if (N + 1 < c.first) return; // chapter not reached yet
    h += `<div class="grp">Act ${c.act} · ${esc(c.title)}</div><div class="prose small muted">${storyParas(c.intro)}</div>
      <section class="card" style="padding:4px 14px">`;
    for (let n = c.first; n <= Math.min(c.last, N + 1); n++) {
      const st = STEPS[n - 1], r = n <= N ? stepResult(n) : null;
      h += `<button class="pick" data-act="entry" data-kind="step" data-id="${n}"><span>${n}. ${esc(st.t)}</span>
        ${r ? `<span class="duel small ${GRADE_CLS[r.grade]}" style="margin:0">${GRADE[r.grade]}</span>` : '<span class="tag neglected">Next</span>'}</button>`;
      longs.filter(e => e.at === n && e.unlocked).forEach(e => {
        h += `<button class="pick" data-act="entry" data-kind="long" data-id="${e.id}"><span>${IC.scroll} <b>${esc(e.title)}</b></span>${e.read ? '' : '<span class="tag strong">New</span>'}</button>`;
      });
    }
    h += '</section>';
  });
  if (N >= STEPS.length) h += '<p class="small muted center">To be continued.</p>';
  return h + '</main>';
}

function renderEntry() {
  if (!STORY) return noStory();
  if (V.kind === 'long') {
    const e = longEntries().find(x => x.id === V.id);
    if (!e || !e.unlocked) return head('Archive') + '<main><p class="muted">This part of the story is not unlocked yet.</p></main>';
    if (!e.read) { S.settings.storyRead = { ...(S.settings.storyRead || {}), [e.id]: true }; saveSoon('settings'); }
    return head(e.title, `${e.kind === 'end' ? 'End of chapter' : 'Interlude'} · ${esc(STORY.chapters[e.ci].title)}`)
      + `<main><div class="prose">${storyParas(e.text)}</div></main>`;
  }
  const n = +V.id, st = STEPS[n - 1];
  if (!st || n > storyDone() + 1) return head('Archive') + '<main><p class="muted">This mission is not unlocked yet.</p></main>';
  const r = stepResult(n);
  let h = head(st.t, `${stepKind(st)} ${n} · ${esc(st.loc)}`) + '<main>';
  h += `<div class="grp">Briefing</div><div class="prose">${storyParas(st.brief)}</div>`;
  if (r) {
    h += `<div class="grp">Aftermath</div><div><span class="duel small ${GRADE_CLS[r.grade]}" style="margin:0">${GRADE[r.grade]}</span></div>
      <div class="prose">${r.role ? `<p class="muted">${storyText(r.role)}</p>` : ''}${r.line ? `<p>${storyText(r.line)}</p>` : ''}${storyParas(st.after)}</div>
      <button class="btn block" data-act="opensession" data-id="${esc(r.s.id)}">View the workout</button>`;
  } else {
    h += '<p class="small muted">Complete your next workout to play this one.</p>';
  }
  return h + '</main>';
}

const SCREENS = {
  archive: renderArchive, entry: renderEntry, sheet: renderSheet, squad: renderSquad,
  today: renderToday, house: renderHouse, history: renderHistory, weight: renderWeight, settings: renderSettings,
  workout: renderWorkout, session: renderSession, exercise: renderExercise, routine: renderRoutine, customs: renderCustoms
};
const TABS = ['today', 'house', 'history', 'weight', 'settings'];

function render() {
  duelCache.clear(); bestMemo.clear(); squadMemo = null;
  if (V.screen === 'workout' && !S.draft) V = { screen: 'today' };
  $('#app').innerHTML = (SCREENS[V.screen] || renderToday)();
  const tabbed = TABS.includes(V.screen);
  $('#tabs').hidden = !tabbed;
  document.body.classList.toggle('has-tabs', tabbed);
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === V.screen));
  if (V.screen === 'workout') requestWakeLock(); else releaseWakeLock();
}

/* ============================== unit conversion ============================== */
function convertUnits(to) {
  const fw = to === 'lb' ? 2.20462 : 1 / 2.20462, fs = to === 'lb' ? 1 / 1.60934 : 1.60934;
  const conv = (v, f) => { const n = num(v); if (n == null) return v; const out = r1(n * f); return typeof v === 'string' ? String(out) : out; };
  const convSets = sets => sets.forEach(s => { s.w = conv(s.w, fw); });
  for (const s of S.sessions) {
    if (s.exercises) s.exercises.forEach(x => convSets(x.sets));
    if (s.prs) s.prs.forEach(p => { p.w = conv(p.w, fw); p.e1 = conv(p.e1, fw); });
    if (s.cardio) { s.cardio.speed = conv(s.cardio.speed, fs); s.cardio.distance = conv(s.cardio.distance, fs); }
  }
  if (S.draft) {
    if (S.draft.exercises) S.draft.exercises.forEach(x => { convSets(x.sets); x.hint = null; });
    if (S.draft.cardio) { S.draft.cardio.speed = conv(S.draft.cardio.speed, fs); S.draft.cardio.distance = conv(S.draft.cardio.distance, fs); }
  }
  S.weights.forEach(x => { x.w = conv(x.w, fw); });
  S.routines.forEach(r => { if (r.cardio) r.cardio.speed = conv(r.cardio.speed, fs); });
  S.settings.inc = to === 'lb' ? { barbell: 5, dumbbell: 5, machine: 10, bodyweight: 5 } : clone(DEFAULT_SETTINGS.inc);
  S.settings.unit = to;
}

/* ============================== actions ============================== */
const A = {
  tab(t) { V = { screen: t.dataset.tab }; stack.length = 0; render(); window.scrollTo(0, 0); },
  back() { goBack(); },
  start(t) { startWorkout(t.dataset.id); },
  resume() { go({ screen: 'workout' }); },
  enlist() {
    S.settings.soldier = ($('#enlist-name').value || '').trim() || 'Soldier';
    save('settings'); render(); toast('The oath is sworn');
  },
  archive() { go({ screen: 'archive' }); },
  sheet() { if (V.screen !== 'sheet') go({ screen: 'sheet' }); },
  slot(t) { openSlotSheet(t.dataset.id); },
  medal(t) { openMedalSheet(t.dataset.id); },
  squad() { if (V.screen !== 'squad') go({ screen: 'squad' }); },
  comrade(t) { openComradeSheet(t.dataset.id); },
  skipreport() { const r = document.querySelector('#report .rp'); if (r) r.classList.add('skip'); },
  closereport() { closeReport(); },
  entry(t) { go({ screen: 'entry', kind: t.dataset.kind, id: t.dataset.id }); },
  qweight() {
    const w = num($('#qw').value);
    if (!validBodyW(w)) return toast('Enter a valid weight');
    upsertWeight(isoDate(), w); toast('Weight saved'); render();
  },

  toggle(t, i, j) {
    const x = S.draft.exercises[i], s = x.sets[j];
    const row = t.closest('.set');
    if (!s.done) {
      if (!(num(s.r) > 0)) { toast('Enter your reps first'); row.querySelector('[data-f="r"]').focus(); return; }
      s.done = true;
      const nx = x.sets[j + 1];
      if (nx && !nx.done && (nx.w === '' || nx.w == null) && s.w !== '') {
        nx.w = s.w;
        const inp = document.querySelector(`[data-f="w"][data-i="${i}"][data-j="${j + 1}"]`); if (inp) inp.value = s.w;
      }
      startRest(x.rest);
    } else {
      s.done = false;
    }
    row.classList.toggle('done', s.done);
    $('#ex-' + i).classList.toggle('complete', x.sets.every(q => q.done));
    updateDuel(i);
    if (s.done) { const f = foeState(x); if (f) strike(i, f.blows[j]); }
    save('draft');
  },
  addset(t, i) {
    const x = S.draft.exercises[i], l = x.sets[x.sets.length - 1];
    x.sets.push({ w: l ? l.w : '', r: l ? l.r : '', done: false });
    save('draft'); render();
  },
  delset(t, i) {
    const x = S.draft.exercises[i];
    if (x.sets.length <= 1) return toast('To remove the whole exercise, use ⋯');
    if (x.sets[x.sets.length - 1].done && !confirm('The last set is ticked. Remove it?')) return;
    x.sets.pop(); save('draft'); render();
  },
  applyhint(t, i) {
    const x = S.draft.exercises[i], w = x.hint.applyW;
    x.sets.forEach(s => { if (!s.done) { s.w = String(w); s.r = ''; } });
    x.hint = { text: `Set to ${fmt(w)} ${uW()}. Aim for at least ${x.repMin} reps per set.` };
    save('draft'); render();
  },
  exmenu(t, i) {
    const x = S.draft.exercises[i];
    openSheet(`<h3>${esc(exById(x.exId).name)}</h3>
      <button class="pick" data-act="wx-hist" data-i="${i}"><span>${IC.chart} History &amp; progress</span></button>
      <button class="pick" data-act="wx-swap" data-i="${i}">⇄ Swap for another exercise</button>
      <button class="pick" data-act="wx-up" data-i="${i}">↑ Move up</button>
      <button class="pick" data-act="wx-down" data-i="${i}">↓ Move down</button>
      <button class="pick" data-act="wx-del" data-i="${i}" style="color:var(--danger)"><span>${IC.x} Remove from this workout</span></button>`);
  },
  'wx-hist'(t, i) { const id = S.draft.exercises[i].exId; closeSheet(); go({ screen: 'exercise', id }); },
  'wx-up'(t, i) { moveItem(S.draft.exercises, i, -1); closeSheet(); save('draft'); render(); },
  'wx-down'(t, i) { moveItem(S.draft.exercises, i, 1); closeSheet(); save('draft'); render(); },
  'wx-del'(t, i) {
    const x = S.draft.exercises[i];
    if (x.sets.some(s => s.done) && !confirm('This exercise has ticked sets. Remove it anyway?')) return;
    S.draft.exercises.splice(i, 1); closeSheet(); save('draft'); render();
  },
  'wx-swap'(t, i) {
    openPicker('Swap for…', id => {
      const x = S.draft.exercises[i];
      S.draft.exercises[i] = buildExercise({ exId: id, sets: x.sets.length, repMin: x.repMin, repMax: x.repMax, rest: x.rest });
      save('draft'); render();
    });
  },
  addex() {
    openPicker('Add exercise', id => {
      S.draft.exercises.push(buildExercise({ exId: id, sets: 3, repMin: 8, repMax: 12, rest: 90 }));
      save('draft'); render();
      const el = $('#ex-' + (S.draft.exercises.length - 1)); if (el) el.scrollIntoView({ behavior: 'smooth' });
    });
  },
  exinfo(t) { go({ screen: 'exercise', id: t.dataset.ex }); },
  pick(t) { const cb = pickerCb; pickerCb = null; closeSheet(); if (cb) cb(t.dataset.ex); },
  newex() { openNewExercise(); },
  savenewex() {
    const name = $('#nx-name').value.trim();
    if (!name) return toast('Give it a name');
    const e = { id: 'c_' + uid(), name, equip: $('#nx-equip').value, muscle: $('#nx-muscle').value, custom: true };
    S.exercises.push(e); save('exercises');
    const cb = pickerCb; pickerCb = null; closeSheet();
    if (cb) cb(e.id); else render();
    toast('Exercise created');
  },
  closesheet() { pickerCb = null; closeSheet(); },
  finish() { flush(); finishWorkout(); },
  discard() {
    if (confirm('Discard this workout? Nothing from it will be saved.')) discardDraft();
  },
  usetime() {
    const m = Math.max(1, Math.round((Date.now() - S.draft.start) / 60000));
    S.draft.cardio.minutes = String(m);
    save('draft'); render();
  },
  'rest-'() { if (rest) { rest.end -= 15000; tick(); } },
  'rest+'() { if (rest) { rest.end = Math.max(rest.end, Date.now()) + 15000; rest.fired = false; rest.total = Math.max(rest.total, (rest.end - Date.now()) / 1000); tick(); } },
  restx() { rest = null; tick(); },

  opensession(t) { go({ screen: 'session', id: t.dataset.id }); },
  delsession(t) {
    if (!confirm('Delete this workout from your history? This cannot be undone.')) return;
    S.sessions = S.sessions.filter(s => s.id !== t.dataset.id); save('sessions');
    toast('Workout deleted'); goBack();
  },

  saveweight() {
    const w = num($('#w-val').value), date = $('#w-date').value || isoDate();
    if (!validBodyW(w)) return toast('Enter a valid weight');
    upsertWeight(date, w); toast('Weight saved'); render();
  },
  delweight(t) {
    if (!confirm('Delete this weigh-in?')) return;
    S.weights = S.weights.filter(x => x.date !== t.dataset.date); save('weights'); render();
  },

  setunit(t) {
    const to = t.dataset.u;
    if (to === S.settings.unit) return;
    if (!confirm(`Switch to ${to === 'lb' ? 'lb and mph' : 'kg and km/h'}? All saved numbers will be converted.`)) return;
    convertUnits(to); save(...KEYS); render(); toast('Units switched');
  },
  editroutine(t) { go({ screen: 'routine', id: t.dataset.id }); },
  'ri-up'(t, i) { moveItem(routineById(V.id).items, i, -1); save('routines'); render(); },
  'ri-down'(t, i) { moveItem(routineById(V.id).items, i, 1); save('routines'); render(); },
  'ri-del'(t, i) { const r = routineById(V.id); r.items.splice(i, 1); save('routines'); render(); },
  'ri-swap'(t, i) { openPicker('Swap for…', id => { routineById(V.id).items[i].exId = id; save('routines'); render(); }); },
  'ri-add'() {
    openPicker('Add exercise', id => {
      routineById(V.id).items.push({ exId: id, sets: 3, repMin: 8, repMax: 12, rest: 90 });
      save('routines'); render(); window.scrollTo(0, document.body.scrollHeight);
    });
  },
  'ri-reset'() {
    if (!confirm('Reset this workout to the default exercises?')) return;
    const i = S.routines.findIndex(r => r.id === V.id);
    S.routines[i] = clone(DEFAULT_ROUTINES.find(d => d.id === V.id));
    if (uW() === 'lb' && S.routines[i].cardio) S.routines[i].cardio.speed = r1(S.routines[i].cardio.speed / 1.60934);
    save('routines'); render();
  },
  customs() { go({ screen: 'customs' }); },
  delcustom(t) {
    const id = t.dataset.ex;
    const used = S.routines.filter(r => r.items && r.items.some(it => it.exId === id)).map(r => r.name);
    if (used.length) return toast(`Used in ${used.join(', ')}. Remove it there first.`);
    if (!confirm('Delete this exercise? Past workouts that used it will show it as "(deleted exercise)".')) return;
    S.exercises = S.exercises.filter(e => e.id !== id); save('exercises'); render();
  },

  export() {
    const f = backupFile();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(f); a.download = f.name.replace(/\.txt$/, '.json');
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    S.settings.lastBackup = Date.now(); save('settings'); render(); toast('Backup downloaded');
  },
  share() {
    const f = backupFile();
    navigator.share({ files: [f], title: 'Gym Log backup' })
      .then(() => { S.settings.lastBackup = Date.now(); save('settings'); render(); })
      .catch(() => {});
  },
  import() { $('#imp').value = ''; $('#imp').click(); },
  loadpack() { $('#packfile').value = ''; $('#packfile').click(); },
  removepack() {
    if (!confirm('Remove the theme pack from this phone? Your workouts are not affected, and you can load the file again later.')) return;
    DB.set('pack', null).catch(() => {});
    applyPack(null); stack.length = 0; V = { screen: 'settings' }; render(); toast('Theme pack removed');
  },
  erase() {
    if (!confirm('Erase ALL workouts, weigh-ins and settings from this phone? This cannot be undone.')) return;
    if (!confirm('Are you sure? If you have not made a backup, everything is gone for good.')) return;
    S.settings = null; S.exercises = null; S.routines = null; S.sessions = []; S.weights = []; S.draft = null; rest = null;
    applyDefaults(); save(...KEYS);
    stack.length = 0; V = { screen: 'today' }; render(); toast('All data erased');
  }
};

/* ============================== events ============================== */
document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]');
  if (!t) return;
  const fn = A[t.dataset.act];
  if (fn) fn(t, +t.dataset.i, +t.dataset.j, e);
});

document.addEventListener('pointerdown', () => { if (!actx || actx.state !== 'running') unlockAudio(); }, { passive: true });

document.addEventListener('input', e => {
  const t = e.target, d = t.dataset;
  if (d.f && S.draft && S.draft.exercises) {
    S.draft.exercises[+d.i].sets[+d.j][d.f] = t.value.trim();
    updateDuel(+d.i);
    saveSoon('draft');
  } else if (d.cf && S.draft && S.draft.cardio) {
    S.draft.cardio[d.cf] = t.value.trim();
    $('#cardio-calc').innerHTML = cardioCalcHTML(S.draft.cardio);
    saveSoon('draft');
  } else if (t.id === 'pick-q') {
    $('#pick-list').innerHTML = pickerList(t.value);
  } else if (d.rk && V.screen === 'routine') {
    const n = parseInt(t.value, 10), r = routineById(V.id);
    if (n > 0 && n < 1000) { r.items[+d.ri][d.rk] = n; saveSoon('routines'); }
  } else if (d.rf && V.screen === 'routine') {
    routineById(V.id)[d.rf] = t.value; saveSoon('routines');
  } else if (d.rc && V.screen === 'routine') {
    const n = num(t.value); if (n != null && n >= 0) { routineById(V.id).cardio[d.rc] = n; saveSoon('routines'); }
  } else if ('soldier' in d) {
    S.settings.soldier = t.value; saveSoon('settings');
  } else if ('goal' in d) {
    const n = parseInt(t.value, 10); if (n >= 1 && n <= 14) { S.settings.weeklyGoal = n; saveSoon('settings'); }
  } else if (d.inc) {
    const n = num(t.value); if (n > 0) { S.settings.inc[d.inc] = n; saveSoon('settings'); }
  }
});

document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.setting) { S.settings[t.dataset.setting] = t.checked; save('settings'); }
  else if (t.id === 'imp' && t.files[0]) {
    t.files[0].text().then(txt => {
      let obj;
      try { obj = JSON.parse(txt); } catch { return toast('That file is not a Gym Log backup'); }
      if (!obj || obj.app !== 'gymlog' || !obj.data) return toast('That file is not a Gym Log backup');
      const n = (obj.data.sessions || []).length;
      if (!confirm(`Restore the backup from ${obj.exported ? fmtDate(obj.exported) : 'unknown date'} (${n} workouts)? This replaces everything currently on this phone.`)) return;
      for (const k of KEYS) S[k] = obj.data[k] ?? null;
      applyDefaults(); save(...KEYS);
      stack.length = 0; V = { screen: 'today' }; render(); toast('Backup restored');
    });
  }
  else if (t.id === 'packfile' && t.files[0]) {
    t.files[0].text().then(txt => {
      let obj;
      try { obj = JSON.parse(txt); } catch { return toast('That file is not a Gym Log theme pack'); }
      const problem = packProblem(obj);
      if (problem) return toast(problem);
      DB.set('pack', obj).catch(e => toast('Could not save the pack: ' + e.message));
      applyPack(obj); render(); toast('Theme pack loaded');
    });
  }
});

document.addEventListener('keydown', e => {
  // "Enter" on a reps field ticks the set
  if (e.key === 'Enter' && e.target.dataset && e.target.dataset.f === 'r') {
    e.target.blur();
    const btn = e.target.closest('.set').querySelector('.check');
    if (!e.target.closest('.set').classList.contains('done')) btn.click();
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flush();
  else if (V.screen === 'workout') { requestWakeLock(); tick(); }
});
window.addEventListener('pagehide', flush);

/* ============================== start ============================== */
(async function init() {
  await load();
  history.replaceState({ n: 0 }, '');
  render();
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persisted()
      .then(p => p || navigator.storage.persist())
      .then(p => { persisted = p; if (V.screen === 'settings') render(); })
      .catch(() => {});
  }
  const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  if ('serviceWorker' in navigator && location.protocol !== 'file:' && (!local || location.search.includes('sw'))) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
