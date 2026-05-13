/**
 * Socket.io singleton service.
 * Call `init(httpServer)` once in server.js, then use `emitToUser` from any controller.
 *
 * Real-time features handled here:
 *  - Presence  : online/offline broadcast via `presence_update` + `online_users` on connect
 *  - Typing    : `typing_start` / `typing_stop` forwarded as `peer_typing` / `peer_stopped_typing`
 */
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const { pool } = require('../db');

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-in-production';

let _io = null;

// userId (number) -> number of currently connected sockets
const _onlineCount = new Map();

/** Initialise socket.io and attach JWT auth. Returns the io instance. */
function init(httpServer) {
  _io = new Server(httpServer, {
    cors: {
      origin: (process.env.CORS_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean),
      credentials: true,
    },
    // Allow long-poll fallback for environments that block WebSockets (e.g. Render free tier)
    transports: ['websocket', 'polling'],
  });

  // JWT auth middleware for socket connections
  _io.use((socket, next) => {
    const token =
      socket.handshake.auth?.token ||
      socket.handshake.headers?.authorization?.replace(/^Bearer /i, '');
    if (!token) return next(new Error('Authentication required.'));
    try {
      const payload = jwt.verify(token, JWT_SECRET);
      socket.userId = payload.userId;
      next();
    } catch {
      next(new Error('Invalid or expired token.'));
    }
  });

  _io.on('connection', async (socket) => {
    const uid = socket.userId;

    // Each user joins their own private room
    socket.join(`user:${uid}`);

    // Join team room if the user is currently in a team
    try {
      const tRow = await pool.query(
        'SELECT team_id FROM team_members WHERE user_id = $1 LIMIT 1',
        [uid]
      );
      if (tRow.rows[0]) {
        socket.join(`team:${tRow.rows[0].team_id}`);
        socket._teamId = tRow.rows[0].team_id;
      }
    } catch { /* non-fatal */ }

    // Allow clients to explicitly join/refresh their team room (after accepting an invite)
    socket.on('join_team_room', async ({ teamId } = {}) => {
      try {
        const check = await pool.query(
          'SELECT 1 FROM team_members WHERE team_id = $1 AND user_id = $2',
          [teamId, uid]
        );
        if (check.rowCount > 0) {
          socket.join(`team:${teamId}`);
          socket._teamId = teamId;
        }
      } catch { /* non-fatal */ }
    });

    // ── Presence ──────────────────────────────────────────────────────────
    const prev = _onlineCount.get(uid) || 0;
    _onlineCount.set(uid, prev + 1);

    // Send the full online-user list to the newly connected socket only
    socket.emit('online_users', { userIds: [..._onlineCount.keys()] });

    // Broadcast the new user coming online to everyone else
    if (prev === 0) {
      socket.broadcast.emit('presence_update', { userId: uid, online: true });
    }

    // ── Typing indicators ─────────────────────────────────────────────────
    socket.on('typing_start', ({ toUserId }) => {
      if (!toUserId) return;
      emitToUser(Number(toUserId), 'peer_typing', { from: uid });
    });

    socket.on('typing_stop', ({ toUserId }) => {
      if (!toUserId) return;
      emitToUser(Number(toUserId), 'peer_stopped_typing', { from: uid });
    });

    // ── Disconnect ────────────────────────────────────────────────────────
    socket.on('disconnect', () => {
      const cnt = (_onlineCount.get(uid) || 1) - 1;
      if (cnt <= 0) {
        _onlineCount.delete(uid);
        _io.emit('presence_update', { userId: uid, online: false });
      } else {
        _onlineCount.set(uid, cnt);
      }
    });
  });

  return _io;
}

function getIo() {
  return _io;
}

/** Returns a Set of currently online user IDs. */
function getOnlineUsers() {
  return new Set(_onlineCount.keys());
}

/**
 * Emit an event to a specific user (all their connected tabs/devices).
 * Safe to call even if socket.io is not initialised (no-op in test mode).
 */
function emitToUser(userId, event, data) {
  if (!_io || !userId) return;
  _io.to(`user:${userId}`).emit(event, data);
}

/** Broadcast an event to all sockets in a team room. */
function emitToTeam(teamId, event, data) {
  if (!_io || !teamId) return;
  _io.to(`team:${teamId}`).emit(event, data);
}

module.exports = { init, getIo, getOnlineUsers, emitToUser, emitToTeam };
