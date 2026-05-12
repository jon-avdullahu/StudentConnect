/**
 * Socket.io-client singleton.
 * Import { getSocket, connectSocket, disconnectSocket } from here.
 *
 * Usage:
 *   connectSocket(token)  — call on login / app mount when token is available
 *   disconnectSocket()    — call on logout
 *   getSocket()           — returns the socket instance (may be null if not connected)
 */
import { io } from 'socket.io-client';
import { API_BASE } from '../api';

let _socket = null;

export function connectSocket(token) {
  if (_socket?.connected) return _socket;

  // Disconnect any stale socket before creating a new one
  if (_socket) {
    _socket.disconnect();
    _socket = null;
  }

  _socket = io(API_BASE || window.location.origin, {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnectionAttempts: 10,
    reconnectionDelay: 1500,
  });

  _socket.on('connect_error', (err) => {
    // Silently swallow auth errors — user may have an expired token
    if (process.env.NODE_ENV !== 'production') {
      console.warn('[socket] connect error:', err.message);
    }
  });

  return _socket;
}

export function disconnectSocket() {
  if (_socket) {
    _socket.disconnect();
    _socket = null;
  }
}

export function getSocket() {
  return _socket;
}
