// Pure roll math. No DB, no env. rnd injectable for tests.

export const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
export const PITY_LIMIT = 12;

const TIER_WEIGHTS = {
  50:  { common: 60,   uncommon: 25,  rare: 10,  epic: 4.6,  legendary: 0.4 },
  150: { common: 45,   uncommon: 30,  rare: 16,  epic: 7.5,  legendary: 1.5 },
  500: { common: 30,   uncommon: 32,  rare: 22,  epic: 12.5, legendary: 3.5 },
};

export function tierWeights(tier) {
  return TIER_WEIGHTS[tier] || TIER_WEIGHTS[50];
}

export function isRarePlus(rarity) {
  return RARITIES.indexOf(rarity) >= RARITIES.indexOf('rare');
}

export function nextRarity(rarity) {
  const i = RARITIES.indexOf(rarity);
  return i < 0 || i >= RARITIES.length - 1 ? 'legendary' : RARITIES[i + 1];
}

function weightsFor(tier, forceRarePlus) {
  const base = tierWeights(tier);
  const w = {};
  for (const r of RARITIES) {
    w[r] = forceRarePlus && !isRarePlus(r) ? 0 : base[r];
  }
  return w;
}

export function pickRarity({ tier, forceRarePlus = false, rnd = Math.random }) {
  const w = weightsFor(tier, forceRarePlus);
  let total = 0;
  for (const r of RARITIES) total += w[r];
  if (total <= 0) return forceRarePlus ? 'rare' : 'common';
  let x = rnd() * total;
  for (const r of RARITIES) {
    x -= w[r];
    if (x < 0) return r;
  }
  return forceRarePlus ? 'rare' : 'common';
}

function poolFor(cards, rarity) {
  let i = RARITIES.indexOf(rarity);
  while (i >= 0) {
    const p = cards.filter(c => c.rarity === RARITIES[i]);
    if (p.length) return p;
    i--;
  }
  return cards;
}

export function pickCard(cards, rarity, rnd = Math.random) {
  const pool = poolFor(cards, rarity);
  if (!pool.length) return null;
  return pool[Math.floor(rnd() * pool.length)];
}

export function roll({ cards, tier, forceRarePlus = false, rnd = Math.random }) {
  const rarity = pickRarity({ tier, forceRarePlus, rnd });
  const card = pickCard(cards, rarity, rnd);
  return { card, rarity: card ? card.rarity : rarity };
}

export function buildReels({ cards, resultCard, rnd = Math.random }) {
  const tease = nextRarity(resultCard.rarity);
  const d1 = pickCard(cards, tease, rnd) || resultCard;
  const d2 = pickCard(cards, tease, rnd) || resultCard;
  return [d1.id, d2.id, resultCard.id];
}

export function pityTriggers({ prevCounter }) {
  return Number(prevCounter || 0) + 1 >= PITY_LIMIT;
}

export function pityAfter({ prevCounter, rarity }) {
  if (isRarePlus(rarity)) return 0;
  const n = Number(prevCounter || 0) + 1;
  return Math.min(n, PITY_LIMIT);
}
