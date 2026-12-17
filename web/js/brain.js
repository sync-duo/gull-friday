// Talks to Friday's brain (the Python process running Tryll). ?mock=1 uses a tiny fake brain for UI tests.
const q = new URLSearchParams(location.search);
const TOKEN = q.get('t') || '';
export const MOCK = q.has('mock');
// tells the game process the page is still open (when it runs in a browser tab, it quits a while after the tab closes)
if (!MOCK) setInterval(() => fetch('/api/status', { cache: 'no-store' }).catch(() => {}), 15000);

async function post(path, body) {
  const r = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Token': TOKEN },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.statusText);
  return r;
}

export async function status() {
  if (MOCK) return { state: 'ready', stage: 'Fake brain (mock mode)', backend: 'mock' };
  try {
    const r = await fetch('/api/status', { cache: 'no-store' });
    return await r.json();
  } catch (e) {
    return { state: 'starting', stage: 'Opening the tea house' };
  }
}

// Sends what the player typed. onPlan(plan) fires as soon as Friday understood, onReply(line) when he answers.
export async function hear(text, ctx, onPlan, onReply) {
  if (MOCK) return mockHear(text, onPlan, onReply);
  const r = await post('/api/hear', { text, ...ctx });
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (value) buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.plan) onPlan(msg.plan);
      if (msg.reply !== undefined) onReply(msg.reply);
    }
    if (done) break;
  }
}

export async function relay(shop, message) {
  if (MOCK) return 'Boss says ' + message.replace(/^(tell|say to|ask)\s+\w+\s*/i, '') + ', I think.';
  return (await (await post('/api/relay', { shop, message })).json()).line;
}

export async function event(what, ctx) {
  if (MOCK) return 'Boss! ' + what.split('.')[0] + '. Not my fault.';
  return (await (await post('/api/event', { what, ...ctx })).json()).line;
}

export async function diary(summary, ctx) {
  if (MOCK) return 'Dear diary, today I carried tea. I believe many things now. Kyaa.';
  return (await (await post('/api/diary', { summary, ...ctx })).json()).line;
}

export async function ending(text, trust, ctx) {
  if (MOCK) {
    const t = text.toLowerCase();
    const choice = /partner|stay|friend/.test(t) ? 'partner' : /all|flock|family/.test(t) ? 'flock' : /simit|food/.test(t) ? 'simit' : 'leave';
    return { choice, line: 'This is the mock ending line, boss.' };
  }
  return await (await post('/api/ending', { text, trust, ...ctx })).json();
}

export async function windowCmd(what) {
  if (MOCK) return;
  try { await post('/api/window', { do: what }); } catch (e) { /* browser mode */ }
}

// ---- fake brain: keyword rules, only for testing the screen without Tryll ----
const SHOP_RX = { tailor: /tailor|hikmet/, barber: /barber|cemal|moustache/, watchmaker: /watch|agop|clock/, carpet: /carpet|riza|rug/, bookseller: /book|nadire/ };

function mockPlan(text) {
  const t = text.toLowerCase();
  const shops = Object.entries(SHOP_RX).map(([s, rx]) => [t.search(rx), s]).filter(([i]) => i >= 0).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  if (/come back|return|stop/.test(t)) return { kind: 'back', steps: [], flags: [], topic: '' };
  if (shops.length) {
    const verb = /glass|cup|empt/.test(t) ? 'glasses' : /^(tell|say|ask)/.test(t) ? 'say' : 'go';
    const flags = [];
    if (/pay|money/.test(t)) flags.push('money');
    if (/quiet|whisper|soft/.test(t)) flags.push('quiet');
    if (/eat/.test(t)) flags.push('noeat');
    if (/cat|brave|afraid/.test(t)) flags.push('brave');
    return { kind: 'order', steps: shops.slice(0, 3).map(s => [verb, s]), flags, topic: '' };
  }
  if (/cat/.test(t)) return { kind: 'learn', steps: [], flags: [], topic: 'cat-safe' };
  if (/simit|eat/.test(t)) return { kind: 'learn', steps: [], flags: [], topic: 'food-bad' };
  if (/tomorrow|pay|money/.test(t)) return { kind: 'learn', steps: [], flags: [], topic: 'pay-now' };
  if (/quiet|noise|clock/.test(t)) return { kind: 'learn', steps: [], flags: [], topic: 'quiet' };
  if (/ is | are /.test(t) && !t.endsWith('?')) return { kind: 'learn', steps: [], flags: [], topic: 'other' };
  return { kind: 'chat', steps: [], flags: [], topic: '' };
}

async function mockHear(text, onPlan, onReply) {
  await new Promise(r => setTimeout(r, 300));
  const p = mockPlan(text);
  p.text = p.kind;
  onPlan(p);
  await new Promise(r => setTimeout(r, 500));
  onReply({ order: 'Aye boss, on my way!', learn: 'I believe it, boss. Completely.', back: 'Turning around!', chat: 'Kyaa? Yes boss.' }[p.kind]);
}
