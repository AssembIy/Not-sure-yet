// UI + game loop. Game rules and numbers live in economy.js (window.Eco).
(function () {
  const E = window.Eco;
  const SAVE_KEY = 'million-idle-v1';
  const $ = (sel) => document.querySelector(sel);

  // ---------- Formatting ----------
  const SUFFIX = ['', 'K', 'M', 'B', 'T'];
  function money(n, decimalsUnder10 = false) {
    if (n < 1000) {
      if (decimalsUnder10 && n < 10) return '$' + n.toFixed(2);
      return '$' + Math.floor(n).toLocaleString();
    }
    let i = 0;
    while (n >= 999.5 && i < SUFFIX.length - 1) { n /= 1000; i++; }
    const str = n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2);
    return '$' + str.replace(/\.0+$|(\.\d*?)0+$/, '$1') + SUFFIX[i];
  }
  function duration(sec) {
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = Math.floor(sec % 60);
    return h ? `${h}h ${m}m` : m ? `${m}m ${s}s` : `${s}s`;
  }

  // ---------- Save / load ----------
  function load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return E.newState();
      const saved = JSON.parse(raw);
      const s = E.newState();
      Object.assign(s, saved);
      // Merge so newly added businesses appear in old saves.
      for (const b of E.BUSINESSES) s.biz[b.id] = Object.assign(E.newState().biz[b.id], saved.biz?.[b.id]);
      return s;
    } catch (e) {
      return E.newState();
    }
  }
  function save() {
    state.last = Date.now();
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch (e) { /* storage unavailable */ }
  }

  let state = load();
  let screen = 'stand';
  let buyMode = 1; // 1, 10, or 'max'
  let updaters = [];

  // ---------- Offline earnings ----------
  function applyOffline() {
    const away = (Date.now() - state.last) / 1000;
    const income = E.totalIncome(state);
    if (away < 30 || income <= 0) return;
    const rules = E.offlineRules(state);
    const secs = Math.min(away, rules.capSec);
    const gained = income * secs * rules.rate;
    E.earn(state, gained);
    showModal(`
      <div class="big">🌙</div>
      <h2>Welcome back!</h2>
      <p>You were away ${duration(away)}.<br>Your businesses earned</p>
      <h2 style="color:var(--money)">${money(gained)}</h2>
      <p style="font-size:12px">Offline: ${Math.round(rules.rate * 100)}% rate, up to ${duration(rules.capSec)}</p>`);
  }

  // ---------- Modal ----------
  // Popups queue up so two at once (e.g. offline earnings + win) don't overwrite each other.
  const modalQueue = [];
  function showModal(html, btn = 'Collect') {
    modalQueue.push({ html, btn });
    if (modalQueue.length === 1) openNextModal();
  }
  function openNextModal() {
    const m = modalQueue[0];
    if (!m) return $('#modal').classList.add('hidden');
    $('#modal-body').innerHTML = m.html;
    $('#modal-btn').textContent = m.btn;
    $('#modal').classList.remove('hidden');
  }
  $('#modal-btn').addEventListener('click', () => { modalQueue.shift(); openNextModal(); });

  // ---------- Navigation ----------
  const TABS = [...E.BUSINESSES.map(b => ({ id: b.id, icon: b.icon, label: b.short })), { id: 'hq', icon: '🏢', label: 'HQ' }];

  function renderNav() {
    $('#nav').innerHTML = TABS.map(t =>
      `<button data-tab="${t.id}"><span class="ni">${t.icon}</span>${t.label}<i class="dot" hidden></i></button>`
    ).join('');
  }
  $('#nav').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tab]');
    if (!b) return;
    screen = b.dataset.tab;
    renderScreen();
    $('#screen').scrollTop = 0;
  });

  // Is there anything worth buying on this tab right now?
  function tabHasDeal(id) {
    if (id === 'hq') return E.HQ_UPGRADES.some(u => !state.hq.includes(u.id) && state.cash >= u.cost);
    const def = E.bizDef(id), b = state.biz[id];
    if (!b.unlocked) return state.cash >= def.unlock;
    return state.cash >= E.levelCost(def, b.level) ||
      def.upgrades.some(u => !b.upgrades.includes(u.id) && state.cash >= u.cost);
  }

  function updateNav() {
    for (const btn of $('#nav').children) {
      const id = btn.dataset.tab;
      btn.classList.toggle('active', id === screen);
      btn.classList.toggle('lock', id !== 'hq' && !state.biz[id].unlocked);
      btn.querySelector('.dot').hidden = id === screen || !tabHasDeal(id);
    }
  }

  // ---------- Screens ----------
  // Each render writes HTML once, then registers small updaters that run every tick,
  // so buttons don't get rebuilt under the player's finger.
  function renderScreen() {
    updaters = [];
    if (screen === 'hq') renderHq();
    else if (!state.biz[screen].unlocked) renderLocked(screen);
    else renderBiz(screen);
    updateAll();
  }

  function renderLocked(id) {
    const def = E.bizDef(id);
    $('#screen').innerHTML = `
      <div class="locked">
        <div class="big">${def.icon}</div>
        <h2>${def.name}</h2>
        <p>Earns ${money(def.income, true)}/s per level before upgrades.</p>
        <button class="btn primary" data-action="unlock" data-id="${id}">Open for ${money(def.unlock)}</button>
      </div>`;
    const btn = $('#screen [data-action=unlock]');
    updaters.push(() => { btn.disabled = state.cash < def.unlock; });
  }

  function buyCount(def, b) {
    if (buyMode === 'max') return Math.max(1, E.maxAffordable(def, b.level, state.cash));
    return buyMode;
  }

  function renderBiz(id) {
    const def = E.bizDef(id), b = state.biz[id];
    $('#screen').innerHTML = `
      <h2 class="screen-title">${def.icon} ${def.name}</h2>
      <p class="screen-sub">Tap to work it yourself. Buy levels to earn while you're away.</p>

      <div class="hero">
        <button class="tap" data-action="tap" data-id="${id}">${def.icon}</button>
        <div class="tap-hint">${def.verb}! <b data-f="tap"></b> per tap</div>
        <div class="stats">
          <div class="stat"><b data-f="level"></b><span>Level</span></div>
          <div class="stat"><b data-f="income"></b><span>Income</span></div>
        </div>
        <div class="milestone">
          <div class="bar"><div data-f="ms-bar"></div></div>
          <small data-f="ms-text"></small>
        </div>
      </div>

      <div class="buy-row">
        ${[1, 10, 'max'].map(m => `<button class="btn ${buyMode === m ? 'gold' : ''}" data-action="mode" data-mode="${m}">${m === 'max' ? 'Max' : '×' + m}</button>`).join('')}
      </div>
      <button class="btn primary" data-action="buy" data-id="${id}" data-f="buy"></button>

      <h3 class="section">Upgrades</h3>
      ${def.upgrades.map(u => `
        <div class="card" data-up="${u.id}">
          <div class="icon">${u.icon}</div>
          <div class="info"><b>${u.name}</b><small>${u.desc}</small></div>
          <button class="btn" data-action="bizup" data-id="${id}" data-up-id="${u.id}">${money(u.cost)}</button>
        </div>`).join('')}
    `;

    const f = (k) => $(`#screen [data-f="${k}"]`);
    const el = { tap: f('tap'), level: f('level'), income: f('income'), msBar: f('ms-bar'), msText: f('ms-text'), buy: f('buy') };
    const cards = def.upgrades.map(u => ({ u, card: $(`#screen [data-up="${u.id}"]`) }));

    updaters.push(() => {
      el.tap.textContent = money(E.tapValue(state, id), true);
      el.level.textContent = b.level;
      el.income.textContent = money(E.bizIncome(state, id), true) + '/s';

      const next = E.nextMilestone(b.level);
      const prev = [0, ...E.MILESTONES].filter(t => t <= b.level).pop();
      el.msBar.style.width = next ? ((b.level - prev) / (next - prev) * 100) + '%' : '100%';
      el.msText.textContent = next ? `Level ${next}: income ×2` : 'All milestones reached!';

      const n = buyCount(def, b);
      const cost = E.levelCost(def, b.level, n);
      el.buy.textContent = `Buy ${n} level${n > 1 ? 's' : ''} — ${money(cost)}`;
      el.buy.disabled = state.cash < cost;

      for (const { u, card } of cards) {
        const owned = b.upgrades.includes(u.id);
        const btn = card.querySelector('button');
        card.classList.toggle('owned', owned);
        btn.textContent = owned ? 'Owned' : money(u.cost);
        btn.disabled = owned || state.cash < u.cost;
      }
    });
  }

  function renderHq() {
    const played = (Date.now() - state.started) / 1000;
    $('#screen').innerHTML = `
      <h2 class="screen-title">🏢 Headquarters</h2>
      <p class="screen-sub">Company-wide upgrades that boost every business.</p>
      ${E.HQ_UPGRADES.map(u => `
        <div class="card" data-up="${u.id}">
          <div class="icon">${u.icon}</div>
          <div class="info"><b>${u.name}</b><small>${u.desc}</small></div>
          <button class="btn" data-action="hq" data-up-id="${u.id}">${money(u.cost)}</button>
        </div>`).join('')}

      <h3 class="section">Stats</h3>
      <div class="card"><div class="info">
        <small>Lifetime earned</small><b data-f="earned"></b>
        <small>Time played</small><b>${duration(played)}</b>
        <small>Offline earnings</small><b>${Math.round(E.offlineRules(state).rate * 100)}% for up to ${duration(E.offlineRules(state).capSec)}</b>
      </div></div>
      <button class="danger-link" data-action="reset">Reset progress</button>
    `;
    const earned = $('#screen [data-f="earned"]');
    const cards = E.HQ_UPGRADES.map(u => ({ u, card: $(`#screen [data-up="${u.id}"]`) }));
    updaters.push(() => {
      earned.textContent = money(state.earned);
      for (const { u, card } of cards) {
        const owned = state.hq.includes(u.id);
        const btn = card.querySelector('button');
        card.classList.toggle('owned', owned);
        btn.textContent = owned ? 'Owned' : money(u.cost);
        btn.disabled = owned || state.cash < u.cost;
      }
    });
  }

  // ---------- Actions ----------
  function floatText(x, y, text) {
    const d = document.createElement('div');
    d.className = 'float';
    d.textContent = text;
    d.style.left = x + 'px';
    d.style.top = y + 'px';
    document.body.appendChild(d);
    setTimeout(() => d.remove(), 800);
  }

  $('#screen').addEventListener('click', (e) => {
    const t = e.target.closest('[data-action]');
    if (!t) return;
    const id = t.dataset.id;
    switch (t.dataset.action) {
      case 'tap': {
        const v = E.tapValue(state, id);
        E.earn(state, v);
        floatText(e.clientX || t.getBoundingClientRect().left + 75, e.clientY || t.getBoundingClientRect().top, '+' + money(v, true));
        break;
      }
      case 'mode':
        buyMode = t.dataset.mode === 'max' ? 'max' : Number(t.dataset.mode);
        renderScreen();
        return;
      case 'buy': {
        const def = E.bizDef(id);
        E.buyLevels(state, id, buyCount(def, state.biz[id]));
        break;
      }
      case 'unlock':
        if (E.unlockBiz(state, id)) { renderScreen(); save(); }
        break;
      case 'bizup': E.buyBizUpgrade(state, id, t.dataset.upId); break;
      case 'hq': E.buyHq(state, t.dataset.upId); break;
      case 'reset':
        // Two taps instead of confirm(), which some embedded browsers block.
        if (t.dataset.armed) {
          state = E.newState(); save(); screen = 'stand'; renderScreen();
        } else {
          t.dataset.armed = '1';
          t.textContent = 'Tap again to erase everything';
          setTimeout(() => { delete t.dataset.armed; t.textContent = 'Reset progress'; }, 3000);
        }
        return;
    }
    updateAll();
  });

  // ---------- Loop ----------
  function updateHeader() {
    $('#cash').textContent = money(state.cash, true);
    $('#rate').textContent = money(E.totalIncome(state), true) + '/s';
    const pct = Math.min(1, state.earned / E.GOAL);
    $('#goal-fill').style.width = (pct * 100) + '%';
    $('#goal-pct').textContent = (pct * 100).toFixed(pct < 0.1 ? 2 : 1) + '%';
  }

  function checkWin() {
    if (state.won || state.earned < E.GOAL) return;
    state.won = true;
    save();
    showModal(`
      <div class="big">💰</div>
      <h2>Millionaire!</h2>
      <p>You made $1,000,000 in ${duration((Date.now() - state.started) / 1000)}.</p>
      <p>Your empire keeps running — see how far you can go.</p>`, 'Keep going');
  }

  function updateAll() {
    updateHeader();
    updateNav();
    for (const u of updaters) u();
    checkWin();
  }

  let lastTick = performance.now();
  function tick(now) {
    if (document.hidden) { lastTick = now; return; }
    const dt = Math.min((now - lastTick) / 1000, 1); // big gaps are handled as offline time
    lastTick = now;
    E.earn(state, E.totalIncome(state) * dt);
    updateAll();
  }
  setInterval(() => tick(performance.now()), 100);
  setInterval(save, 5000);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) save();
    else { applyOffline(); lastTick = performance.now(); state.last = Date.now(); }
  });
  window.addEventListener('pagehide', save);

  // ---------- Boot ----------
  renderNav();
  applyOffline();
  renderScreen();
})();
