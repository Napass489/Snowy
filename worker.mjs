const ADMIN_EMAIL = 'papamooniewifi@gmail.com';
const SESSION_COOKIE = '__Host-nudee_admin';
const SESSION_SECONDS = 8 * 60 * 60;
const API = '/api/nudee-admin';
const NO_PRIZE_LINK_RATE = 0.40;
const utf8 = new TextEncoder();

function json(body, status = 200, headers = {}) {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers }
  });
}

function sessionCookie(value, maxAge) {
  return `${SESSION_COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;
}

async function getSessionKey(env) {
  return crypto.subtle.importKey(
    'raw', utf8.encode(`${env.ADMIN_SESSION_KEY}\0${env.ADMIN_PASSWORD}`),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']
  );
}

async function createSession(env) {
  const expiry = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const nonce = toBase64URL(crypto.getRandomValues(new Uint8Array(16)));
  const message = `${expiry}.${nonce}`;
  const signature = await crypto.subtle.sign('HMAC', await getSessionKey(env), utf8.encode(message));
  return `${message}.${toBase64URL(new Uint8Array(signature))}`;
}

async function hasSession(request, env) {
  const value = (request.headers.get('Cookie') || '').split(';')
    .map(part => part.trim()).find(part => part.startsWith(`${SESSION_COOKIE}=`))
    ?.slice(SESSION_COOKIE.length + 1);
  const parts = value?.match(/^(\d{1,12})\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/);
  if (!parts || Number(parts[1]) <= Math.floor(Date.now() / 1000)) return false;

  const signature = Uint8Array.from(atob(parts[3].replace(/-/g, '+').replace(/_/g, '/')), character => character.charCodeAt(0));
  return crypto.subtle.verify('HMAC', await getSessionKey(env), signature, utf8.encode(`${parts[1]}.${parts[2]}`));
}

async function samePassword(input, expected, env) {
  const key = await getSessionKey(env);
  const signature = await crypto.subtle.sign('HMAC', key, utf8.encode(expected));
  return crypto.subtle.verify('HMAC', key, signature, utf8.encode(input));
}

async function readObject(request) {
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') return null;
  if (Number(request.headers.get('Content-Length')) > 4096) return null;
  try {
    const reader = request.body?.getReader();
    if (!reader) return null;
    const decoder = new TextDecoder();
    let size = 0;
    let source = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 4096) {
        await reader.cancel();
        return null;
      }
      source += decoder.decode(value, { stream: true });
    }
    const value = JSON.parse(source + decoder.decode());
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

function toBase64URL(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function encodeShortLink(credits, customerName, noPrizeLink = false) {
  const nonce = crypto.getRandomValues(new Uint8Array(6));
  const characters = Array.from(customerName, char => char.codePointAt(0));
  const canPackThai = characters.every(code => code < 128 || (code >= 0x0E00 && code < 0x0E80));
  const name = canPackThai
    ? Uint8Array.from(characters, code => code < 128 ? code : code - 0x0D80)
    : new TextEncoder().encode(customerName);
  return {
    tokenId: `P${toBase64URL(nonce)}`,
    encoded: toBase64URL([...nonce, credits | (noPrizeLink ? 64 : 0) | (canPackThai ? 128 : 0), ...name])
  };
}


function chooseNoPrizeLinks(count) {
  const indices = Array.from({ length: count }, (_, index) => index);
  const expected = count * NO_PRIZE_LINK_RATE;
  const randomCount = Math.floor(expected + Math.random());
  const noPrizeCount = count > 1 ? Math.max(1, randomCount) : randomCount;
  for (let i = 0; i < noPrizeCount; i++) {
    const next = i + Math.floor(Math.random() * (count - i));
    [indices[i], indices[next]] = [indices[next], indices[i]];
  }
  return new Set(indices.slice(0, noPrizeCount));
}


function createLinks(origin, { credits, count, note }) {
  const noPrizeLinks = chooseNoPrizeLinks(count);
  const url = new URL('/', origin);
  return Array.from({ length: count }, (_, i) => {
    const customerName = count > 1 ? `${note} #${i + 1}` : note;
    const { tokenId, encoded } = encodeShortLink(credits, customerName, noPrizeLinks.has(i));
    url.searchParams.set('p', encoded);
    return { tokenId, credits, note: customerName, url: url.href, createdAt: Date.now() };
  });
}

export default {
  async fetch(request, env) {
    const { origin, pathname } = new URL(request.url);
    if (pathname !== API && !pathname.startsWith(API + '/')) return env.ASSETS.fetch(request);

    if (!env.ADMIN_PASSWORD || !env.ADMIN_SESSION_KEY || env.ADMIN_SESSION_KEY.length < 32) {
      return json({ error: 'ยังตั้งค่าระบบเข้าสู่ระบบไม่ครบ' }, 503);
    }

    if (request.method === 'GET' && pathname === API + '/session') {
      return await hasSession(request, env) ? json({ authenticated: true }) : json({ authenticated: false }, 401);
    }
    if (request.method !== 'POST' || request.headers.get('Origin') !== origin) {
      return json({ error: 'คำขอไม่ถูกต้อง' }, 403);
    }

    if (pathname === API + '/login') {
      if (!env.ADMIN_LOGIN_LIMIT) return json({ error: 'ยังตั้งค่าระบบเข้าสู่ระบบไม่ครบ' }, 503);
      const key = request.headers.get('CF-Connecting-IP') || 'unknown';
      const { success } = await env.ADMIN_LOGIN_LIMIT.limit({ key });
      if (!success) return json({ error: 'ลองหลายครั้งเกินไป กรุณารอประมาณ 1 นาที' }, 429);

      const body = await readObject(request);
      if (!body || typeof body.email !== 'string' || typeof body.password !== 'string' || body.password.length > 256) {
        return json({ error: 'กรุณากรอกอีเมลและรหัสผ่าน' }, 400);
      }
      const passwordMatches = await samePassword(body.password, env.ADMIN_PASSWORD, env);
      if (body.email.trim().toLowerCase() !== ADMIN_EMAIL || !passwordMatches) {
        return json({ error: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' }, 401);
      }
      return json({ authenticated: true }, 200, {
        'Set-Cookie': sessionCookie(await createSession(env), SESSION_SECONDS)
      });
    }

    if (pathname === API + '/logout') {
      return json({ authenticated: false }, 200, { 'Set-Cookie': sessionCookie('', 0) });
    }

    if (!await hasSession(request, env)) return json({ error: 'กรุณาเข้าสู่ระบบหลังบ้าน' }, 401);
    if (pathname !== API + '/links') return json({ error: 'ไม่พบรายการ' }, 404);

    const body = await readObject(request);
    const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 60) : '';
    const credits = body?.credits;
    const count = body?.count;
    if (!note || !Number.isInteger(credits) || credits < 1 || credits > 50 ||
        !Number.isInteger(count) || count < 1 || count > 50) {
      return json({ error: 'กรุณาตรวจสอบชื่อลูกค้าและจำนวนสิทธิ์' }, 400);
    }
    return json({ links: createLinks(origin, { credits, count, note }) });
  }
};
