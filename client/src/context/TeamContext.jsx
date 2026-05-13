import { createContext, useContext, useCallback, useEffect, useState, useRef } from 'react';
import { fetchMyTeam, leaveTeam, notifyTeamUpdated } from '../api';
import { connectSocket, disconnectSocket, getSocket } from '../services/socket';

const TeamContext = createContext({
  team: null,
  loading: true,
  leaving: false,
  onlineUsers: new Set(),
  refresh: async () => {},
  handleLeaveTeam: async () => {},
});

export function TeamProvider({ children }) {
  const [team, setTeam] = useState(null);
  const [loading, setLoading] = useState(true);
  const [leaving, setLeaving] = useState(false);
  const [onlineUsers, setOnlineUsers] = useState(new Set());
  const socketInitialisedRef = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const token = localStorage.getItem('token');
      const raw = localStorage.getItem('user');
      if (!token || !raw) {
        setTeam(null);
        return;
      }
      let role = '';
      try {
        role = String(JSON.parse(raw).role || '').toLowerCase();
      } catch {
        setTeam(null);
        return;
      }
      if (role !== 'student') {
        setTeam(null);
        return;
      }
      const data = await fetchMyTeam();
      setTeam(data?.team ?? null);
    } catch {
      setTeam(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const attachSocketListeners = useCallback((socket) => {
    socket.on('team_update', () => {
      refresh();
      window.dispatchEvent(new Event('studentconnect-team'));
    });

    socket.on('team_message', (payload) => {
      window.dispatchEvent(new CustomEvent('studentconnect-team-message', { detail: payload }));
    });

    socket.on('new_message', (payload) => {
      window.dispatchEvent(new CustomEvent('studentconnect-new-message', { detail: payload }));
    });

    socket.on('conversations_update', () => {
      window.dispatchEvent(new Event('studentconnect-conversations-update'));
    });

    // Presence
    socket.on('online_users', ({ userIds }) => {
      setOnlineUsers(new Set(userIds.map(Number)));
    });

    socket.on('presence_update', ({ userId, online }) => {
      setOnlineUsers((prev) => {
        const next = new Set(prev);
        if (online) {
          next.add(Number(userId));
        } else {
          next.delete(Number(userId));
        }
        return next;
      });
    });

    // Read receipts — forward as window event so Messages.jsx can react
    socket.on('messages_read', (payload) => {
      window.dispatchEvent(new CustomEvent('studentconnect-messages-read', { detail: payload }));
    });

    // Typing indicators — forward as window events
    socket.on('peer_typing', (payload) => {
      window.dispatchEvent(new CustomEvent('studentconnect-peer-typing', { detail: payload }));
    });

    socket.on('peer_stopped_typing', (payload) => {
      window.dispatchEvent(new CustomEvent('studentconnect-peer-stopped-typing', { detail: payload }));
    });
  }, [refresh]);

  // Connect socket when a token is present and manage lifecycle
  useEffect(() => {
    const token = localStorage.getItem('token');
    if (token && !socketInitialisedRef.current) {
      socketInitialisedRef.current = true;
      const socket = connectSocket(token);
      attachSocketListeners(socket);
    }

    // Reconnect/disconnect when auth changes
    const onAuth = () => {
      const newToken = localStorage.getItem('token');
      if (newToken) {
        socketInitialisedRef.current = true;
        const socket = connectSocket(newToken);
        attachSocketListeners(socket);
      } else {
        socketInitialisedRef.current = false;
        setOnlineUsers(new Set());
        disconnectSocket();
      }
      refresh();
    };

    window.addEventListener('studentconnect-auth', onAuth);
    return () => {
      window.removeEventListener('studentconnect-auth', onAuth);
    };
  }, [refresh, attachSocketListeners]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Polling fallback (keeps things fresh on long sessions / lost socket)
  useEffect(() => {
    const tick = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const sock = getSocket();
      if (!sock?.connected) refresh();
    };
    const id = setInterval(tick, 15000);
    const onTeam = () => refresh();
    window.addEventListener('studentconnect-team', onTeam);
    return () => {
      clearInterval(id);
      window.removeEventListener('studentconnect-team', onTeam);
    };
  }, [refresh]);

  const handleLeaveTeam = useCallback(async () => {
    if (!window.confirm('Are you sure you want to leave your roommate team? This cannot be undone.')) return;
    setLeaving(true);
    try {
      await leaveTeam();
      setTeam(null);
      notifyTeamUpdated();
    } catch (err) {
      alert(err.message || 'Failed to leave team.');
    } finally {
      setLeaving(false);
    }
  }, []);

  return (
    <TeamContext.Provider value={{ team, loading, leaving, onlineUsers, refresh, handleLeaveTeam }}>
      {children}
    </TeamContext.Provider>
  );
}

export function useTeam() {
  return useContext(TeamContext);
}
