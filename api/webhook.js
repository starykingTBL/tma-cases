import { json, handleError, readBody } from './_lib/telegram.js';
import { sql } from './_lib/db.js';

async function creditVip(userId, days) {
  await sql`
    INSERT INTO vip_passes (user_id, expires_at, updated_at)
    VALUES (${userId}, NOW() + (${days} || ' days')::interval, NOW())
    ON CONFLICT (user_id) DO UPDATE
      SET expires_at = GREATEST(vip_passes.expires_at, NOW()) + (${days} || ' days')::interval,
          updated_at = NOW()`;
}

async function fulfill({ payload, chargeId, amount, payerId }) {
  let meta = {};
  try { meta = JSON.parse(payload || '{}'); } catch {}
  const purpose = meta.purpose || 'case';
  const targetUser = Number(meta.uid || payerId);
  if (!targetUser) return false;

  const ins = await sql`
    INSERT INTO payments (telegram_payment_charge_id, user_id, amount, purpose, meta, community_id)
    VALUES (${chargeId}, ${targetUser}, ${amount}, ${purpose}, ${JSON.stringify(meta)}::jsonb,
      (SELECT community_id FROM users WHERE tg_id = ${targetUser}))
    ON CONFLICT (telegram_payment_charge_id) DO NOTHING
    RETURNING id`;

  if (!ins[0]) return false;

  if (purpose === 'vip') {
    await creditVip(targetUser, 30);
  }
  return true;
}

export default async function handler(req, res) {
  try {
    if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'method' });

    const secret = req.headers['x-telegram-bot-api-secret-token'];
    const expected = process.env.TELEGRAM_WEBHOOK_SECRET;
    if (expected && secret !== expected) {
      return json(res, 401, { ok: false, error: 'bad secret' });
    }

    const update = await readBody(req);

    const msg = update.message;
    if (msg && msg.successful_payment) {
      const sp = msg.successful_payment;
      await fulfill({
        payload: sp.invoice_payload,
        chargeId: sp.telegram_payment_charge_id,
        amount: sp.total_amount,
        payerId: msg.from && msg.from.id,
      });
      return json(res, 200, { ok: true });
    }

    const pc = update.pre_checkout_query;
    if (pc) {
      let ok = true;
      let reason = '';
      try {
        const meta = JSON.parse(pc.invoice_payload || '{}');
        if (Number(meta.uid) !== Number(pc.from.id)) {
          ok = false; reason = 'payer mismatch';
        }
        if (pc.currency !== 'XTR') {
          ok = false; reason = 'bad currency';
        }
      } catch {
        ok = false; reason = 'bad payload';
      }
      const token = process.env.BOT_TOKEN;
      await fetch(`https://api.telegram.org/bot${token}/answerPreCheckoutQuery`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(
          ok
            ? { pre_checkout_query_id: pc.id, ok: true }
            : { pre_checkout_query_id: pc.id, ok: false, error_message: reason }
        ),
      });
      return json(res, 200, { ok: true });
    }

    return json(res, 200, { ok: true, ignored: true });
  } catch (e) {
    handleError(res, e);
  }
}
