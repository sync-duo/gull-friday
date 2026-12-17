// Gull Friday: screens, input and the main loop.
import * as brain from './brain.js';
import { G, W, H, LAST_DAY, loadAssets, newGame, startDay, update, draw, click, hover, playerSays, say, daySummary, todo, ctx as gameCtx } from './game.js';

const SES = window.SES || { cal() {}, baslat() {}, muzik() {}, zaman() {}, sessiz() {}, sessizMi() { return false; } };
const $ = id => document.getElementById(id);
const stage = $('stage'), canvas = $('c'), ui = $('ui'), c2d = canvas.getContext('2d');
let manualClock = false;   // the ?auto scenarios move the clock themselves
let K = 1, assetsReady = false, brainReady = false, paused = false, mode = 'title', creditsFrom = 'title';

// ---------------------------------------------------------------- layout
function fit() {
  K = Math.min(innerWidth / W, innerHeight / H);
  const w = W * K, h = H * K;
  Object.assign(stage.style, { width: w + 'px', height: h + 'px', left: (innerWidth - w) / 2 + 'px', top: (innerHeight - h) / 2 + 'px' });
  ui.style.transform = `scale(${K})`;
}
addEventListener('resize', fit);
fit();

function show(id) {
  for (const s of document.querySelectorAll('.screen')) s.classList.toggle('show', s.id === id);
  $('talk').classList.toggle('hidden', !(id === null && mode === 'play'));
}

// ---------------------------------------------------------------- boot
loadAssets(p => { $('loadfill').style.width = Math.round(p * 100) + '%'; }).then(() => { assetsReady = true; refreshStart(); });
pollBrain();
async function pollBrain() {
  const s = await brain.status();
  if (s.state === 'ready' || s.state === 'mock') {
    brainReady = true;
    const where = s.backend === 'cpu' ? ' (thinking on the CPU)' : s.backend === 'vulkan' ? ' (thinking on the graphics card)' : '';
    $('brainline').textContent = 'Friday is awake' + where + '.';
    refreshStart();
    return;
  }
  if (s.state === 'error') {
    $('brainline').textContent = 'Friday could not wake up: ' + s.error + ' (see the log in %LOCALAPPDATA%\\GullFriday\\logs)';
    $('brainline').style.color = '#c1272d';
    return;
  }
  $('brainline').textContent = (s.stage || 'Waking Friday up') + '…';
  setTimeout(pollBrain, 400);
}
function refreshStart() {
  const ok = assetsReady && brainReady;
  $('startbtn').disabled = !ok;
  if (ok) $('startbtn').focus();
}

// ---------------------------------------------------------------- screens
const INTRO = [null,
  { text: 'Hikmet the tailor, Cemal the barber and Agop the watchmaker are open. Click a teapot to pour tea onto the tray, then type to Friday where to take it, for example "take this to Hikmet", and press Enter.',
    line: 'Morning, boss! Friday, reporting for duty. You pour, you tell me where, I fly.' },
  { text: 'Riza the carpet seller opens his shop today. Simit is on the menu now, and Friday gets hungry.',
    line: 'Boss, Riza opened his carpet shop. He smiles a lot. Very suspicious.' },
  { text: 'Nadire the bookseller opens, and her cat wakes up now and then. Friday is not a fan of cats.',
    line: 'Evening shift, boss. Nadire is open. And so is her cat. Gulp.' },
];

