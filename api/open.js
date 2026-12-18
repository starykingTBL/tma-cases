import { auth, json, handleError, readBody } from './_lib/telegram.js';
import { sql, ensureUser, listCards, addInventory, recordOpening } from './_lib/db.js';
import { roll, buildReels, isRarePlus, PITY_LIMIT } from './_lib/roll.js';
import { getPity, bumpPity } from './_lib/pity.js';

const TIERS = [0, 50, 150, 500];

async function consumePayment(userId, tier) {
  const r = await sql`
    UPDATE payments
    SET meta = meta || '{"used":true}'::jsonb
    WHERE id = (
      SELECT id FROM payments
      WHERE user_id = ${userId}
        AND purpose = 'case'
        AND amount = ${tier}
        AND COALESCE(meta->>'used', 'false') = 'false'
      ORDER BY created_at
      LIMIT 1
    )
    AND COALESCE(meta->>'used', 'false') = 'false'
    RETURNING id`;
  return r[0] ? r[0].id : null;
}

async function consumeReferralFree(userId) {
  const r = await sql`
    UPDATE referrals SET cases_remaining = cases_remaining - 1
    WHERE invitee_id = ${userId} AND cases_remaining > 0
    RETURNING cases_remaining`;
  return r[0] ? r[0].cases_remaining : null;
}

async function claimDaily(userId) {
  const today = new Date().toISOString().slice(0, 10);
  const already = await sql`SELECT 1 FROM daily_claims WHERE user_id = ${userId} AND claimed_day = ${today}`;
  if (already[0]) return null;

  const last = await sql`
    SELECT claimed_day, streak FROM daily_claims
    WHERE user_id = ${userId}
    ORDER BY claimed_day DESC LIMIT 1`;
  let streak = 1;
  if (last[0]) {
    const y = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    if (String(last[0].claimed_day).slice(0, 10) === y) streak = last[0].streak + 1;
  }
  await sql`
    INSERT INTO daily_claims (user_id, claimed_day, streak)
    VALUES (${userId}, ${today}, ${streak})
    ON CONFLICT DO NOTHING`;
  return streak;
}

export default async function handler(req, res) {
  try {
    if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'method' });
    const { user: tgUser, startParam } = auth(req);
    const body = await readBody(req);
    const tier = Number(body.tier);
    if (!TIERS.includes(tier)) return json(res, 400, { ok: false, error: 'bad tier' });

    const user = await ensureUser(tgUser, startParam);
    const userId = user.tg_id;

    let source = 'paid';
    if (tier === 0) {
      const ref = await consumeReferralFree(userId);
      if (ref !== null) {
        source = 'referral';
      } else {
        const streak = await claimDaily(userId);
        if (streak === null) return json(res, 409, { ok: false, error: 'daily already claimed' });
        source = 'daily';
      }
    } else {
      const payId = await consumePayment(userId, tier);
      if (!payId) return json(res, 402, { ok: false, error: 'no unpaid invoice for this tier' });
    }

    const cards = await listCards();
    if (!cards.length) return json(res, 500, { ok: false, error: 'no cards seeded' });

    const prevCounter = await getPity(userId);
    const force = prevCounter + 1 >= PITY_LIMIT;
    const rollTier = tier === 0 ? 50 : tier;

    const { card } = roll({ cards, tier: rollTier, forceRarePlus: force });
    if (!card) return json(res, 500, { ok: false, error: 'roll failed' });

    const inventoryId = await addInventory(userId, card.id, source);
    await recordOpening({ userId, tier, cardId: card.id, inventoryId });
    const counter = await bumpPity({ userId, rarity: card.rarity });
    const reels = buildReels({ cards, resultCard: card });

    return json(res, 200, {
      ok: true,
      source,
      card: { id: card.id, name: card.name, rarity: card.rarity, image_path: card.image_path },
      reels,
      pity: { counter, limit: PITY_LIMIT, forced: force, hit: isRarePlus(card.rarity) },
      inventory_id: inventoryId,
    });
  } catch (e) {
    handleError(res, e);
  }
}
