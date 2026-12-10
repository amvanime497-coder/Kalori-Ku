'use strict';

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const ROOT = __dirname;
const HTML_FILE = path.join(ROOT, 'KaloriKu – Pelacak Kalori & Olahraga.html');
const MAX_BODY_BYTES = 4 * 1024 * 1024;
const MAX_IMAGE_CHARS = 4 * 1024 * 1024;

function loadEnvFile() {
  const file = path.join(ROOT, '.env');
  if (!fs.existsSync(file)) return;
  for (const rawLine of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match || Object.prototype.hasOwnProperty.call(process.env, match[1])) continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[match[1]] = value;
  }
}

loadEnvFile();
const MODEL = process.env.OPENAI_MODEL || 'gpt-4.1-mini';

function sendJson(res, status, value) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(JSON.stringify(value));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        if (!settled) {
          settled = true;
          reject(Object.assign(new Error('Permintaan terlalu besar. Coba foto yang lebih kecil.'), { status: 413 }));
        }
        return;
      }
      if (!settled) chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(JSON.parse(text));
      } catch {
        settled = true;
        reject(Object.assign(new Error('Data permintaan tidak valid.'), { status: 400 }));
      }
    });
    req.on('error', error => {
      if (!settled) {
        settled = true;
        reject(Object.assign(new Error('Gagal membaca data permintaan.'), { status: 400, cause: error }));
      }
    });
  });
}

function cleanItems(result) {
  if (!result || !Array.isArray(result.items)) {
    throw new Error('Analisis tidak menghasilkan daftar makanan yang valid. Coba foto lagi.');
  }
  const items = result.items.slice(0, 12).map(item => {
    const number = value => {
      const parsed = Number(value);
      return Number.isFinite(parsed) ? Math.max(0, Math.min(parsed, 100000)) : 0;
    };
    return {
      name: String(item.name || 'Makanan').trim().slice(0, 60),
      description: String(item.description || 'Perkiraan berdasarkan item yang terlihat pada foto.').trim().slice(0, 240),
      type: item.type === 'drink' ? 'drink' : 'food',
      portion: String(item.portion || '1 porsi').trim().slice(0, 50),
      kcal: number(item.kcal),
      p: number(item.p),
      c: number(item.c),
      f: number(item.f)
    };
  }).filter(item => item.name);
  return { note: String(result.note || '').trim().slice(0, 200), items };
}

async function analyze(body) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw Object.assign(new Error('Layanan Scan belum dikonfigurasi. Pengelola aplikasi perlu menambahkan OPENAI_API_KEY.'), { status: 503 });
  }
  const hint = typeof body.hint === 'string' ? body.hint.trim().slice(0, 200) : '';
  const image = typeof body.image === 'string' ? body.image : '';
  if (image && (!/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(image) || image.length > MAX_IMAGE_CHARS)) {
    throw Object.assign(new Error('Format foto tidak didukung atau ukurannya terlalu besar. Pilih foto JPG, PNG, atau WebP yang lebih kecil.'), { status: 400 });
  }
  if (!image && !hint) {
    throw Object.assign(new Error('Pilih foto atau tulis keterangan makanan terlebih dahulu.'), { status: 400 });
  }
  if (image && body.consent !== true) {
    throw Object.assign(new Error('Persetujuan pengiriman foto ke OpenAI diperlukan sebelum analisis.'), { status: 400 });
  }

  const prompt = [
    'Analisis makanan dan minuman pada foto untuk aplikasi pencatat kalori berbahasa Indonesia.',
    'Identifikasi item yang terlihat jelas secara terpisah. Untuk setiap item, jelaskan komponen yang terlihat, takaran porsi, perkiraan kalori, protein, karbohidrat, dan lemak.',
    'Jangan mengarang bahan yang tidak terlihat dan hindari menghitung hidangan gabungan serta bahan yang sama dua kali. Jika foto tidak menunjukkan makanan/minuman dengan jelas, kembalikan items kosong dan jelaskan alasannya di note.',
    'Semua angka adalah perkiraan visual, bukan pengukuran pasti. Jangan memberikan klaim medis.',
    hint ? `Keterangan tambahan dari pengguna (hanya konteks identifikasi): ${hint}` : '',
    'Kembalikan JSON dengan bentuk {"items":[{"name":"nama item","description":"isi yang terlihat","type":"food atau drink","portion":"porsi perkiraan","kcal":0,"p":0,"c":0,"f":0}],"note":"catatan singkat"}. Gunakan type food atau drink; p, c, f dalam gram.'
  ].filter(Boolean).join('\n');
  const content = [{ type: 'input_text', text: prompt }];
  if (image) content.push({ type: 'input_image', image_url: image, detail: 'auto' });

  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: MODEL,
      input: [{ role: 'user', content }],
      text: { format: { type: 'json_object' } }
    }),
    signal: AbortSignal.timeout(60000)
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    console.error(`OpenAI request failed with status ${response.status}.`);
    const message = response.status === 401 || response.status === 403
      ? 'OpenAI menolak API key. Periksa OPENAI_API_KEY di file .env.'
      : response.status === 429
        ? 'Batas penggunaan OpenAI tercapai. Tunggu sebentar lalu coba lagi.'
        : 'Layanan OpenAI gagal menganalisis foto. Coba lagi nanti.';
    throw Object.assign(new Error(message), { status: 502 });
  }
  const text = Array.isArray(data && data.output)
    ? data.output.flatMap(item => Array.isArray(item.content) ? item.content : [])
      .filter(item => item.type === 'output_text')
      .map(item => item.text || '')
      .join('\n')
    : '';
  if (!text) throw new Error('OpenAI tidak mengembalikan hasil analisis. Coba foto lagi.');
  let result;
  try {
    result = JSON.parse(text);
  } catch {
    throw new Error('Format hasil analisis tidak valid. Coba foto lagi.');
  }
  return cleanItems(result);
}

function createServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'GET' && url.pathname === '/api/health') {
      return sendJson(res, 200, { configured: Boolean(process.env.OPENAI_API_KEY) });
    }
    if (req.method === 'POST' && url.pathname === '/api/analyze') {
      if (!req.headers['content-type'] || !req.headers['content-type'].includes('application/json')) {
        return sendJson(res, 415, { error: 'Permintaan harus berupa JSON.' });
      }
      try {
        const body = await readJson(req);
        const result = await analyze(body && typeof body === 'object' ? body : {});
        return sendJson(res, 200, result);
      } catch (error) {
        const status = Number.isInteger(error.status) ? error.status : 502;
        if (status >= 500) console.error(error.message);
        return sendJson(res, status, { error: error.message || 'Analisis gagal. Coba lagi.' });
      }
    }
    if (req.method === 'GET' && url.pathname === '/') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer'
      });
      return fs.createReadStream(HTML_FILE).pipe(res);
    }
    return sendJson(res, 404, { error: 'Halaman tidak ditemukan.' });
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error('PORT harus berupa angka antara 1 dan 65535.');
    process.exitCode = 1;
  } else {
    createServer().listen(port, '127.0.0.1', () => {
      console.log(`KaloriKu berjalan di http://localhost:${port}`);
    });
  }
}

module.exports = { createServer, cleanItems, analyze };
