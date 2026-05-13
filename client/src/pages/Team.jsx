import { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTeam } from '../context/TeamContext';
import { getSocket } from '../services/socket';
import {
  fetchTeamChat,
  sendTeamMessage,
  removeTeamMember,
  searchStudentsForTeam,
  fetchMyInvitations,
  directInviteToTeam,
  fetchTeamLandlordConvos,
  acceptTeamInvitation,
  declineTeamInvitation,
  cancelTeamInvitation,
} from '../api';

// Quick-reply chips for the team group chat
const TEAM_CHAT_TEMPLATES = [
  { id: 'found',    text: 'I found a listing we should check out!' },
  { id: 'viewing',  text: 'Can we schedule a viewing together?' },
  { id: 'budget',   text: "What's everyone's budget?" },
  { id: 'free',     text: 'When is everyone free this week?' },
  { id: 'agree',    text: 'Sounds good to me!' },
  { id: 'discuss',  text: "Let's discuss this listing." },
  { id: 'check',    text: "I'll check it out and let you know." },
  { id: 'apply',    text: "I think we should apply for this one." },
];


function readMe() {
  try {
    const raw = localStorage.getItem('user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function Avatar({ name, size = 'md' }) {
  const initials = (name || '?')
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const sz = size === 'sm' ? 'w-7 h-7 text-xs' : 'w-9 h-9 text-sm';
  const colors = ['bg-violet-200 text-violet-800', 'bg-blue-200 text-blue-800', 'bg-emerald-200 text-emerald-800', 'bg-amber-200 text-amber-800', 'bg-rose-200 text-rose-800'];
  const col = colors[(name || '').charCodeAt(0) % colors.length];
  return (
    <span className={`${sz} ${col} rounded-full flex items-center justify-center font-black shrink-0`}>
      {initials}
    </span>
  );
}

export default function Team() {
  const me = readMe();
  const myId = me?.id;
  const navigate = useNavigate();
  const { team, onlineUsers, refresh: refreshTeam, handleLeaveTeam, leaving } = useTeam();

  const [messages, setMessages] = useState([]);
  const [sending, setSending] = useState(false);
  const [loadingChat, setLoadingChat] = useState(false);

  const [invitations, setInvitations] = useState([]);
  const [loadingInvites, setLoadingInvites] = useState(false);
  const [actingInviteId, setActingInviteId] = useState(null);

  const [landlordConvos, setLandlordConvos] = useState([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [invitingId, setInvitingId] = useState(null);
  const [inviteError, setInviteError] = useState('');

  const [removingId, setRemovingId] = useState(null);
  const [error, setError] = useState('');

  const bottomRef = useRef(null);
  const searchDebounce = useRef(null);

  // ── Redirect non-students ──────────────────────────────────────────────────
  useEffect(() => {
    if (me && String(me.role || '').toLowerCase() !== 'student') {
      navigate('/');
    }
  }, [me, navigate]);

  // ── Load chat ──────────────────────────────────────────────────────────────
  const loadChat = useCallback(async () => {
    if (!team) return;
    setLoadingChat(true);
    try {
      const data = await fetchTeamChat();
      setMessages(data.messages || []);
    } catch {
      /* silent */
    } finally {
      setLoadingChat(false);
    }
  }, [team]);

  // ── Load invitations ───────────────────────────────────────────────────────
  const loadInvitations = useCallback(async () => {
    if (!myId) return;
    setLoadingInvites(true);
    try {
      const data = await fetchMyInvitations();
      setInvitations(data.invitations || []);
    } catch {
      /* silent */
    } finally {
      setLoadingInvites(false);
    }
  }, [myId]);

  // ── Load landlord convos ───────────────────────────────────────────────────
  const loadLandlordConvos = useCallback(async () => {
    if (!team) return;
    try {
      const data = await fetchTeamLandlordConvos();
      setLandlordConvos(data.convos || []);
    } catch {
      /* silent */
    }
  }, [team]);

  useEffect(() => {
    loadChat();
    loadInvitations();
    loadLandlordConvos();
  }, [loadChat, loadInvitations, loadLandlordConvos]);

  // ── Scroll to bottom on new messages ──────────────────────────────────────
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // ── Real-time: team_message ────────────────────────────────────────────────
  useEffect(() => {
    const handler = (e) => {
      setMessages((prev) => {
        if (prev.find((m) => m.id === e.detail.id)) return prev;
        return [...prev, e.detail];
      });
    };
    window.addEventListener('studentconnect-team-message', handler);
    return () => window.removeEventListener('studentconnect-team-message', handler);
  }, []);

  // ── Real-time: team_update (refresh invitations + team) ───────────────────
  useEffect(() => {
    const handler = () => {
      refreshTeam();
      loadInvitations();
      loadLandlordConvos();
    };
    window.addEventListener('studentconnect-team', handler);
    return () => window.removeEventListener('studentconnect-team', handler);
  }, [refreshTeam, loadInvitations, loadLandlordConvos]);

  // ── Join socket team room ─────────────────────────────────────────────────
  useEffect(() => {
    if (!team?.id) return;
    const sock = getSocket();
    if (sock?.connected) sock.emit('join_team_room', { teamId: team.id });
  }, [team?.id]);

  // ── Search debounce ───────────────────────────────────────────────────────
  useEffect(() => {
    if (searchDebounce.current) clearTimeout(searchDebounce.current);
    if (searchQuery.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    searchDebounce.current = setTimeout(async () => {
      setSearching(true);
      try {
        const data = await searchStudentsForTeam(searchQuery.trim());
        setSearchResults(data.students || []);
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 350);
    return () => clearTimeout(searchDebounce.current);
  }, [searchQuery]);

  // ── Send message ──────────────────────────────────────────────────────────
  const handleQuickReply = async (text) => {
    if (sending) return;
    setSending(true);
    setError('');
    try {
      await sendTeamMessage(text);
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };


  // ── Remove member ─────────────────────────────────────────────────────────
  const handleRemove = async (memberId, memberName) => {
    if (!window.confirm(`Remove ${memberName} from the team?`)) return;
    setRemovingId(memberId);
    setError('');
    try {
      await removeTeamMember(memberId);
      await refreshTeam();
    } catch (err) {
      setError(err.message);
    } finally {
      setRemovingId(null);
    }
  };

  // ── Invite ────────────────────────────────────────────────────────────────
  const handleDirectInvite = async (student) => {
    setInvitingId(student.id);
    setInviteError('');
    try {
      await directInviteToTeam(student.id);
      setSearchQuery('');
      setSearchResults([]);
      await refreshTeam();
      await loadInvitations();
    } catch (err) {
      setInviteError(err.message);
    } finally {
      setInvitingId(null);
    }
  };

  // ── Accept / Decline / Cancel invitation ─────────────────────────────────
  const handleAccept = async (invId) => {
    setActingInviteId(invId);
    try {
      await acceptTeamInvitation(invId);
      await refreshTeam();
      await loadInvitations();
      await loadChat();
    } catch (err) {
      setError(err.message);
    } finally {
      setActingInviteId(null);
    }
  };
  const handleDecline = async (invId) => {
    setActingInviteId(invId);
    try {
      await declineTeamInvitation(invId);
      await loadInvitations();
      await refreshTeam();
    } catch (err) {
      setError(err.message);
    } finally {
      setActingInviteId(null);
    }
  };
  const handleCancel = async (invId) => {
    setActingInviteId(invId);
    try {
      await cancelTeamInvitation(invId);
      await loadInvitations();
      await refreshTeam();
    } catch (err) {
      setError(err.message);
    } finally {
      setActingInviteId(null);
    }
  };

  const receivedInvites = invitations.filter((i) => i.invitee_id === myId);
  const sentInvites = invitations.filter((i) => i.inviter_id === myId);
  const canInvite = team ? !team.maxed : true;

  // ── No-team landing ───────────────────────────────────────────────────────
  if (!team) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 text-center">
          <div className="w-16 h-16 bg-violet-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8 text-violet-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          </div>
          <h2 className="text-xl font-black text-slate-900 mb-2">You are not in a team yet</h2>
          <p className="text-slate-500 mb-6">Join a team to hunt for housing together with other students.</p>

          {receivedInvites.length > 0 && (
            <div className="mb-6 text-left">
              <h3 className="text-sm font-black text-slate-700 mb-3">Pending invitations for you</h3>
              <ul className="space-y-2">
                {receivedInvites.map((inv) => (
                  <li key={inv.id} className="flex items-center justify-between bg-violet-50 border border-violet-200 rounded-xl px-4 py-3">
                    <div>
                      <p className="font-bold text-slate-800 text-sm">{inv.inviter_name} invited you</p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleAccept(inv.id)}
                        disabled={actingInviteId === inv.id}
                        className="px-3 py-1.5 text-xs font-black bg-violet-600 text-white rounded-lg hover:bg-violet-700 disabled:opacity-50"
                      >
                        Join
                      </button>
                      <button
                        onClick={() => handleDecline(inv.id)}
                        disabled={actingInviteId === inv.id}
                        className="px-3 py-1.5 text-xs font-black bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 disabled:opacity-50"
                      >
                        Decline
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {loadingInvites && receivedInvites.length === 0 && (
            <p className="text-slate-400 text-sm">Loading invitations…</p>
          )}

          {/* Create team by inviting a student */}
          <div className="mt-6 text-left border-t border-slate-100 pt-6">
            <h3 className="text-sm font-black text-slate-700 mb-1">Create a team</h3>
            <p className="text-xs text-slate-400 mb-3">Search for a student to invite — a team is created automatically.</p>
            <input
              type="text"
              placeholder="Search by name…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-violet-300 bg-slate-50"
            />
            {inviteError && <p className="text-red-500 text-xs mt-1">{inviteError}</p>}
            {searching && <p className="text-slate-400 text-xs mt-2">Searching…</p>}
            {searchResults.length > 0 && (
              <ul className="mt-2 space-y-1 max-h-48 overflow-y-auto">
                {searchResults.map((s) => (
                  <li key={s.id} className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-slate-50">
                    <span className="text-sm font-semibold text-slate-800">{s.full_name}</span>
                    <button
                      onClick={() => handleDirectInvite(s)}
                      disabled={invitingId === s.id}
                      className="px-3 py-1 text-xs font-black bg-violet-600 text-white rounded-lg hover:bg-violet-700 disabled:opacity-50"
                    >
                      {invitingId === s.id ? 'Inviting…' : 'Invite'}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {error && <p className="text-red-500 text-sm mt-2">{error}</p>}
        </div>
      </div>
    );
  }

  // ── Main Team layout ──────────────────────────────────────────────────────
  return (
    <div className="max-w-7xl mx-auto px-4 py-6">
      <div className="flex gap-4 h-[calc(100vh-120px)]">

        {/* ── Left sidebar ─────────────────────────────────────────────────── */}
        <aside className="w-80 shrink-0 flex flex-col gap-3 overflow-y-auto">

          {/* Team header */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-black text-slate-900">Your Team</h2>
              <span className={`text-xs font-black px-2.5 py-1 rounded-full border ${
                team.maxed
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-violet-50 text-violet-800 border-violet-200'
              }`}>
                {team.member_count}/{team.max ?? 6}
              </span>
            </div>

            {/* Members */}
            <ul className="space-y-2">
              {(team.members || []).map((m) => (
                <li key={m.id} className="group flex items-center gap-2.5">
                  <div className="relative">
                    <Avatar name={m.full_name} size="sm" />
                    {onlineUsers.has(Number(m.id)) && (
                      <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white" />
                    )}
                  </div>
                  <span className="flex-1 text-sm font-semibold text-slate-800 truncate flex items-center gap-1.5">
                    {m.full_name}
                    {Number(m.id) === Number(team.leader_id) && (
                      <span className="text-[10px] font-black px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700 border border-amber-200">Leader</span>
                    )}
                    {Number(m.id) === Number(myId) && (
                      <span className="text-xs text-slate-400">(you)</span>
                    )}
                  </span>
                  {Number(m.id) !== Number(myId) && (
                    <button
                      onClick={() => handleRemove(m.id, m.full_name)}
                      disabled={removingId === m.id}
                      title="Remove from team"
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity p-1 rounded-lg hover:bg-red-50 text-slate-300 hover:text-red-500 disabled:pointer-events-none"
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>

          {/* Pending invitations */}
          {(receivedInvites.length > 0 || sentInvites.length > 0) && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
              <h3 className="text-sm font-black text-slate-700 mb-3">Pending Invitations</h3>

              {receivedInvites.map((inv) => (
                <div key={inv.id} className="flex items-center justify-between mb-2 bg-violet-50 rounded-xl px-3 py-2">
                  <p className="text-xs font-bold text-slate-700">{inv.inviter_name} invited you</p>
                  <div className="flex gap-1">
                    <button
                      onClick={() => handleAccept(inv.id)}
                      disabled={actingInviteId === inv.id}
                      className="px-2 py-1 text-[10px] font-black bg-violet-600 text-white rounded-lg hover:bg-violet-700 disabled:opacity-50"
                    >
                      Join
                    </button>
                    <button
                      onClick={() => handleDecline(inv.id)}
                      disabled={actingInviteId === inv.id}
                      className="px-2 py-1 text-[10px] font-black bg-slate-100 text-slate-600 rounded-lg hover:bg-slate-200 disabled:opacity-50"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              ))}

              {sentInvites.map((inv) => (
                <div key={inv.id} className="flex items-center justify-between mb-2 bg-amber-50 rounded-xl px-3 py-2">
                  <p className="text-xs font-bold text-slate-700">
                    Invite sent to <span className="text-amber-700">{inv.invitee_name}</span>
                  </p>
                  <button
                    onClick={() => handleCancel(inv.id)}
                    disabled={actingInviteId === inv.id}
                    className="px-2 py-1 text-[10px] font-black bg-slate-100 text-slate-600 rounded-lg hover:bg-slate-200 disabled:opacity-50"
                  >
                    Cancel
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Invite member */}
          {canInvite && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
              <h3 className="text-sm font-black text-slate-700 mb-3">Invite Member</h3>
              <input
                type="text"
                placeholder="Search by name…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-violet-300 bg-slate-50"
              />
              {inviteError && <p className="text-red-500 text-xs mt-1">{inviteError}</p>}

              {searching && (
                <p className="text-slate-400 text-xs mt-2">Searching…</p>
              )}
              {searchResults.length > 0 && (
                <ul className="mt-2 space-y-1 max-h-40 overflow-y-auto">
                  {searchResults.map((s) => (
                    <li key={s.id} className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-slate-50">
                      <div className="flex items-center gap-2">
                        <Avatar name={s.full_name} size="sm" />
                        <span className="text-sm font-semibold text-slate-800">{s.full_name}</span>
                      </div>
                      <button
                        onClick={() => handleDirectInvite(s)}
                        disabled={invitingId === s.id}
                        className="px-2.5 py-1 text-xs font-black bg-violet-600 text-white rounded-lg hover:bg-violet-700 disabled:opacity-50"
                      >
                        {invitingId === s.id ? '…' : 'Invite'}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {searchQuery.trim().length >= 2 && !searching && searchResults.length === 0 && (
                <p className="text-slate-400 text-xs mt-2">No students available to invite.</p>
              )}
            </div>
          )}
          {!canInvite && (
            <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4 text-center">
              <p className="text-sm font-bold text-slate-500">Team is full ({team.max ?? 6}/{team.max ?? 6})</p>
            </div>
          )}

          {/* Landlord conversations */}
          {landlordConvos.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
              <h3 className="text-sm font-black text-slate-700 mb-3">Landlord Conversations</h3>
              <ul className="space-y-1.5">
                {landlordConvos.map((c, i) => {
                  const params = new URLSearchParams();
                  if (team.id) params.set('team', String(team.id));
                  if (c.listing_id) params.set('listing', String(c.listing_id));
                  const qs = params.toString();
                  return (
                    <li key={i}>
                      <Link
                        to={`/messages/${c.landlord_id}${qs ? `?${qs}` : ''}`}
                        className="flex flex-col px-3 py-2 rounded-xl hover:bg-slate-50 transition-colors"
                      >
                        <span className="text-sm font-bold text-slate-800">{c.landlord_name}</span>
                        {c.listing_title && (
                          <span className="text-xs text-violet-600 font-medium truncate">{c.listing_title}</span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* Leave Team */}
          <button
            onClick={handleLeaveTeam}
            disabled={leaving}
            className="w-full py-2.5 text-sm font-black text-red-600 border border-red-200 rounded-xl hover:bg-red-50 transition-colors disabled:opacity-50"
          >
            {leaving ? 'Leaving…' : 'Leave Team'}
          </button>

          {error && <p className="text-red-500 text-sm px-1">{error}</p>}
        </aside>

        {/* ── Right: Group Chat ────────────────────────────────────────────── */}
        <div className="flex-1 flex flex-col bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          {/* Header */}
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-3">
            <div className="w-8 h-8 bg-violet-100 rounded-xl flex items-center justify-center">
              <svg className="w-4 h-4 text-violet-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8h2a2 2 0 012 2v6a2 2 0 01-2 2h-2v4l-4-4H9a1.994 1.994 0 01-1.414-.586m0 0L11 14h4a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2v4l.586-.586z" />
              </svg>
            </div>
            <div>
              <h2 className="text-sm font-black text-slate-900">Team Chat</h2>
              <p className="text-xs text-slate-400">
                {(team.members || []).map((m) => m.full_name).join(', ')}
              </p>
            </div>
          </div>

          {/* Messages area */}
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
            {loadingChat && (
              <div className="flex justify-center py-8">
                <div className="w-6 h-6 border-2 border-violet-300 border-t-violet-600 rounded-full animate-spin" />
              </div>
            )}
            {!loadingChat && messages.length === 0 && (
              <div className="flex flex-col items-center justify-center h-full text-center text-slate-400 py-16">
                <svg className="w-10 h-10 mb-3 text-slate-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                </svg>
                <p className="font-bold text-sm">Start the conversation</p>
                <p className="text-xs mt-1">Only your teammates can see messages here.</p>
              </div>
            )}
            {messages.map((msg) => {
              const isMe = Number(msg.sender_id) === Number(myId);
              return (
                <div key={msg.id} className={`flex gap-2.5 ${isMe ? 'flex-row-reverse' : 'flex-row'}`}>
                  <Avatar name={msg.sender_name} size="sm" />
                  <div className={`max-w-[70%] ${isMe ? 'items-end' : 'items-start'} flex flex-col gap-1`}>
                    {!isMe && (
                      <span className="text-xs font-bold text-slate-500 px-1">{msg.sender_name}</span>
                    )}
                    <div className={`px-4 py-2.5 rounded-2xl text-sm font-medium break-words ${
                      isMe
                        ? 'bg-violet-600 text-white rounded-tr-sm'
                        : 'bg-slate-100 text-slate-800 rounded-tl-sm'
                    }`}>
                      {msg.content}
                    </div>
                    <span className="text-[10px] text-slate-400 px-1">
                      {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                </div>
              );
            })}
            <div ref={bottomRef} />
          </div>

          {/* Quick-reply chips — only way to send in team chat */}
          <div className="border-t border-slate-100 px-4 pt-3 pb-4">
            <p className="text-[11px] text-slate-400 font-medium mb-2">Quick replies</p>
            <div className="flex flex-wrap gap-2">
              {TEAM_CHAT_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  disabled={sending}
                  onClick={() => handleQuickReply(tpl.text)}
                  className="px-3 py-1.5 text-xs font-semibold rounded-full border border-violet-200 bg-violet-50 text-violet-800 hover:bg-violet-100 hover:border-violet-300 disabled:opacity-50 disabled:pointer-events-none transition-colors"
                >
                  {tpl.text}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
