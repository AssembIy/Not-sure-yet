// Balance check: a greedy player who taps a few times a second and always buys
// the best payback. Prints when each business unlocks and when $1M is earned.
// Usage: node tools/sim.js [tapsPerSec]
const E = require('../economy.js');
const taps = Number(process.argv[2] ?? 3);
const s = E.newState();
const log = (t, m) => console.log(`${(t / 60).toFixed(1).padStart(6)} min  ${m}`);
const options = () => {
  const out = [];
  const inc0 = E.totalIncome(s);
  const gain = (fn) => { const c = JSON.parse(JSON.stringify(s)); c.cash = 1e18; fn(c); return E.totalIncome(c) - inc0; };
  for (const d of E.BUSINESSES) {
    const b = s.biz[d.id];
    if (!b.unlocked) { out.push({ cost: d.unlock + d.baseCost, gain: d.income * E.globalMult(s), name: 'unlock ' + d.id, run: () => { E.unlockBiz(s, d.id); E.buyLevels(s, d.id, 1); } }); continue; }
    out.push({ cost: E.levelCost(d, b.level), gain: gain(c => E.buyLevels(c, d.id, 1)), name: `${d.id} L${b.level + 1}`, run: () => E.buyLevels(s, d.id, 1) });
    for (const u of d.upgrades) if (!b.upgrades.includes(u.id))
      out.push({ cost: u.cost, gain: gain(c => E.buyBizUpgrade(c, d.id, u.id)), name: u.name, run: () => E.buyBizUpgrade(s, d.id, u.id) });
  }
  for (const u of E.HQ_UPGRADES) if (!s.hq.includes(u.id))
    out.push({ cost: u.cost, gain: u.tap ? taps * 2 : u.offline ? 0.01 : gain(c => E.buyHq(c, u.id)), name: u.name, run: () => E.buyHq(s, u.id) });
  return out.filter(o => o.gain > 0).sort((a, b) => a.cost / a.gain - b.cost / b.gain);
};
let t = 0;
const seen = new Set();
while (s.earned < E.GOAL && t < 86400) {
  t++;
  E.earn(s, E.totalIncome(s));
  // tap on the best-earning business
  const best = E.BUSINESSES.filter(d => s.biz[d.id].unlocked).reduce((a, d) => E.tapValue(s, d.id) > E.tapValue(s, a.id) ? d : a, E.BUSINESSES[0]);
  E.earn(s, E.tapValue(s, best.id) * taps);
  for (let i = 0; i < 50; i++) {
    const o = options()[0];
    if (!o || o.cost > s.cash) break;
    o.run();
    if (/unlock|^[A-Z]/.test(o.name) && !seen.has(o.name)) { seen.add(o.name); log(t, `${o.name}  ($${Math.round(E.totalIncome(s))}/s)`); }
  }
}
log(t, `GOAL. income $${Math.round(E.totalIncome(s))}/s  levels ${E.BUSINESSES.map(d => d.id + ':' + s.biz[d.id].level).join(' ')}`);
