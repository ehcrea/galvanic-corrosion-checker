/*
 * Learning parts of the page: the animated corrosion cell with its "what if"
 * buttons, the gallery of real joints and the quiz.
 *
 * The animation is an illustration. Its pace follows ΔE, the area ratio and the
 * environment, but it is not a corrosion rate (the page says so too).
 */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const D = node ? require('./data.js') : root.GALV_DATA;
  const G = node ? require('./calc.js') : root.GALV;

  // ---------- pure logic (tested in Node) ----------
  const MEASURES = [
    { id: 'bare', name: 'Bare contact' },
    { id: 'insulate', name: 'Insulate the joint' },
    { id: 'dry', name: 'Keep it dry' },
    { id: 'coatC', name: 'Coat the cathode' },
    { id: 'coatA', name: 'Coat only the anode' },
  ];
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  /** What the animation shows for a couple and a measure: current 0…1, attack depth 0…1, caption. */
  function cellState(r, measure) {
    const A = r.anode.name, C = r.cathode.name;
    const out = (current, depth, tone, text, params) => ({ current, depth, tone, text, params: params || {} });
    if (r.same) return out(0, 0, 'ok', 'Both parts are the same material: there is no potential difference, so no galvanic current flows.');
    if (measure === 'insulate') return out(0, 0, 'ok', 'The insulator cuts the metallic path. Electrons cannot reach {C}, so the galvanic cell stops. Make sure no bolt or bracket bypasses it.', { C });
    if (measure === 'dry') return out(0, 0, 'ok', 'Without water there is no path for ions, so the galvanic cell stops. It starts again as soon as the joint gets wet.');
    const env = { harsh: 1, normal: 0.7, controlled: 0.45 }[r.env.id];
    const area = { favourable: 0.55, similar: 1, unfavourable: 1.6 }[r.area.id];
    const drive = clamp(r.dE, 0.03, 1) * env;
    if (r.inertAnode) return out(clamp(drive * 0.2, 0.03, 0.2), 0, 'ok', '{A} does not dissolve: it is noble or covered by a stable oxide film. Only a very small current flows.', { A });
    if (measure === 'coatC') return out(clamp(drive * 0.1, 0.03, 0.12), clamp(drive * area * 0.12, 0.03, 0.15), 'ok', 'With {C} coated, oxygen reaches almost no cathode surface. The current drops to what small defects in the coating let through.', { C });
    if (measure === 'coatA') return out(clamp(drive, 0.08, 1), clamp(drive * 1.7, 0.3, 1), 'bad', 'A common mistake. All of {C} still drives the current, now into one scratch in the coating of {A}. The attack there is fast and deep.', { A, C });
    if (r.dE <= G.NEGLIGIBLE) return out(0.05, 0.03, 'ok', 'The two potentials are almost equal, so there is hardly any driving force.');
    return out(clamp(drive, 0.08, 1), clamp(drive * area, 0.06, 1), r.level >= 2 ? 'bad' : 'mid',
      'Electrons leave {A} and flow through the contact to {C}, where oxygen uses them up. The water closes the circuit, and the anode dissolves next to the joint.', { A, C });
  }

  /** Couples with a clear answer: no overlap, no immune anode, one state per stainless grade. */
  function quizPool() {
    const mats = D.MATERIALS.filter((m) => !/a$/.test(m.id) || !m.passive);
    const pool = [];
    mats.forEach((a, i) => mats.slice(i + 1).forEach((b) => {
      const c = G.couple(a.id, b.id);
      if (!c.overlap && c.dE >= 0.12 && !c.anode.inert) pool.push([a.id, b.id]);
    }));
    return pool;
  }
  function quizRound(n, rnd) {
    const random = rnd || Math.random;
    const pool = quizPool(), used = {}, out = [];
    while (out.length < n && pool.length) {
      const [a, b] = pool.splice(Math.floor(random() * pool.length), 1)[0];
      if ((used[a] || 0) > 0 || (used[b] || 0) > 0) continue; // every metal once per round
      used[a] = used[b] = 1;
      out.push(random() < 0.5 ? [a, b] : [b, a]);
    }
    return out;
  }

  const api = { MEASURES, cellState, quizPool, quizRound };
  if (node) { module.exports = api; return; }

  // ---------- helpers ----------
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const t = (text, params) => I18N.t(text, params);
  const volts = (x) => Number(x).toLocaleString(I18N.locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' V';
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  // Typical colour of each material, for the drawings only.
  const COLOUR = {
    graphite: '#3b4048', platinum: '#c9ccd1', alloyC: '#9aa0a8', titanium: '#8e8a86', ss316p: '#8d99a8', ss304p: '#a3adb9', ss316a: '#8a929c',
    ss410a: '#858c95', ss304a: '#959ca5', alloy400: '#aaa79c', nickel200: '#b5b1a3', silver: '#d3d6da', nab: '#b98a3e', cuni7030: '#b79a86',
    cuni9010: '#c08d6c', sibronze: '#b17a45', tinbronze: '#ad7a3d', admiralty: '#c9a14a', brass: '#d0a83c', copper: '#c4703f', lead: '#7d838c',
    tin: '#c6c9cc', lowalloy: '#7a828d', steel: '#757d88', cadmium: '#c0c2b8', aluminium: '#d5dade', zinc: '#a3b0bd', magnesium: '#cfd0c8',
  };
  const colour = (id) => COLOUR[id] || '#9aa0a8';

  // ---------- animated cell ----------
  const cell = { r: null, measure: 'bare', W: 0, time: 0, grow: 0, playing: !calm.matches, visible: true, raf: 0, last: 0 };
  const H = 250, YS = 138; // drawing height, metal surface

  function buildCell() {
    const box = $('#cell');
    const r = cell.r, W = Math.max(270, Math.round(box.clientWidth || 640));
    cell.W = W;
    const s = cellState(r, cell.measure);
    cell.s = s;
    const share = { favourable: 0.76, similar: 0.5, unfavourable: 0.24 }[r.area.id];
    const xj = Math.round(W * share);
    const gap = cell.measure === 'insulate' ? 7 : 0;
    const water = { harsh: 26, normal: 52, controlled: 74 }[r.env.id];
    const wet = cell.measure !== 'dry';
    const scratch = cell.measure === 'coatA';
    const anodeW = xj - gap;
    // Where the attack sits: next to the joint; the whole surface if the anode is small.
    const half = scratch ? 9 : r.area.id === 'unfavourable' ? anodeW / 2 : Math.min(anodeW * 0.42, 120);
    const xp = scratch ? Math.max(24, xj - gap - Math.min(48, anodeW * 0.5)) : xj - gap - half;
    Object.assign(cell, { xj, gap, water, wet, half, xp, scratch });

    const wave = (y) => { let p = `M-60 ${y}`; for (let x = -60; x < W + 60; x += 60) p += `q15 -6 30 0t30 0`; return p + `V${YS}H-60Z`; };
    // As many particles as fit without their symbols covering each other.
    const cw = W - xj - gap, path = (xj - xp) + cw * 0.55;
    const nE = s.current ? clamp(Math.round(3 + s.current * 7), 2, Math.max(2, Math.floor(path / 24))) : 0;
    const nI = s.depth ? clamp(Math.round(2 + s.depth * 5), 1, Math.max(2, Math.floor((half * 1.5) / 24))) : 0;
    const nO = s.current ? clamp(Math.round(2 + s.current * 3), 1, Math.max(1, Math.floor(cw / 56))) : 0;
    const dots = (n, cls, label, rad) => Array.from({ length: n }, () => `<g class="p ${cls}" opacity="0"><circle r="${rad}"/><text y="3.6" text-anchor="middle">${label}</text></g>`).join('');

    box.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t(s.text, s.params))}">
      <defs>
        <clipPath id="cell-clip"><rect width="${W}" height="${H}" rx="8"/></clipPath>
        <linearGradient id="cell-shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".25" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></linearGradient>
        <pattern id="cell-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" class="ins-a"/><rect width="3" height="6" class="ins-b"/></pattern>
      </defs>
      <g clip-path="url(#cell-clip)">
        <rect class="air" width="${W}" height="${H}"/>
        ${wet ? `<path class="water back" d="${wave(water - 3)}"/><path class="water front" d="${wave(water)}"/>` : ''}
        <rect x="0" y="${YS}" width="${anodeW}" height="${H - YS}" fill="${colour(r.anode.id)}"/>
        <rect x="${xj + gap}" y="${YS}" width="${W - xj - gap}" height="${H - YS}" fill="${colour(r.cathode.id)}"/>
        <rect y="${YS}" width="${W}" height="${H - YS}" fill="url(#cell-shade)"/>
        <path class="pit"/>
        ${gap ? `<rect x="${xj - gap}" y="${YS - 10}" width="${gap * 2}" height="${H - YS + 10}" fill="url(#cell-hatch)"/>` : `<path class="joint" d="M${xj} ${YS}V${H}"/>`}
        ${cell.measure === 'coatC' ? `<rect class="coat" x="${xj}" y="${YS - 6}" width="${W - xj}" height="6"/>` : ''}
        ${scratch ? `<path class="coat" d="M0 ${YS - 6}H${xp - half}l3 6H0ZM${xp + half} ${YS - 6}H${xj}V${YS}H${xp + half - 3}Z"/>` : ''}
        ${dots(nO, 'o2', 'O₂', 10)}${dots(nO, 'oh', 'OH⁻', 11)}${dots(nI, 'ion', 'M⁺', 10)}${dots(nE, 'el', 'e⁻', 8)}
      </g></svg>`;
    cell.nodes = { pit: $('.pit', box), front: $('.front', box), back: $('.back', box), el: $$('.el', box), ion: $$('.ion', box), o2: $$('.o2', box), oh: $$('.oh', box) };
  }

  const bez = (a, b, c, d, u) => { const v = 1 - u; return v * v * v * a + 3 * v * v * u * b + 3 * v * u * u * c + u * u * u * d; };
  const place = (g, x, y, o) => { g.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`); g.setAttribute('opacity', o.toFixed(2)); };
  const fade = (u, w = 0.14) => clamp(Math.min(u, 1 - u) / w, 0, 1);

  function drawCell() {
    const c = cell, n = c.nodes, s = c.s;
    if (!n) return;
    const { W, xj, gap, xp, half, water } = c;
    const depth = s.depth * 62 * (1 - Math.exp(-c.grow / 5));
    // Attacked zone: a rounded, slightly uneven pit filled with water.
    const l = xp - half, w = half * 2;
    n.pit.setAttribute('d', depth > 0.3 ? `M${l} ${YS - 1}C${l + w * 0.12} ${YS + depth * 0.7} ${l + w * 0.22} ${YS + depth * 0.8} ${l + w * 0.38} ${YS + depth * 0.82}S${l + w * 0.62} ${YS + depth * 1.05} ${l + w * 0.74} ${YS + depth * 0.95}S${l + w * 0.97} ${YS + depth * 0.7} ${l + w} ${YS - 1}Z` : '');
    if (n.front) {
      n.front.setAttribute('transform', `translate(${(c.time * 9) % 60 - 30} 0)`);
      n.back.setAttribute('transform', `translate(${30 - (c.time * 6) % 60} 0)`);
    }
    const speed = 0.05 + s.current * 0.2;
    const xEnd = xj + gap + (W - xj - gap) * 0.55;
    const phase = (i, count, v) => ((i + 0.5) / count + c.time * v) % 1;
    n.el.forEach((g, i) => {
      const u = phase(i, n.el.length, speed);
      const y0 = Math.min(YS + depth + 14, H - 14);
      place(g, bez(xp, xp + (xj - xp) * 0.5, xj + (xEnd - xj) * 0.5, xEnd, u), bez(y0, H - 6, H - 6, YS + 14, u), fade(u));
    });
    const top = Math.max(water + 14, YS - 78);
    n.ion.forEach((g, i) => {
      const u = phase(i, n.ion.length, speed * 0.8);
      const lane = n.ion.length > 1 ? (i / (n.ion.length - 1)) * 2 - 1 : 0;
      place(g, Math.max(12, xp + lane * half * 0.75 - 12 * u), YS + depth * 0.6 - 8 - u * (YS + depth * 0.6 - 8 - top), fade(u));
    });
    // Oxygen and hydroxide take alternate lanes across the cathode.
    const lanes = n.o2.length * 2, laneW = (W - xj - gap) / Math.max(lanes, 1);
    const cx = (k) => xj + gap + laneW * (k + 0.5);
    const film = c.measure === 'coatC' ? 8 : 0;
    n.o2.forEach((g, i) => {
      const u = phase(i * 1.7, n.o2.length * 1.7, speed * 0.8);
      place(g, cx(i * 2 + 1), 12 + u * (YS - 24 - film), fade(u));
    });
    n.oh.forEach((g, i) => {
      const u = phase(i * 1.7 + n.oh.length * 0.85, n.oh.length * 1.7, speed * 0.8);
      place(g, cx(i * 2), YS - 13 - film - u * (YS - 13 - film - top), fade(u));
    });
  }

  function frame(now) {
    cell.raf = 0;
    const dt = Math.min(0.05, (now - (cell.last || now)) / 1000);
    cell.last = now;
    cell.time += dt;
    cell.grow += dt;
    drawCell();
    run();
  }
  function run() {
    const on = cell.playing && cell.visible && !document.hidden;
    if (on && !cell.raf) cell.raf = requestAnimationFrame(frame);
    if (!on) { if (cell.raf) cancelAnimationFrame(cell.raf); cell.raf = 0; cell.last = 0; }
  }

  function restartCell() {
    cell.grow = cell.playing ? 0 : 12; // paused: show the developed attack
    buildCell();
    drawCell();
    run();
  }

  function renderCell() {
    const r = cell.r;
    restartCell();
    const s = cell.s;
    $('#cell-names').innerHTML = r.same ? `<span>${esc(t(r.a.name))}</span>` :
      `<span class="n-a"><small>${esc(t('Anode'))}</small>${esc(t(r.anode.name))}</span><span class="n-c"><small>${esc(t('Cathode'))}</small>${esc(t(r.cathode.name))}</span>`;
    $('#cell-text').textContent = t(s.text, s.params);
    $('#cell-text').className = 'cell-text ' + s.tone;
    $('#cell-measures').innerHTML = MEASURES.map((m) => `<button type="button" class="chip" data-m="${m.id}" aria-pressed="${m.id === cell.measure}">${esc(t(m.name))}</button>`).join('');
    $('#cell-play').textContent = t(cell.playing ? 'Pause' : 'Play');
  }

  function initCell() {
    $('#cell-measures').addEventListener('click', (e) => {
      const b = e.target.closest('[data-m]');
      if (!b) return;
      cell.measure = b.dataset.m;
      renderCell();
      $(`#cell-measures [data-m="${cell.measure}"]`).focus({ preventScroll: true });
    });
    $('#cell-play').addEventListener('click', () => {
      cell.playing = !cell.playing;
      $('#cell-play').textContent = t(cell.playing ? 'Pause' : 'Play');
      run();
    });
    $('#cell-replay').addEventListener('click', () => { cell.playing = true; renderCell(); });
    document.addEventListener('visibilitychange', run);
    if ('IntersectionObserver' in window) new IntersectionObserver((es) => { cell.visible = es[es.length - 1].isIntersecting; run(); }).observe($('#cell'));
    if ('ResizeObserver' in window) new ResizeObserver(() => {
      if (cell.r && Math.abs($('#cell').clientWidth - cell.W) > 1 && $('#cell').clientWidth >= 270) { buildCell(); drawCell(); }
    }).observe($('#cell'));
  }

  // ---------- gallery of real joints ----------
  // Small cross-sections: fastener through a plate, pipe joint, propeller, anode block, stacked plates.
  function picture(p) {
    const a = colour(p.part), b = colour(p.base);
    const shapes = {
      bolt: `<path d="M6 34H114V52H6Z" fill="${b}"/><path d="M14 52H106V66H14Z" fill="${b}" opacity=".7"/><path d="M46 22H74V34H46ZM54 34H66V66H54ZM48 66H72V75H48Z" fill="${a}"/>`,
      rivet: `<path d="M6 34H114V48H6Z" fill="${b}"/><path d="M6 50H114V64H6Z" fill="${b}" opacity=".75"/>${[28, 60, 92].map((x) => `<path d="M${x - 9} 34a9 8 0 0 1 18 0ZM${x - 4} 34h8V64h-8ZM${x - 9} 64a9 8 0 0 0 18 0Z" fill="${a}"/>`).join('')}`,
      pipe: `<path d="M4 32H60V64H4Z" fill="${a}"/><path d="M60 32H116V64H60Z" fill="${b}"/><path d="M50 26H70V70H50Z" fill="${b}"/><path class="flow" d="M10 48H110"/>`,
      prop: `<path d="M4 20H84L70 50H4Z" fill="${b}"/><path d="M66 44H92V50H66Z" fill="${b}"/><g fill="${a}"><ellipse cx="96" cy="33" rx="5" ry="15"/><ellipse cx="96" cy="61" rx="5" ry="15"/><circle cx="96" cy="47" r="7"/></g>`,
      block: `<path d="M50 6H70V84H50Z" fill="${b}"/><path d="M70 34H94V62H70Z" fill="${a}"/><path d="M6 78H114V84H6Z" fill="${b}" opacity=".7"/>`,
      sink: `<path d="M20 48H100V56H20Z" fill="${a}"/>${[22, 36, 50, 64, 78, 92].map((x) => `<path d="M${x} 22H${x + 6}V48H${x}Z" fill="${a}"/>`).join('')}<path d="M6 56H114V70H6Z" fill="${b}"/>`,
    };
    return `<svg viewBox="0 0 120 90" aria-hidden="true">${shapes[p.shape]}</svg>`;
  }

  function renderGallery(state) {
    $('#gallery').innerHTML = D.PRESETS.map((p, i) => {
      const r = G.assess(p.a, p.b, p.env, p.area);
      const on = state.a === p.a && state.b === p.b && state.env === p.env && state.area === p.area;
      return `<button type="button" class="joint-card ${r.levelObj.cls}" data-i="${i}" aria-pressed="${on}">
        ${picture(p)}<span class="jc-body"><b>${esc(t(p.name))}</b><span class="jc-chip">${esc(t(r.levelObj.name + ' risk'))} · ΔE ${volts(r.dE)}</span><span class="jc-text">${esc(t(p.lesson))}</span></span></button>`;
    }).join('');
  }

  // ---------- quiz ----------
  const quiz = { round: null, i: 0, score: 0, picked: null };
  const QN = 5;

  function renderQuiz(focus) {
    const box = $('#quiz');
    if (!quiz.round) {
      box.innerHTML = `<p>${esc(t('Five couples in bare contact in seawater. Pick the metal that is attacked.'))}</p><button type="button" class="btn btn-primary" data-q="start">${esc(t('Start the quiz'))}</button>`;
    } else if (quiz.i >= QN) {
      box.innerHTML = `<p class="quiz-score" tabindex="-1">${esc(t('You got {n} of {m} right.', { n: quiz.score, m: QN }))}</p><p>${esc(t('Tip: in the galvanic series chart, the metal further to the left is the one that corrodes.'))}</p><button type="button" class="btn btn-primary" data-q="start">${esc(t('Play again'))}</button>`;
    } else {
      const [a, b] = quiz.round[quiz.i];
      const c = G.couple(a, b), done = quiz.picked !== null;
      const opt = (id) => {
        const cls = !done ? '' : id === c.anode.id ? ' right' : id === quiz.picked ? ' wrong' : '';
        return `<button type="button" class="quiz-opt${cls}" data-pick="${id}" ${done ? 'disabled' : ''}><i style="background:${colour(id)}"></i><span>${esc(t(D.BY_ID[id].name))}</span></button>`;
      };
      const ok = quiz.picked === c.anode.id;
      box.innerHTML = `<div class="quiz-top"><span>${esc(t('Question {n} of {m}', { n: quiz.i + 1, m: QN }))}</span><span class="quiz-bar"><i style="width:${((quiz.i + (done ? 1 : 0)) / QN) * 100}%"></i></span></div>
        <div class="quiz-opts">${opt(a)}${opt(b)}</div>
        ${done ? `<p class="quiz-fb ${ok ? 'ok' : 'bad'}" role="status"><b>${esc(t(ok ? 'Right.' : 'Not quite.'))}</b> ${esc(t('{A} corrodes: it is {v} more negative than {C}.', { A: c.anode.name, C: c.cathode.name, v: volts(c.dE) }))}</p>
        <div class="quiz-act"><button type="button" class="btn btn-primary" data-q="next">${esc(t(quiz.i + 1 < QN ? 'Next' : 'See your score'))}</button><button type="button" class="btn" data-q="load">${esc(t('Show in the checker'))}</button></div>` : ''}`;
    }
    if (focus) { const f = $(focus, box); if (f) f.focus({ preventScroll: true }); }
  }

  function initQuiz(load) {
    $('#quiz').addEventListener('click', (e) => {
      const p = e.target.closest('[data-pick]'), q = e.target.closest('[data-q]');
      if (p && quiz.picked === null) {
        quiz.picked = p.dataset.pick;
        if (quiz.picked === G.couple(...quiz.round[quiz.i]).anode.id) quiz.score++;
        renderQuiz('[data-q="next"]');
      } else if (q && q.dataset.q === 'start') {
        Object.assign(quiz, { round: quizRound(QN), i: 0, score: 0, picked: null });
        renderQuiz('.quiz-opt');
      } else if (q && q.dataset.q === 'next') {
        quiz.i++; quiz.picked = null;
        renderQuiz(quiz.i < QN ? '.quiz-opt' : '.quiz-score');
      } else if (q && q.dataset.q === 'load') {
        const [a, b] = quiz.round[quiz.i];
        load({ a, b, env: 'harsh', area: 'similar' });
      }
    });
  }

  // ---------- public ----------
  api.init = (load) => {
    initCell();
    initQuiz(load);
    $('#gallery').addEventListener('click', (e) => {
      const b = e.target.closest('[data-i]');
      if (!b) return;
      const p = D.PRESETS[b.dataset.i];
      load({ a: p.a, b: p.b, env: p.env, area: p.area });
    });
  };
  /** Jump to a moment of the animation (seconds); used to check the drawing. */
  api.seek = (sec) => { cell.time = cell.grow = sec; drawCell(); };
  api.render = (r, state) => {
    cell.r = r;
    renderCell();
    renderGallery(state);
    renderQuiz();
  };
  root.GALV_LEARN = api;
})(typeof window !== 'undefined' ? window : globalThis);
