// inclass-backend/db.js
// PostgreSQL connection pool with production-grade security

const { Pool } = require("pg");
require("dotenv").config();
const logger = require("./utils/logger");

function sanitizeDbUrl(rawValue) {
  if (!rawValue || typeof rawValue !== "string") {
    return "";
  }

  const trimmed = rawValue.trim();

  // Remove wrapping quotes if the value was pasted with quotes.
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }

  return trimmed;
}

const databaseUrl = sanitizeDbUrl(process.env.DATABASE_URL);

// Validate DATABASE_URL is set
if (!databaseUrl) {
  logger.error(`
╔══════════════════════════════════════════════════════════════════════════════╗
║  CRITICAL ERROR: DATABASE_URL is not set                                    ║
║  Server cannot start without database connection string.                   ║
╚══════════════════════════════════════════════════════════════════════════════╝

To fix:
1. Add to your .env file:
   DATABASE_URL=postgresql://user:password@host:5432/database

2. Restart the server
`);
  process.exit(1);
}

// ---------------------------------------------------------------------------
// SSL
// pg ignores the `ssl` option below whenever the URL itself carries
// ?sslmode=..., and treats sslmode=require as strict verification. With AWS
// RDS that fails ("self-signed certificate in certificate chain") because
// Amazon's CA is not in Node's trust store. So: read sslmode from the URL,
// strip the ssl params, and build the ssl config here.
//
//   Best (verified):  DATABASE_CA_CERT=./certs/global-bundle.pem
//                     (AWS: https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem)
//   Quick (encrypted, not verified):  ?sslmode=no-verify  or  DATABASE_SSL=true
// ---------------------------------------------------------------------------
const fs = require("fs");
const path = require("path");

const SSL_URL_PARAMS = ["sslmode", "sslrootcert", "sslcert", "sslkey", "uselibpqcompat"];
let urlSslMode = null;
let urlRootCert = null;
let connectionString = databaseUrl;
try {
  const parsed = new URL(databaseUrl);
  urlSslMode = parsed.searchParams.get("sslmode");
  urlRootCert = parsed.searchParams.get("sslrootcert");
  SSL_URL_PARAMS.forEach((key) => parsed.searchParams.delete(key));
  connectionString = parsed.toString();
} catch {
  // Not a URL we can parse (e.g. key=value form); pass it through untouched.
}

const isRender = !!process.env.RENDER;
const isProduction = process.env.NODE_ENV === "production";
const isAwsRds = /\.rds\.amazonaws\.com/i.test(databaseUrl);
const sslMode = (urlSslMode || process.env.PGSSLMODE || "").toLowerCase();

const shouldEnableSsl =
  ["require", "verify-ca", "verify-full", "no-verify", "prefer"].includes(sslMode) ||
  process.env.DATABASE_SSL === "true" ||
  isRender ||
  isAwsRds ||
  isProduction;

function buildSslConfig() {
  if (!shouldEnableSsl || sslMode === "disable") return false;

  const caPath = process.env.DATABASE_CA_CERT || urlRootCert;
  if (caPath && sslMode !== "no-verify") {
    const resolved = path.isAbsolute(caPath) ? caPath : path.join(__dirname, caPath);
    try {
      return { ca: fs.readFileSync(resolved, "utf8"), rejectUnauthorized: true };
    } catch (err) {
      logger.error(`DATABASE_CA_CERT could not be read (${resolved}): ${err.message}`);
      if (isProduction) process.exit(1);
    }
  }

  if (isProduction) {
    logger.warn(
      "Database SSL is encrypted but the certificate is NOT verified. Set DATABASE_CA_CERT to the provider's CA bundle.",
    );
  }
  return { rejectUnauthorized: false };
}

const sslConfig = buildSslConfig();

// Production-grade connection pool configuration
const pool = new Pool({
  connectionString,

  // Maximum number of clients the pool will keep open at once.
  // Reduced from 20 to 10 to prevent quota limits on Neon/Azure.
  // Most requests don't need more than 5-10 concurrent connections.
  max: 10,

  // How long (in ms) a client can sit idle in the pool before being closed.
  // Reduced from 30s to 10s to release connections faster and prevent buildup.
  // Keeps the pool healthy and frees connections from apps that stopped using them.
  idleTimeoutMillis: 10000, // 10 seconds

  // How long (in ms) to wait for a new connection before failing.
  // Remote cloud databases (like Neon) need more time for initial connection.
  // Increased from 2s to 10s for Neon/cloud compatibility.
  connectionTimeoutMillis: 10000, // 10 seconds

  // Prevent Node.js from exiting just because all clients are idle.
  // The process should stay alive and be managed by your process manager (PM2, systemd, etc.).
  allowExitOnIdle: false,

  // SSL configuration for cloud databases / production environments.
  // By default we enforce certificate verification unless explicitly disabled.
  ssl: sslConfig,

  // Optional server‑side timeout for individual statements (in ms).
  // Helps kill unexpectedly long‑running queries and protects the database.
  statement_timeout: parseInt(process.env.DB_STATEMENT_TIMEOUT, 10) || 30000, // 30 seconds

  // Client‑side timeout for queries (in ms) as an additional safety net.
  query_timeout: parseInt(process.env.DB_QUERY_TIMEOUT, 10) || 30000, // 30 seconds
});

// Fail fast on unexpected errors from idle clients in the pool.
// In production this is typically handled by a process manager that will restart the app.
pool.on("error", (err) => {
  logger.error("Unexpected idle client error: " + err.message);
  process.exit(-1);
});

// Log pool events (useful for debugging)
if (process.env.NODE_ENV === "development") {
  pool.on("connect", (client) => {
    logger.debug("New database client connected");
  });

  pool.on("acquire", (client) => {
    logger.debug("Database client acquired from pool");
  });

  pool.on("remove", (client) => {
    logger.debug("Database client removed from pool");
  });
}

// Test connection on startup (skip in tests to avoid open handles/log noise)
if (process.env.NODE_ENV !== "test") {
  pool
    .connect()
    .then((client) => {
      logger.info("Connected to PostgreSQL successfully");
      logger.info(
        `Pool size: ${pool.totalCount} total, ${pool.idleCount} idle`,
      );
      client.release(); // Release the client back to the pool
    })
    .catch((err) => {
      logger.error("Database connection failed: " + err.message);
      logger.error("Check DATABASE_URL in .env file");
      // Fail fast in production
      if (isProduction) {
        process.exit(1);
      }
    });
}

// Graceful shutdown handler
process.on("SIGINT", async () => {
  logger.info("Shutting down database pool...");
  await pool.end();
  logger.info("Database pool closed");
  process.exit(0);
});

process.on("SIGTERM", async () => {
  logger.info("Shutting down database pool...");
  await pool.end();
  logger.info("Database pool closed");
  process.exit(0);
});

module.exports = pool;