function dayIntro(day) {
  startDay(day);
  mode = 'intro';
  $('di-title').textContent = G.D.label;
  $('di-time').textContent = G.D.time;
  $('di-text').textContent = INTRO[day].text;
  $('di-goal').textContent = `Today's goal: ${G.D.goal} coins`;
  show('dayintro');
  $('di-go').focus();
}
$('startbtn').onclick = () => {
  SES.baslat(); SES.muzik(true);
  newGame();
  dayIntro(1);
};
$('di-go').onclick = () => {
  mode = 'play';
  show(null);
  $('say').disabled = false;
  $('say').focus();
  say(INTRO[G.day].line);
};
G.onDayDone = () => {
  mode = 'summary';
  $('say').disabled = true;
  const s = daySummary();
  $('su-title').textContent = `${G.D.label} is over`;
  const rows = [`<div class="big">${s.coins} / ${s.goal} coins${s.coins >= s.goal ? ' ✓' : ''}</div>`,
    `<div>Delivered: ${s.served}</div>`, `<div>Orders lost: ${s.lost}</div>`];
  if (s.clocks) rows.push(`<div>Clocks broken: ${s.clocks}</div>`);
  if (s.eaten) rows.push(`<div>Simit eaten by Friday: ${s.eaten}</div>`);
  if (s.scared) rows.push(`<div>Fled from the cat: ${s.scared}</div>`);
  if (s.unpaid) rows.push(`<div>Tea not paid for: ${s.unpaid} ${s.unpaid === 1 ? 'coin' : 'coins'}</div>`);
  $('su-stats').innerHTML = rows.join('');
  $('su-diary').textContent = 'Friday is writing in his diary…';
  $('su-next').textContent = G.day < LAST_DAY ? 'Next day' : 'Evening falls…';
  $('su-next').disabled = true;
  show('summary');
  SES.cal('vardiya', { siddet: 0.5 });
  brain.diary(s.text, gameCtx()).then(t => { $('su-diary').textContent = t; }, () => { $('su-diary').textContent = 'Dear diary, I forgot what happened. Kyaa.'; })
    .finally(() => { $('su-next').disabled = false; $('su-next').focus(); });
};
$('su-next').onclick = () => {
  if (G.day < LAST_DAY) dayIntro(G.day + 1);
  else flock();
};

function flock() {
  mode = 'flock';
  $('flock-art').style.backgroundImage = 'url(art/scenes/flock_call.webp)';
  show('flock');
  SES.cal('marti', { siddet: 0.8 });
  setTimeout(() => SES.cal('marti', { siddet: 0.6, perde: 1.2 }), 500);
  $('flocksay').value = '';
  $('flocksay').disabled = false;
  $('flocksay').focus();
}
const ENDINGS = {
  partner: { title: 'Partners', art: 'end_partner' },
  flock: { title: 'The Gull Company', art: 'end_flock' },
  leave: { title: 'Fair winds, Friday', art: 'end_leave' },
  simit: { title: 'Simit forever', art: 'end_simit' },
};
$('flockform').onsubmit = async e => {
  e.preventDefault();
  const text = $('flocksay').value.trim();
  if (!text) return;
  $('flocksay').disabled = true;
  $('flock-line').textContent = 'Friday listens…';
  let r;
  try { r = await brain.ending(text, G.trust, gameCtx()); } catch (err) { r = { choice: 'leave', line: 'Goodbye, boss. Kyaa.' }; }
  const E = ENDINGS[r.choice] || ENDINGS.leave;
  mode = 'ending';
  $('end-art').style.backgroundImage = `url(art/scenes/${E.art}.webp)`;
  $('end-title').textContent = E.title;
  $('end-line').textContent = '“' + r.line + '”';
  const T = G.total;
  const pl = (n, s, p = s + 's') => `${n} ${n === 1 ? s : p}`;
  let stats = `${pl(T.coins, 'coin')} earned · ${pl(T.served, 'thing')} delivered · ${pl(T.clocks, 'clock')} broken · ${T.eaten} simit eaten`;
  if (G.beliefs.length) stats += ` · He still believes “${G.beliefs[G.beliefs.length - 1].words}”`;
  $('end-stats').textContent = stats;
  show('ending');
  SES.cal('vardiya', { siddet: 0.7 });
  $('end-again').focus();
};
$('end-again').onclick = () => { newGame(); dayIntro(1); };
function credits(from) { creditsFrom = from; show('credits'); $('cr-close').focus(); }
$('creditsbtn').onclick = () => credits('title');
$('end-credits').onclick = () => credits('ending');
$('cr-close').onclick = () => show(creditsFrom);
$('termsbtn').onclick = () => { show('terms'); $('te-close').focus(); };
$('te-close').onclick = () => show('title');

// ---------------------------------------------------------------- pause, fullscreen, sound
function setPause(p) {
  if (mode !== 'play') return;
  paused = p;
  show(p ? 'pause' : null);
  if (!p) $('say').focus();
}
$('pa-resume').onclick = () => setPause(false);
$('pa-full').onclick = () => fullscreen();
// Quit only exists in the game window (the page knows it by the token in its address)
const IN_APP = new URLSearchParams(location.search).has('t');
for (const b of document.querySelectorAll('.quit')) { b.hidden = !IN_APP; b.onclick = () => brain.windowCmd('quit'); }
$('pa-mute').onclick = () => { SES.sessiz(!SES.sessizMi()); $('pa-mute').textContent = 'Sound: ' + (SES.sessizMi() ? 'off' : 'on'); };
function fullscreen() {
  if (new URLSearchParams(location.search).has('t')) brain.windowCmd('fullscreen');
  else if (!document.fullscreenElement) document.documentElement.requestFullscreen?.(); else document.exitFullscreen?.();
}

