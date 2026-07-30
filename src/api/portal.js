import { db } from './_db.js';
import {
  sendJson,
  readJson,
  methodNotAllowed,
  requireAdmin
} from './_utils.js';

export default async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      const result = await db.execute({
        sql: 'SELECT submissions_open, updated_at FROM portal_settings WHERE id = 1',
        args: []
      });

      const row = result.rows[0];

      sendJson(res, 200, {
        ok: true,
        submissionsOpen: row ? Boolean(row.submissions_open) : true,
        updatedAt: row?.updated_at || null
      });
      return;
    }

    if (req.method === 'PATCH') {
      const session = requireAdmin(req, res);
      if (!session) return;

      const body = await readJson(req);
      const submissionsOpen = body.submissionsOpen === true ? 1 : 0;

      await db.execute({
        sql: `
          INSERT INTO portal_settings (id, submissions_open, updated_at)
          VALUES (1, ?, CURRENT_TIMESTAMP)
          ON CONFLICT(id) DO UPDATE SET
            submissions_open = excluded.submissions_open,
            updated_at = CURRENT_TIMESTAMP
        `,
        args: [submissionsOpen]
      });

      sendJson(res, 200, {
        ok: true,
        submissionsOpen: Boolean(submissionsOpen)
      });
      return;
    }

    methodNotAllowed(res, ['GET', 'PATCH']);
  } catch (error) {
    console.error('portal error:', error);
    sendJson(res, 500, {
      ok: false,
      message: 'Portal request failed.'
    });
  }
}
