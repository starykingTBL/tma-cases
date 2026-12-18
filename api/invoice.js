import { auth, json, handleError, readBody } from './_lib/telegram.js';
import { ensureUser, sql } from './_lib/db.js';

const TIERS = [50, 150, 500];
const VIP_PRICE = 9;

async function tg(method, payload) {
  const token = process.env.BOT_TOKEN;
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return r.json();
}

export default async function handler(req, res) {
  try {
    if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'method' });
    const { user: tgUser, startParam } = auth(req);
    const user = await ensureUser(tgUser, startParam);
    const body = await readBody(req);
    const purpose = String(body.purpose || 'case');

    let amount, title, description, payloadStr;

    if (purpose === 'case') {
      const tier = Number(body.tier);
      if (!TIERS.includes(tier)) return json(res, 400, { ok: false, error: 'bad tier' });
      amount = tier;
      title = `Case — ${tier} Stars`;
      description = `Open one ${tier}-Star case`;
      payloadStr = JSON.stringify({ purpose: 'case', tier, uid: user.tg_id });

    } else if (purpose === 'vip') {
      amount = VIP_PRICE;
      title = 'VIP pass — 30 days';
      description = '2x drop rate for 30 days';
      payloadStr = JSON.stringify({ purpose: 'vip', uid: user.tg_id });

    } else if (purpose === 'listing') {
      const listingId = Number(body.listing_id);
      if (!listingId) return json(res, 400, { ok: false, error: 'bad listing' });

      const listing = await sql`
        SELECT l.id, l.price, l.status, l.seller_id, l.inventory_id
        FROM listings l
        WHERE l.id = ${listingId} AND l.status = 'open'`;
      if (!listing[0]) return json(res, 404, { ok: false, error: 'listing not found' });
      if (listing[0].seller_id === user.tg_id) {
        return json(res, 400, { ok: false, error: 'cannot buy own listing' });
      }

      amount = listing[0].price;
      title = 'Marketplace purchase';
      description = `Buy card listing #${listingId}`;
      payloadStr = JSON.stringify({ purpose: 'listing', listingId, uid: user.tg_id });

    } else {
      return json(res, 400, { ok: false, error: 'bad purpose' });
    }

    const result = await tg('createInvoiceLink', {
      title,
      description,
      payload: payloadStr,
      provider_token: '',
      currency: 'XTR',
      prices: [{ label: title, amount }],
    });

    if (!result.ok) return json(res, 500, { ok: false, error: result.description || 'tg error' });
    return json(res, 200, { ok: true, link: result.result, amount });
  } catch (e) {
    handleError(res, e);
  }
}
