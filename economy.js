// Pure game data + math. No DOM here, so it can be balance-tested in Node.
(function (root) {
  const GOAL = 1_000_000;

  // Each business is its own screen. Income is per second, per level.
  const BUSINESSES = [
    {
      id: 'stand', name: 'Lemonade Stand', short: 'Stand', icon: '🍋',
      verb: 'Squeeze', unlock: 0, baseCost: 5, growth: 1.22, income: 0.2,
      upgrades: [
        { id: 'lemons', name: 'Fresh Lemons',  icon: '🍋', cost: 150,     mult: 2, desc: 'Stand income ×2' },
        { id: 'ice',    name: 'Ice Machine',   icon: '🧊', cost: 2_500,    mult: 2, desc: 'Stand income ×2' },
        { id: 'neon',   name: 'Neon Sign',     icon: '💡', cost: 30_000, mult: 3, desc: 'Stand income ×3' },
      ],
    },
    {
      id: 'truck', name: 'Food Truck', short: 'Truck', icon: '🚚',
      verb: 'Serve', unlock: 500, baseCost: 100, growth: 1.19, income: 2,
      upgrades: [
        { id: 'grill',  name: 'Better Grill',  icon: '🔥', cost: 6_000,  mult: 2, desc: 'Truck income ×2' },
        { id: 'social', name: 'Social Media',  icon: '📱', cost: 50_000, mult: 2, desc: 'Truck income ×2' },
        { id: 'fleet',  name: 'Second Truck',  icon: '🚛', cost: 200_000, mult: 3, desc: 'Truck income ×3' },
      ],
    },
    {
      id: 'diner', name: 'Diner', short: 'Diner', icon: '🍔',
      verb: 'Cook', unlock: 8_000, baseCost: 2_000, growth: 1.17, income: 18,
      upgrades: [
        { id: 'chef',   name: 'Head Chef',     icon: '👨‍🍳', cost: 60_000,  mult: 2, desc: 'Diner income ×2' },
        { id: 'late',   name: 'Late Hours',    icon: '🌙', cost: 250_000, mult: 2, desc: 'Diner income ×2' },
        { id: 'review', name: 'Rave Review',   icon: '⭐', cost: 600_000, mult: 3, desc: 'Diner income ×3' },
      ],
    },
    {
      id: 'startup', name: 'Tech Startup', short: 'Startup', icon: '💻',
      verb: 'Code', unlock: 75_000, baseCost: 40_000, growth: 1.15, income: 200,
      upgrades: [
        { id: 'seed',   name: 'Seed Round',    icon: '🌱', cost: 300_000, mult: 2, desc: 'Startup income ×2' },
        { id: 'viral',  name: 'Viral Launch',  icon: '🚀', cost: 800_000, mult: 3, desc: 'Startup income ×3' },
      ],
    },
  ];

  // Every business doubles its income when its level crosses these.
  const MILESTONES = [25, 50, 100, 200];

  // Headquarters: global upgrades.
  const HQ_UPGRADES = [
    { id: 'arm',     name: 'Strong Arm',     icon: '💪', cost: 150,     desc: 'Taps earn ×3',                 tap: 3 },
    { id: 'market',  name: 'Marketing',      icon: '📣', cost: 20_000,  desc: 'All income ×1.5',              global: 1.5 },
    { id: 'accnt',   name: 'Accountant',     icon: '🧮', cost: 25_000,  desc: 'Offline earnings 50% → 100%, cap 2h → 8h', offline: true },
    { id: 'gold',    name: 'Golden Touch',   icon: '✨', cost: 50_000,  desc: 'Taps earn ×5',                 tap: 5 },
    { id: 'franch',  name: 'Franchise Deal', icon: '🤝', cost: 400_000, desc: 'All income ×2',                global: 2 },
  ];

  function newState() {
    const biz = {};
    for (const b of BUSINESSES) biz[b.id] = { unlocked: b.unlock === 0, level: 0, upgrades: [] };
    return { cash: 5, earned: 0, biz, hq: [], won: false, started: Date.now(), last: Date.now() };
  }

  function bizDef(id) { return BUSINESSES.find(b => b.id === id); }

  function levelCost(def, level, n = 1) {
    const g = def.growth;
    return def.baseCost * Math.pow(g, level) * (Math.pow(g, n) - 1) / (g - 1);
  }

  // How many levels can be bought with `cash`, starting from `level`.
  function maxAffordable(def, level, cash) {
    const g = def.growth;
    const first = def.baseCost * Math.pow(g, level);
    if (cash < first) return 0;
    return Math.floor(Math.log(cash * (g - 1) / first + 1) / Math.log(g));
  }

  function milestoneMult(level) {
    let m = 1;
    for (const t of MILESTONES) if (level >= t) m *= 2;
    return m;
  }
  function nextMilestone(level) { return MILESTONES.find(t => level < t) || null; }

  function globalMult(s) {
    let m = 1;
    for (const u of HQ_UPGRADES) if (u.global && s.hq.includes(u.id)) m *= u.global;
    return m;
  }

  function tapMult(s) {
    let m = 1;
    for (const u of HQ_UPGRADES) if (u.tap && s.hq.includes(u.id)) m *= u.tap;
    return m;
  }

  function bizIncome(s, id) {
    const def = bizDef(id), b = s.biz[id];
    if (!b.unlocked || b.level === 0) return 0;
    let m = milestoneMult(b.level) * globalMult(s);
    for (const u of def.upgrades) if (b.upgrades.includes(u.id)) m *= u.mult;
    return def.income * b.level * m;
  }

  function totalIncome(s) {
    return BUSINESSES.reduce((sum, b) => sum + bizIncome(s, b.id), 0);
  }

  // A tap is worth 1 + 20% of a second of that business's income.
  function tapValue(s, id) {
    return (1 + bizIncome(s, id) * 0.2) * tapMult(s);
  }

  function offlineRules(s) {
    return s.hq.includes('accnt') ? { rate: 1, capSec: 8 * 3600 } : { rate: 0.5, capSec: 2 * 3600 };
  }

  function earn(s, amount) {
    s.cash += amount;
    s.earned += amount;
  }

  // ---- Actions (return true on success) ----
  function buyLevels(s, id, n) {
    const def = bizDef(id), b = s.biz[id];
    if (!b.unlocked || n < 1) return false;
    const cost = levelCost(def, b.level, n);
    if (s.cash < cost) return false;
    s.cash -= cost; b.level += n;
    return true;
  }

  function unlockBiz(s, id) {
    const def = bizDef(id), b = s.biz[id];
    if (b.unlocked || s.cash < def.unlock) return false;
    s.cash -= def.unlock; b.unlocked = true;
    return true;
  }

  function buyBizUpgrade(s, id, upId) {
    const def = bizDef(id), b = s.biz[id];
    const u = def.upgrades.find(x => x.id === upId);
    if (!u || !b.unlocked || b.upgrades.includes(upId) || s.cash < u.cost) return false;
    s.cash -= u.cost; b.upgrades.push(upId);
    return true;
  }

  function buyHq(s, upId) {
    const u = HQ_UPGRADES.find(x => x.id === upId);
    if (!u || s.hq.includes(upId) || s.cash < u.cost) return false;
    s.cash -= u.cost; s.hq.push(upId);
    return true;
  }

  const api = {
    GOAL, BUSINESSES, MILESTONES, HQ_UPGRADES,
    newState, bizDef, levelCost, maxAffordable, milestoneMult, nextMilestone,
    globalMult, tapMult, bizIncome, totalIncome, tapValue, offlineRules, earn,
    buyLevels, unlockBiz, buyBizUpgrade, buyHq,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Eco = api;
})(this);
