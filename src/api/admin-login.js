import {
  sendJson,
  readJson,
  methodNotAllowed,
  cleanText,
  timingSafeEqualText,
  createAdminSession,
  setAdminCookieHeader
} from './_utils.js';

export default async function handler(req, res) {
  try {
    if (req.method !== 'POST') {
      methodNotAllowed(res, ['POST']);
      return;
    }

    const body = await readJson(req);

    const email = cleanText(body.email, 200).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';

    const adminEmail = String(process.env.ADMIN_EMAIL || '').toLowerCase();
    const adminPassword = String(process.env.ADMIN_PASSWORD || '');

    if (!adminEmail || !adminPassword) {
      sendJson(res, 500, {
        ok: false,
        message: 'Admin credentials are not configured.'
      });
      return;
    }

    const emailOk = timingSafeEqualText(email, adminEmail);
    const passwordOk = timingSafeEqualText(password, adminPassword);

    if (!emailOk || !passwordOk) {
      sendJson(res, 401, {
        ok: false,
        message: 'Incorrect email or password.'
      });
      return;
    }

    const sessionToken = createAdminSession(adminEmail);

    sendJson(res, 200, {
      ok: true,
      admin: {
        email: adminEmail
      }
    }, {
      'Set-Cookie': setAdminCookieHeader(sessionToken)
    });
  } catch (error) {
    console.error('admin-login error:', error);
    sendJson(res, 500, {
      ok: false,
      message: 'Admin login failed.'
    });
  }
}
