import jsonDb from './jsonDb.js';
import { createMysqlDb } from './mysqlDb.js';
import { getCloudflareContext } from '@opennextjs/cloudflare';

const useVercelTidb = process.env.VERCEL === '1';
const useCloudflareHyperdrive =
  !useVercelTidb && process.env.DIARY_DATABASE === 'hyperdrive';

if (useVercelTidb && !process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is required when running on Vercel.');
}

export const databaseType = useVercelTidb
  ? 'TiDB (MySQL-compatible)'
  : useCloudflareHyperdrive
    ? 'TiDB via Cloudflare Hyperdrive'
    : 'JSON File Database';

let activeDatabase;

async function getDatabase() {
  if (activeDatabase) return activeDatabase;

  if (useVercelTidb) {
    activeDatabase = createMysqlDb(process.env.DATABASE_URL);
  } else if (useCloudflareHyperdrive) {
    const { env } = await getCloudflareContext({ async: true });
    const connectionString = env.HYPERDRIVE?.connectionString;

    if (!connectionString) {
      throw new Error('The HYPERDRIVE binding is required on Cloudflare.');
    }

    activeDatabase = createMysqlDb(connectionString, { cloudflare: true });
  } else {
    activeDatabase = jsonDb;
  }

  return activeDatabase;
}

const database = new Proxy({}, {
  get(_target, method) {
    if (method === 'then') return undefined;
    return (...args) => getDatabase().then(db => db[method](...args));
  }
});

export default database;
