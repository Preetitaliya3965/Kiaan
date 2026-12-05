import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import pg from 'pg';

export async function runSafeSchemaMigration(targetDatabase?: string) {
  const host = process.env.SQL_HOST;
  const user = process.env.SQL_ADMIN_USER || process.env.SQL_USER;
  const password = process.env.SQL_ADMIN_PASSWORD || process.env.SQL_PASSWORD;
  const database = targetDatabase || process.env.SQL_DB_NAME;

  if (!host || !user || !password || !database) {
    throw new Error('Missing required SQL connection environment variables for migration.');
  }

  const migrationPath = path.resolve(process.cwd(), 'drizzle/0001_sync_production_schema.sql');
  const migrationSql = fs.readFileSync(migrationPath, 'utf8');

  const pool = new pg.Pool({
    host,
    user,
    password,
    database,
    max: 2,
    connectionTimeoutMillis: 15000,
  });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(migrationSql);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

const isCliEntry = process.argv[1] && path.resolve(process.argv[1]).endsWith('migrate-safe.ts');
if (isCliEntry) {
  const targetDb = process.argv[2] || process.env.TARGET_SQL_DB_NAME || process.env.SQL_DB_NAME;
  runSafeSchemaMigration(targetDb)
    .then(() => {
      console.log(`Safe schema migration completed successfully for database: ${targetDb}`);
    })
    .catch((err) => {
      console.error('Safe schema migration failed:', err);
      process.exit(1);
    });
}
