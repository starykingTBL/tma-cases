import { sql } from './db.js';
import { PITY_LIMIT, pityAfter } from './roll.js';

export async function getPity(userId) {
  const r = await sql`SELECT counter FROM pity WHERE user_id = ${userId}`;
  return r[0] ? r[0].counter : 0;
}

export async function bumpPity({ userId, rarity }) {
  const prev = await getPity(userId);
  const next = pityAfter({ prevCounter: prev, rarity });
  await sql`
    INSERT INTO pity (user_id, counter, updated_at)
    VALUES (${userId}, ${next}, NOW())
    ON CONFLICT (user_id) DO UPDATE
      SET counter = ${next}, updated_at = NOW()`;
  return next;
}

export { PITY_LIMIT };
