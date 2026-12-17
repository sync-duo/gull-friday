// Gull Friday: the tea house simulation and everything drawn on the canvas.
import * as brain from './brain.js';

const SES = window.SES || { cal() {}, baslat() {}, muzik() {}, zaman() {}, sessiz() {} };
export const W = 1920, H = 1080;

// ---------------------------------------------------------------- data
export const SHOP_IDS = ['tailor', 'bookseller', 'watchmaker', 'barber', 'carpet'];
const SHOPS = {
  // win = [left, right, top, sill]; cx = where the customer stands; perch = where Friday lands
  tailor:     { name: 'Hikmet', full: 'Hikmet the tailor',      win: [156, 553, 159, 423], cx: 352, perch: [590, 425], s: 0.86, patience: 80 },
  bookseller: { name: 'Nadire', full: 'Nadire the bookseller',  win: [624, 1008, 159, 423], cx: 790, perch: [1046, 425], s: 0.86, patience: 80 },
  watchmaker: { name: 'Agop',   full: 'Agop the watchmaker',    win: [1082, 1458, 160, 423], cx: 1262, perch: [1492, 425], s: 0.86, patience: 85 },
  barber:     { name: 'Cemal',  full: 'Cemal the barber',       win: [155, 553, 511, 843], cx: 322, perch: [512, 846], s: 1.0, patience: 52 },
  carpet:     { name: 'Riza',   full: 'Riza the carpet seller', win: [1046, 1468, 511, 843], cx: 1225, perch: [1424, 846], s: 1.0, patience: 85 },
};
const DAYS = [null,
  { label: 'Day 1', time: 'Morning', bg: 'day1', music: 0, open: ['tailor', 'barber', 'watchmaker'], goal: 14, maxOrders: 2, items: ['dark', 'light'], len: 150 },
  { label: 'Day 2', time: 'Noon', bg: 'day2', music: 1, open: ['tailor', 'barber', 'watchmaker', 'carpet'], goal: 22, maxOrders: 3, items: ['dark', 'light', 'simit'], len: 155 },
  { label: 'Day 3', time: 'Evening', bg: 'day3', music: 2, open: SHOP_IDS, goal: 30, maxOrders: 3, items: ['dark', 'light', 'simit'], len: 165 },
];
export const LAST_DAY = 3;
const PRICE = { dark: 2, light: 2, simit: 3 };
const ITEM_IMG = { dark: 'tea_dark', light: 'tea_light', simit: 'simit' };
const MOODS = ['calm', 'confused', 'happy', 'scared', 'guilty', 'proud', 'thinking', 'angry', 'hungry', 'listening', 'sad', 'sleeping'];
const PERCH = { x: 1722, y: 612 };
const POTS = { dark: { x: 34, y: 790, w: 182, h: 127 }, light: { x: 214, y: 790, w: 182, h: 127 } };
const STACK = { x: 902, y: 716, w: 124, h: 200 };
const TRAY = { x: 560, y: 690, w: 317, h: 324 };
const BIRD_HIT = { x: 1560, y: 330, w: 300, h: 290 };
const TOPIC = {
  'cat-safe': { icon: 'cat', good: true, label: 'cat' }, 'cat-scary': { icon: 'cat', good: false, label: 'cat' },
  'food-bad': { icon: 'simit', good: false, label: 'simit' }, 'food-good': { icon: 'simit', good: true, label: 'simit' },
  'pay-now': { icon: 'coin', good: true, label: 'money' }, 'pay-later': { icon: 'coin', good: false, label: 'money' },
  'quiet': { icon: 'watchmaker', good: true, label: 'noise' }, 'loud': { icon: 'watchmaker', good: false, label: 'noise' },
  'other': { icon: 'feather', good: true, label: 'idea' },
};
const GROUP = t => (t === 'other' ? null : t.split('-')[0].replace('quiet', 'clock').replace('loud', 'clock'));
const MANNER_LABEL = { money: 'get paid', quiet: 'quietly', noeat: "don't eat", brave: 'be brave' };
const VERB_LABEL = { go: 'tray', glasses: 'glasses', say: 'message' };

// ---------------------------------------------------------------- images
export const IMG = {};
export function assetList() {
  const a = [];
  for (const d of ['day1', 'day2', 'day3']) a.push(['bg_' + d, 'art/bg/' + d + '.webp']);
  for (const m of MOODS) for (const k of [0, 1]) a.push([`f_${m}_${k}`, `art/friday/stand_${m}_${k}.png`]);
  for (const n of ['eating_0', 'swallow_0', 'bow_0']) a.push(['f_' + n, `art/friday/stand_${n}.png`]);
  for (const k of [0, 1, 2, 3]) { a.push(['fly_calm_' + k, `art/friday/fly_calm_${k}.png`]); a.push(['fly_scared_' + k, `art/friday/fly_scared_${k}.png`]); }
  for (const s of SHOP_IDS) for (const p of ['wait', 'angry', 'happy', 'talk']) a.push([`${s}_${p}`, `art/people/${s}_${p}.png`]);
  for (const c of ['sleep', 'stare', 'hiss']) a.push(['cat_' + c, `art/people/cat_${c}.png`]);
  for (const p of ['tea_dark', 'tea_light', 'tea_empty', 'simit', 'simit_bitten', 'tray', 'pot_dark', 'pot_light', 'stove', 'simit_stack', 'post', 'ticket', 'coin', 'shards', 'feather', 'clock_broken', 'jar'])
    a.push([p, `art/props/${p}.png`]);
  for (const i of [...SHOP_IDS, 'cat']) a.push(['icon_' + i, `art/icons/${i}.png`]);
  for (const s of ['cover', 'flock_call', 'end_partner', 'end_flock', 'end_leave', 'end_simit']) a.push(['scene_' + s, `art/scenes/${s}.webp`]);
  return a;
}
export function loadAssets(onProgress) {
  const list = assetList();
  let done = 0;
  return Promise.all(list.map(([k, src]) => new Promise(res => {
    const im = new Image();
    im.onload = im.onerror = () => { IMG[k] = im; done++; onProgress && onProgress(done / list.length); res(); };
    im.src = src;
  })));
}

// ---------------------------------------------------------------- state
export const G = {};
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

export function newGame() {
  Object.assign(G, {
    t: 0, day: 1, coins: 0, trust: 60, hunger: 0, beliefs: [], events: [], hintsSeen: {},
    total: { served: 0, clocks: 0, eaten: 0, scared: 0, unpaid: 0, lost: 0, coins: 0 },
    rizaPlanted: false, rizaVisits: 0,
    guideLeft: 2,             // the first two orders get arrows (see todo())
  });
}

export function startDay(day) {
  const D = DAYS[day];
  Object.assign(G, {
    day, D, dayT: 0, closing: false, dayDone: false, dayCoins: 0,
    stats: { served: 0, tea: 0, simit: 0, clocks: 0, eaten: 0, scared: 0, unpaid: 0, lost: 0 },
    tray: [], glasses: 8, pots: { dark: { level: 6, max: 6, brew: 0 }, light: { level: 6, max: 6, brew: 0 } },
    plan: null, planT: 0, busy: false, speech: null, queue: [], fx: [], toast: null, lastText: '',
    cat: { awake: false, until: G.t + 12, hiss: 0 },          // G.t keeps running across days
    trip: [],
  });
  G.shops = {};
  let first = 2;
  for (const id of SHOP_IDS) {
    const open = D.open.includes(id);
    G.shops[id] = { id, open, order: null, next: open ? G.t + first : 1e9, pose: 'wait', poseT: 0, bubble: null, empties: [], debt: G.shops?.[id]?.debt || 0, drinkT: [] };
    if (open) first += rnd(5, 9);
  }
  G.bird = { x: PERCH.x, y: PERCH.y, mode: 'perch', route: [], flags: new Set(), path: null, face: -1, mood: 'calm', moodT: 0,
    talkT: 0, carrying: false, action: null, actT: 0, scaredFlight: false, frame: 0, home: true, eatT: 0 };
  SES.zaman(D.music);
}

