import {
  sendJson,
  methodNotAllowed,
  verifyAdminSession
} from './_utils.js';

export default async function handler(req, res) {
  try {
    if (req.method !== 'GET') {
      methodNotAllowed(res, ['GET']);
      return;
    }

    const session = verifyAdminSession(req);

    if (!session) {
      sendJson(res, 401, {
        ok: false,
        authenticated: false
      });
      return;
    }

    sendJson(res, 200, {
      ok: true,
      authenticated: true,
      admin: {
        email: session.email
      }
    });
  } catch (error) {
    console.error('admin-session error:', error);
    sendJson(res, 500, {
      ok: false,
      authenticated: false
    });
  }
}
