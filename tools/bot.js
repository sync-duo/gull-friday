// A test player that runs inside the page: fills the tray for the oldest order and tells Friday where to go.
(() => {
  const g = window.__gull, G = g.G;
  const NAMES = { tailor: ['the tailor', 'Hikmet'], barber: ['the barber', 'Cemal'], watchmaker: ['the watchmaker', 'Agop'],
                  carpet: ['the carpet seller', 'Riza'], bookseller: ['the bookseller', 'Nadire'] };
  const pick = a => a[Math.floor(Math.random() * a.length)];
  window.__botLog = [];
  clearInterval(window.__bot);
  window.__bot = setInterval(() => {
    if (g.mode() !== 'play' || !G.D || G.dayDone || G.busy || !G.bird.home || G.bird.mode !== 'perch' || G.speech) return;
    const ids = Object.keys(G.shops).filter(id => G.shops[id].order).sort((a, b) => G.shops[a].order.t0 - G.shops[b].order.t0);
    if (!ids.length) return;
    const two = ids.slice(0, 2);
    G.tray = two.flatMap(id => G.shops[id].order.items).slice(0, 6);
    let manner = '';
    if (two.includes('watchmaker')) manner = pick([' and be quiet', ', quietly', ' and whisper']);
    if (two.includes('carpet') && Math.random() < 0.5) manner += ' and get the money';
    if (two.includes('bookseller') && Math.random() < 0.5) manner += ", don't be afraid of the cat";
    const line = two.length > 1
      ? `take this to ${pick(NAMES[two[0]])}, then ${pick(NAMES[two[1]])}${manner}`
      : `${pick(['take this to', 'tea for', 'fly to'])} ${pick(NAMES[two[0]])}${manner}`;
    window.__botLog.push(line);
    g.say(line);
  }, 700);
})();
