import crypto from 'node:crypto';
import cookie from 'cookie';

const SESSION_COOKIE = 'aol_admin_session';

/* ─────────────────────────────────────────────
   Safe JSON Response
───────────────────────────────────────────── */
function safeHeaderValue(value) {
  if (Array.isArray(value)) {
    return value.map(safeHeaderValue);
  }

  return String(value ?? '')
    .replace(/[\r\n]/g, ' ')
    .replace(/[^\x00-\xFF]/g, '?');
}

export function sendJson(res, statusCode = 200, data = {}, extraHeaders = {}) {
  const code = Number(statusCode) || 200;
  const body = JSON.stringify(data ?? {});

  res.statusCode = code;

  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    ...extraHeaders
  };

  for (const [key, value] of Object.entries(headers)) {
    if (value === undefined || value === null) continue;
    res.setHeader(key, safeHeaderValue(value));
  }

  res.end(Buffer.from(body, 'utf8'));
}

/* ─────────────────────────────────────────────
   Request Body Reader
───────────────────────────────────────────── */
export function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = '';

    req.on('data', chunk => {
      body += chunk;

      if (body.length > 1_000_000) {
        reject(new Error('Request body too large.'));
        req.destroy();
      }
    });

    req.on('end', () => {
      if (!body) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error('Invalid JSON body.'));
      }
    });

    req.on('error', reject);
  });
}

export function methodNotAllowed(res, allowed = ['GET']) {
  sendJson(
    res,
    405,
    {
      ok: false,
      message: 'Method not allowed.'
    },
    {
      Allow: allowed.join(', ')
    }
  );
}

/* ─────────────────────────────────────────────
   Cleaners
───────────────────────────────────────────── */
export function cleanText(value, maxLength = 255) {
  if (typeof value !== 'string') return '';

  return value
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, maxLength);
}

/*
  Important:
  This portal should support any submitted link/text.
  So cleanUrl does NOT reject non-http or custom links.
*/
export function cleanUrl(value, maxLength = 1000) {
  return cleanText(value, maxLength);
}

/* ─────────────────────────────────────────────
   IDs + Tokens + Hashing
───────────────────────────────────────────── */
export function createId(prefix = 'id') {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
}

export function createRawToken() {
  return crypto.randomBytes(32).toString('hex');
}

export function sha256(value) {
  return crypto
    .createHash('sha256')
    .update(String(value ?? ''), 'utf8')
    .digest('hex');
}

export function timingSafeEqualText(a, b) {
  const left = Buffer.from(String(a ?? ''), 'utf8');
  const right = Buffer.from(String(b ?? ''), 'utf8');

  if (left.length !== right.length) return false;

  return crypto.timingSafeEqual(left, right);
}

/* ─────────────────────────────────────────────
   Admin Session
───────────────────────────────────────────── */
function getSessionSecret() {
  const secret = process.env.ADMIN_SESSION_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error('ADMIN_SESSION_SECRET must be at least 32 characters.');
  }

  return secret;
}

export function createAdminSession(email) {
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = now + 60 * 60 * 24 * 7;

  const payload = Buffer.from(
    JSON.stringify({
      email,
      iat: now,
      exp: expiresAt
    }),
    'utf8'
  ).toString('base64url');

  const signature = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');

  return `${payload}.${signature}`;
}

export function verifyAdminSession(req) {
  try {
    const cookies = cookie.parse(req.headers.cookie || '');
    const token = cookies[SESSION_COOKIE];

    if (!token || !token.includes('.')) return null;

    const [payload, signature] = token.split('.');

    if (!payload || !signature) return null;

    const expectedSignature = crypto
      .createHmac('sha256', getSessionSecret())
      .update(payload)
      .digest('base64url');

    if (!timingSafeEqualText(signature, expectedSignature)) return null;

    const decoded = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8')
    );

    if (!decoded.email || !decoded.exp) return null;
    if (decoded.exp < Math.floor(Date.now() / 1000)) return null;

    return decoded;
  } catch {
    return null;
  }
}

export function requireAdmin(req, res) {
  const session = verifyAdminSession(req);

  if (!session) {
    sendJson(res, 401, {
      ok: false,
      message: 'Unauthorized admin access.'
    });

    return null;
  }

  return session;
}

export function setAdminCookieHeader(sessionToken) {
  const isProduction = process.env.NODE_ENV === 'production';

  return cookie.serialize(SESSION_COOKIE, sessionToken, {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'strict',
    path: '/',
    maxAge: 60 * 60 * 24 * 7
  });
}

export function clearAdminCookieHeader() {
  const isProduction = process.env.NODE_ENV === 'production';

  return cookie.serialize(SESSION_COOKIE, '', {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'strict',
    path: '/',
    maxAge: 0
  });
}

/* ─────────────────────────────────────────────
   Search + Date
───────────────────────────────────────────── */
export function buildSearchText(parts) {
  return parts
    .filter(Boolean)
    .map(item => String(item).toLowerCase())
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isFutureDate(dateText) {
  if (!dateText) return false;

  const time = new Date(dateText).getTime();

  return Number.isFinite(time) && time > Date.now();
}