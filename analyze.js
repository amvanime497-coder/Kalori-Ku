'use strict';

const { analyze } = require('../server');

const WINDOW_MS = 10 * 60 * 1000;
const MAX_REQUESTS = 15;
const clients = new Map();

function isRateLimited(ip) {
  const now = Date.now();
  if (clients.size > 2000) {
    for (const [key, entry] of clients) {
      if (now - entry.start >= WINDOW_MS) clients.delete(key);
    }
    if (clients.size > 5000) clients.delete(clients.keys().next().value);
  }
  const entry = clients.get(ip);
  if (!entry || now - entry.start >= WINDOW_MS) {
    clients.set(ip, { start: now, count: 1 });
    return false;
  }
  entry.count++;
  return entry.count > MAX_REQUESTS;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Metode tidak diizinkan.' });
  }
  if (!String(req.headers['content-type'] || '').includes('application/json')) {
    return res.status(415).json({ error: 'Permintaan harus berupa JSON.' });
  }
  const forwarded = req.headers['x-forwarded-for'];
  const clientIp = typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : 'unknown';
  if (isRateLimited(clientIp)) {
    res.setHeader('Retry-After', String(Math.ceil(WINDOW_MS / 1000)));
    return res.status(429).json({ error: 'Terlalu banyak permintaan. Coba lagi dalam beberapa menit.' });
  }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const result = await analyze(body && typeof body === 'object' ? body : {});
    return res.status(200).json(result);
  } catch (error) {
    const status = Number.isInteger(error.status) ? error.status : 502;
    if (status >= 500) console.error(error.message);
    return res.status(status).json({ error: error.message || 'Analisis gagal. Coba lagi.' });
  }
};