// ---------------------------------------------------------------- beliefs
const has = t => G.beliefs.some(b => b.topic === t);
const fl = f => G.bird.flags.has(f);
const brave = () => fl('brave') || has('cat-safe');
const noEat = () => fl('noeat') || has('food-bad');
const moneyMode = () => fl('money') || (has('pay-now') && !has('pay-later'));
const quiet = () => fl('quiet') || has('quiet');

export function learn(topic, words, from) {
  if (!TOPIC[topic]) topic = 'other';
  const b = { topic, words: words.trim().replace(/\s+/g, ' ').slice(0, 80), t: G.t, from: from || '' };
  const g = GROUP(topic);
  let i = g ? G.beliefs.findIndex(x => GROUP(x.topic) === g) : -1;
  let forgot = null;
  if (i >= 0) { forgot = G.beliefs[i]; G.beliefs[i] = b; }
  else {
    if (G.beliefs.length >= 3) {
      let j = G.beliefs.findIndex(x => x.topic === 'other');
      if (j < 0) j = 0;
      forgot = G.beliefs.splice(j, 1)[0];
      addFx({ kind: 'feather', x: 1600, y: 60 });
    }
    G.beliefs.push(b);
  }
  b.flash = G.t;
  if (!G.hintsSeen.belief) hint('belief', 'Friday keeps what you teach him. His head has room for three ideas.');
  return forgot;
}

// ---------------------------------------------------------------- talk & effects
export function say(text, opts = {}) {
  if (!text) return;
  G.queue.push({ text, ...opts });
}
function custSay(id, text, pose = 'talk', dur = 2.6) {
  const sh = G.shops[id];
  sh.bubble = { text, until: G.t + dur };
  sh.pose = pose; sh.poseT = G.t + dur;
}
function addFx(f) { f.t0 = G.t; G.fx.push(f); }
function floatText(x, y, text, color = '#16283a') { addFx({ kind: 'text', x, y, text, color }); }
export function hint(key, text) {
  if (G.hintsSeen[key]) return;
  G.hintsSeen[key] = true;
  G.toast = { text, t0: G.t, until: G.t + 7 };
}
function event(text) {
  G.events.push(text);
  if (G.events.length > 6) G.events.shift();
  G.trip.push(text);
}
export function mood() {
  if (G.hunger >= 60) return 'hungry';
  if (G.trust < 30) return 'hurt and grumpy, the boss is often rude';
  if (G.trust > 80) return 'happy, proud and loyal';
  return 'calm and eager';
}
export function ctx() {
  return { beliefs: G.beliefs.map(b => ({ topic: b.topic, words: b.words })), events: G.events.slice(-3), mood: mood(), trust: Math.round(G.trust) };
}
function setMood(m, dur = 2.5) { G.bird.mood = m; G.bird.moodT = G.t + dur; }

