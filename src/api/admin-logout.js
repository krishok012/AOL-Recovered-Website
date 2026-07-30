import {
  sendJson,
  methodNotAllowed,
  clearAdminCookieHeader
} from './_utils.js';

export default async function handler(req, res) {
  try {
    if (req.method !== 'POST') {
      methodNotAllowed(res, ['POST']);
      return;
    }

    sendJson(res, 200, {
      ok: true
    }, {
      'Set-Cookie': clearAdminCookieHeader()
    });
  } catch (error) {
    console.error('admin-logout error:', error);
    sendJson(res, 500, {
      ok: false,
      message: 'Logout failed.'
    });
  }
}
