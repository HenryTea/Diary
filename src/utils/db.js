import jsonDb from './jsonDb.js';
import { createMysqlDb } from './mysqlDb.js';

const useTidb = process.env.VERCEL === '1';

if (useTidb && !process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is required when running on Vercel.');
}

export const databaseType = useTidb ? 'TiDB (MySQL-compatible)' : 'JSON File Database';
const database = useTidb ? createMysqlDb(process.env.DATABASE_URL) : jsonDb;

export default database;
