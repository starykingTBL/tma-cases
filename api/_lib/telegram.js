import crypto from 'node:crypto';

const MAX_AGE_SEC = 86400;

function hmac(key, data) {
  return crypto.createHmac('sha256', key).update(data).digest();
}

export function verifyInitData(initData, botToken) {
  if (!initData || typeof initData !== 'string') return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');

  const pairs = [];
  for (const [k, v] of params.entries()) pairs.push(`${k}=${v}`);
  pairs.sort();
  const dataCheckString = pairs.join('\n');

  const secretKey = hmac('WebAppData', botToken);
  const computed = hmac(secretKey, dataCheckString).toString('hex');

  const a = Buffer.from(computed, 'hex');
  const b = Buffer.from(hash, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  const authDate = Number(params.get('auth_date') || 0);
  if (!authDate) return null;
  const age = Math.floor(Date.now() / 1000) - authDate;
  if (age > MAX_AGE_SEC || age < -60) return null;

  let user = null;
  const rawUser = params.get('user');
  if (rawUser) {
    try { user = JSON.parse(rawUser); } catch { return null; }
  }
  return {
    user,
    authDate,
    startParam: params.get('start_param') || null,
    queryId: params.get('query_id') || null,
  };
}

export function auth(req) {
  const botToken = process.env.BOT_TOKEN;
  if (!botToken) throw new Error('BOT_TOKEN missing');
  const initData = req.headers['x-tg-init-data'];
  const verified = verifyInitData(initData, botToken);
  if (!verified || !verified.user || !verified.user.id) {
    const err = new Error('unauthorized');
    err.status = 401;
    throw err;
  }
  return verified;
}

export function isAdmin(tgId) {
  const raw = process.env.ADMIN_TG_IDS || '';
  return raw.split(',').map(s => s.trim()).filter(Boolean).map(Number).includes(Number(tgId));
}

export function json(res, status, body) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(body));
}

export function handleError(res, err) {
  const status = err.status || 500;
  if (status >= 500) console.error(err.message);
  json(res, status, { ok: false, error: err.message || 'error' });
}

export async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { return {}; }
}