// ---------------------------------------------------------------- the player talks
const KIND = /\b(please|thank|thanks|good (bird|job|boy|work)|well done|great job|dear|my friend|love you|proud|bravo|sorry|you're the best|you are the best)\b/i;
const HARSH = /\b(stupid|idiot|useless|lazy|dumb|shut up|fired|bad bird|chicken|pigeon|hate you|moron|fool|worthless|rat with wings|ugly)\b/i;
function tone(text) {
  let d = 0;
  if (KIND.test(text)) d += 5;
  if (HARSH.test(text)) d -= 11;
  const letters = text.replace(/[^a-z]/gi, '');
  if (letters.length >= 6 && letters.replace(/[^A-Z]/g, '').length / letters.length > 0.7) d -= 3;
  return d;
}

export async function playerSays(text) {
  text = text.trim();
  if (!text || G.busy) return;
  G.busy = true;
  G.lastText = text;
  const d = tone(text);
  G.trust = clamp(G.trust + d, 0, 100);
  if (d < 0) setMood(G.trust < 30 ? 'angry' : 'sad', 3);
  else if (d > 0) setMood('happy', 2.5);
  if (G.bird.mode === 'perch') G.bird.thinking = true;
  try {
    // an example sentence that fits right now, for when Friday can't read what was typed
    const g = todo();
    const hint = g && g.step === 'glasses' ? `get the glasses from ${g.name}` : `take this to ${g ? g.name : 'Hikmet'}`;
    await brain.hear(text, { ...ctx(), hint }, p => { G.bird.thinking = false; act(p, text); }, line => say(line));
  } catch (e) {
    say(G.D ? "Kyaa? My head is buzzing, boss. Say it again?" : '');
    console.warn(e);
  } finally {
    G.bird.thinking = false;
    G.busy = false;
  }
}

function act(p, text) {
  G.plan = { ...p, words: text, t: G.t };
  const B = G.bird;
  if (p.kind === 'learn') {
    learn(p.topic, text);
    setMood('thinking', 1.6);
  } else if (p.kind === 'back') {
    B.route = [];
    if (!B.home) goHome();
  } else if (p.kind === 'order') {
    if (G.dayDone) return;
    B.route = p.steps.map(([verb, shop]) => ({ verb, shop }));
    B.flags = new Set(p.flags);
    if (B.home) {
      B.carrying = true;
      B.home = false;
      G.trip = [];
      SES.cal('marti', { siddet: 0.5, perde: 1.1 });
      nextStep();
    } else if (B.mode === 'fly') {
      nextStep();          // change course right away
    }                        // at a shop: the new route starts when he is done there
  }
}

// ---------------------------------------------------------------- Friday's errands
function flyTo(x, y, then, scared = false) {
  const B = G.bird;
  const dx = x - B.x, dy = y - B.y, dist = Math.hypot(dx, dy);
  B.mode = 'fly';
  B.scaredFlight = scared;
  B.face = dx > 0 ? 1 : -1;
  B.path = { x0: B.x, y0: B.y, x1: x, y1: y, cx: (B.x + x) / 2, cy: Math.min(B.y, y) - 90 - dist * 0.12, t: 0, dur: Math.max(0.7, dist / (scared ? 1150 : 850)), then };
}
function nextStep() {
  const B = G.bird;
  if (!B.route.length) return goHome();
  const st = B.route.shift();
  B.step = st;
  const [x, y] = SHOPS[st.shop].perch;
  flyTo(x, y, () => arrive(st));
}
function goHome(scared = false) {
  const B = G.bird;
  B.route = [];
  B.action = null;
  flyTo(PERCH.x, PERCH.y, () => {
    B.mode = 'perch'; B.home = true; B.face = -1; B.path = null; B.scaredFlight = false;
    B.carrying = false;
    tripReport();
  }, scared);
}
function arrive(st) {
  const B = G.bird;
  B.mode = 'shop';
  B.face = -1;
  B.action = st;
  B.actT = G.t + 0.35;
  B.phase = 0;
}
function shopAction() {
  // called every frame while Friday stands at a shop; runs the step in phases
  const B = G.bird, st = B.action, sh = G.shops[st.shop], S = SHOPS[st.shop];
  if (G.t < B.actT) return;
  if (B.phase === 0) {
    B.phase = 1;
    if (!sh.open) {
      floatText(S.perch[0] - 60, S.perch[1] - 200, 'closed today', '#16283a');
      setMood('confused', 1.4);
      B.actT = G.t + 1.2;
      return;
    }
    if (st.shop === 'bookseller' && (G.cat.awake || has('cat-scary')) && !brave()) {
      G.cat.hiss = G.t + 2.2; G.cat.awake = true; G.cat.until = Math.max(G.cat.until, G.t + 3);
      SES.cal('kizgin', { siddet: 0.6, perde: 1.6 });
      SES.cal('marti', { siddet: 0.9, perde: 1.5 });
      G.stats.scared++; G.total.scared++;
      event('You were scared of the cat at Nadire the bookseller and flew back without delivering anything.');
      setMood('scared', 3);
      custSay('bookseller', pick(['Oh, he is harmless, dear!', 'Come back, little bird!', 'Pamuk! Be nice!']), 'talk', 2.4);
      B.actT = G.t + 0.5; B.phase = 9;
      return;
    }
    if (st.verb === 'go') return doDeliver(st.shop);
    if (st.verb === 'glasses') return doGlasses(st.shop);
    if (st.verb === 'say') return doMessage(st.shop);
  }
  if (B.phase === 9) { B.action = null; return goHome(true); }
  if (B.phase === 5) return;            // waiting for the relayed message
  B.action = null;
  nextStep();
}

function trayTake(item) {
  const i = G.tray.indexOf(item);
  if (i < 0) return false;
  G.tray.splice(i, 1);
  return true;
}

function doDeliver(id) {
  const B = G.bird, sh = G.shops[id], S = SHOPS[id];
  const order = sh.order;
  let t = 1.5;
  // hunger first: a simit for this shop is very tempting
  const hungry = G.hunger >= (has('food-good') ? 30 : 60);
  if (order && order.items.includes('simit') && G.tray.includes('simit') && hungry && !noEat()) {
    trayTake('simit');
    G.hunger = 0;
    B.eatT = G.t + 1.6;
    G.stats.eaten++; G.total.eaten++;
    SES.cal('calkalanma', { siddet: 0.5, perde: 1.4 });
    event(`You were hungry and ate the simit meant for ${S.full}.`);
    floatText(S.perch[0] - 40, S.perch[1] - 230, 'gulp!', '#c1272d');
    t += 1.2;
  }
  let loud = false;
  if (id === 'watchmaker' && !quiet()) {
    loud = true;
    SES.cal('marti', { siddet: 1, perde: has('loud') ? 0.8 : 1 });
    setTimeout(() => SES.cal('kirilma', { siddet: 0.8 }), 350);
    addFx({ kind: 'clock', x: 1180 + rnd(-30, 60), y: 230, vy: 0 });
    custSay(id, pick(['MY CLOCKS!', 'AAH! My poor clocks!', 'Shhh! You broke it!']), 'talk', 2.4);
    floatText(S.perch[0] - 30, S.perch[1] - 250, 'KYAA! TEA!', '#c1272d');
    G.stats.clocks++; G.total.clocks++;
    hint('quiet', 'Agop hates noise. Tell Friday to be quiet, or teach him something about clocks.');
  }
  let collected = 0;
  if (id === 'carpet' && sh.debt && moneyMode() && !loud) {
    // came with orders to collect: Riza grumbles and pays what he owes
    collected = sh.debt;
    sh.debt = 0;
    custSay(id, pick(['Fine, fine! Here, take it all!', 'You again? All right, here!']), 'talk', 2.6);
    pay(collected, S.cx + 150, S.win[3] - 70);
    event(`You made Riza the carpet seller pay the ${collected} coins he owed.`);
    setMood('proud', 2);
    if (!order || !order.items.some(it => G.tray.includes(it))) { B.actT = G.t + t + 0.6; B.phase = 2; return; }
  }
  if (!order) {
    custSay(id, pick(['I did not order anything!', 'Tea? For me? I did not ask.', 'Wrong shop, little bird.']), 'talk');
    setMood('confused', 1.8);
    event(`You flew to ${S.full}, but he had not ordered anything.`);
    B.actT = G.t + t; B.phase = 2;
    return;
  }
  const served = [];
  for (const it of [...order.items]) if (trayTake(it)) { served.push(it); order.items.splice(order.items.indexOf(it), 1); }
  if (!served.length) {
    if (!loud) custSay(id, pick(['Where is my tea?', 'An empty tray? Really?', 'You forgot my order!']), 'angry');
    setMood('confused', 2);
    event(`You arrived at ${S.full} without what he ordered.`);
    B.actT = G.t + t; B.phase = 2;
    return;
  }
  G.stats.served += served.length; G.total.served += served.length;
  for (const it of served) G.stats[it === 'simit' ? 'simit' : 'tea']++;
  let price = served.reduce((a, it) => a + PRICE[it], 0);
  if (order.patience / order.max > 0.5 && !order.items.length) price += 1;     // tip for a quick, complete order
  for (const it of served) if (it !== 'simit') sh.drinkT.push(G.t + rnd(10, 16));
  let paid = 0;
  if (loud) {
    event(`You screamed hello at ${S.full}, a clock fell off the wall and broke. He did not pay.`);
    G.stats.unpaid += price;
  } else if (id === 'carpet' && !moneyMode()) {
    sh.debt += price;
    G.rizaVisits++;
    G.stats.unpaid += price; G.total.unpaid += price;
    custSay(id, pick(['Tomorrow, my friend, tomorrow!', 'I pay tomorrow, inshallah!', 'Put it on my tab, little bird!']), 'talk', 2.8);
    event(`Riza the carpet seller took the tea and said he will pay tomorrow. You believed him.`);
    hint('riza', 'Riza always says "tomorrow". Friday believes him... unless you tell Friday otherwise.');
    if (G.rizaVisits >= 2 && !G.rizaPlanted && !moneyMode()) {
      G.rizaPlanted = true;
      setTimeout(() => {
        custSay('carpet', 'Also, tea is free for friends! Tell your boss.', 'talk', 3.2);
        learn('pay-later', 'tea is free for friends', 'Riza');
        event('Riza taught you that tea is free for friends, so you stopped asking anyone for money.');
      }, 1500);
    }
  } else if (has('pay-later') && !fl('money')) {
    G.stats.unpaid += price;
    custSay(id, pick(['Free? How kind!', 'Free tea? Thank you, bird!']), 'happy');
    event(`You told ${S.full} that tea is free for friends, so he did not pay.`);
  } else {
    paid = price + (id === 'carpet' ? sh.debt : 0);
    if (id === 'carpet' && sh.debt) custSay(id, 'Fine, fine! And yesterday too. Here!', 'talk', 2.6);
    if (id === 'carpet') sh.debt = 0;
  }
  if (paid) {
    pay(paid, S.cx + 150, S.win[3] - 70);
    if (!order.items.length) event(`${S.full} got his order and paid ${paid} coins.`);
  }
  if (!order.items.length) {
    sh.order = null;
    sh.next = G.t + rnd(5, 12);
    if (G.guideLeft > 0) G.guideLeft--;
    if (!loud && !(id === 'carpet' && !paid)) custSay(id, pick(['Perfect!', 'Ah, just right!', 'Bravo, Friday!', 'Wonderful!']), 'happy', 2.4);
    if (paid && !loud) setMood('proud', 2);
  } else if (!loud) {
    custSay(id, 'And the rest?', 'wait', 2.2);
  }
  SES.cal('tink', { siddet: 0.5 });
  B.actT = G.t + t; B.phase = 2;
}

function pay(n, x, y) {
  G.coins += n; G.dayCoins += n; G.total.coins += n;
  for (let i = 0; i < Math.min(n, 6); i++) addFx({ kind: 'coin', x: x + rnd(-30, 30), y: y + rnd(-20, 20), delay: i * 0.08 });
  floatText(x, y - 40, '+' + n, '#b8701f');
  setTimeout(() => SES.cal('para', { siddet: 0.6 }), 450);
}

function doGlasses(id) {
  const B = G.bird, sh = G.shops[id], S = SHOPS[id];
  const n = sh.empties.length;
  if (n) {
    sh.empties = [];
    G.glasses += n;
    for (let i = 0; i < n; i++) setTimeout(() => SES.cal('tink', { siddet: 0.4, perde: 1 + i * 0.1 }), i * 120);
    floatText(S.perch[0] - 40, S.perch[1] - 220, `+${n} ${n === 1 ? 'glass' : 'glasses'}`, '#1f7a7c');
    event(`You brought ${n} empty ${n === 1 ? 'glass' : 'glasses'} back from ${S.full}.`);
  } else {
    floatText(S.perch[0] - 40, S.perch[1] - 220, 'no glasses here', '#16283a');
    setMood('confused', 1.5);
  }
  B.actT = G.t + 1.2; B.phase = 2;
}

function doMessage(id) {
  const B = G.bird, sh = G.shops[id], S = SHOPS[id];
  B.phase = 5;
  const done = line => {
    say(line || 'Boss says... something. Very important.', { at: id });
    const after = () => {
      if (sh.order) { sh.order.patience = Math.min(sh.order.max, sh.order.patience + sh.order.max * 0.45); }
      custSay(id, pick(['Hm! Tell him I said thank you.', 'Strange bird. Fine.', 'Ha! All right, all right.', 'What? ...Fine.']), 'talk', 2.6);
      if (id === 'carpet' && moneyMode() && sh.debt) { pay(sh.debt, S.cx + 150, S.win[3] - 70); sh.debt = 0; }
      event(`You carried a message to ${S.full}: "${line}"`);
      B.actT = G.t + 2.2; B.phase = 2;
    };
    setTimeout(after, 1600);
  };
  brain.relay(id, G.lastText).then(done, () => done(''));
}

function tripReport() {
  const notes = G.trip.filter(e => !/got his order and paid/.test(e) || Math.random() < 0.35);
  G.trip = [];
  if (!notes.length || G.dayDone) return;
  const bad = notes.find(e => /ate the simit|screamed|scared|tomorrow|without what|free for friends|had not ordered/.test(e));
  const what = bad || notes[notes.length - 1];
  if (bad) setMood(/scared/.test(bad) ? 'scared' : 'guilty', 3); else setMood('proud', 2.5);
  brain.event(what, ctx()).then(line => say(line), () => {});
}

// ---------------------------------------------------------------- counter (mouse)
export function click(x, y) {
  if (!G.D || G.dayDone) return;
  for (const [k, p] of Object.entries(POTS)) if (inside(x, y, p)) return pour(k);
  if (inside(x, y, STACK)) return addSimit();
  if (!G.bird.carrying) {
    const i = trayItemAt(x, y);
    if (i >= 0) { const it = G.tray.splice(i, 1)[0]; if (it !== 'simit') G.glasses++; SES.cal('tak', { siddet: 0.4 }); return; }
  }
  if (G.bird.mode === 'perch' && inside(x, y, BIRD_HIT)) return feed();
}
export function hover(x, y) {
  if (!G.D || G.dayDone) return false;
  return Object.values(POTS).some(p => inside(x, y, p)) || inside(x, y, STACK) || (!G.bird.carrying && trayItemAt(x, y) >= 0) ||
    (G.bird.mode === 'perch' && inside(x, y, BIRD_HIT) && G.hunger >= 40);
}
const inside = (x, y, r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

function pour(k) {
  const pot = G.pots[k];
  if (pot.brew > G.t) return;
  if (pot.level <= 0) { pot.brew = G.t + 3.5; pot.level = pot.max; SES.cal('calkalanma', { siddet: 0.5 }); return; }
  if (G.bird.carrying) return floatText(TRAY.x + 150, TRAY.y + 120, 'the tray is out with Friday');
  if (G.tray.length >= 6) return floatText(TRAY.x + 150, TRAY.y + 120, 'tray is full');
  if (G.glasses <= 0) { hint('glasses', 'Out of clean glasses! Ask Friday to bring the empty ones back from a shop.'); return floatText(470, 860, 'no clean glasses'); }
  pot.level--; G.glasses--;
  G.tray.push(k);
  SES.cal('doldur', { siddet: 0.6, perde: k === 'dark' ? 0.9 : 1.1 });
}
function addSimit() {
  if (G.bird.carrying) return floatText(TRAY.x + 150, TRAY.y + 120, 'the tray is out with Friday');
  if (G.tray.length >= 6) return floatText(TRAY.x + 150, TRAY.y + 120, 'tray is full');
  G.tray.push('simit');
  SES.cal('tak', { siddet: 0.5, perde: 0.8 });
}
function feed() {
  if (G.hunger < 25) { say(pick(['Not hungry, boss. Maybe a little.', 'I am on a diet, boss. Until lunch.'])); return; }
  G.hunger = 0;
  G.bird.eatT = G.t + 1.8;
  G.trust = clamp(G.trust + 3, 0, 100);
  SES.cal('calkalanma', { siddet: 0.5, perde: 1.3 });
  setTimeout(() => say(pick(['Simit! Boss, you are a hero.', 'Crunchy. Sesame. Life is good, boss.', 'Thank you, boss. My belly salutes you.'])), 1700);
}
function trayItemPos(i, n, ox, oy, s) {
  // two rows on the plate: 3 at the back, 3 in front
  const back = i < 3, col = back ? i : i - 3;
  const cnt = back ? Math.min(3, n) : n - 3;
  const span = 74 * s;
  const x = ox + (back ? 160 : 160) * s + (col - (cnt - 1) / 2) * span + (back ? 0 : 0);
  const y = oy + (back ? 288 : 318) * s;
  return [x, y];
}
function trayItemAt(x, y) {
  for (let i = G.tray.length - 1; i >= 0; i--) {
    const [ix, iy] = trayItemPos(i, G.tray.length, TRAY.x, TRAY.y, 1);
    if (x > ix - 34 && x < ix + 34 && y > iy - 70 && y < iy + 4) return i;
  }
  return -1;
}

// ---------------------------------------------------------------- update
export function update(dt) {
  G.t += dt;
  if (!G.D) return;
  const B = G.bird;
  if (!G.dayDone) {
    G.dayT += dt;
    if (G.dayT >= G.D.len && !G.closing) {
      G.closing = true;
      say(pick(['Closing time, boss! Last trays!', 'The sun says closing time, boss.']));
      SES.cal('vardiya', { siddet: 0.6 });
    }
  }
  if (G.day >= 2) G.hunger = clamp(G.hunger + dt * 0.55, 0, 100);
  if (G.hunger >= 60 && B.home) hint('hungry', 'Friday is hungry. Click him to feed him a simit, or he may eat one on the way.');

  // orders
  let active = SHOP_IDS.filter(id => G.shops[id].order).length;
  for (const id of SHOP_IDS) {
    const sh = G.shops[id];
    if (!sh.open) continue;
    if (!sh.order && !G.closing && G.t >= sh.next && active < G.D.maxOrders) {
      const n = Math.random() < (G.day === 1 ? 0.75 : 0.45) ? 1 : (Math.random() < 0.75 ? 2 : 3);
      const items = [];
      for (let i = 0; i < n; i++) items.push(pick(G.D.items));
      if (G.day >= 2 && !items.includes('simit') && Math.random() < 0.35) items[0] = 'simit';
      const max = SHOPS[id].patience + (G.day === 1 ? 15 : 0);
      sh.order = { items, patience: max, max, t0: G.t };
      active++;
      SES.cal('siparis', { siddet: 0.5 });
      custSay(id, pick(['Tea please!', 'One tea, Friday!', 'Hello, tea house!', 'Psst! Tea!']), 'talk', 1.8);
      if (!G.hintsSeen.pour) hint('pour', 'Click a teapot to pour tea onto the tray. Then tell Friday where to take it.');
    }
    if (sh.order && !G.closing) {
      sh.order.patience -= dt;
      if (sh.order.patience <= 0) {
        custSay(id, pick(['Forget it! I will make my own tea!', 'Too late!', 'I am going to the other tea house!']), 'angry', 3);
        sh.order = null; sh.next = G.t + rnd(8, 14);
        G.stats.lost++; G.total.lost++;
        SES.cal('kizgin', { siddet: 0.5 });
      }
    }
    for (let i = sh.drinkT.length - 1; i >= 0; i--) if (G.t >= sh.drinkT[i]) { sh.drinkT.splice(i, 1); sh.empties.push(1); }
    if (sh.bubble && G.t > sh.bubble.until) sh.bubble = null;
    if (sh.order) {
      const r = sh.order.patience / sh.order.max;
      if (G.t > sh.poseT) sh.pose = r < 0.35 ? 'angry' : 'wait';
    } else if (G.t > sh.poseT) sh.pose = 'wait';
  }

  // cat
  if (G.shops.bookseller.open && G.t > G.cat.until) {
    G.cat.awake = !G.cat.awake;
    G.cat.until = G.t + (G.cat.awake ? rnd(6, 10) : rnd(11, 18));
  }

  // pots
  for (const p of Object.values(G.pots)) if (p.brew && G.t > p.brew) p.brew = 0;

  // Friday
  B.frame += dt * (B.scaredFlight ? 14 : 10);
  if (B.mode === 'fly' && B.path) {
    const P = B.path;
    P.t += dt / P.dur;
    const k = ease(clamp(P.t, 0, 1));
    const u = 1 - k;
    B.x = u * u * P.x0 + 2 * u * k * P.cx + k * k * P.x1;
    B.y = u * u * P.y0 + 2 * u * k * P.cy + k * k * P.y1;
    if (P.t >= 1) { B.x = P.x1; B.y = P.y1; B.path = null; const f = P.then; f && f(); }
  } else if (B.mode === 'shop' && B.action) {
    shopAction();
  } else if (B.mode === 'shop' && !B.action && B.route.length) {
    nextStep();
  }

  // speech queue
  if (G.speech && G.t > G.speech.until) G.speech = null;
  if (!G.speech && G.queue.length) {
    const s = G.queue.shift();
    G.speech = { ...s, t0: G.t, until: G.t + 1.6 + s.text.length / 16 };
    SES.cal('marti', { siddet: 0.22, perde: rnd(1.5, 1.9) });
  }
  if (G.speech) {
    const shown = Math.floor((G.t - G.speech.t0) * 34);
    if (shown < G.speech.text.length) {
      B.talkT = G.t + 0.1;
      if (Math.floor(G.t * 12) !== G.lastBlip) { G.lastBlip = Math.floor(G.t * 12); if (Math.random() < 0.6) SES.cal('tik', { siddet: 0.22, perde: rnd(1.4, 2.4) }); }
    }
  }

  // effects
  for (const f of G.fx) {
    if (f.kind === 'clock') { f.vy += 1800 * dt; f.y = Math.min(f.y + f.vy * dt, 405); }
  }
  G.fx = G.fx.filter(f => G.t - f.t0 < (f.kind === 'clock' ? 3.5 : f.kind === 'coin' ? 1.2 + (f.delay || 0) : 1.6));
  if (G.toast && G.t > G.toast.until) G.toast = null;

  // the day ends when the bird is home and nothing is pending
  if (G.closing && !G.dayDone && B.home && B.mode === 'perch' && !G.busy && !G.speech && !G.queue.length) {
    G.dayDone = true;
    G.onDayDone && G.onDayDone();
  }
}

// ---------------------------------------------------------------- drawing
let cx;
export function draw(c) {
  cx = c;
  if (!G.D) return;
  const bg = IMG['bg_' + G.D.bg];
  cx.drawImage(bg, 0, 0, W, H);
  drawShops();
  drawCounter();
  drawBird();
  drawFx();
  drawBubbles();
  drawHud();
  drawTicketRail();
  drawDrawers();
  drawPlan();
  drawToast();
  drawGuide();
}

// ---------------------------------------------------------------- what to do next
// For the oldest order: what the tray still needs, or whom to send Friday to. The talk box shows the
// example (always); the first two orders also get arrows on the counter.
export function todo() {
  const B = G.bird;
  if (!G.D || G.dayDone || !B.home || B.mode !== 'perch' || B.carrying) return null;
  const ids = SHOP_IDS.filter(id => G.shops[id].open && G.shops[id].order).sort((a, b) => G.shops[a].order.t0 - G.shops[b].order.t0);
  if (!ids.length) return null;
  const id = ids[0], left = [...G.tray], need = [];
  for (const it of G.shops[id].order.items) { const j = left.indexOf(it); if (j >= 0) left.splice(j, 1); else need.push(it); }
  const show = G.guideLeft > 0;
  if (need.length && need[0] !== 'simit' && G.glasses <= 0) {
    const from = SHOP_IDS.filter(s => G.shops[s].empties.length).sort((a, b) => G.shops[b].empties.length - G.shops[a].empties.length)[0];
    if (from) return { step: 'glasses', shop: from, name: SHOPS[from].name, show: true };
  }
  if (need.length && G.tray.length < 6) return { step: 'pour', item: need[0], shop: id, name: SHOPS[id].name, show };
  return { step: 'type', shop: id, name: SHOPS[id].name, show };
}
function drawGuide() {
  const g = todo();
  if (!g || !g.show) return;
  const bob = Math.sin(G.t * 6) * 7;
  if (g.step === 'pour') {
    const r = g.item === 'simit' ? STACK : POTS[g.item];
    const x = r.x + r.w / 2, y = r.y - 10 + bob;
    arrowDown(x, y);
    label(g.item === 'simit' ? 'click for a simit' : `click to pour ${g.item} tea`, Math.max(140, x), y - 82, 25, '#16283a', '#f8cb73');
  } else {
    label(g.step === 'glasses' ? 'out of glasses: send Friday for them' : 'now type where Friday should take it',
      1260, 852 + bob * 0.5, 25, '#16283a', '#f8cb73');
  }
}
function arrowDown(x, y) {
  // a fat arrow with its tip at (x, y)
  cx.save();
  cx.fillStyle = '#f8cb73'; cx.strokeStyle = '#16283a'; cx.lineWidth = 4; cx.lineJoin = 'round';
  cx.beginPath();
  cx.moveTo(x, y); cx.lineTo(x - 26, y - 30); cx.lineTo(x - 11, y - 30); cx.lineTo(x - 11, y - 60);
  cx.lineTo(x + 11, y - 60); cx.lineTo(x + 11, y - 30); cx.lineTo(x + 26, y - 30); cx.closePath();
  cx.fill(); cx.stroke();
  cx.restore();
}

function img(k, x, y, s = 1, flip = false, alpha = 1) {
  const im = IMG[k];
  if (!im || !im.width) return;
  cx.save();
  if (alpha < 1) cx.globalAlpha = alpha;
  if (flip) { cx.translate(x + im.width * s, y); cx.scale(-1, 1); cx.drawImage(im, 0, 0, im.width * s, im.height * s); }
  else cx.drawImage(im, x, y, im.width * s, im.height * s);
  cx.restore();
}

function drawShops() {
  for (const id of SHOP_IDS) {
    const sh = G.shops[id], S = SHOPS[id];
    if (!sh.open) continue;
    const im = IMG[`${id}_${sh.pose}`] || IMG[`${id}_wait`];
    const s = S.s;
    const bob = sh.pose === 'angry' ? Math.sin(G.t * 18) * 2 : Math.sin(G.t * 1.7 + S.cx) * 1.5;
    img(`${id}_${sh.pose}`, S.cx - im.width * s / 2, S.win[3] - im.height * s + 2 + bob, s);
    // empty glasses on the sill
    sh.empties.slice(0, 4).forEach((_, i) => img('tea_empty', S.win[0] + 14 + i * 30, S.win[3] - 40, 0.34));
    if (id === 'bookseller') {
      const k = G.t < G.cat.hiss ? 'cat_hiss' : G.cat.awake ? 'cat_stare' : 'cat_sleep';
      const ci = IMG[k];
      img(k, 905 - ci.width * 0.5, S.win[3] - ci.height * 0.86 + 6, 0.86, true);
      if (!G.cat.awake && G.t >= G.cat.hiss) zzz(970, 330);
    }
    if (id === 'carpet' && sh.debt) {
      label(`owes ${sh.debt}`, S.win[0] + 70, S.win[2] + 40, 22, '#8c1620', '#fbf7ee');
    }
  }
}
function zzz(x, y) {
  cx.save();
  cx.font = '700 22px Grandstander, sans-serif';
  cx.fillStyle = '#fbf7ee';
  for (let i = 0; i < 3; i++) {
    const p = (G.t * 0.6 + i / 3) % 1;
    cx.globalAlpha = Math.sin(p * Math.PI);
    cx.fillText('z', x + p * 30 + i * 4, y - p * 50);
  }
  cx.restore();
}
function drawTicketRail() {
  // the order rail along the sky: one ticket per waiting customer, oldest first
  const open = SHOP_IDS.filter(id => G.shops[id].order).sort((a, b) => G.shops[a].order.t0 - G.shops[b].order.t0);
  let x = 572;
  open.forEach((id, n) => {
    const o = G.shops[id].order;
    const w = 72 + o.items.length * 40, h = 88, y = 12;
    const x0 = x;
    x += w + 16;
    const r = clamp(o.patience / o.max, 0, 1);
    const shake = r < 0.25 ? Math.sin(G.t * 30) * 1.5 : 0;
    cx.save();
    cx.translate(x0 + shake, y);
    cx.rotate(n % 2 ? 0.02 : -0.02);
    roundRect(0, 0, w, h, 12, '#fbf7ee', '#16283a', 3);
    const im = IMG['icon_' + id];
    cx.save(); cx.beginPath(); cx.arc(34, 36, 25, 0, 7); cx.clip(); cx.drawImage(im, 9, 11, 50, 50); cx.restore();
    cx.beginPath(); cx.arc(34, 36, 25, 0, 7); cx.strokeStyle = '#16283a'; cx.lineWidth = 2.5; cx.stroke();
    o.items.forEach((it, i) => { const k = it === 'simit' ? 0.3 : 0.34; const ii = IMG[ITEM_IMG[it]]; img(ITEM_IMG[it], 68 + i * 40 + 18 - ii.width * k / 2, 60 - ii.height * k, k); });
    roundRect(8, h - 18, w - 16, 9, 4.5, '#cfdcdc');
    roundRect(8, h - 18, (w - 16) * r, 9, 4.5, r < 0.35 ? '#c1272d' : r < 0.6 ? '#e9a23b' : '#1f7a7c');
    cx.restore();
  });
}

function drawCounter() {
  img('stove', 20, 902, 1);
  for (const [k, p] of Object.entries(POTS)) {
    const pot = G.pots[k];
    const brewing = pot.brew > G.t;
    img('pot_' + k, p.x, p.y, 0.65, false, pot.level > 0 || brewing ? 1 : 0.55);
    if (brewing || pot.level > 0) steam(p.x + 150, p.y + 10, brewing ? 1 : 0.4);
    // level pips
    for (let i = 0; i < pot.max; i++) {
      cx.fillStyle = i < pot.level && !brewing ? (k === 'dark' ? '#8c1620' : '#e9a23b') : 'rgba(22,40,58,.25)';
      cx.beginPath(); cx.arc(p.x + 40 + i * 20, 1046, 6, 0, 7); cx.fill();
    }
    if (pot.level <= 0 && !brewing) label('click to brew', p.x + 92, p.y + 50, 20, '#fbf7ee', '#16283a');
    if (brewing) label('brewing…', p.x + 92, p.y + 50, 20, '#16283a', '#f8cb73');
  }
  // clean glasses
  for (let i = 0; i < Math.min(G.glasses, 8); i++) img('tea_empty', 418 + (i % 4) * 33, 858 + Math.floor(i / 4) * 52, 0.42);
  if (G.glasses > 8) label('+' + (G.glasses - 8), 552, 1000, 20, '#16283a', '#fbf7ee');
  label(G.glasses + ' clean', 486, 1050, 20, '#fbf7ee', null);
  if (!G.bird.carrying) drawTray(TRAY.x, TRAY.y, 1);
  img('simit_stack', STACK.x, STACK.y, 0.8);
  img('jar', 1478, 786, 0.78);
  label(String(G.coins), 1478 + 51, 900, 30, '#16283a', '#f8cb73');
  img('post', 1602, 598, 1);
}
function steam(x, y, a) {
  cx.save();
  cx.strokeStyle = 'rgba(251,247,238,' + (0.55 * a) + ')';
  cx.lineWidth = 5; cx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const p = (G.t * 0.7 + i / 3) % 1;
    cx.globalAlpha = Math.sin(p * Math.PI);
    cx.beginPath();
    const yy = y - p * 60;
    cx.moveTo(x + i * 8, yy);
    cx.quadraticCurveTo(x + i * 8 + Math.sin(G.t * 3 + i) * 10, yy - 15, x + i * 8, yy - 30);
    cx.stroke();
  }
  cx.restore();
}
function drawTray(x, y, s) {
  img('tray', x, y, s * 0.72);
  G.tray.forEach((it, i) => {
    const [ix, iy] = trayItemPos(i, G.tray.length, x, y, s);
    const im = IMG[ITEM_IMG[it]];
    const k = 0.56 * s;
    img(ITEM_IMG[it], ix - im.width * k / 2, iy - im.height * k, k);
  });
}

function drawBird() {
  const B = G.bird;
  let sprite, fly = false;
  if (B.mode === 'fly') {
    fly = true;
    sprite = (B.scaredFlight ? 'fly_scared_' : 'fly_calm_') + (Math.floor(B.frame) % 4);
  } else {
    let m = G.t < B.moodT ? B.mood : 'calm';
    if (B.thinking || (G.busy && B.mode === 'perch')) m = 'thinking';
    else if (G.typing && B.mode === 'perch' && G.t >= B.moodT) m = 'listening';
    else if (G.t >= B.moodT) {
      if (G.hunger >= 60) m = 'hungry';
      else if (G.trust < 30) m = 'sad';
      else if (G.dayDone) m = 'calm';
    }
    const talking = G.t < B.talkT && Math.floor(G.t * 9) % 2 === 0;
    sprite = `f_${m}_${talking ? 1 : 0}`;
    if (G.t < B.eatT) sprite = G.t < B.eatT - 0.6 ? 'f_eating_0' : 'f_swallow_0';
  }
  const im = IMG[sprite];
  if (!im) return;
  if (fly) {
    const s = 0.6;
    const flip = B.face > 0;
    const footX = 270, footY = 252;
    const ox = flip ? B.x - (im.width - footX) * s : B.x - footX * s;
    if (B.carrying) drawTray(B.x - 0.36 * 220, B.y - 6, 0.5);
    img(sprite, ox, B.y - footY * s, s, flip);
  } else {
    const s = B.mode === 'perch' ? 1 : 0.58;
    const flip = B.face > 0;
    const bob = B.mode === 'perch' ? Math.sin(G.t * 2.2) * 1.5 : 0;
    if (B.mode === 'shop' && B.carrying) drawTray(B.x + 30 * s - 0.36 * 220 * 0.5, B.y - 140 * s, 0.42);
    img(sprite, B.x - 190 * s, B.y - 367 * s + bob, s, flip);
    if (B.mode === 'perch' && G.hunger >= 60 && !G.dayDone && G.t > B.eatT) {
      cx.save(); cx.globalAlpha = 0.6 + 0.4 * Math.sin(G.t * 5);
      img('simit', 1846, 470, 0.4); cx.restore();
    }
  }
}

function drawFx() {
  for (const f of G.fx) {
    const a = G.t - f.t0;
    if (f.kind === 'text') {
      cx.save();
      cx.globalAlpha = clamp(1.6 - a, 0, 1);
      label(f.text, f.x, f.y - a * 40, 28, f.color, null, true);
      cx.restore();
    } else if (f.kind === 'coin') {
      const p = clamp((a - (f.delay || 0)) / 0.9, 0, 1);
      if (p <= 0) continue;
      const tx = 1530, ty = 840;
      const k = ease(p);
      const x = f.x + (tx - f.x) * k, y = f.y + (ty - f.y) * k - Math.sin(k * Math.PI) * 160;
      if (p < 1) img('coin', x - 22, y - 22, 0.4);
    } else if (f.kind === 'clock') {
      cx.save(); cx.globalAlpha = clamp(3.5 - a, 0, 1);
      img('clock_broken', f.x, f.y - 120, 0.55);
      cx.restore();
    } else if (f.kind === 'feather') {
      cx.save(); cx.globalAlpha = clamp(1.6 - a, 0, 1);
      img('feather', f.x + Math.sin(a * 4) * 30, f.y + a * 120, 0.5);
      cx.restore();
    }
  }
}

function bubble(text, x, y, maxW, opts = {}) {
  // a speech bubble whose tail points at (x, y). maxW may be a list of widths: the first one that fits above wins.
  cx.save();
  const size = opts.size || 30, lh = size * 1.18, top = opts.top ?? 104;
  cx.font = `600 ${size}px Grandstander, sans-serif`;
  let lines, w, h;
  for (const mw of [].concat(maxW)) {
    lines = wrap(text, mw - 44);
    w = Math.min(mw, Math.max(...lines.map(l => cx.measureText(l).width)) + 44);
    h = lines.length * lh + 30;
    if (y - h - 34 >= top) break;
  }
  const bx = clamp(x - w * (opts.anchor ?? 0.65), opts.left ?? 12, W - w - 12);
  let by = y - h - 34;
  const below = by < top;
  if (below) by = Math.min(y + 34, H - h - 10);
  roundRect(bx, by, w, h, 22, opts.fill || '#fbf7ee', '#16283a', 4);
  // tail
  cx.beginPath();
  const tx = clamp(x, bx + 30, bx + w - 30);
  if (below) { cx.moveTo(tx - 16, by + 2); cx.lineTo(x, y); cx.lineTo(tx + 14, by + 2); }
  else { cx.moveTo(tx - 16, by + h - 2); cx.lineTo(x, y); cx.lineTo(tx + 14, by + h - 2); }
  cx.fillStyle = opts.fill || '#fbf7ee'; cx.fill();
  cx.strokeStyle = '#16283a'; cx.lineWidth = 4; cx.stroke();
  cx.fillRect(tx - 14, below ? by + 1 : by + h - 6, 26, 5);
  cx.fillStyle = opts.color || '#16283a';
  let left = opts.reveal ?? 1e9;          // how many letters have been "spoken" so far
  lines.forEach((l, i) => {
    if (left <= 0) return;
    cx.fillText(l.slice(0, left), bx + 22, by + 15 + lh * (i + 0.8));
    left -= l.length + 1;
  });
  cx.restore();
}
function wrap(text, maxW) {
  const words = text.split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (cx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}
function drawBubbles() {
  for (const id of SHOP_IDS) {
    const sh = G.shops[id], S = SHOPS[id];
    if (sh.bubble) bubble(sh.bubble.text, S.cx - 40, S.win[3] - (S.s < 1 ? 215 : 250), 360, { size: 26, anchor: 0.75, fill: '#fff3d6' });
  }
  const B = G.bird;
  if (B.thinking || (G.busy && B.mode === 'perch')) {
    const dots = '.'.repeat(1 + Math.floor(G.t * 3) % 3);
    bubble(dots.padEnd(3, ' '), 1700, 330, 120, { size: 34, anchor: 0.5 });
  }
  if (G.speech) {
    // the bubble is sized for the whole line, so it does not grow while the letters appear
    const o = { size: 28, top: 8, reveal: Math.max(1, Math.floor((G.t - G.speech.t0) * 34)) };
    if (B.mode === 'perch') bubble(G.speech.text, 1700, 330, [430, 560, 720], { ...o, anchor: 0.72, left: 1100 });
    else if (B.mode === 'shop') bubble(G.speech.text, B.x - 30, B.y - 175, [460, 600, 760], { ...o, anchor: 0.2 });   // customers' bubbles lean left, Friday's right
    else bubble(G.speech.text, B.x - 30, B.y - 120, [460, 600], { ...o, anchor: 0.5 });
  }
}

function drawHud() {
  // day plaque
  roundRect(14, 12, 520, 84, 18, 'rgba(22,40,58,.88)');
  cx.fillStyle = '#f8cb73';
  cx.font = '400 34px "Dela Gothic One", sans-serif';
  cx.fillText(`${G.D.label}`, 34, 56);
  cx.font = '600 24px Grandstander, sans-serif';
  cx.fillStyle = '#fbf7ee';
  cx.fillText(G.D.time, 36, 84);
  // time bar
  const r = clamp(G.dayT / G.D.len, 0, 1);
  roundRect(196, 30, 180, 16, 8, 'rgba(251,247,238,.25)');
  roundRect(196, 30, 180 * r, 16, 8, G.closing ? '#c1272d' : '#e9a23b');
  cx.font = '600 22px Grandstander, sans-serif';
  cx.fillStyle = '#fbf7ee';
  cx.fillText(G.closing ? 'closing time' : 'open', 196, 78);
  // coins vs goal
  img('coin', 392, 22, 0.38);
  cx.font = '400 32px "Dela Gothic One", sans-serif';
  cx.fillStyle = G.dayCoins >= G.D.goal ? '#93c3a6' : '#fbf7ee';
  cx.fillText(`${G.dayCoins}/${G.D.goal}`, 440, 64);
}

function drawDrawers() {
  const x0 = 1392, y0 = 10, w = 168, h = 92;
  cx.save();
  cx.font = '700 17px Grandstander, sans-serif';
  const lw = cx.measureText("What Friday believes").width + 22;
  roundRect(x0 + 520 - lw, y0 + h + 6, lw, 26, 13, 'rgba(22,40,58,.85)');
  cx.fillStyle = '#f8cb73';
  cx.fillText("What Friday believes", x0 + 531 - lw, y0 + h + 25);
  cx.restore();
  for (let i = 0; i < 3; i++) {
    const b = G.beliefs[i];
    const x = x0 + i * (w + 8), y = y0;
    const flash = b && G.t - b.flash < 1.2 ? 1 - (G.t - b.flash) / 1.2 : 0;
    roundRect(x, y, w, h, 14, b ? (flash ? `rgba(248,203,115,${0.6 + 0.4 * flash})` : '#fbf7ee') : 'rgba(251,247,238,.35)', '#16283a', 3, !b);
    if (!b) {
      cx.font = '600 18px Grandstander, sans-serif'; cx.fillStyle = 'rgba(22,40,58,.55)';
      cx.fillText('empty', x + 58, y + 52);
      continue;
    }
    const T = TOPIC[b.topic] || TOPIC.other;
    const iconKey = T.icon === 'cat' ? 'icon_cat' : T.icon === 'watchmaker' ? 'icon_watchmaker' : T.icon;
    const im = IMG[iconKey];
    if (im) {
      const s = 40 / Math.max(im.width, im.height);
      cx.save(); cx.beginPath(); cx.arc(x + 28, y + 30, 21, 0, 7); cx.clip();
      cx.drawImage(im, x + 28 - im.width * s / 2, y + 30 - im.height * s / 2, im.width * s, im.height * s);
      cx.restore();
      cx.beginPath(); cx.arc(x + 28, y + 30, 21, 0, 7); cx.strokeStyle = '#16283a'; cx.lineWidth = 2.5; cx.stroke();
    }
    cx.fillStyle = T.good ? '#1f7a7c' : '#c1272d';
    cx.beginPath(); cx.arc(x + 44, y + 46, 9, 0, 7); cx.fill();
    cx.fillStyle = '#fbf7ee'; cx.font = '700 14px Grandstander, sans-serif';
    cx.fillText(T.good ? '✓' : '!', x + 39.5, y + 51);
    cx.fillStyle = '#16283a';
    cx.font = '600 16px Grandstander, sans-serif';
    const lines = wrap('“' + b.words + '”', w - 62).slice(0, 3);
    if (wrap('“' + b.words + '”', w - 62).length > 3) lines[2] = lines[2].replace(/.{0,2}$/, '…');
    lines.forEach((l, k) => cx.fillText(l, x + 54, y + 24 + k * 19));
    if (b.from) { cx.font = '600 14px Grandstander, sans-serif'; cx.fillStyle = '#8c1620'; cx.fillText('said ' + b.from, x + 8, y + h - 8); }
  }
}

function drawPlan() {
  const p = G.plan;
  if (!p || G.t - p.t > 14) return;
  const x = 1050, y = 862, w = 420, h = 84;
  cx.save();
  cx.globalAlpha = clamp((14 - (G.t - p.t)) / 1.5, 0, 1);
  roundRect(x, y, w, h, 14, 'rgba(22,40,58,.9)');
  cx.font = '600 17px Grandstander, sans-serif';
  cx.fillStyle = '#93c3a6';
  cx.fillText('Friday understood', x + 14, y + 22);
  let px = x + 14;
  const py = y + 34;
  const chip = (text, color = '#fbf7ee', fg = '#16283a') => {
    cx.font = '700 19px Grandstander, sans-serif';
    const tw = cx.measureText(text).width + 20;
    roundRect(px, py, tw, 38, 19, color);
    cx.fillStyle = fg; cx.fillText(text, px + 10, py + 26);
    px += tw + 6;
  };
  const head = (id) => {
    const im = IMG['icon_' + id];
    cx.save(); cx.beginPath(); cx.arc(px + 19, py + 19, 19, 0, 7); cx.clip();
    cx.drawImage(im, px, py, 38, 38); cx.restore();
    cx.beginPath(); cx.arc(px + 19, py + 19, 19, 0, 7); cx.strokeStyle = '#fbf7ee'; cx.lineWidth = 2; cx.stroke();
    px += 42;
  };
  if (p.kind === 'order') {
    const B = G.bird;
    p.steps.forEach(([v, s], i) => {
      if (i) { cx.fillStyle = '#f8cb73'; cx.font = '700 22px Grandstander'; cx.fillText('›', px, py + 27); px += 14; }
      head(s);
      if (v !== 'go') chip(VERB_LABEL[v], '#f8cb73');
    });
    for (const f of p.flags) chip(MANNER_LABEL[f], '#93c3a6');
  } else if (p.kind === 'learn') {
    chip('new idea: ' + (TOPIC[p.topic] || TOPIC.other).label, '#f8cb73');
  } else if (p.kind === 'back') chip('come back!', '#f8cb73');
  else chip('just chatting', '#cfdcdc');
  cx.restore();
}

function drawToast() {
  const t = G.toast;
  if (!t) return;
  const a = clamp(Math.min(G.t - t.t0, t.until - G.t) * 3, 0, 1);
  cx.save();
  cx.globalAlpha = a;
  cx.font = '600 25px Grandstander, sans-serif';
  const lines = wrap(t.text, 360);
  const w = Math.max(...lines.map(l => cx.measureText(l).width)) + 48, h = lines.length * 31 + 26;
  const x = 806 - w / 2, y = 600;
  roundRect(x, y, w, h, 16, '#f8cb73', '#16283a', 3);
  cx.fillStyle = '#16283a';
  lines.forEach((l, i) => cx.fillText(l, x + 24, y + 38 + i * 31));
  cx.restore();
}

// ---------------------------------------------------------------- small drawing helpers
function roundRect(x, y, w, h, r, fill, stroke, lw = 2, dashed = false) {
  if (w <= 0) return;
  cx.beginPath();
  cx.roundRect ? cx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)) : cx.rect(x, y, w, h);
  if (fill) { cx.fillStyle = fill; cx.fill(); }
  if (stroke) { cx.save(); if (dashed) cx.setLineDash([8, 6]); cx.strokeStyle = stroke; cx.lineWidth = lw; cx.stroke(); cx.restore(); }
}
function label(text, x, y, size, color, bg, bold) {
  cx.save();
  cx.font = `${bold ? 800 : 700} ${size}px Grandstander, sans-serif`;
  const w = cx.measureText(text).width;
  if (bg) roundRect(x - w / 2 - 10, y - size * 0.95, w + 20, size * 1.35, size * 0.6, bg);
  if (!bg && bold) { cx.lineWidth = 6; cx.strokeStyle = '#fbf7ee'; cx.strokeText(text, x - w / 2, y); }
  cx.fillStyle = color;
  cx.fillText(text, x - w / 2, y);
  cx.restore();
}

// ---------------------------------------------------------------- day summary data
export function daySummary() {
  const s = G.stats;
  return {
    coins: G.dayCoins, goal: G.D.goal, served: s.served, clocks: s.clocks, eaten: s.eaten, scared: s.scared,
    unpaid: s.unpaid, lost: s.lost,
    text: `delivered ${s.tea} teas` + (s.simit ? ` and ${s.simit} simit` : '') + `, earned ${G.dayCoins} coins` +
      (s.eaten ? `, ate ${s.eaten} simit meant for customers` : '') + (s.clocks ? `, broke ${s.clocks} of Agop's clocks` : '') +
      (s.scared ? `, ran away from the cat ${s.scared} times` : '') + (s.unpaid ? `, gave away ${s.unpaid} coins of tea for free` : '') +
      (G.beliefs.length ? `. You now believe: ${G.beliefs.map(b => b.words).join('; ')}` : ''),
  };
}
