(function () {
  'use strict';

  var MAX_SES = 24;
  var KARAR_HZ = 293.66; // D4: telefon hoparlöründe de net duyulan sıcak bölge

  // 53-TET Holder koması perdeleri: [-9 = alt karar (Rast), 0 = karar (Dügâh), ...]
  // Uşşak: 0, 8 (komalı Segâh), 13, 22, 31, 35, 44, 53
  // Hicaz: 0, 5 (Dik Kürdi), 17 (12 komalık artık 2'li), 22, 31, 39 (Eviç), 44, 53
  var MAKAMLAR = {
    ussak: {
      komalar: [-9, 0, 8, 13, 22, 31, 35, 44, 53],
      cumleler: [
        [[1, 1, 0.7], [2, 0.5, 0.6], [3, 0.5, 0.7], [4, 1.5, 0.8], [3, 0.5, 0.6], [2, 1, 0.65], [1, 2, 0.75], [-1, 1, 0]],
        [[4, 1, 0.75], [5, 1, 0.8], [6, 0.5, 0.65], [5, 0.5, 0.7], [4, 1, 0.7], [3, 1, 0.6], [2, 1, 0.6], [1, 2, 0.75]],
        [[3, 0.5, 0.6], [4, 0.5, 0.7], [5, 1.5, 0.8], [7, 0.5, 0.65], [5, 1, 0.7], [4, 1.5, 0.7], [3, 0.5, 0.55], [-1, 2, 0]],
        [[4, 1, 0.7], [3, 0.5, 0.6], [2, 0.5, 0.65], [1, 1, 0.7], [0, 1, 0.6], [1, 2.5, 0.8], [-1, 1.5, 0]]
      ]
    },
    hicaz: {
      komalar: [-9, 0, 5, 17, 22, 31, 39, 44, 53],
      cumleler: [
        [[1, 1, 0.7], [2, 0.5, 0.6], [3, 1, 0.8], [4, 1.5, 0.75], [3, 1, 0.7], [2, 0.5, 0.55], [1, 2.5, 0.75]],
        [[4, 1, 0.75], [5, 1.5, 0.8], [6, 0.5, 0.65], [5, 1, 0.7], [4, 1, 0.7], [3, 1, 0.65], [-1, 2, 0]],
        [[5, 1, 0.75], [7, 1, 0.75], [8, 1, 0.7], [7, 0.5, 0.6], [5, 1.5, 0.75], [4, 1.5, 0.7], [-1, 1.5, 0]],
        [[4, 1, 0.7], [3, 1, 0.75], [2, 0.5, 0.6], [1, 1, 0.7], [0, 1, 0.55], [1, 2.5, 0.8], [-1, 1, 0]]
      ]
    }
  };

  // 0: Sabah, 1: Öğle, 2: Akşam (akşam Hicaz'a döner, yavaşlar ve yankılanır)
  var ZAMAN_AYAR = [
    { makam: 'ussak', bpm: 78, yankWet: 0.18, yankFb: 0.26, udKesim: 2500, ortamHz: 460, ortamKaz: 0.045, vapur: 28 },
    { makam: 'ussak', bpm: 86, yankWet: 0.24, yankFb: 0.32, udKesim: 2900, ortamHz: 560, ortamKaz: 0.065, vapur: 24 },
    { makam: 'hicaz', bpm: 66, yankWet: 0.44, yankFb: 0.45, udKesim: 1850, ortamHz: 340, ortamKaz: 0.055, vapur: 18 }
  ];

  var ctx = null, hazir = false, sessizDurum = false, zamanIndeks = 0, aktifSes = 0;
  var anaKazanc, sfxYolu, muzikYolu, ortamYolu, yankiGiris, yankiWet, yankiFb1, yankiFb2;
  var salinimFiltre, salinimKazanc, tehlikeOsc, tehlikeLfo, tehlikeKazanc, ortamFiltre, ortamKazanc;
  var beyazGurultu = null, pembeGurultu = null, udOnbellek = {};
  var muzikAcik = false, muzikTimer = null, siradakiZaman = 0, cumleNo = 0, notaNo = 0, sonrakiVapur = 0;
  var sonTinkSapma = 0;

  function sinirla(v, min, max) { return v < min ? min : (v > max ? max : v); }
  function komaHz(koma, carpan) { return KARAR_HZ * Math.pow(2, koma / 53) * (carpan || 1); }
  function rastgele(min, max) { return min + Math.random() * (max - min); }

  function filtre(tip, hz, q) {
    var f = ctx.createBiquadFilter();
    f.type = tip; f.frequency.value = hz;
    if (q !== undefined) f.Q.value = q;
    return f;
  }
  function gurultuKaynak(pembe) {
    var s = ctx.createBufferSource();
    s.buffer = pembe ? pembeGurultu : beyazGurultu; s.loop = true;
    return s;
  }
  function sesKaydet(bitisKaynak, dugumler) {
    aktifSes++;
    var bitti = false;
    bitisKaynak.onended = function () {
      if (bitti) return;
      bitti = true; aktifSes = Math.max(0, aktifSes - 1);
      for (var i = 0; i < dugumler.length; i++) { try { dugumler[i].disconnect(); } catch (_) {} }
    };
  }

  // Kısa osilatör ve gürültü zarf yardımcıları
  function ton(dug, tip, hz1, hz2, t, sur, kaz, atak, hedef) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = tip;
    o.frequency.setValueAtTime(sinirla(hz1, 40, 12000), t);
    if (hz2 && hz2 !== hz1) o.frequency.exponentialRampToValueAtTime(sinirla(hz2, 40, 12000), t + sur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, kaz), t + (atak || 0.003));
    g.gain.exponentialRampToValueAtTime(0.0001, t + sur);
    o.connect(g); g.connect(hedef || sfxYolu);
    o.start(t); o.stop(t + sur + 0.015);
    dug.push(o, g);
    return o;
  }

  function gurultuZarf(dug, pembe, fTip, f1, f2, q, t, sur, kaz, atak) {
    var n = gurultuKaynak(pembe), f = filtre(fTip, f1, q), g = ctx.createGain();
    if (f2 && f2 !== f1) {
      f.frequency.setValueAtTime(sinirla(f1, 60, 12000), t);
      f.frequency.exponentialRampToValueAtTime(sinirla(f2, 60, 12000), t + sur);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, kaz), t + (atak || 0.015));
    g.gain.exponentialRampToValueAtTime(0.0001, t + sur);
    n.connect(f); f.connect(g); g.connect(sfxYolu);
    n.start(t, rastgele(0, 1.1)); n.stop(t + sur + 0.02);
    dug.push(n, f, g);
    return n;
  }

  function gurultuTamponlariUret() {
    var sr = ctx.sampleRate, len = Math.floor(sr * 2);
    beyazGurultu = ctx.createBuffer(1, len, sr);
    pembeGurultu = ctx.createBuffer(1, len, sr);
    var b = beyazGurultu.getChannelData(0), p = pembeGurultu.getChannelData(0);
    var b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (var i = 0; i < len; i++) {
      var w = Math.random() * 2 - 1;
      b[i] = w;
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520; b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.0168980;
      p[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
  }

  // Kesirli gecikmeli Karplus-Strong mızraplı tel sentezi (53-TET hassas akort)
  function udTamponu(freq) {
    freq = sinirla(freq, 70, 3500);
    var anahtar = Math.round(freq * 10);
    if (udOnbellek[anahtar]) return udOnbellek[anahtar];
    var sr = ctx.sampleRate, len = Math.floor(sr * 1.45);
    var buf = ctx.createBuffer(1, len, sr), out = buf.getChannelData(0);
    var gecikme = (sr / freq) - 0.5; // ortalama filtresinin 0.5 örnek gecikmesi telafi edilir
    var N = Math.max(8, Math.floor(gecikme)), frac = gecikme - N, M = N + 2;
    var ring = new Float32Array(M), onceki = 0, ort = 0, i;
    for (i = 0; i < M; i++) {
      onceki = onceki * 0.52 + (Math.random() * 2 - 1) * 0.48;
      var v = onceki * 0.58 + Math.sin((2 * Math.PI * i) / gecikme) * 0.42;
      ring[i] = v; ort += v;
    }
    ort /= M;
    for (i = 0; i < M; i++) ring[i] -= ort;
    var sonum = sinirla(0.9962 - (freq / 1200) * 0.0035, 0.9915, 0.9965);
    var w = 0, prevS = 0;
    for (var n = 0; n < len; n++) {
      var s = ring[(w - N + M) % M] * (1 - frac) + ring[(w - N - 1 + M) % M] * frac;
      var lp = (s + prevS) * 0.5 * sonum;
      prevS = s; ring[w] = lp; out[n] = lp * 0.9;
      w = (w + 1) % M;
    }
    udOnbellek[anahtar] = buf;
    return buf;
  }

  function udNotasiCal(t, hz, siddet, kesim, hedef, yankiGonder) {
    var bas = Math.max(ctx.currentTime, t);
    var src = ctx.createBufferSource();
    src.buffer = udTamponu(hz);
    src.playbackRate.value = rastgele(0.998, 1.002);
    var lp = filtre('lowpass', kesim * 1.4);
    lp.frequency.setValueAtTime(kesim * 1.4, bas);
    lp.frequency.exponentialRampToValueAtTime(Math.max(480, kesim * 0.55), bas + 0.55);
    var govde = filtre('peaking', 420, 1.6);
    govde.gain.value = 4.5;
    var kaz = ctx.createGain();
    kaz.gain.setValueAtTime(0.0001, bas);
    kaz.gain.linearRampToValueAtTime(siddet, bas + 0.006);
    kaz.gain.exponentialRampToValueAtTime(0.0001, bas + 1.38);

    src.connect(lp); lp.connect(govde); govde.connect(kaz); kaz.connect(hedef);
    var dug = [src, lp, govde, kaz];
    if (yankiGonder && yankiGiris) {
      var yg = ctx.createGain(); yg.gain.value = yankiGonder;
      kaz.connect(yg); yg.connect(yankiGiris); dug.push(yg);
    }
    src.start(bas); src.stop(bas + 1.42);
    src.onended = function () {
      for (var i = 0; i < dug.length; i++) { try { dug[i].disconnect(); } catch (_) {} }
    };
    return src;
  }

  function kaliciZincirleriKur() {
    // Taş han yankısı (çapraz beslemeli 2 gecikme hattı)
    yankiGiris = ctx.createGain(); yankiWet = ctx.createGain();
    var d1 = ctx.createDelay(0.5), d2 = ctx.createDelay(0.5);
    var lp1 = filtre('lowpass', 2400), lp2 = filtre('lowpass', 2000);
    yankiFb1 = ctx.createGain(); yankiFb2 = ctx.createGain();
    d1.delayTime.value = 0.19; d2.delayTime.value = 0.29;
    yankiGiris.connect(d1);
    d1.connect(lp1); lp1.connect(yankiWet); lp1.connect(yankiFb1); yankiFb1.connect(d2);
    d2.connect(lp2); lp2.connect(yankiWet); lp2.connect(yankiFb2); yankiFb2.connect(d1);
    yankiWet.connect(muzikYolu);

    // 1) Tepsi salınım rüzgârı (kalıcı)
    var salSrc = gurultuKaynak(true);
    salinimFiltre = filtre('bandpass', 340, 2.0);
    salinimKazanc = ctx.createGain(); salinimKazanc.gain.value = 0;
    salSrc.connect(salinimFiltre); salinimFiltre.connect(salinimKazanc); salinimKazanc.connect(sfxYolu);
    salSrc.start(0);

    // 2) Askı gevşeme uyarısı (yumuşak tremolo tını, kalıcı)
    tehlikeOsc = ctx.createOscillator(); tehlikeOsc.type = 'triangle'; tehlikeOsc.frequency.value = 440;
    var tehFilt = filtre('lowpass', 1100);
    var tremKaz = ctx.createGain(); tremKaz.gain.value = 0.58;
    tehlikeLfo = ctx.createOscillator(); tehlikeLfo.type = 'sine'; tehlikeLfo.frequency.value = 3.5;
    var lfoDerin = ctx.createGain(); lfoDerin.gain.value = 0.42;
    tehlikeKazanc = ctx.createGain(); tehlikeKazanc.gain.value = 0;
    tehlikeLfo.connect(lfoDerin); lfoDerin.connect(tremKaz.gain);
    tehlikeOsc.connect(tehFilt); tehFilt.connect(tremKaz); tremKaz.connect(tehlikeKazanc);
    tehlikeKazanc.connect(sfxYolu);
    tehlikeOsc.start(0); tehlikeLfo.start(0);

    // 3) Sokak uğultusu (kalıcı; müzik açıkken yükselir)
    var ortSrc = gurultuKaynak(true);
    ortamFiltre = filtre('bandpass', 460, 0.9);
    var ortLfo = ctx.createOscillator(); ortLfo.type = 'sine'; ortLfo.frequency.value = 0.13;
    var ortLfoK = ctx.createGain(); ortLfoK.gain.value = 95;
    ortLfo.connect(ortLfoK); ortLfoK.connect(ortamFiltre.frequency);
    ortamKazanc = ctx.createGain(); ortamKazanc.gain.value = 0;
    ortSrc.connect(ortamFiltre); ortamFiltre.connect(ortamKazanc); ortamKazanc.connect(ortamYolu);
    ortSrc.start(0); ortLfo.start(0);
  }

  function zamanUygula(anlik) {
    if (!hazir) return;
    var ay = ZAMAN_AYAR[zamanIndeks], now = ctx.currentTime, tau = anlik ? 0.02 : 0.45;
    yankiWet.gain.setTargetAtTime(ay.yankWet, now, tau);
    yankiFb1.gain.setTargetAtTime(ay.yankFb, now, tau);
    yankiFb2.gain.setTargetAtTime(ay.yankFb * 0.85, now, tau);
    ortamFiltre.frequency.setTargetAtTime(ay.ortamHz, now, tau);
    ortamKazanc.gain.setTargetAtTime(muzikAcik ? ay.ortamKaz : 0, now, tau);
  }

  function vapurDuduguCal(t) {
    var ay = ZAMAN_AYAR[zamanIndeks], temel = zamanIndeks === 2 ? 205 : 222;
    var oranlar = [[1, 0.55, 'sawtooth'], [1.498, 0.3, 'triangle'], [2.005, 0.15, 'triangle']];
    var lp = filtre('lowpass', 620), kaz = ctx.createGain();
    var tepe = zamanIndeks === 2 ? 0.075 : 0.05;
    kaz.gain.setValueAtTime(0.0001, t);
    kaz.gain.linearRampToValueAtTime(tepe, t + 0.55);
    kaz.gain.setValueAtTime(tepe * 0.9, t + 1.65);
    kaz.gain.exponentialRampToValueAtTime(0.0001, t + 2.85);
    lp.connect(kaz); kaz.connect(ortamYolu);
    if (yankiGiris) kaz.connect(yankiGiris);
    var dug = [lp, kaz], son = null;
    for (var i = 0; i < oranlar.length; i++) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = oranlar[i][2];
      o.frequency.setValueAtTime(temel * oranlar[i][0] * 0.992, t);
      o.frequency.linearRampToValueAtTime(temel * oranlar[i][0], t + 0.45);
      g.gain.value = oranlar[i][1];
      o.connect(g); g.connect(lp); o.start(t); o.stop(t + 2.9);
      dug.push(o, g); son = o;
    }
    son.onended = function () {
      for (var j = 0; j < dug.length; j++) { try { dug[j].disconnect(); } catch (_) {} }
    };
    sonrakiVapur = t + ay.vapur * rastgele(0.75, 1.35);
  }

  // AudioContext saatine kilitli ileri bakışlı (lookahead) müzik zamanlayıcısı
  function zamanlayiciAdim() {
    if (!hazir || !muzikAcik) return;
    var now = ctx.currentTime, ufuk = now + 0.16;
    if (siradakiZaman < now - 0.1) siradakiZaman = now + 0.04;
    while (siradakiZaman < ufuk) {
      var ay = ZAMAN_AYAR[zamanIndeks], makam = MAKAMLAR[ay.makam];
      var cumle = makam.cumleler[cumleNo % makam.cumleler.length], oge = cumle[notaNo];
      var der = oge[0], sure = oge[1] * (60 / ay.bpm), sid = oge[2];
      if (der >= 0) {
        var hz = komaHz(makam.komalar[der], 1);
        if (Math.random() < 0.22 && der < makam.komalar.length - 1) {
          udNotasiCal(Math.max(now + 0.005, siradakiZaman - 0.045), komaHz(makam.komalar[der + 1], 1), sid * 0.18, ay.udKesim * 0.85, muzikYolu, 0.35);
        }
        udNotasiCal(siradakiZaman, hz, sid * 0.34, ay.udKesim, muzikYolu, 0.55);
        if (notaNo === 0 && Math.random() < 0.75) {
          udNotasiCal(siradakiZaman, KARAR_HZ * 0.5, 0.16, 950, muzikYolu, 0.3);
        }
      }
      siradakiZaman += sure;
      if (++notaNo >= cumle.length) {
        notaNo = 0;
        cumleNo = (cumleNo + 1 + (Math.random() < 0.35 ? 1 : 0)) % makam.cumleler.length;
      }
    }
    if (now >= sonrakiVapur) vapurDuduguCal(now + 0.08);
  }

  // --- 14 TEK SEFERLİK EFEKT ---

  var EFEKTLER = {
    tink: function (t, s, p) {
      var sapma = rastgele(-0.045, 0.045);
      if (Math.abs(sapma - sonTinkSapma) < 0.015) sapma = -sapma;
      sonTinkSapma = sapma;
      var c = p * (1 + sapma), dug = [];
      var son = ton(dug, 'sine', 2580 * c, 0, t, 0.26 * rastgele(0.88, 1.15), s * 0.23, 0.002);
      ton(dug, 'sine', 4920 * c, 0, t, 0.17, s * 0.12, 0.002);
      ton(dug, 'sine', 7340 * c, 0, t, 0.09, s * 0.05, 0.002);
      sesKaydet(son, dug);
    },
    doldur: function (t, s, p) {
      var dug = [], n = gurultuZarf(dug, true, 'bandpass', 680 * p, 1920 * p, 3.2, t, 0.62, s * 0.42, 0.06);
      for (var i = 0; i < 4; i++) {
        var bHz = (520 + i * 190) * p * rastgele(0.92, 1.08);
        ton(dug, 'sine', bHz, bHz * 1.75, t + 0.07 + i * 0.125 + rastgele(-0.02, 0.02), 0.06, s * 0.14, 0.01);
      }
      sesKaydet(n, dug);
    },
    calkalanma: function (t, s, p) {
      var dug = [], n = gurultuZarf(dug, true, 'bandpass', 860 * p, 1580 * p, 2.4, t, 0.15, s * 0.28, 0.025);
      ton(dug, 'sine', 640 * p * rastgele(0.9, 1.12), 1480 * p, t + 0.02, 0.07, s * 0.22, 0.01);
      sesKaydet(n, dug);
    },
    dokulme: function (t, s, p) {
      var dug = [], n = gurultuZarf(dug, false, 'bandpass', 2100 * p, 820 * p, 1.3, t, 0.36, s * 0.45, 0.02);
      for (var i = 0; i < 3; i++) {
        var hz = rastgele(560, 920) * p;
        ton(dug, 'sine', hz, hz * 1.9, t + 0.04 + i * 0.075, 0.07, s * 0.16, 0.01);
      }
      sesKaydet(n, dug);
    },
    kirilma: function (t, s, p) {
      var dug = [], n = gurultuZarf(dug, false, 'highpass', 2600, 0, undefined, t, 0.09, s * 0.5, 0.002);
      var son = n, sonBit = t + 0.1;
      for (var i = 0; i < 7; i++) {
        var ct = t + i * 0.028 + rastgele(0, 0.035), sur = rastgele(0.055, 0.14);
        var o = ton(dug, i % 2 ? 'triangle' : 'sine', rastgele(2200, 7400) * p, 0, ct, sur, s * rastgele(0.14, 0.28), 0.002);
        if (ct + sur > sonBit) { sonBit = ct + sur; son = o; }
      }
      sesKaydet(son, dug);
    },
    para: function (t, s, p) {
      var dug = [], son = null;
      for (var i = 0; i < 3; i++) {
        var ct = t + i * rastgele(0.036, 0.052), taban = rastgele(3150, 3850) * p;
        var o = ton(dug, 'sine', taban, 0, ct, 0.15, s * 0.24, 0.002);
        ton(dug, 'sine', taban * 1.67, 0, ct, 0.09, s * 0.14, 0.002);
        if (i === 2) son = o;
      }
      sesKaydet(son, dug);
    },
    tamtur: function (t, s, p) {
      var dug = [];
      gurultuZarf(dug, true, 'bandpass', 340 * p, 2200 * p, 3.6, t, 0.28, s * 0.45, 0.14);
      ton(dug, 'sine', komaHz(53, p * 2), 0, t + 0.19, 0.42, s * 0.3, 0.004);
      var son = ton(dug, 'sine', komaHz(31, p * 4), 0, t + 0.23, 0.42, s * 0.2, 0.004);
      sesKaydet(son, dug);
    },
    siparis: function (t, s, p) {
      var makam = MAKAMLAR[ZAMAN_AYAR[zamanIndeks].makam], adimlar = [1, 2, 4], son = null;
      for (var i = 0; i < adimlar.length; i++) {
        son = udNotasiCal(t + i * 0.095, komaHz(makam.komalar[adimlar[i]], p * 2), s * 0.44, 3400, sfxYolu, 0.2);
      }
      if (son) {
        aktifSes++;
        var eski = son.onended;
        son.onended = function () { aktifSes = Math.max(0, aktifSes - 1); if (eski) eski(); };
      }
    },
    kizgin: function (t, s, p) {
      var dug = [], o = ctx.createOscillator(), f = filtre('bandpass', 720, 1.6), g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(420 * p, t); o.frequency.exponentialRampToValueAtTime(325 * p, t + 0.13);
      o.frequency.setValueAtTime(310 * p, t + 0.15); o.frequency.exponentialRampToValueAtTime(215 * p, t + 0.34);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(s * 0.34, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
      o.connect(f); f.connect(g); g.connect(sfxYolu); o.start(t); o.stop(t + 0.38);
      dug.push(o, f, g); sesKaydet(o, dug);
    },
    korna: function (t, s, p) {
      var dug = [], f = filtre('bandpass', 1080, 1.5), g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(s * 0.36, t + 0.01);
      g.gain.setValueAtTime(s * 0.34, t + 0.095); g.gain.linearRampToValueAtTime(0.0001, t + 0.115);
      g.gain.setValueAtTime(0.0001, t + 0.165); g.gain.linearRampToValueAtTime(s * 0.38, t + 0.175);
      g.gain.setValueAtTime(s * 0.35, t + 0.31); g.gain.linearRampToValueAtTime(0.0001, t + 0.34);
      f.connect(g); g.connect(sfxYolu); dug.push(f, g);
      var tonlar = [415 * p, 523 * p], son = null;
      for (var i = 0; i < 2; i++) {
        var o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = tonlar[i];
        o.connect(f); o.start(t); o.stop(t + 0.36); dug.push(o); son = o;
      }
      sesKaydet(son, dug);
    },
    marti: function (t, s, p) {
      var dug = [], son = null, heceler = [[0, 0.23, 1.0], [0.26, 0.19, 0.85]];
      for (var i = 0; i < 2; i++) {
        var st = t + heceler[i][0], sur = heceler[i][1], sid = s * heceler[i][2];
        var o = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain();
        var f = filtre('bandpass', 1850 * p, 2.2), g = ctx.createGain();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(1320 * p, st);
        o.frequency.exponentialRampToValueAtTime(2280 * p, st + sur * 0.38);
        o.frequency.exponentialRampToValueAtTime(1120 * p, st + sur);
        mod.frequency.value = 38; mg.gain.value = 85;
        g.gain.setValueAtTime(0.0001, st); g.gain.linearRampToValueAtTime(sid * 0.32, st + 0.025);
        g.gain.exponentialRampToValueAtTime(0.0001, st + sur);
        mod.connect(mg); mg.connect(o.frequency); o.connect(f); f.connect(g); g.connect(sfxYolu);
        mod.start(st); mod.stop(st + sur + 0.01); o.start(st); o.stop(st + sur + 0.01);
        dug.push(o, mod, mg, f, g); son = o;
      }
      sesKaydet(son, dug);
    },
    vardiya: function (t, s, p) {
      var makam = MAKAMLAR[ZAMAN_AYAR[zamanIndeks].makam];
      var dizi = [1, 2, 4, 5, 4, 1], aralik = [0, 0.13, 0.26, 0.4, 0.56, 0.72];
      for (var i = 0; i < dizi.length; i++) {
        udNotasiCal(t + aralik[i], komaHz(makam.komalar[dizi[i]], p), s * 0.42, 2600, sfxYolu, 0.45);
      }
      var dug = [], son = ton(dug, 'sine', komaHz(53, p), 0, t + 0.72, 0.75, s * 0.24, 0.01);
      sesKaydet(son, dug);
    },
    tik: function (t, s, p) {
      var dug = [], c = p * rastgele(0.95, 1.05);
      sesKaydet(ton(dug, 'triangle', 1650 * c, 780 * c, t, 0.028, s * 0.26, 0.002), dug);
    },
    tak: function (t, s, p) {
      var dug = [], c = p * rastgele(0.94, 1.06);
      gurultuZarf(dug, false, 'bandpass', 1400 * c, 0, 1.8, t, 0.038, s * 0.36, 0.002);
      var son = ton(dug, 'triangle', 430 * c, 0, t, 0.14, s * 0.32, 0.002);
      ton(dug, 'triangle', 985 * c, 0, t, 0.11, s * 0.24, 0.002);
      ton(dug, 'triangle', 1860 * c, 0, t, 0.07, s * 0.14, 0.002);
      sesKaydet(son, dug);
    }
  };

  function muzikBaslatIc() {
    if (!hazir || muzikTimer) return;
    var now = ctx.currentTime;
    siradakiZaman = now + 0.08;
    sonrakiVapur = now + rastgele(8, 16);
    muzikYolu.gain.setTargetAtTime(0.32, now, 0.25);
    ortamYolu.gain.setTargetAtTime(0.9, now, 0.25);
    zamanUygula(false);
    muzikTimer = setInterval(zamanlayiciAdim, 45);
  }

  function muzikDurdurIc() {
    if (muzikTimer) { clearInterval(muzikTimer); muzikTimer = null; }
    if (!hazir) return;
    var now = ctx.currentTime;
    muzikYolu.gain.setTargetAtTime(0, now, 0.15);
    ortamYolu.gain.setTargetAtTime(0, now, 0.15);
    ortamKazanc.gain.setTargetAtTime(0, now, 0.15);
  }

  // --- DIŞA AÇIK API ---

  var SES = {
    baslat: function () {
      try {
        var AC = (typeof window !== 'undefined') && (window.AudioContext || window.webkitAudioContext);
        if (!AC) return;
        if (!ctx) {
          ctx = new AC();
          anaKazanc = ctx.createGain(); anaKazanc.gain.value = sessizDurum ? 0 : 0.85;
          var limiter = ctx.createDynamicsCompressor();
          limiter.threshold.value = -12; limiter.knee.value = 12; limiter.ratio.value = 10;
          limiter.attack.value = 0.003; limiter.release.value = 0.15;

          sfxYolu = ctx.createGain(); sfxYolu.gain.value = 0.92;
          muzikYolu = ctx.createGain(); muzikYolu.gain.value = muzikAcik ? 0.32 : 0;
          ortamYolu = ctx.createGain(); ortamYolu.gain.value = muzikAcik ? 0.9 : 0;

          sfxYolu.connect(anaKazanc); muzikYolu.connect(anaKazanc); ortamYolu.connect(anaKazanc);
          anaKazanc.connect(limiter); limiter.connect(ctx.destination);

          gurultuTamponlariUret();
          kaliciZincirleriKur();
          hazir = true;
          zamanUygula(true);
          if (muzikAcik) muzikBaslatIc();
        }
        if (ctx.state === 'suspended' && ctx.resume) ctx.resume().catch(function () {});
      } catch (_) {}
    },

    cal: function (ad, secenek) {
      try {
        if (!hazir || sessizDurum || !ad || ctx.state === 'suspended') return;
        var fn = EFEKTLER[ad];
        if (!fn || aktifSes >= MAX_SES) return;
        var s = (secenek && typeof secenek.siddet === 'number') ? sinirla(secenek.siddet, 0, 1) : 0.7;
        var p = (secenek && typeof secenek.perde === 'number') ? sinirla(secenek.perde, 0.35, 3) : 1;
        if (s <= 0.001) return;
        fn(ctx.currentTime, s, p);
      } catch (_) {}
    },

    salinim: function (h) {
      try {
        if (!hazir) return;
        var v = (typeof h === 'number' && isFinite(h)) ? sinirla(h, 0, 1) : 0;
        var now = ctx.currentTime;
        salinimKazanc.gain.setTargetAtTime(v < 0.02 ? 0 : (v * v * 0.24), now, 0.045);
        salinimFiltre.frequency.setTargetAtTime(320 + v * 1950, now, 0.045);
        salinimFiltre.Q.setTargetAtTime(1.8 + v * 2.4, now, 0.06);
      } catch (_) {}
    },

    tehlike: function (d) {
      try {
        if (!hazir) return;
        var v = (typeof d === 'number' && isFinite(d)) ? sinirla(d, 0, 1) : 0;
        var now = ctx.currentTime;
        tehlikeKazanc.gain.setTargetAtTime(v < 0.03 ? 0 : (v * v * 0.16), now, 0.05);
        tehlikeOsc.frequency.setTargetAtTime(440 + v * 145, now, 0.06);
        tehlikeLfo.frequency.setTargetAtTime(3.2 + v * 5.8, now, 0.06);
      } catch (_) {}
    },

    muzik: function (acik) {
      try {
        muzikAcik = !!acik;
        if (!hazir) return;
        if (muzikAcik) muzikBaslatIc(); else muzikDurdurIc();
      } catch (_) {}
    },

    zaman: function (i) {
      try {
        var idx = (i === 1 || i === 2) ? i : 0;
        if (idx === zamanIndeks && hazir) return;
        zamanIndeks = idx; notaNo = 0; cumleNo = 0;
        zamanUygula(false);
      } catch (_) {}
    },

    sessiz: function (b) {
      try {
        sessizDurum = !!b;
        if (!hazir) return;
        anaKazanc.gain.setTargetAtTime(sessizDurum ? 0 : 0.85, ctx.currentTime, 0.03);
      } catch (_) {}
    },

    sessizMi: function () { return sessizDurum; }
  };

  if (typeof window !== 'undefined') window.SES = SES;
})();
