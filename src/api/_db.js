import { createClient } from '@libsql/client';

const databaseUrl = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;

if (!databaseUrl) {
  throw new Error('Missing TURSO_DATABASE_URL environment variable.');
}

if (!authToken) {
  throw new Error('Missing TURSO_AUTH_TOKEN environment variable.');
}

export const db = createClient({
  url: databaseUrl,
  authToken
});
