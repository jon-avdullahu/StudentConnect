require('dotenv').config();
const fs = require('fs');
const path = require('path');
const http = require('http');
const { createApp } = require('./app');
const { initDb } = require('./db');
const socketService = require('./services/socketService');

const PORT = process.env.PORT || 5001;

// ── Startup diagnostics ──────────────────────────────────────────────────────
console.log('[boot] NODE_ENV      =', process.env.NODE_ENV || '(not set)');
console.log('[boot] PORT          =', PORT);
console.log('[boot] DATABASE_URL  =', process.env.DATABASE_URL
  ? process.env.DATABASE_URL.replace(/:([^:@]+)@/, ':***@')  // mask password
  : '(NOT SET — this will fail)');
console.log('[boot] JWT_SECRET    =', process.env.JWT_SECRET ? '(set)' : '(NOT SET)');
console.log('[boot] CORS_ORIGIN   =', process.env.CORS_ORIGIN || '(not set)');
console.log('[boot] CLIENT_URL    =', process.env.CLIENT_URL || '(not set)');
console.log('[boot] SMTP_HOST     =', process.env.SMTP_HOST || '(not set — will use Ethereal)');
// ─────────────────────────────────────────────────────────────────────────────

// Ensure the uploads directory always exists. Render's free disk is ephemeral
// so this folder is recreated empty on every restart unless backed by a paid
// persistent disk; either way, multer needs it to exist.
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const app = createApp();
// Wrap Express in a plain HTTP server so socket.io can share the same port.
const httpServer = http.createServer(app);
socketService.init(httpServer);

// Listen straight away so the platform sees a live process and requests get
// a fast 503 (see app.js) instead of timing out. Then keep retrying the
// database with backoff rather than exiting into a crash loop.
const connectDb = async (attempt = 1) => {
  try {
    await initDb();
  } catch (err) {
    const delay = Math.min(5000 * attempt, 30000);
    console.error(`Database init failed (attempt ${attempt}): ${err.message}. Retrying in ${delay / 1000}s.`);
    setTimeout(() => connectDb(attempt + 1), delay);
  }
};

httpServer.listen(PORT, () => {
  console.log(`Server running on port ${PORT} (NODE_ENV=${process.env.NODE_ENV || 'development'})`);
  connectDb();
});
