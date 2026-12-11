/* Bingo Caller: a 75-ball caller screen. No libraries, runs offline. */
(() => {
  'use strict';

  const LETTERS = ['B', 'I', 'N', 'G', 'O'];
  const FREE = 12; // center square index on a 5x5 card (row-major)
  const STORE_SETTINGS = 'bingoCaller.settings.v1';
  const STORE_GAME = 'bingoCaller.game.v1';
  const STORE_PATTERNS = 'bingoCaller.customPatterns.v1';

  const $ = (id) => document.getElementById(id);
  const letterOf = (n) => LETTERS[Math.floor((n - 1) / 15)];
  const colOf = (n) => Math.floor((n - 1) / 15);

  /* ---------------- Random numbers ----------------
     Uses the browser's cryptographic generator (crypto.getRandomValues).
     randomInt uses rejection sampling, so every value is exactly equally
     likely (no modulo bias). Each draw picks uniformly from the balls
     still in the machine, which is the same as drawing from a fully
     shuffled deck, and still stays fair after an undo or a manual call. */
  const rngBuf = new Uint32Array(1);
  function randomInt(maxExclusive) {
    if (maxExclusive <= 0) throw new Error('empty range');
    const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
    let x;
    do { crypto.getRandomValues(rngBuf); x = rngBuf[0]; } while (x >= limit);
    return x % maxExclusive;
  }

  /* ---------------- Patterns ---------------- */
  const cell = (r, c) => r * 5 + c;
  const range5 = [0, 1, 2, 3, 4];
  const ROWS = range5.map((r) => range5.map((c) => cell(r, c)));
  const COLS = range5.map((c) => range5.map((r) => cell(r, c)));
  const DIAG1 = range5.map((i) => cell(i, i));
  const DIAG2 = range5.map((i) => cell(i, 4 - i));
  const LINES = [...ROWS, ...COLS, DIAG1, DIAG2];
  const uniq = (...a) => [...new Set(a.flat())];
  const ALL = Array.from({ length: 25 }, (_, i) => i);
  const BORDER = ALL.filter((i) => { const r = Math.floor(i / 5), c = i % 5; return r === 0 || r === 4 || c === 0 || c === 4; });
  const INNER = ALL.filter((i) => { const r = Math.floor(i / 5), c = i % 5; return r >= 1 && r <= 3 && c >= 1 && c <= 3 && i !== FREE; });
  const twoLines = [];
  for (let a = 0; a < LINES.length; a++) for (let b = a + 1; b < LINES.length; b++) twoLines.push(uniq(LINES[a], LINES[b]));

  const PRESETS = [
    { id: 'line', name: 'Any line', masks: LINES },
    { id: 'hardway', name: 'Hard way (no free space)', masks: [ROWS[0], ROWS[1], ROWS[3], ROWS[4], COLS[0], COLS[1], COLS[3], COLS[4]] },
    { id: 'twolines', name: 'Any two lines', masks: twoLines },
    { id: 'corners', name: 'Four corners', masks: [[0, 4, 20, 24]] },
    { id: 'stamp', name: 'Postage stamp', masks: [[0, 1, 5, 6], [3, 4, 8, 9], [15, 16, 20, 21], [18, 19, 23, 24]] },
    { id: 'x', name: 'Letter X', masks: [uniq(DIAG1, DIAG2)] },
    { id: 'plus', name: 'Plus sign', masks: [uniq(ROWS[2], COLS[2])] },
    { id: 't', name: 'Letter T', masks: [uniq(ROWS[0], COLS[2])] },
    { id: 'l', name: 'Letter L', masks: [uniq(COLS[0], ROWS[4])] },
    { id: 'h', name: 'Letter H', masks: [uniq(COLS[0], COLS[4], ROWS[2])] },
    { id: 'u', name: 'Letter U', masks: [uniq(COLS[0], COLS[4], ROWS[4])] },
    { id: 'diamond', name: 'Diamond', masks: [[cell(0, 2), cell(1, 1), cell(1, 3), cell(2, 0), cell(2, 4), cell(3, 1), cell(3, 3), cell(4, 2)]] },
    { id: 'frame', name: 'Picture frame', masks: [BORDER] },
    { id: 'inner', name: 'Small frame', masks: [INNER] },
    { id: 'blackout', name: 'Blackout', masks: [ALL] },
  ];

  /* ---------------- Settings ---------------- */
  const DEFAULTS = {
    title: 'Bingo Caller',
    autoSeconds: 8,
    waitForVoice: true,
    skipUnused: false,
    recentCount: 5,
    confirmReset: true,
    boardTap: true,
    voiceOn: true,
    voiceURI: '',
    rate: 0.9,
    pitch: 1,
    volume: 1,
    callStyle: 'plain',
    chime: true,
    announcePattern: true,
    theme: 'ocean',
    ballColors: 'letter',
    dim: 0.22,
    showCountdown: true,
    showRecent: true,
    pulseLatest: true,
    wakeLock: true,
  };

  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ } };

  const settings = { ...DEFAULTS, ...load(STORE_SETTINGS, {}) };
  let customPatterns = load(STORE_PATTERNS, []);
  const savedGame = load(STORE_GAME, null);
  const game = {
    calls: Array.isArray(savedGame?.calls) ? savedGame.calls.filter((n) => Number.isInteger(n) && n >= 1 && n <= 75) : [],
    patternId: savedGame?.patternId || 'line',
  };

  const saveSettings = () => save(STORE_SETTINGS, settings);
  const saveGame = () => save(STORE_GAME, { calls: game.calls, patternId: game.patternId });

  const allPatterns = () => [...PRESETS, ...customPatterns];
  const currentPattern = () => allPatterns().find((p) => p.id === game.patternId) || PRESETS[0];

  // Columns a pattern can use (free square excluded). Used by "skip unused numbers".
  function usedColumns(p) {
    const cols = new Set();
    p.masks.forEach((m) => m.forEach((i) => { if (i !== FREE) cols.add(i % 5); }));
    return cols;
  }
  function isSkipped(n) {
    if (!settings.skipUnused) return false;
    return !usedColumns(currentPattern()).has(colOf(n));
  }
  function pool() {
    const called = new Set(game.calls);
    const out = [];
    for (let n = 1; n <= 75; n++) if (!called.has(n) && !isSkipped(n)) out.push(n);
    return out;
  }

  /* ---------------- Sound and speech ---------------- */
  let audioCtx = null;
  function unlockAudio() {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
    } catch { /* no audio */ }
    // iOS Safari only lets speech start from a tap; a silent utterance unlocks it.
    if ('speechSynthesis' in window && !unlockAudio.spoke) {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      speechSynthesis.speak(u);
      unlockAudio.spoke = true;
    }
  }
  function chime() {
    if (!settings.chime || !audioCtx) return Promise.resolve();
    const t = audioCtx.currentTime;
    [[880, 0], [1320, 0.12]].forEach(([f, d]) => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0, t + d);
      g.gain.linearRampToValueAtTime(0.25 * settings.volume, t + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.5);
      o.connect(g).connect(audioCtx.destination);
      o.start(t + d);
      o.stop(t + d + 0.55);
    });
    return new Promise((r) => setTimeout(r, 450));
  }

  let voices = [];
  function loadVoices() {
    if (!('speechSynthesis' in window)) return;
    voices = speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang) || v.voiceURI === settings.voiceURI);
    if (!voices.length) voices = speechSynthesis.getVoices();
    fillVoiceSelect();
  }
  if ('speechSynthesis' in window) {
    loadVoices();
    speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
  }

  let speechToken = 0;
  function speak(text) {
    if (!settings.voiceOn || !('speechSynthesis' in window) || !text) return Promise.resolve();
    const token = ++speechToken;
    speechSynthesis.cancel();
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      const v = speechSynthesis.getVoices().find((x) => x.voiceURI === settings.voiceURI);
      if (v) { u.voice = v; u.lang = v.lang; } else { u.lang = 'en-US'; }
      u.rate = settings.rate;
      u.pitch = settings.pitch;
      u.volume = settings.volume;
      let done = false;
      const finish = () => { if (!done) { done = true; resolve(token === speechToken); } };
      u.onend = finish;
      u.onerror = finish;
      // Some browsers never fire onend; fall back to an estimate.
      setTimeout(finish, Math.max(2500, (text.length * 110) / settings.rate + 1200));
      speechSynthesis.speak(u);
    });
  }

  const DIGIT_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
  function callText(n) {
    const L = letterOf(n);
    const base = `${L}, ${n}.`;
    switch (settings.callStyle) {
      case 'repeat': return `${base} ... ${base}`;
      case 'digits':
        return n < 10 ? `${base} ... ${L}, ${n}.` : `${base} ... ${String(n).split('').map((d) => DIGIT_WORDS[+d]).join(', ')}.`;
      case 'number': return `${n}.`;
      default: return base;
    }
  }

  /* ---------------- Keep the screen awake ---------------- */
  let wakeLock = null;
  async function updateWakeLock() {
    const want = settings.wakeLock && running;
    try {
      if (want && !wakeLock && 'wakeLock' in navigator && document.visibilityState === 'visible') {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      } else if (!want && wakeLock) {
        await wakeLock.release();
        wakeLock = null;
      }
    } catch { wakeLock = null; }
  }
  document.addEventListener('visibilitychange', updateWakeLock);

  /* ---------------- Calling ---------------- */
  let running = false;
  let nextAt = 0;          // time of next automatic call (ms), 0 = not scheduled
  let calling = false;     // a call is being announced
  let tick = null;

  async function callNumber(n) {
    if (game.calls.includes(n)) return;
    game.calls.push(n);
    saveGame();
    render(true);
    calling = true;
    nextAt = 0;
    renderCountdown();
    await chime();
    const spoken = speak(callText(n));
    if (settings.waitForVoice) await spoken;
    calling = false;
    if (pool().length === 0) {
      setRunning(false);
      toast('All numbers have been called');
      speak('That is every number.');
      return;
    }
    if (running) schedule();
    renderCountdown();
  }

  function callNext() {
    const p = pool();
    if (!p.length) { toast('No numbers left to call'); setRunning(false); return; }
    callNumber(p[randomInt(p.length)]);
  }

  function schedule() { nextAt = Date.now() + settings.autoSeconds * 1000; }

  function setRunning(on) {
    if (on && !pool().length) { toast('No numbers left. Reset the board to play again.'); on = false; }
    running = on;
    $('btnStart').textContent = running ? 'Pause' : (game.calls.length ? 'Resume' : 'Start');
    $('btnStart').classList.toggle('primary', true);
    if (running) {
      if (!game.calls.length && settings.announcePattern) {
        calling = true;
        speak(`Let's play bingo. This game is ${currentPattern().name}.`).then(() => {
          calling = false;
          if (running) callNext();
        });
      } else if (!calling && !game.calls.length) {
        callNext();
      } else if (!calling) {
        schedule(); // resuming: wait the usual gap before the next ball
      }
      if (!tick) tick = setInterval(onTick, 200);
    } else {
      nextAt = 0;
      clearInterval(tick); tick = null;
    }
    updateWakeLock();
    renderCountdown();
  }

  function onTick() {
    if (!running || calling || !nextAt) return renderCountdown();
    if (Date.now() >= nextAt) { nextAt = 0; callNext(); }
    renderCountdown();
  }

  function undo() {
    if (!game.calls.length) return;
    const n = game.calls.pop();
    saveGame();
    window.speechSynthesis?.cancel();
    if (running) schedule();
    render(false);
    toast(`Took back ${letterOf(n)} ${n}`);
  }

  function uncall(n) {
    const i = game.calls.indexOf(n);
    if (i < 0) return;
    game.calls.splice(i, 1);
    saveGame();
    render(false);
    toast(`Removed ${letterOf(n)} ${n}`);
  }

  async function resetBoard() {
    if (settings.confirmReset && game.calls.length) {
      const ok = await confirmBox(`Clear all ${game.calls.length} calls and start a new game?`);
      if (!ok) return;
    }
    setRunning(false);
    window.speechSynthesis?.cancel();
    game.calls = [];
    saveGame();
    render(false);
    toast('Board reset. Ready for a new game.');
  }

  /* ---------------- Rendering ---------------- */
  function ballEl(n, cls = '') {
    const d = document.createElement('div');
    if (!n) { d.className = `ball empty ${cls}`; return d; }
    const L = letterOf(n);
    d.className = `ball ${L} ${cls}`;
    d.innerHTML = `<div class="face"><span class="l">${L}</span><span class="v">${n}</span></div>`;
    d.setAttribute('aria-label', `${L} ${n}`);
    return d;
  }

  function buildBoard() {
    const letters = $('letters');
    letters.innerHTML = LETTERS.map((l) => `<span>${l}</span>`).join('');
    const board = $('board');
    board.innerHTML = '';
    for (let n = 1; n <= 75; n++) {
      const b = document.createElement('button');
      b.className = 'n';
      b.dataset.n = n;
      b.textContent = n;
      b.style.setProperty('--lc', `var(--${letterOf(n)})`);
      if (letterOf(n) === 'N') b.style.setProperty('--lt', '#10182e');
      board.appendChild(b);
    }
  }

  function render(newCall) {
    const calls = game.calls;
    const called = new Set(calls);
    const latest = calls[calls.length - 1];

    document.querySelectorAll('#board .n').forEach((el) => {
      const n = +el.dataset.n;
      el.classList.toggle('called', called.has(n));
      el.classList.toggle('latest', n === latest);
      el.classList.toggle('pulse', n === latest && settings.pulseLatest);
      el.classList.toggle('skipped', !called.has(n) && isSkipped(n));
      el.setAttribute('aria-pressed', called.has(n));
    });

    $('callCount').textContent = calls.length;
    $('prevNum').textContent = calls.length > 1 ? calls[calls.length - 2] : '–';

    const cur = $('currentBall');
    const nb = ballEl(latest, 'big' + (newCall ? ' pop' : ''));
    nb.id = 'currentBall';
    cur.replaceWith(nb);

    const rc = settings.recentCount;
    const recent = calls.slice(Math.max(0, calls.length - 1 - rc), calls.length - 1).reverse();
    const rb = $('recentBalls');
    rb.innerHTML = '';
    for (let i = 0; i < rc; i++) rb.appendChild(ballEl(recent[i]));
    $('recentLabel').textContent = `Previous ${rc} calls`;
    $('recentWrap').style.display = settings.showRecent ? '' : 'none';

    $('btnStart').textContent = running ? 'Pause' : (calls.length ? 'Resume' : 'Start');
    $('btnUndo').disabled = !calls.length;
    $('btnNext').disabled = pool().length === 0;
    renderCountdown();
  }

  function renderCountdown() {
    const wrap = $('countdownWrap');
    wrap.style.display = settings.showCountdown ? '' : 'none';
    const num = $('cdNum');
    const unit = $('cdUnit');
    let big = true;
    let text;
    if (!running) { text = game.calls.length && !pool().length ? 'Done' : 'Paused'; big = false; }
    else if (calling) { text = 'Calling'; big = false; }
    else if (nextAt) { text = Math.max(0, Math.ceil((nextAt - Date.now()) / 1000)); }
    else { text = '…'; }
    num.textContent = text;
    num.classList.toggle('small', !big);
    wrap.querySelector('.cap').style.visibility = big ? 'visible' : 'hidden';
    unit.style.visibility = big ? 'visible' : 'hidden';
    unit.textContent = text === 1 ? 'second' : 'seconds';
  }

  // Mini card on the main screen cycles through a pattern's variants.
  let variantIdx = 0;
  function drawMini(container, mask) {
    const on = new Set(mask);
    container.innerHTML = '';
    for (let i = 0; i < 25; i++) {
      const c = document.createElement('div');
      c.className = 'c' + (i === FREE ? ' free' : '') + (on.has(i) ? ' on' : '');
      container.appendChild(c);
    }
  }
  function renderPattern() {
    const p = currentPattern();
    variantIdx = 0;
    drawMini($('miniGrid'), p.masks[0]);
    $('patternName').textContent = p.name;
  }
  setInterval(() => {
    const p = currentPattern();
    if (p.masks.length < 2) return;
    variantIdx = (variantIdx + 1) % p.masks.length;
    drawMini($('miniGrid'), p.masks[variantIdx]);
  }, 1200);

  function applySettings() {
    document.body.dataset.theme = settings.theme;
    document.body.classList.toggle('single-ball', settings.ballColors === 'single');
    document.documentElement.style.setProperty('--dim', settings.dim);
    $('title').textContent = settings.title || DEFAULTS.title;
    document.title = settings.title || DEFAULTS.title;
    const meta = document.querySelector('meta[name=theme-color]');
    if (meta) meta.content = getComputedStyle(document.body).getPropertyValue('--bg').trim() || '#0b1a4a';
  }

  /* ---------------- Toast and confirm ---------------- */
  let toastTimer = null;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
  }
  function confirmBox(text) {
    return new Promise((resolve) => {
      const d = $('dlgConfirm');
      $('confirmText').textContent = text;
      const done = (v) => { d.close(); resolve(v); };
      $('confirmYes').onclick = () => done(true);
      $('confirmNo').onclick = () => done(false);
      d.oncancel = () => resolve(false);
      d.showModal();
    });
  }

  /* ---------------- Pattern picker ---------------- */
  let editMask = new Set();
  function openPatterns() {
    const list = $('patternList');
    list.innerHTML = '';
    allPatterns().forEach((p) => {
      const t = document.createElement('div');
      t.className = 'p-tile' + (p.id === game.patternId ? ' sel' : '');
      t.setAttribute('role', 'button');
      const g = document.createElement('div');
      g.className = 'mini-grid';
      drawMini(g, p.masks[0]);
      t.appendChild(g);
      const name = document.createElement('div');
      name.className = 't';
      name.textContent = p.name + (p.masks.length > 1 ? ` (${p.masks.length} ways)` : '');
      t.appendChild(name);
      if (p.custom) {
        const del = document.createElement('button');
        del.className = 'del';
        del.textContent = '✕';
        del.title = 'Delete pattern';
        del.onclick = async (e) => {
          e.stopPropagation();
          if (!(await confirmBox(`Delete the pattern "${p.name}"?`))) return;
          customPatterns = customPatterns.filter((x) => x.id !== p.id);
          save(STORE_PATTERNS, customPatterns);
          if (game.patternId === p.id) setPattern('line');
          openPatterns();
        };
        t.appendChild(del);
      }
      t.onclick = () => { setPattern(p.id); $('dlgPattern').close(); };
      list.appendChild(t);
    });
    drawEditor();
    if (!$('dlgPattern').open) $('dlgPattern').showModal();
  }
  function drawEditor() {
    const g = $('editGrid');
    g.innerHTML = '';
    for (let i = 0; i < 25; i++) {
      const b = document.createElement('button');
      if (i === FREE) { b.className = 'free' + (editMask.has(i) ? ' on' : ''); b.textContent = 'FREE'; }
      else b.className = editMask.has(i) ? 'on' : '';
      b.onclick = () => { editMask.has(i) ? editMask.delete(i) : editMask.add(i); drawEditor(); };
      g.appendChild(b);
    }
  }
  function setPattern(id) {
    game.patternId = id;
    saveGame();
    renderPattern();
    render(false);
    toast(`Pattern: ${currentPattern().name}`);
  }
  $('btnEditClear').onclick = () => { editMask = new Set(); drawEditor(); };
  $('btnEditSave').onclick = () => {
    const cells = [...editMask].filter((i) => i !== FREE);
    if (!cells.length) return toast('Tap at least one square first');
    const name = $('editName').value.trim() || `My pattern ${customPatterns.length + 1}`;
    const id = 'custom-' + Date.now().toString(36);
    customPatterns.push({ id, name, masks: [[...editMask].sort((a, b) => a - b)], custom: true });
    save(STORE_PATTERNS, customPatterns);
    editMask = new Set();
    $('editName').value = '';
    setPattern(id);
    $('dlgPattern').close();
  };

  /* ---------------- History ---------------- */
  let histMode = 'order';
  function openHistory() {
    renderHistory();
    $('dlgHistory').showModal();
  }
  function renderHistory() {
    const body = $('historyBody');
    body.innerHTML = '';
    document.querySelectorAll('#histMode button').forEach((b) => b.classList.toggle('on', b.dataset.mode === histMode));
    if (!game.calls.length) { body.innerHTML = '<p class="empty-note">No numbers called yet.</p>'; return; }
    if (histMode === 'order') {
      const g = document.createElement('div');
      g.className = 'hist-grid';
      game.calls.forEach((n, i) => {
        const it = document.createElement('div');
        it.className = 'hist-item';
        it.appendChild(ballEl(n));
        const s = document.createElement('span');
        s.textContent = `#${i + 1}`;
        it.appendChild(s);
        g.appendChild(it);
      });
      body.appendChild(g);
    } else {
      LETTERS.forEach((L, c) => {
        const row = document.createElement('div');
        row.className = 'hist-row';
        row.innerHTML = `<span class="lt">${L}</span>`;
        const nums = game.calls.filter((n) => colOf(n) === c).sort((a, b) => a - b);
        if (!nums.length) { const s = document.createElement('span'); s.className = 'empty-note'; s.textContent = 'none yet'; row.appendChild(s); }
        nums.forEach((n) => row.appendChild(ballEl(n)));
        row.querySelectorAll('.ball').forEach((b) => { b.style.width = b.style.height = '54px'; b.style.fontSize = '54px'; });
        body.appendChild(row);
      });
    }
  }
  document.querySelectorAll('#histMode button').forEach((b) => b.onclick = () => { histMode = b.dataset.mode; renderHistory(); });

  /* ---------------- Check a card ---------------- */
  function buildCheck() {
    const g = $('checkGrid');
    g.innerHTML = '';
    for (let i = 0; i < 25; i++) {
      if (i === FREE) { const f = document.createElement('div'); f.className = 'free'; f.textContent = 'FREE'; g.appendChild(f); continue; }
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.inputMode = 'numeric';
      inp.pattern = '[0-9]*';
      inp.maxLength = 2;
      inp.dataset.i = i;
      inp.setAttribute('aria-label', `${LETTERS[i % 5]} column, row ${Math.floor(i / 5) + 1}`);
      inp.addEventListener('input', () => {
        inp.value = inp.value.replace(/\D/g, '').slice(0, 2);
        checkCard();
        const n = +inp.value;
        const col = i % 5;
        // Move to the next square once the number is complete.
        const done = inp.value.length === 2 || (col === 0 && n >= 2 && n <= 9);
        if (done) {
          const all = [...g.querySelectorAll('input')];
          const next = all[all.indexOf(inp) + 1];
          if (next) next.focus();
        }
      });
      g.appendChild(inp);
    }
  }
  function checkCard() {
    const called = new Set(game.calls);
    const marked = new Set([FREE]);
    let filled = 0;
    let bad = 0;
    $('checkGrid').querySelectorAll('input').forEach((inp) => {
      const i = +inp.dataset.i;
      const n = parseInt(inp.value, 10);
      const col = i % 5;
      inp.classList.remove('hit', 'bad');
      if (!inp.value) return;
      filled++;
      if (!(n >= col * 15 + 1 && n <= col * 15 + 15)) { inp.classList.add('bad'); bad++; return; }
      if (called.has(n)) { inp.classList.add('hit'); marked.add(i); }
    });
    const p = currentPattern();
    const res = $('checkResult');
    res.classList.remove('win');
    if (!filled) { res.textContent = `Pattern: ${p.name}`; return; }
    if (bad) { res.textContent = `${bad} number${bad > 1 ? 's are' : ' is'} in the wrong column`; return; }
    const win = p.masks.some((m) => m.every((i) => marked.has(i)));
    if (win) { res.textContent = `BINGO! Good card for ${p.name}.`; res.classList.add('win'); }
    else {
      const best = Math.min(...p.masks.map((m) => m.filter((i) => !marked.has(i)).length));
      res.textContent = `Not a bingo yet. Closest is ${best} square${best === 1 ? '' : 's'} away.`;
    }
  }
  $('btnCheckClear').onclick = () => { $('checkGrid').querySelectorAll('input').forEach((i) => { i.value = ''; }); checkCard(); };
  function openCheck() { checkCard(); $('dlgCheck').showModal(); }

  /* ---------------- Settings dialog ---------------- */
  const THEMES = [['ocean', 'Ocean blue'], ['midnight', 'Midnight'], ['grape', 'Grape'], ['emerald', 'Emerald'], ['ruby', 'Ruby'], ['contrast', 'High contrast'], ['light', 'Light']];
  const SCHEMA = [
    ['Game', [
      { k: 'autoSeconds', t: 'range', l: 'Seconds between calls', s: 'How long the timer waits before the next number', min: 2, max: 60, step: 1, fmt: (v) => `${v}s` },
      { k: 'waitForVoice', t: 'bool', l: 'Start the timer after the voice finishes', s: 'Keeps the gap even when calls are long' },
      { k: 'skipUnused', t: 'bool', l: 'Skip numbers the pattern can\'t use', s: 'Leaves out whole columns the pattern never touches' },
      { k: 'boardTap', t: 'bool', l: 'Tap the board to call or remove a number', s: 'Handy with a real ball machine' },
      { k: 'confirmReset', t: 'bool', l: 'Ask before resetting the board' },
    ]],
    ['Voice', [
      { k: 'voiceOn', t: 'bool', l: 'Call numbers out loud' },
      { k: 'voiceURI', t: 'voice', l: 'Voice' },
      { k: 'callStyle', t: 'select', l: 'How numbers are called', opts: [['plain', 'B, 7'], ['repeat', 'B, 7 ... B, 7'], ['digits', 'N, 36 ... three, six'], ['number', 'Number only']] },
      { k: 'rate', t: 'range', l: 'Speed', min: 0.5, max: 1.5, step: 0.05, fmt: (v) => `${(+v).toFixed(2)}x` },
      { k: 'pitch', t: 'range', l: 'Pitch', min: 0.5, max: 1.5, step: 0.05, fmt: (v) => (+v).toFixed(2) },
      { k: 'volume', t: 'range', l: 'Volume', min: 0, max: 1, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
      { k: 'chime', t: 'bool', l: 'Chime before each call' },
      { k: 'announcePattern', t: 'bool', l: 'Announce the pattern when a game starts' },
      { k: '_test', t: 'button', l: 'Hear a sample call', b: 'Test voice' },
    ]],
    ['Screen', [
      { k: 'title', t: 'text', l: 'Name on screen', s: 'Your hall or game night name' },
      { k: 'theme', t: 'select', l: 'Colors', opts: THEMES },
      { k: 'ballColors', t: 'select', l: 'Ball colors', opts: [['letter', 'A color for each letter'], ['single', 'One color']] },
      { k: 'recentCount', t: 'range', l: 'Previous calls shown', min: 3, max: 8, step: 1, fmt: (v) => v },
      { k: 'dim', t: 'range', l: 'Brightness of numbers not called', min: 0.05, max: 0.6, step: 0.01, fmt: (v) => `${Math.round(v * 100)}%` },
      { k: 'pulseLatest', t: 'bool', l: 'Glow the newest number on the board' },
      { k: 'showRecent', t: 'bool', l: 'Show previous calls' },
      { k: 'showCountdown', t: 'bool', l: 'Show the countdown' },
      { k: 'wakeLock', t: 'bool', l: 'Keep the screen on while calling', s: 'Also turn off Auto-Lock on the iPad if it still dims' },
    ]],
  ];

  function fillVoiceSelect() {
    const sel = document.querySelector('select[data-k="voiceURI"]');
    if (!sel) return;
    const all = voices.length ? voices : [];
    sel.innerHTML = '<option value="">Device default</option>' +
      all.map((v) => `<option value="${v.voiceURI.replace(/"/g, '&quot;')}">${v.name.replace(/</g, '&lt;')} (${v.lang})</option>`).join('');
    sel.value = settings.voiceURI;
    if (sel.value !== settings.voiceURI) sel.value = '';
  }

  function buildSettings() {
    const body = $('settingsBody');
    body.innerHTML = '';
    SCHEMA.forEach(([title, rows]) => {
      const sec = document.createElement('div');
      sec.className = 'set-sec';
      sec.innerHTML = `<h3>${title}</h3>`;
      rows.forEach((f) => {
        const row = document.createElement('div');
        row.className = 'set-row';
        row.innerHTML = `<span class="lbl">${f.l}${f.s ? `<span class="sub">${f.s}</span>` : ''}</span><span class="ctl"></span>`;
        const ctl = row.querySelector('.ctl');
        if (f.t === 'bool') {
          ctl.innerHTML = `<label class="switch"><input type="checkbox" data-k="${f.k}"><span class="tr"></span></label>`;
          const inp = ctl.querySelector('input');
          inp.checked = !!settings[f.k];
          inp.onchange = () => update(f.k, inp.checked);
        } else if (f.t === 'range') {
          ctl.innerHTML = `<input type="range" min="${f.min}" max="${f.max}" step="${f.step}"><span class="val"></span>`;
          const inp = ctl.querySelector('input');
          const val = ctl.querySelector('.val');
          inp.value = settings[f.k];
          val.textContent = f.fmt(settings[f.k]);
          inp.oninput = () => { val.textContent = f.fmt(inp.value); update(f.k, +inp.value); };
        } else if (f.t === 'select' || f.t === 'voice') {
          const sel = document.createElement('select');
          sel.dataset.k = f.k;
          if (f.opts) sel.innerHTML = f.opts.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
          ctl.appendChild(sel);
          sel.onchange = () => update(f.k, sel.value);
          if (f.t === 'voice') { setTimeout(fillVoiceSelect); } else sel.value = settings[f.k];
        } else if (f.t === 'text') {
          const inp = document.createElement('input');
          inp.type = 'text';
          inp.maxLength = 40;
          inp.value = settings[f.k];
          inp.oninput = () => update(f.k, inp.value);
          ctl.appendChild(inp);
        } else if (f.t === 'button') {
          const b = document.createElement('button');
          b.className = 'btn';
          b.textContent = f.b;
          b.onclick = () => { unlockAudio(); chime().then(() => speak(callText(36))); };
          ctl.appendChild(b);
        }
        sec.appendChild(row);
      });
      body.appendChild(sec);
    });
    const keys = document.createElement('div');
    keys.className = 'set-sec';
    keys.innerHTML = `<h3>Keyboard shortcuts</h3><div class="keys">
      <div><b>Space</b>Start or pause</div><div><b>N, Enter, →</b>Next number</div>
      <div><b>U</b>Undo last call</div><div><b>R</b>Reset board</div>
      <div><b>P</b>Patterns</div><div><b>H</b>History</div><div><b>C</b>Check a card</div>
      <div><b>M</b>Voice on or off</div><div><b>F</b>Full screen</div><div><b>S</b>Settings</div></div>`;
    body.appendChild(keys);
    const reset = document.createElement('button');
    reset.className = 'btn outline';
    reset.textContent = 'Restore default settings';
    reset.onclick = async () => {
      $('dlgSettings').close();
      if (!(await confirmBox('Put every setting back to its default? Your game and patterns stay.'))) return;
      Object.assign(settings, DEFAULTS);
      saveSettings();
      applySettings();
      renderPattern();
      render(false);
      toast('Settings restored');
    };
    body.appendChild(reset);
  }

  function update(k, v) {
    settings[k] = v;
    saveSettings();
    applySettings();
    if (k === 'skipUnused' || k === 'recentCount' || k === 'showRecent' || k === 'pulseLatest' || k === 'showCountdown') render(false);
    if (k === 'autoSeconds' && running && nextAt) schedule();
    if (k === 'wakeLock') updateWakeLock();
  }

  function openSettings() { buildSettings(); $('dlgSettings').showModal(); }

  /* ---------------- Full screen ---------------- */
  function toggleFull() {
    const el = document.documentElement;
    const fs = document.fullscreenElement || document.webkitFullscreenElement;
    try {
      if (fs) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      else if (el.requestFullscreen) el.requestFullscreen();
      else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
      else toast('On iPad, tap Share, then Add to Home Screen for full screen');
    } catch { toast('On iPad, tap Share, then Add to Home Screen for full screen'); }
  }

  /* ---------------- Wiring ---------------- */
  $('btnStart').onclick = () => { unlockAudio(); setRunning(!running); };
  $('btnNext').onclick = () => {
    unlockAudio();
    if (calling) return;
    callNext();
  };
  $('btnUndo').onclick = undo;
  $('btnReset').onclick = () => { unlockAudio(); resetBoard(); };
  $('btnPattern').onclick = openPatterns;
  $('btnHistory').onclick = openHistory;
  $('btnHistory2').onclick = openHistory;
  $('btnCheck').onclick = openCheck;
  $('btnSettings').onclick = () => { unlockAudio(); openSettings(); };
  $('btnFull').onclick = toggleFull;

  $('board').addEventListener('click', (e) => {
    const b = e.target.closest('.n');
    if (!b) return;
    if (!settings.boardTap) return toast('Board tapping is off in Settings');
    unlockAudio();
    const n = +b.dataset.n;
    if (game.calls.includes(n)) {
      confirmBox(`Remove ${letterOf(n)} ${n} from the called numbers?`).then((ok) => ok && uncall(n));
    } else {
      callNumber(n);
    }
  });

  document.querySelectorAll('dialog [data-close]').forEach((b) => b.onclick = () => b.closest('dialog').close());
  document.querySelectorAll('dialog').forEach((d) => d.addEventListener('click', (e) => { if (e.target === d && d.id !== 'dlgConfirm') d.close(); }));

  document.addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open]')) return;
    if (e.target.matches('input, select, textarea')) return;
    const k = e.key.toLowerCase();
    if (k === ' ') { e.preventDefault(); unlockAudio(); setRunning(!running); }
    else if (k === 'n' || k === 'enter' || k === 'arrowright') { e.preventDefault(); unlockAudio(); if (!calling) callNext(); }
    else if (k === 'u' || k === 'backspace') { e.preventDefault(); undo(); }
    else if (k === 'r') resetBoard();
    else if (k === 'p') openPatterns();
    else if (k === 'h') openHistory();
    else if (k === 'c') openCheck();
    else if (k === 's') openSettings();
    else if (k === 'f') toggleFull();
    else if (k === 'm') { update('voiceOn', !settings.voiceOn); toast(settings.voiceOn ? 'Voice on' : 'Voice off'); }
  });

  /* ---------------- Start ---------------- */
  applySettings();
  buildBoard();
  buildCheck();
  renderPattern();
  render(false);

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
