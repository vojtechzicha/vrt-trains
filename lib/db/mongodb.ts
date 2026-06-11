import { MongoClient, MongoClientOptions, Db } from 'mongodb';

/**
 * MongoDB connection management.
 *
 * In a serverless environment (e.g. Vercel) every invocation may reuse a warm
 * Lambda, so we must cache a single MongoClient across invocations instead of
 * opening a new connection per request. We also cache across HMR reloads in
 * development by stashing the promise on `globalThis`.
 *
 * The connection string is read lazily (inside `getClientPromise`) rather than
 * at module load so that scripts can populate `process.env` before the first
 * query, and so importing this module never throws.
 */

const DEFAULT_DB_NAME = 'vrt';

const clientOptions: MongoClientOptions = {
  // Keep the pool small; serverless instances handle few concurrent requests
  // and large pools waste Atlas connection slots across many warm instances.
  maxPoolSize: 10,
  minPoolSize: 0,
};

declare global {
  // eslint-disable-next-line no-var
  var _vrtMongoClientPromise: Promise<MongoClient> | undefined;
}

let clientPromise: Promise<MongoClient> | undefined;

function getClientPromise(): Promise<MongoClient> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error(
      'MONGODB_URI environment variable is not set. ' +
        'Add your MongoDB Atlas connection string to .env.local (local) or the ' +
        'project environment variables (Vercel).'
    );
  }

  // In development, reuse the connection across HMR reloads.
  if (process.env.NODE_ENV !== 'production') {
    if (!global._vrtMongoClientPromise) {
      global._vrtMongoClientPromise = new MongoClient(uri, clientOptions).connect();
    }
    return global._vrtMongoClientPromise;
  }

  // In production, the module is evaluated once per warm instance.
  if (!clientPromise) {
    clientPromise = new MongoClient(uri, clientOptions).connect();
  }
  return clientPromise;
}

export async function getClient(): Promise<MongoClient> {
  return getClientPromise();
}

export async function getDb(): Promise<Db> {
  const client = await getClientPromise();
  return client.db(process.env.MONGODB_DB || DEFAULT_DB_NAME);
}

/**
 * Close the cached connection. Intended for one-off scripts (e.g. seeding) so
 * the process can exit cleanly. Application/request code should never call this.
 */
export async function closeClient(): Promise<void> {
  const pending = global._vrtMongoClientPromise ?? clientPromise;
  global._vrtMongoClientPromise = undefined;
  clientPromise = undefined;
  if (pending) {
    const client = await pending;
    await client.close();
  }
}
