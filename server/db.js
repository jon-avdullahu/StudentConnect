const { Pool } = require('pg');

const connectionString = (process.env.DATABASE_URL || '').trim();

function parsePgUrl(urlString) {
  try {
    const u = new URL(urlString.replace(/^postgresql:/, 'http:'));
    const password = (u.password || '').trim();
    return {
      host: (u.hostname || 'localhost').trim(),
      port: parseInt(u.port, 10) || 5432,
      user: (u.username || '').trim() || undefined,
      password,
      database: u.pathname ? u.pathname.slice(1).replace(/%2F/g, '/').trim() : undefined,
      sslmode: u.searchParams.get('sslmode') || '',
    };
  } catch {
    return null;
  }
}

// Decide whether to enable SSL.
// - If DATABASE_URL has ?sslmode=require (or similar), enable it.
// - In production (Render, Heroku, Railway), enable it by default.
// - Otherwise, leave SSL off for local development.
function buildSslConfig(parsed) {
  const explicit = (parsed?.sslmode || '').toLowerCase();
  const wantsSsl =
    explicit === 'require' ||
    explicit === 'verify-ca' ||
    explicit === 'verify-full' ||
    process.env.NODE_ENV === 'production' ||
    process.env.PG_SSL === 'true';
  if (!wantsSsl) return false;
  // Render's managed Postgres uses a self-signed cert chain — accept it.
  return { rejectUnauthorized: false };
}

const parsed = connectionString ? parsePgUrl(connectionString) : null;
const ssl = buildSslConfig(parsed);

console.log('[db] Connecting to host:', parsed?.host || '(no host — DATABASE_URL missing or unparseable)');
console.log('[db] Database         :', parsed?.database || '(unknown)');
console.log('[db] SSL enabled      :', !!ssl);

const pool = new Pool(
  parsed
    ? {
        host: parsed.host,
        port: parsed.port,
        user: parsed.user,
        password: String(parsed.password ?? ''),
        database: parsed.database,
        ssl,
        // Fail fast instead of hanging when the database host is unreachable.
        connectionTimeoutMillis: 5000,
      }
    : { connectionString: undefined, connectionTimeoutMillis: 5000 }
);

// Set once initDb() has finished. The app uses it to answer 503 instead of
// hanging (or crashing) while the database is unreachable.
let dbReady = false;
const isDbReady = () => dbReady;

