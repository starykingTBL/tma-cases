import { json, handleError } from './_lib/telegram.js';
import { sql } from './_lib/db.js';

export default async function handler(req, res) {
  try {
    const r = await sql`SELECT 1 AS ok, NOW() AS now`;
    return json(res, 200, { ok: true, db: r[0].ok, now: r[0].now });
  } catch (e) {
    handleError(res, e);
  }
}
