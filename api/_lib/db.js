import { neon } from '@neondatabase/serverless';

let _client = null;
function client() {
  if (!_client) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL missing');
    _client = neon(url);
  }
  return _client;
}

export function sql(strings, ...values) {
  return client()(strings, ...values);
}

export async function ensureUser(tgUser, startParam) {
  const id = Number(tgUser.id);
  const username = tgUser.username || null;
  const firstName = tgUser.first_name || null;

  const rows = await sql`
    INSERT INTO users (tg_id, username, first_name)
    VALUES (${id}, ${username}, ${firstName})
    ON CONFLICT (tg_id) DO UPDATE
      SET username = EXCLUDED.username, first_name = EXCLUDED.first_name
    RETURNING *`;
  const user = rows[0];

  if (startParam && !user.referred_by && !user.community_id) {
    const ref = /^ref_(\d+)$/.exec(startParam);
    if (ref) {
      const refId = Number(ref[1]);
      if (refId && refId !== id) {
        await sql`UPDATE users SET referred_by = ${refId} WHERE tg_id = ${id} AND referred_by IS NULL`;
        await sql`
          INSERT INTO referrals (invitee_id, referrer_id, cases_remaining)
          VALUES (${id}, ${refId}, 3)
          ON CONFLICT (invitee_id) DO NOTHING`;
      }
    } else {
      const c = await sql`SELECT id FROM communities WHERE slug = ${startParam} AND active = TRUE`;
      if (c[0]) {
        await sql`UPDATE users SET community_id = ${c[0].id} WHERE tg_id = ${id} AND community_id IS NULL`;
      }
    }
  }
  return user;
}

export async function listCards() {
  return sql`SELECT id, slug, name, rarity, image_path FROM cards ORDER BY id`;
}

export async function getCardById(id) {
  const r = await sql`SELECT id, slug, name, rarity, image_path FROM cards WHERE id = ${id}`;
  return r[0] || null;
}

export async function addInventory(userId, cardId, source) {
  const r = await sql`
    INSERT INTO inventory (user_id, card_id, source)
    VALUES (${userId}, ${cardId}, ${source})
    RETURNING id`;
  return r[0].id;
}

export async function recordOpening({ userId, tier, cardId, inventoryId }) {
  await sql`
    INSERT INTO openings (user_id, tier, card_id, inventory_id)
    VALUES (${userId}, ${tier}, ${cardId}, ${inventoryId})`;
}
