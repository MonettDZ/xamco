// Proxy: trình duyệt gọi /api/chat, hàm này đọc cấu hình từ Google Sheet
// rồi chuyển tiếp request sang API (có stream).

async function readConfig() {
  const url = Deno.env.get('SHEET_CSV_URL');
  if (!url) throw new Error('Chưa đặt biến SHEET_CSV_URL trên Netlify.');

  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error('Không đọc được Google Sheet (lỗi ' + res.status + ').');
  const text = await res.text();

  const alias = { baseurl: 'baseUrl', url: 'baseUrl', endpoint: 'baseUrl',
                  model: 'model', modelname: 'model',
                  apikey: 'apiKey', key: 'apiKey' };
  const cfg = {};
  for (const line of text.split(/\r?\n/)) {
    const cols = parseCsvLine(line);
    const k = (cols[0] || '').toLowerCase().replace(/[\s_\-]/g, '');
    if (alias[k]) cfg[alias[k]] = (cols[1] || '').trim();
  }
  if (!cfg.baseUrl) throw new Error('Google Sheet chưa có dòng baseUrl.');
  if (!cfg.model) throw new Error('Google Sheet chưa có dòng model.');
  if (!cfg.apiKey) throw new Error('Google Sheet chưa có dòng apiKey.');
  return cfg;
}

// Tách một dòng CSV (có xử lý dấu ngoặc kép)
function parseCsvLine(line) {
  const out = [];
  let field = '', quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { out.push(field); field = ''; }
    else field += c;
  }
  out.push(field);
  return out;
}

export default async (request) => {
  if (request.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }
  try {
    const cfg = await readConfig();
    const body = await request.json();
    body.model = cfg.model;

    const upstream = await fetch(cfg.baseUrl.replace(/\/+$/, '') + '/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + cfg.apiKey,
      },
      body: JSON.stringify(body),
    });

    return new Response(upstream.body, {
      status: upstream.status,
      headers: { 'Content-Type': upstream.headers.get('Content-Type') || 'text/event-stream' },
    });
  } catch (e) {
    return new Response(String(e.message || e), { status: 500 });
  }
};

export const config = { path: '/api/chat' };