// Cheap liveness probe for /healthz. Resolves true/false, never throws.
const pingDb = async () => {
  try {
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
};

pool.on('error', (err) => {
  console.error('Unexpected Postgres pool error:', err.message);
});

const initDb = async () => {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        email VARCHAR(255) UNIQUE NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        full_name VARCHAR(255) NOT NULL,
        university VARCHAR(255),
        role VARCHAR(50) DEFAULT 'student',
        bio TEXT,
        preferences JSONB,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      DO $$
      BEGIN
        BEGIN
          ALTER TABLE users ADD COLUMN role VARCHAR(50) DEFAULT 'student';
        EXCEPTION
          WHEN duplicate_column THEN NULL;
        END;
        BEGIN
          ALTER TABLE users ADD COLUMN bio TEXT;
        EXCEPTION
          WHEN duplicate_column THEN NULL;
        END;
        BEGIN
          ALTER TABLE users ADD COLUMN preferences JSONB;
        EXCEPTION
          WHEN duplicate_column THEN NULL;
        END;
        BEGIN
          ALTER TABLE users ADD COLUMN email_verified BOOLEAN DEFAULT FALSE;
        EXCEPTION
          WHEN duplicate_column THEN NULL;
        END;
        BEGIN
          ALTER TABLE users ADD COLUMN verification_token VARCHAR(255);
        EXCEPTION
          WHEN duplicate_column THEN NULL;
        END;
        BEGIN
          ALTER TABLE users ADD COLUMN verification_token_expires TIMESTAMPTZ;
        EXCEPTION
          WHEN duplicate_column THEN NULL;
        END;
        BEGIN
          ALTER TABLE users ADD COLUMN password_reset_code VARCHAR(10);
        EXCEPTION
          WHEN duplicate_column THEN NULL;
        END;
        BEGIN
          ALTER TABLE users ADD COLUMN password_reset_code_expires TIMESTAMPTZ;
        EXCEPTION
          WHEN duplicate_column THEN NULL;
        END;
        BEGIN
          ALTER TABLE users ADD COLUMN phone VARCHAR(32);
        EXCEPTION
          WHEN duplicate_column THEN NULL;
        END;
      END $$;

      CREATE TABLE IF NOT EXISTS listings (
        id SERIAL PRIMARY KEY,
        owner_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        title VARCHAR(255) NOT NULL,
        description TEXT NOT NULL,
        price DECIMAL(10, 2) NOT NULL,
        location_lat DECIMAL(10, 8),
        location_lng DECIMAL(11, 8),
        status VARCHAR(50) DEFAULT 'active',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      DO $$
      BEGIN
        BEGIN
          ALTER TABLE listings ADD COLUMN property_type VARCHAR(32) DEFAULT 'apartment';
        EXCEPTION WHEN duplicate_column THEN NULL; END;
        BEGIN
          ALTER TABLE listings ADD COLUMN bedrooms SMALLINT DEFAULT 1;
        EXCEPTION WHEN duplicate_column THEN NULL; END;
        BEGIN
          ALTER TABLE listings ADD COLUMN bathrooms SMALLINT DEFAULT 1;
        EXCEPTION WHEN duplicate_column THEN NULL; END;
        BEGIN
          ALTER TABLE listings ADD COLUMN max_occupants SMALLINT DEFAULT NULL;
        EXCEPTION WHEN duplicate_column THEN NULL; END;
        BEGIN
          ALTER TABLE listings ADD COLUMN furnished BOOLEAN DEFAULT FALSE;
        EXCEPTION WHEN duplicate_column THEN NULL; END;
        BEGIN
          ALTER TABLE listings ADD COLUMN utilities_included BOOLEAN DEFAULT FALSE;
        EXCEPTION WHEN duplicate_column THEN NULL; END;
        BEGIN
          ALTER TABLE listings ADD COLUMN available_from DATE DEFAULT NULL;
        EXCEPTION WHEN duplicate_column THEN NULL; END;
      END $$;

      CREATE TABLE IF NOT EXISTS photos (
        id SERIAL PRIMARY KEY,
        listing_id INTEGER REFERENCES listings(id) ON DELETE CASCADE,
        url TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS messages (
        id SERIAL PRIMARY KEY,
        sender_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        receiver_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        listing_id INTEGER REFERENCES listings(id) ON DELETE SET NULL,
        content TEXT NOT NULL,
        timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        is_read BOOLEAN DEFAULT FALSE
      );

      CREATE TABLE IF NOT EXISTS teams (
        id SERIAL PRIMARY KEY,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS team_members (
        team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (team_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS team_invitations (
        id SERIAL PRIMARY KEY,
        team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
        inviter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        invitee_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        message_id INTEGER REFERENCES messages(id) ON DELETE SET NULL,
        status VARCHAR(32) NOT NULL DEFAULT 'pending',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      DO $$
      BEGIN
        BEGIN
          ALTER TABLE messages ADD COLUMN message_type VARCHAR(40) DEFAULT 'text';
        EXCEPTION
          WHEN duplicate_column THEN NULL;
        END;
        BEGIN
          ALTER TABLE messages ADD COLUMN metadata JSONB;
        EXCEPTION
          WHEN duplicate_column THEN NULL;
        END;
        BEGIN
          ALTER TABLE messages ADD COLUMN team_id INTEGER REFERENCES teams(id) ON DELETE SET NULL;
        EXCEPTION
          WHEN duplicate_column THEN NULL;
        END;
      END $$;

      CREATE TABLE IF NOT EXISTS team_messages (
        id SERIAL PRIMARY KEY,
        team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
        sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        content TEXT NOT NULL,
        message_type VARCHAR(40) DEFAULT 'text',
        metadata JSONB,
        timestamp TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS archived_conversations (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        other_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        team_id INTEGER NOT NULL DEFAULT 0,
        listing_id INTEGER NOT NULL DEFAULT 0,
        archived_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, other_user_id, team_id, listing_id)
      );

      -- Migration: add listing_id to pre-existing archived_conversations tables
      DO $$ BEGIN
        ALTER TABLE archived_conversations ADD COLUMN listing_id INTEGER NOT NULL DEFAULT 0;
      EXCEPTION WHEN duplicate_column THEN NULL;
      END $$;

      DO $$ BEGIN
        ALTER TABLE archived_conversations DROP CONSTRAINT IF EXISTS archived_conversations_pkey;
        ALTER TABLE archived_conversations ADD PRIMARY KEY (user_id, other_user_id, team_id, listing_id);
      EXCEPTION WHEN OTHERS THEN NULL;
      END $$;

      CREATE TABLE IF NOT EXISTS reports (
        id SERIAL PRIMARY KEY,
        reporter_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        reported_entity_type VARCHAR(50) NOT NULL,
        entity_id INTEGER NOT NULL,
        reason TEXT NOT NULL,
        status VARCHAR(50) DEFAULT 'pending',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    dbReady = true;
    console.log('Database ready.');
  } finally {
    client.release();
  }
};

module.exports = { pool, initDb, isDbReady, pingDb };