// ---------------------------------------------------------------- input
$('talk').onsubmit = e => {
  e.preventDefault();
  const t = $('say').value.trim();
  if (!t || G.busy) return;
  $('say').value = '';
  G.typing = false;
  playerSays(t);
};
$('say').addEventListener('input', () => { G.typing = !!$('say').value.trim(); });
addEventListener('keydown', e => {
  if (e.key === 'F11') { e.preventDefault(); fullscreen(); return; }
  if (e.key === 'Escape') { if (mode === 'play') setPause(!paused); return; }
  if (mode === 'play' && !paused && document.activeElement !== $('say') && e.key.length === 1 && !e.ctrlKey && !e.altKey) $('say').focus();
});
function logical(e) {
  const r = canvas.getBoundingClientRect();
  return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H];
}
canvas.addEventListener('pointerdown', e => {
  if (mode !== 'play' || paused) return;
  SES.baslat();
  const [x, y] = logical(e);
  click(x, y);
  setTimeout(() => $('say').focus(), 0);
});
canvas.addEventListener('pointermove', e => {
  if (mode !== 'play' || paused) { canvas.style.cursor = 'default'; return; }
  const [x, y] = logical(e);
  canvas.style.cursor = hover(x, y) ? 'pointer' : 'default';
});
addEventListener('pointerdown', () => SES.baslat(), { once: true });

// ---------------------------------------------------------------- loop
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (mode === 'play' && !paused && !manualClock) update(dt);
  if (G.D && (mode === 'play' || mode === 'intro' || mode === 'summary')) draw(c2d);
  talkHint();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// the talk box suggests what to type for the oldest order, and glows while a new player should type
let lastHint = '';
function talkHint() {
  const g = mode === 'play' && !paused ? todo() : null;
  const hint = !g || g.step === 'pour' ? 'Talk to Friday…' : g.step === 'glasses' ? `get glasses from ${g.name}` : `take this to ${g.name}`;
  if (hint !== lastHint) { $('say').placeholder = hint; lastHint = hint; }
  $('talk').classList.toggle('nudge', !!(g && g.show && g.step !== 'pour' && !$('say').value));
}

// test hooks (used by the automated checks)
function step(sec) { for (let i = 0, n = Math.round(sec * 60); i < n; i++) update(1 / 60); draw(c2d); }
window.__gull = { G, start: () => $('startbtn').click(), go: () => $('di-go').click(), say: t => playerSays(t), click, mode: () => mode, step,
  startAt: d => { SES.baslat(); newGame(); dayIntro(d); } };

// ?auto=SCENARIO plays a scripted start for screenshots. The game clock only moves when the script steps it,
// so a shot shows the same moment every time: title | intro | play | fly | shop | back | day2 | day3 | summary | flock
const AUTO = new URLSearchParams(location.search).get('auto');
if (AUTO) {
  manualClock = true;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  (async () => {
    while (!(assetsReady && brainReady)) await wait(100);
    await document.fonts.ready;
    if (AUTO === 'title') return;
    $('startbtn').click();
    const day = { day2: 2, day3: 3 }[AUTO];
    if (day) dayIntro(day);
    if (AUTO === 'intro') return;
    $('di-go').click();
    step(0.4);
    for (const id of Object.keys(G.shops)) if (G.shops[id].open) G.shops[id].next = 0;
    G.hunger = AUTO === 'day2' ? 70 : 0;
    if (AUTO === 'day3') { G.cat.awake = true; G.cat.until = 999; }
    step(2.5);
    click(120, 850); click(300, 850); click(120, 850);
    if (AUTO !== 'play') click(960, 800);
    if (AUTO === 'play') { $('say').value = 'take this to the tailor'; G.typing = true; step(0.1); return; }
    playerSays(AUTO === 'day3' ? 'take this to the bookseller' : 'take this to the watchmaker quietly, then the barber');
    await wait(450);                       // the (fake) brain answers
    const t = { fly: 0.35, shop: 1.25, back: 6.5, day2: 1.25, day3: 1.25 }[AUTO];
    if (t) step(t);
    if (AUTO === 'summary') { step(1); G.dayT = G.D.len + 1; for (let i = 0; i < 40 && mode === 'play'; i++) { step(0.5); await wait(50); } }
    if (AUTO === 'flock') { step(0.3); flock(); }
  })();
}
