import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useParams, Link, useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import {
  apiUrl,
  fetchConversations,
  fetchMessageThread,
  sendChatMessage,
  inviteToTeam,
  acceptTeamInvitation,
  declineTeamInvitation,
  notifyTeamUpdated,
  fetchMyProfile,
  archiveConversation,
  unarchiveConversation,
} from '../api';
import { useLocale } from '../context/LocaleContext';
import { useTeam } from '../context/TeamContext';
import { getSocket } from '../services/socket';

function parseMessageMetadata(msg) {
  const m = msg?.metadata;
  if (m == null) return null;
  if (typeof m === 'string') {
    try {
      return JSON.parse(m);
    } catch {
      return null;
    }
  }
  return m;
}

function readMe() {
  try {
    const raw = localStorage.getItem('user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** Landlord replying in a merged team thread: message the student who last wrote to you (fallback: URL anchor). */
function pickLandlordReplyRecipient(thread, landlordId, anchorStudentId) {
  const lid = Number(landlordId);
  for (let i = thread.length - 1; i >= 0; i--) {
    const m = thread[i];
    if (Number(m.receiver_id) === lid) {
      return Number(m.sender_id);
    }
  }
  return anchorStudentId;
}

/** When opening a landlord thread from the inbox (no ?listing=), infer listing from messages (e.g. teammate's team message). */
function pickListingIdFromThread(thread, landlordId) {
  if (!Array.isArray(thread) || landlordId == null || !Number.isFinite(Number(landlordId))) return null;
  const lid = Number(landlordId);
  let best = null;
  let bestTs = -1;
  for (const m of thread) {
    if (m.listing_id == null) continue;
    const sid = Number(m.sender_id);
    const rid = Number(m.receiver_id);
    if (sid !== lid && rid !== lid) continue;
    const ts = new Date(m.timestamp).getTime();
    if (!Number.isFinite(ts)) continue;
    if (ts >= bestTs) {
      bestTs = ts;
      best = String(m.listing_id);
    }
  }
  return best;
}

// Student ↔ Student: immediate send chips (no editing)
const STUDENT_DM_TEMPLATES = [
  { id: 'looking',  text: 'Are you still looking for a roommate?' },
  { id: 'invite',   text: 'Sounds good — invite me to your team!' },
  { id: 'interest', text: "I'm interested, tell me more." },
  { id: 'budget',   text: "What's your budget?" },
  { id: 'area',     text: 'What area are you looking in?' },
  { id: 'call',     text: 'Want to hop on a quick call?' },
  { id: 'match',    text: "I think we'd be a good match!" },
  { id: 'thanks',   text: 'Thanks for reaching out!' },
];

// Landlord → Student: direct chips + fill-in templates (no free text)
const LANDLORD_REPLY_TEMPLATES = [
  // Direct send
  { id: 'available',  text: 'The property is still available.' },
  { id: 'taken',      text: 'Sorry, the property has been rented.' },
  { id: 'thanks',     text: 'Thank you for your interest!' },
  { id: 'getback',    text: "I'll get back to you shortly." },
  { id: 'docs',       text: 'Please prepare proof of income and ID for the viewing.' },
  // Fill-in
  { id: 'viewing',  prefix: 'Viewing is available on ', slot: 'date',   suffix: '.',           inputType: 'date',   placeholder: 'Pick a date' },
  { id: 'deposit',  prefix: 'The deposit is €',         slot: 'number', suffix: '.',           inputType: 'number', placeholder: 'e.g. 1000' },
  { id: 'landlord_note', prefix: 'Please note: ',       slot: 'text',   suffix: '',            inputType: 'text',   placeholder: 'Add a note…' },
];

// Student → Landlord: fill-in templates (slot = label for the input the student completes)
const LANDLORD_MSG_TEMPLATES = [
  { id: 'viewdate',  prefix: "I'd like to schedule a viewing on ", slot: 'date', suffix: '.', inputType: 'date',    placeholder: 'Pick a date' },
  { id: 'movein',    prefix: 'I am looking to move in from ',        slot: 'date', suffix: '.', inputType: 'date',    placeholder: 'Pick a date' },
  { id: 'teamsize',  prefix: 'We are a team of ',                    slot: 'number', suffix: ' students looking for this property.', inputType: 'number', placeholder: 'e.g. 2' },
  { id: 'question',  prefix: 'I have a question: ',                  slot: 'text',  suffix: '',  inputType: 'text',   placeholder: 'Type your question…' },
];

export default function Messages() {
  const { userId } = useParams();
  const [searchParams] = useSearchParams();
  const listingId = searchParams.get('listing');
  const teamThreadParam = searchParams.get('team');
  const asTeamParam = searchParams.get('as_team') === '1';
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useLocale();
  const { team, refresh: refreshTeam, handleLeaveTeam, leaving: leavingTeam, onlineUsers } = useTeam();
  const seedPeerName = location.state?.peerName;

  const me = readMe();
  /** Primitives only — `readMe()` returns a new object every render; using `me` in effect deps caused an infinite API loop. */
  const myId = me?.id;
  const otherId = userId ? parseInt(userId, 10) : null;

  const [conversations, setConversations] = useState([]);
  const [thread, setThread] = useState([]);
  const [listing, setListing] = useState(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [sending, setSending] = useState(false);
  const [invitingTeam, setInvitingTeam] = useState(false);
  const [joiningInvitationId, setJoiningInvitationId] = useState(null);
  const [decliningInvitationId, setDecliningInvitationId] = useState(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [inboxTab, setInboxTab] = useState('inbox'); // 'inbox' | 'archived'
  const [archiving, setArchiving] = useState(false);
  const bottomRef = useRef(null);
  const [isPeerTyping, setIsPeerTyping] = useState(false);
  const typingTimeoutRef = useRef(null);
  const isTypingRef = useRef(false);
  const [myPhone, setMyPhone] = useState(null);
  const [activeFillIn, setActiveFillIn] = useState(null); // { template, value }


  const isStudent = String(me?.role || '')
    .toLowerCase()
    .trim() === 'student';
  const isLandlord = String(me?.role || '')
    .toLowerCase()
    .trim() === 'landlord';


  const threadFetchOpts = useMemo(() => {
    const opts = {};
    if (teamThreadParam) opts.teamId = teamThreadParam;
    if (listingId) opts.listingId = listingId;
    return opts;
  }, [teamThreadParam, listingId]);

  const listingIdFromThread = useMemo(
    () => pickListingIdFromThread(thread, isLandlord ? myId : otherId),
    [thread, otherId, myId, isLandlord]
  );
  const effectiveListingId = listingId || listingIdFromThread;

  const isStudentDm = !effectiveListingId && isStudent;
  const isStudentLandlordThread = Boolean(effectiveListingId && isStudent);
  /** Only the team leader (first member by join order) can send messages to landlords. */
  const isTeamLeader = !team || (myId != null && team.leader_id === myId);
  /** Student is messaging this landlord on behalf of their team (URL flag + has team + listing context). */
  const sendAsTeam = Boolean(isStudent && team && asTeamParam && effectiveListingId);
  const teamNames = team?.members?.map((m) => m.full_name).filter(Boolean).join(' & ') || '';

  /** Persist listing in the URL so refresh/share keeps landlord context (teammate-opened threads). */
  useEffect(() => {
    if (listingId || !listingIdFromThread || !userId) return;
    const params = new URLSearchParams(location.search);
    if (params.get('listing') === listingIdFromThread) return;
    params.set('listing', listingIdFromThread);
    navigate(`${location.pathname}?${params.toString()}`, { replace: true });
  }, [listingId, listingIdFromThread, userId, location.pathname, location.search, navigate]);

  const inferredLandlordTeamId = useMemo(() => {
    if (!isLandlord || !thread.length) return null;
    for (let i = thread.length - 1; i >= 0; i--) {
      if (thread[i].team_id != null) return String(thread[i].team_id);
    }
    return null;
  }, [isLandlord, thread]);

  /** Persist ?team= for merged roommate threads so the sidebar stays in sync. */
  useEffect(() => {
    if (!isLandlord || teamThreadParam || !inferredLandlordTeamId || !userId) return;
    const params = new URLSearchParams(location.search);
    if (params.get('team') === inferredLandlordTeamId) return;
    params.set('team', inferredLandlordTeamId);
    navigate(`${location.pathname}?${params.toString()}`, { replace: true });
  }, [
    isLandlord,
    teamThreadParam,
    inferredLandlordTeamId,
    userId,
    location.pathname,
    location.search,
    navigate,
  ]);

  const loadConversations = useCallback(async () => {
    if (myId == null) return;
    setLoadingList(true);
    try {
      const data = await fetchConversations({ archived: inboxTab === 'archived' });
      setConversations(Array.isArray(data) ? data : []);
    } catch {
      setConversations([]);
    } finally {
      setLoadingList(false);
    }
  }, [myId, inboxTab]);

  useEffect(() => {
    if (myId == null) {
      const ret = `${location.pathname}${location.search || ''}`;
      navigate('/login', { replace: true, state: { from: ret } });
      return;
    }
    loadConversations();
  }, [myId, navigate, loadConversations, location.pathname, location.search, inboxTab]);

  // Fetch landlord's own phone number so they can share it via quick chip
  useEffect(() => {
    if (!isLandlord) return;
    fetchMyProfile().then((p) => setMyPhone(p?.phone || null)).catch(() => {});
  }, [isLandlord]);

  useEffect(() => {
    if (myId == null || !otherId || !Number.isFinite(otherId)) {
      setThread([]);
      return;
    }
    if (Number(otherId) === Number(myId)) {
      navigate('/messages', { replace: true });
      return;
    }
    let cancelled = false;
    (async () => {
      setLoadingThread(true);
      setError('');
      try {
        const data = await fetchMessageThread(otherId, threadFetchOpts);
        if (!cancelled) setThread(Array.isArray(data) ? data : []);
      } catch (e) {
        if (!cancelled) {
          setError(e.message);
          setThread([]);
        }
      } finally {
        if (!cancelled) setLoadingThread(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [myId, otherId, navigate, threadFetchOpts]);

  /** Real-time: listen for socket-pushed events and refresh accordingly. Polling kept as fallback. */
  useEffect(() => {
    if (myId == null || !otherId || !Number.isFinite(otherId)) return;
    if (Number(otherId) === Number(myId)) return;

    let cancelled = false;
    const threadSig = (arr) => (Array.isArray(arr) ? arr.map((m) => m.id).join(',') : '');

    const refreshThread = async () => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      try {
        const data = await fetchMessageThread(otherId, threadFetchOpts);
        if (cancelled) return;
        const next = Array.isArray(data) ? data : [];
        setThread((prev) => (threadSig(prev) === threadSig(next) ? prev : next));
      } catch {
        /* keep current messages on transient errors */
      }
    };

    // Socket-based real-time updates (preferred)
    const onNewMsg = (e) => {
      const { from } = e.detail || {};
      if (Number(from) === Number(otherId)) {
        refreshThread();
        loadConversations();
      }
    };
    const onConvUpdate = () => loadConversations();
    window.addEventListener('studentconnect-new-message', onNewMsg);
    window.addEventListener('studentconnect-conversations-update', onConvUpdate);

    // Polling fallback (every 8s instead of 4s since socket handles most updates)
    const interval = setInterval(refreshThread, 8000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshThread();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      cancelled = true;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('studentconnect-new-message', onNewMsg);
      window.removeEventListener('studentconnect-conversations-update', onConvUpdate);
    };
  }, [myId, otherId, threadFetchOpts, loadConversations]);

  /** Typing indicator: listen for peer typing events. */
  useEffect(() => {
    if (!otherId || !Number.isFinite(otherId)) return;
    let clearTimer = null;

    const onTyping = (e) => {
      if (Number(e.detail?.from) !== Number(otherId)) return;
      setIsPeerTyping(true);
      clearTimeout(clearTimer);
      // Auto-clear after 4 s in case stop event is missed
      clearTimer = setTimeout(() => setIsPeerTyping(false), 4000);
    };
    const onStopped = (e) => {
      if (Number(e.detail?.from) !== Number(otherId)) return;
      clearTimeout(clearTimer);
      setIsPeerTyping(false);
    };

    window.addEventListener('studentconnect-peer-typing', onTyping);
    window.addEventListener('studentconnect-peer-stopped-typing', onStopped);
    return () => {
      clearTimeout(clearTimer);
      window.removeEventListener('studentconnect-peer-typing', onTyping);
      window.removeEventListener('studentconnect-peer-stopped-typing', onStopped);
    };
  }, [otherId]);

  /** Read receipts: mark sent messages as read when peer opens thread. */
  useEffect(() => {
    const onRead = (e) => {
      const { readBy, messageIds } = e.detail || {};
      if (!readBy || !Array.isArray(messageIds) || messageIds.length === 0) return;
      if (Number(readBy) !== Number(otherId)) return;
      const idSet = new Set(messageIds.map(Number));
      setThread((prev) =>
        prev.map((m) => (idSet.has(Number(m.id)) ? { ...m, is_read: true } : m))
      );
    };
    window.addEventListener('studentconnect-messages-read', onRead);
    return () => window.removeEventListener('studentconnect-messages-read', onRead);
  }, [otherId]);

  /** Reset typing state and fill-in panel when switching conversations. */
  useEffect(() => {
    setIsPeerTyping(false);
    setActiveFillIn(null);
    isTypingRef.current = false;
    clearTimeout(typingTimeoutRef.current);
    if (otherId && Number.isFinite(otherId)) {
      const sock = getSocket();
      if (sock?.connected) sock.emit('typing_stop', { toUserId: otherId });
    }
  }, [otherId]);

  useEffect(() => {
    if (!effectiveListingId) {
      setListing(null);
      return;
    }
    let cancelled = false;
    fetch(apiUrl(`/api/listings/${effectiveListingId}`))
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled && data?.title) setListing(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [effectiveListingId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [thread, loadingThread]);

  const landlordLabel =
    !isLandlord &&
    listing &&
    otherId &&
    Number(listing.owner_id) === Number(otherId) &&
    listing.owner_full_name
      ? String(listing.owner_full_name).trim()
      : null;

  const resolvePeerName = useCallback(
    (id) => {
      const row = conversations.find((x) => Number(x.other_user_id) === Number(id));
      if (row?.other_user_name) return row.other_user_name;
      if (Number(id) === Number(otherId)) {
        if (seedPeerName) return seedPeerName;
        if (landlordLabel) return landlordLabel;
      }
      return t('messages.peerFallback', { id });
    },
    [conversations, otherId, seedPeerName, landlordLabel, t]
  );

  const emitTyping = useCallback((typing) => {
    if (!otherId || !Number.isFinite(otherId)) return;
    const sock = getSocket();
    if (!sock?.connected) return;
    sock.emit(typing ? 'typing_start' : 'typing_stop', { toUserId: otherId });
  }, [otherId]);

  const handleUseTemplate = useCallback(async (text) => {
    if (!otherId || myId == null || sending) return;
    clearTimeout(typingTimeoutRef.current);
    isTypingRef.current = false;
    emitTyping(false);
    setSending(true);
    setError('');
    try {
      await sendChatMessage({
        receiver_id: otherId,
        listing_id: effectiveListingId || undefined,
        content: text,
        as_team: sendAsTeam,
      });
      const data = await fetchMessageThread(otherId, threadFetchOpts);
      setThread(Array.isArray(data) ? data : []);
      await loadConversations();
    } catch (e) {
      setError(e.message);
    } finally {
      setSending(false);
    }
  }, [otherId, myId, sending, emitTyping, threadFetchOpts, loadConversations, effectiveListingId, sendAsTeam]);

  const handleDraftChange = useCallback((e) => {
    setDraft(e.target.value);
    if (!isTypingRef.current) {
      isTypingRef.current = true;
      emitTyping(true);
    }
    clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      isTypingRef.current = false;
      emitTyping(false);
    }, 2500);
  }, [emitTyping]);

  const handleSend = async (e) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || !otherId || myId == null) return;
    // Stop typing indicator before sending
    clearTimeout(typingTimeoutRef.current);
    isTypingRef.current = false;
    emitTyping(false);
    setSending(true);
    setError('');
    try {
      const receiverId = isLandlord
        ? pickLandlordReplyRecipient(thread, myId, otherId)
        : otherId;
      await sendChatMessage({
        receiver_id: receiverId,
        listing_id: effectiveListingId || undefined,
        content: text,
        as_team: sendAsTeam,
      });
      setDraft('');
      const data = await fetchMessageThread(otherId, threadFetchOpts);
      setThread(Array.isArray(data) ? data : []);
      await loadConversations();
    } catch (e) {
      setError(e.message);
    } finally {
      setSending(false);
    }
  };

  const handleInviteTeam = async () => {
    if (!otherId || myId == null) return;
    setInvitingTeam(true);
    setError('');
    try {
      await inviteToTeam(otherId);
      notifyTeamUpdated();
      await refreshTeam();
      const data = await fetchMessageThread(otherId, threadFetchOpts);
      setThread(Array.isArray(data) ? data : []);
      await loadConversations();
    } catch (e) {
      setError(e.message);
    } finally {
      setInvitingTeam(false);
    }
  };

  const handleJoinTeam = async (invitationId) => {
    if (!otherId || invitationId == null) return;
    setJoiningInvitationId(invitationId);
    setError('');
    try {
      await acceptTeamInvitation(invitationId);
      notifyTeamUpdated();
      await refreshTeam();
      const data = await fetchMessageThread(otherId, threadFetchOpts);
      setThread(Array.isArray(data) ? data : []);
      await loadConversations();
    } catch (e) {
      setError(e.message);
    } finally {
      setJoiningInvitationId(null);
    }
  };

  const handleDeclineTeam = async (invitationId) => {
    if (!otherId || invitationId == null) return;
    setDecliningInvitationId(invitationId);
    setError('');
    try {
      await declineTeamInvitation(invitationId);
      const data = await fetchMessageThread(otherId, threadFetchOpts);
      setThread(Array.isArray(data) ? data : []);
      await loadConversations();
    } catch (e) {
      setError(e.message);
    } finally {
      setDecliningInvitationId(null);
    }
  };

  const handleArchiveToggle = useCallback(
    async (targetOtherId, threadTeamId, currentlyArchived, convListingId = null) => {
      if (archiving) return;
      setArchiving(true);
      try {
        const tid = threadTeamId != null ? Number(threadTeamId) : null;
        const lid = convListingId != null ? Number(convListingId) : null;
        if (currentlyArchived) {
          await unarchiveConversation(targetOtherId, tid, lid);
        } else {
          await archiveConversation(targetOtherId, tid, lid);
          if (Number(targetOtherId) === Number(otherId)) navigate('/messages');
        }
        await loadConversations();
      } catch (e) {
        setError(e.message);
      } finally {
        setArchiving(false);
      }
    },
    [archiving, otherId, navigate, loadConversations]
  );

  if (myId == null) return null;

  const showThread = Boolean(userId && Number.isFinite(otherId));
  const activeConvo = conversations.find((x) => {
    if (Number(x.other_user_id) !== Number(otherId)) return false;
    const rowTeam = x.thread_team_id != null ? String(x.thread_team_id) : '';
    const urlTeam = teamThreadParam || '';
    if (x.thread_team_id == null) return !urlTeam;
    return urlTeam ? rowTeam === urlTeam : true;
  });
  const peerName = showThread
    ? activeConvo?.other_user_name || resolvePeerName(otherId)
    : '';

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 md:py-10 pb-24 min-h-[calc(100vh-5rem)]">
      <h1 className="text-3xl font-black text-slate-900 tracking-tight mb-6 md:mb-8">{t('messages.title')}</h1>

      <div
        className={`grid gap-6 md:gap-8 ${showThread ? 'md:grid-cols-5' : 'md:grid-cols-1 max-w-xl'}`}
      >
        <div className={`${showThread ? 'md:col-span-2' : ''} ${showThread ? 'hidden md:block' : ''}`}>
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
            {/* Inbox / Archived tabs */}
            <div className="flex border-b border-slate-100">
              {[['inbox', t('messages.conversations')], ['archived', 'Archived']].map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => { setInboxTab(tab); navigate('/messages'); }}
                  className={`flex-1 py-3 text-xs font-bold uppercase tracking-wider transition-colors ${
                    inboxTab === tab
                      ? 'text-blue-600 border-b-2 border-blue-600 bg-white'
                      : 'text-slate-400 hover:text-slate-600 bg-slate-50/80'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {loadingList ? (
              <div className="p-6 space-y-3 animate-pulse">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-14 bg-slate-100 rounded-xl" />
                ))}
              </div>
            ) : conversations.length === 0 ? (
              <p className="p-6 text-slate-500 font-medium text-sm">
                {inboxTab === 'archived' ? 'No archived conversations.' : t('messages.emptyList')}
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 max-h-[70vh] overflow-y-auto">
                {conversations.map((c) => {
                  const rowTeam = c.thread_team_id != null ? String(c.thread_team_id) : '';
                  const urlTeam = teamThreadParam || '';
                  const rowListing = c.listing_id != null ? String(c.listing_id) : '';
                  const urlListing = listingId || '';
                  const active =
                    Number(c.other_user_id) === Number(otherId) &&
                    (c.thread_team_id == null ? !urlTeam : urlTeam ? rowTeam === urlTeam : true) &&
                    rowListing === urlListing;
                  const unread = c.unread_for_me;
                  const convKey =
                    c.thread_team_id != null
                      ? `team-${c.thread_team_id}-listing-${c.listing_id ?? 0}`
                      : `user-${c.other_user_id}-listing-${c.listing_id ?? 0}`;
                  const toPathParams = new URLSearchParams();
                  if (c.thread_team_id != null) toPathParams.set('team', String(c.thread_team_id));
                  if (c.listing_id != null) toPathParams.set('listing', String(c.listing_id));
                  const toPathQs = toPathParams.toString();
                  const toPath = `/messages/${c.other_user_id}${toPathQs ? `?${toPathQs}` : ''}`;
                  return (
                    <li key={convKey} className="group relative">
                      <Link
                        to={toPath}
                        className={`flex flex-col gap-0.5 px-4 py-3 pr-10 transition-colors ${
                          active ? 'bg-blue-50/80' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {onlineUsers.has(Number(c.other_user_id)) && (
                              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                            )}
                            <span className={`font-bold truncate ${unread ? 'text-slate-900' : 'text-slate-700'}`}>
                              {c.other_user_name}
                            </span>
                            {c.thread_team_id != null && (
                              <span className="shrink-0 inline-flex items-center px-1.5 py-0.5 rounded-full bg-violet-600 text-white text-[9px] font-black uppercase tracking-wider">
                                {t('messages.teamPill')}
                              </span>
                            )}
                          </div>
                          {c.last_message_time && (
                            <span className="text-xs text-slate-400 shrink-0 font-medium">
                              {new Date(c.last_message_time).toLocaleDateString(undefined, {
                                month: 'short',
                                day: 'numeric',
                              })}
                            </span>
                          )}
                        </div>
                        {c.listing_title && (
                          <p className="text-xs text-violet-600 font-medium truncate">
                            {c.listing_title}
                          </p>
                        )}
                        <p className={`text-sm truncate ${unread ? 'text-slate-700 font-medium' : 'text-slate-500'}`}>
                          {c.last_message_content}
                        </p>
                      </Link>
                      {/* Archive / Unarchive button — appears on hover */}
                      <button
                        type="button"
                        title={c.is_archived ? 'Move to Inbox' : 'Archive'}
                        disabled={archiving}
                        onClick={() => handleArchiveToggle(c.other_user_id, c.thread_team_id, c.is_archived, c.listing_id)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 disabled:pointer-events-none"
                      >
                        {c.is_archived ? (
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                          </svg>
                        ) : (
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
                          </svg>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        {showThread && (
          <>
            <div className="md:hidden mb-2">
              <button
                type="button"
                onClick={() => navigate('/messages')}
                className="text-sm font-bold text-blue-600 hover:text-blue-700"
              >
                ← {t('messages.backToList')}
              </button>
            </div>

            <div className="md:col-span-3 flex flex-col bg-white rounded-2xl border border-slate-100 shadow-sm min-h-[420px] md:min-h-[560px] max-h-[75vh]">
              <div className="px-4 py-4 border-b border-slate-100 flex flex-col gap-2 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {onlineUsers.has(Number(otherId)) && (
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0 shadow-sm shadow-emerald-400/50" title="Online" />
                    )}
                    <h2 className="text-lg font-black text-slate-900 truncate">{peerName}</h2>
                    {activeConvo?.thread_team_id != null && (
                      <span className="shrink-0 inline-flex items-center px-2 py-0.5 rounded-full bg-violet-600 text-white text-[10px] font-black uppercase tracking-wider">
                        {t('messages.teamPill')}
                      </span>
                    )}
                  </div>
                  <div className="hidden md:flex items-center gap-2 shrink-0">
                    {activeConvo && (
                      <button
                        type="button"
                        title={activeConvo.is_archived ? 'Move to Inbox' : 'Archive conversation'}
                        disabled={archiving}
                        onClick={() => handleArchiveToggle(otherId, activeConvo.thread_team_id, activeConvo.is_archived, activeConvo.listing_id)}
                        className="flex items-center gap-1.5 text-xs font-bold text-slate-400 hover:text-slate-600 px-2 py-1.5 rounded-lg hover:bg-slate-100 transition-colors disabled:opacity-50"
                      >
                        {activeConvo.is_archived ? (
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" /></svg>
                        ) : (
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" /></svg>
                        )}
                        {activeConvo.is_archived ? 'Unarchive' : 'Archive'}
                      </button>
                    )}
                    <Link
                      to="/messages"
                      className="text-sm font-bold text-slate-400 hover:text-slate-600"
                    >
                      {t('messages.closeThread')}
                    </Link>
                  </div>
                </div>
                {isPeerTyping && (
                  <p className="text-xs font-semibold text-slate-400 italic">{peerName} is typing…</p>
                )}
                {listing?.title && (
                  <Link
                    to={`/listing/${listing.id}`}
                    className="text-xs font-semibold text-blue-600 hover:text-blue-700 truncate"
                  >
                    {t('messages.aboutListing')}: {listing.title}
                  </Link>
                )}
              </div>

              {error && (
                <div className="mx-4 mt-3 text-sm font-bold text-red-600 bg-red-50 border border-red-100 rounded-xl px-4 py-3">
                  {error}
                </div>
              )}

              <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
                {loadingThread ? (
                  <div className="space-y-3 animate-pulse">
                    {[1, 2, 3, 4].map((i) => (
                      <div key={i} className={`h-12 rounded-2xl max-w-[85%] ${i % 2 ? 'ml-auto bg-blue-100' : 'bg-slate-100'}`} />
                    ))}
                  </div>
                ) : thread.length === 0 ? (
                  <p className="text-center text-slate-500 font-medium py-12 text-sm">{t('messages.noMessagesYet')}</p>
                ) : (
                  thread.map((msg) => {
                    const mine = Number(msg.sender_id) === Number(myId);
                    const mt = msg.message_type || 'text';

                    if (mt === 'team_system') {
                      return (
                        <div key={msg.id} className="flex justify-center">
                          <div className="max-w-[92%] rounded-2xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 shadow-sm">
                            <p className="text-sm font-medium text-emerald-900 text-center whitespace-pre-wrap break-words">
                              {msg.content}
                            </p>
                            <p className="text-[10px] mt-2 font-semibold text-emerald-700/80 text-center">
                              {new Date(msg.timestamp).toLocaleString(undefined, {
                                dateStyle: 'short',
                                timeStyle: 'short',
                              })}
                            </p>
                          </div>
                        </div>
                      );
                    }

                    if (mt === 'team_invite') {
                      const meta = parseMessageMetadata(msg);
                      const invId = meta?.invitation_id;
                      const st = msg.invitation_status || 'unknown';
                      const pending = st === 'pending';
                      const imInvitee = pending && !mine && Number(msg.receiver_id) === Number(myId);
                      const joining = joiningInvitationId != null && Number(joiningInvitationId) === Number(invId);

                      return (
                        <div key={msg.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                          <div
                            className={`max-w-[85%] rounded-2xl px-4 py-3 shadow-sm border ${
                              mine
                                ? 'bg-violet-600 text-white border-violet-500 rounded-br-md'
                                : 'bg-violet-50 text-violet-950 border-violet-200 rounded-bl-md'
                            }`}
                          >
                            {!mine && (
                              <p className="text-xs font-bold text-violet-600/90 mb-1">{msg.sender_name}</p>
                            )}
                            <p className="text-sm font-semibold whitespace-pre-wrap break-words">{msg.content}</p>
                            {mine && pending && (
                              <p className={`text-xs mt-2 font-semibold ${mine ? 'text-violet-100' : 'text-violet-700'}`}>
                                {t('messages.teamInviteWait')}
                              </p>
                            )}
                            {!mine && pending && (
                              <p className="text-xs mt-2 font-medium text-violet-800">{t('messages.teamInviteAcceptHint')}</p>
                            )}
                            {imInvitee && pending && invId != null && (
                              <div className="mt-3 flex gap-2">
                                <button
                                  type="button"
                                  disabled={joining || decliningInvitationId != null}
                                  onClick={() => handleJoinTeam(invId)}
                                  className="flex-1 rounded-xl bg-violet-700 text-white text-sm font-black py-2.5 hover:bg-violet-800 disabled:opacity-50 disabled:pointer-events-none transition-colors"
                                >
                                  {joining ? t('messages.joiningTeam') : t('messages.joinTeam')}
                                </button>
                                <button
                                  type="button"
                                  disabled={decliningInvitationId != null || joining}
                                  onClick={() => handleDeclineTeam(invId)}
                                  className="flex-1 rounded-xl bg-slate-200 text-slate-700 text-sm font-black py-2.5 hover:bg-slate-300 disabled:opacity-50 disabled:pointer-events-none transition-colors"
                                >
                                  {decliningInvitationId != null && Number(decliningInvitationId) === Number(invId)
                                    ? t('team.declining')
                                    : t('team.decline')}
                                </button>
                              </div>
                            )}
                            {st === 'accepted' && (
                              <p className={`text-xs mt-2 font-bold ${mine ? 'text-violet-100' : 'text-violet-700'}`}>
                                {t('messages.teamInviteComplete')}
                              </p>
                            )}
                            <p
                              className={`text-[10px] mt-2 font-semibold ${mine ? 'text-violet-200' : 'text-violet-400'}`}
                            >
                              {new Date(msg.timestamp).toLocaleString(undefined, {
                                dateStyle: 'short',
                                timeStyle: 'short',
                              })}
                            </p>
                          </div>
                        </div>
                      );
                    }

                    const isListingTeamMsg =
                      (msg.message_type || 'text') === 'text' &&
                      msg.listing_id != null &&
                      msg.team_id != null;
                    return (
                      <div key={msg.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                        <div
                          className={`max-w-[85%] rounded-2xl px-4 py-2.5 shadow-sm ${
                            mine
                              ? 'bg-blue-600 text-white rounded-br-md'
                              : 'bg-slate-100 text-slate-800 rounded-bl-md'
                          }`}
                        >
                          {!mine && (
                            <p className="text-xs font-bold text-slate-500 mb-1">{msg.sender_name}</p>
                          )}
                          {isListingTeamMsg && (
                            <p
                              className={`text-[10px] font-black uppercase tracking-wide mb-1 ${
                                mine ? 'text-blue-100' : 'text-violet-700'
                              }`}
                            >
                              {msg.team_pair_label
                                ? t('messages.teamMessageBadge', { names: msg.team_pair_label })
                                : t('messages.teamMessageBadgeShort')}
                            </p>
                          )}
                          <p className="text-sm font-medium whitespace-pre-wrap break-words">{msg.content}</p>
                          <div className={`flex items-center gap-1 mt-1 ${mine ? 'justify-end' : 'justify-start'}`}>
                            <p
                              className={`text-[10px] font-semibold ${mine ? 'text-blue-100' : 'text-slate-400'}`}
                            >
                              {new Date(msg.timestamp).toLocaleString(undefined, {
                                dateStyle: 'short',
                                timeStyle: 'short',
                              })}
                            </p>
                            {mine && (
                              <span
                                className={`text-[10px] font-bold ${msg.is_read ? 'text-emerald-300' : 'text-blue-200'}`}
                                title={msg.is_read ? 'Read' : 'Sent'}
                              >
                                {msg.is_read ? '✓✓' : '✓'}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </div>

              <div className="shrink-0 border-t border-slate-100">
                {isStudentDm && (
                  <div className="px-4 pt-3 flex flex-col gap-2">
                    <button
                      type="button"
                      disabled={invitingTeam || !otherId || Boolean(team?.maxed)}
                      onClick={handleInviteTeam}
                      className="w-full sm:w-auto px-4 py-2.5 rounded-xl border-2 border-violet-200 bg-violet-50 text-violet-900 text-sm font-black hover:bg-violet-100 disabled:opacity-50 disabled:pointer-events-none transition-colors"
                    >
                      {invitingTeam ? t('messages.invitingTeam') : t('messages.inviteToTeam')}
                    </button>
                    {team && (
                      <button
                        type="button"
                        disabled={leavingTeam}
                        onClick={handleLeaveTeam}
                        className="w-full sm:w-auto px-4 py-2.5 rounded-xl border-2 border-red-200 bg-red-50 text-red-700 text-sm font-black hover:bg-red-100 disabled:opacity-50 disabled:pointer-events-none transition-colors"
                      >
                        {leavingTeam ? 'Leaving…' : '🚪 Leave Team'}
                      </button>
                    )}
                  </div>
                )}
                {isStudentDm && (
                  <div className="px-4 pt-3 pb-1">
                    <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-1 -mx-1 px-1">
                      {STUDENT_DM_TEMPLATES.map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          disabled={sending}
                          onClick={() => handleUseTemplate(tpl.text)}
                          className="shrink-0 px-3 py-1.5 rounded-full border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:border-blue-400 hover:text-blue-700 hover:bg-blue-50 disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap shadow-sm"
                        >
                          {tpl.text}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {/* Landlord templates + phone chip */}
                {isLandlord && (
                  <div className="px-4 pt-3 pb-1">
                    <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-1 -mx-1 px-1">
                      {/* Phone quick-share chip */}
                      {myPhone ? (
                        <button
                          type="button"
                          disabled={sending}
                          onClick={() => handleUseTemplate(`My phone number: ${myPhone}`)}
                          className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 hover:border-emerald-400 disabled:opacity-40 disabled:pointer-events-none transition-colors shadow-sm whitespace-nowrap"
                        >
                          <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                          </svg>
                          Share my number ({myPhone})
                        </button>
                      ) : (
                        <a
                          href="/settings"
                          className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-dashed border-slate-300 text-slate-400 text-xs font-semibold hover:text-blue-600 hover:border-blue-300 transition-colors whitespace-nowrap"
                        >
                          + Add phone number
                        </a>
                      )}
                      {/* Direct-send reply chips */}
                      {LANDLORD_REPLY_TEMPLATES.filter((t) => !t.slot).map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          disabled={sending}
                          onClick={() => handleUseTemplate(tpl.text)}
                          className="shrink-0 px-3 py-1.5 rounded-full border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:border-blue-400 hover:text-blue-700 hover:bg-blue-50 disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap shadow-sm"
                        >
                          {tpl.text}
                        </button>
                      ))}
                      {/* Fill-in chips */}
                      {LANDLORD_REPLY_TEMPLATES.filter((t) => t.slot).map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          disabled={sending}
                          onClick={() => setActiveFillIn(activeFillIn?.template.id === tpl.id ? null : { template: tpl, value: '' })}
                          className={`shrink-0 px-3 py-1.5 rounded-full border text-xs font-semibold transition-colors whitespace-nowrap shadow-sm disabled:opacity-40 disabled:pointer-events-none ${
                            activeFillIn?.template.id === tpl.id
                              ? 'border-blue-400 bg-blue-50 text-blue-700'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-blue-400 hover:text-blue-700 hover:bg-blue-50'
                          }`}
                        >
                          {tpl.prefix.trim()}{tpl.slot === 'date' ? ' 📅' : tpl.slot === 'number' ? ' #' : ' …'}
                        </button>
                      ))}
                    </div>
                    {/* Fill-in input row (shared activeFillIn state) */}
                    {activeFillIn && (
                      <div className="mt-2 flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-500 shrink-0">{activeFillIn.template.prefix}</span>
                        <input
                          autoFocus
                          type={activeFillIn.template.inputType}
                          placeholder={activeFillIn.template.placeholder}
                          value={activeFillIn.value}
                          onChange={(e) => setActiveFillIn({ ...activeFillIn, value: e.target.value })}
                          className="flex-1 min-w-0 bg-white border border-blue-300 rounded-xl px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                        />
                        {activeFillIn.template.suffix && (
                          <span className="text-xs font-semibold text-slate-500 shrink-0">{activeFillIn.template.suffix}</span>
                        )}
                        <button
                          type="button"
                          disabled={!activeFillIn.value.trim() || sending}
                          onClick={() => {
                            const text = `${activeFillIn.template.prefix}${activeFillIn.value.trim()}${activeFillIn.template.suffix}`;
                            handleUseTemplate(text);
                            setActiveFillIn(null);
                          }}
                          className="shrink-0 px-3 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                        >
                          Send
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Non-leader team member viewing a landlord thread */}
                {isStudent && !isStudentDm && effectiveListingId && !isTeamLeader && (
                  <div className="px-4 py-3 text-center">
                    <p className="text-xs text-slate-500 font-medium">
                      Only the team leader can send messages to the landlord. You can view this conversation.
                    </p>
                  </div>
                )}

                {/* Team-mode indicator pill for student-to-landlord threads */}
                {sendAsTeam && (
                  <div className="px-4 pt-3">
                    <div className="flex flex-wrap items-center gap-2 bg-violet-50 border border-violet-200 rounded-xl px-3 py-2">
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-violet-600 text-white text-[10px] font-black uppercase tracking-wider">
                        {t('messages.teamPill')}
                      </span>
                      <span className="text-xs font-bold text-violet-900 truncate">
                        {t('messages.sendingAsTeam')}
                        {teamNames ? ` · ${teamNames}` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const params = new URLSearchParams(location.search);
                          params.delete('as_team');
                          const qs = params.toString();
                          navigate(`${location.pathname}${qs ? `?${qs}` : ''}`, { replace: true });
                        }}
                        className="ml-auto text-[11px] font-bold text-violet-700 hover:text-violet-900 underline"
                      >
                        {t('messages.sendAsSelfSwitch')}
                      </button>
                    </div>
                  </div>
                )}

                {/* Student → Landlord: fill-in template chips (leader only) */}
                {isStudent && !isStudentDm && effectiveListingId && isTeamLeader && (
                  <div className="px-4 pt-2 pb-1">
                    <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-1 -mx-1 px-1">
                      {LANDLORD_MSG_TEMPLATES.map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          disabled={sending}
                          onClick={() => setActiveFillIn(activeFillIn?.template.id === tpl.id ? null : { template: tpl, value: '' })}
                          className={`shrink-0 px-3 py-1.5 rounded-full border text-xs font-semibold transition-colors whitespace-nowrap shadow-sm disabled:opacity-40 disabled:pointer-events-none ${
                            activeFillIn?.template.id === tpl.id
                              ? 'border-blue-400 bg-blue-50 text-blue-700'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-blue-400 hover:text-blue-700 hover:bg-blue-50'
                          }`}
                        >
                          {tpl.prefix.trim()}{tpl.slot === 'date' ? ' 📅' : tpl.slot === 'number' ? ' #' : ' …'}
                        </button>
                      ))}
                    </div>
                    {activeFillIn && (
                      <div className="mt-2 flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-500 shrink-0">{activeFillIn.template.prefix}</span>
                        <input
                          autoFocus
                          type={activeFillIn.template.inputType}
                          placeholder={activeFillIn.template.placeholder}
                          value={activeFillIn.value}
                          onChange={(e) => setActiveFillIn({ ...activeFillIn, value: e.target.value })}
                          className="flex-1 min-w-0 bg-white border border-blue-300 rounded-xl px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                        />
                        {activeFillIn.template.suffix && (
                          <span className="text-xs font-semibold text-slate-500 shrink-0">{activeFillIn.template.suffix}</span>
                        )}
                        <button
                          type="button"
                          disabled={!activeFillIn.value.trim() || sending}
                          onClick={() => {
                            const text = `${activeFillIn.template.prefix}${activeFillIn.value.trim()}${activeFillIn.template.suffix}`;
                            handleUseTemplate(text);
                            setActiveFillIn(null);
                          }}
                          className="shrink-0 px-3 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                        >
                          Send
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {(isStudentDm || isStudentLandlordThread || isLandlord) ? (
                  /* No free-text — templates/chips only */
                  <div className="px-4 py-4">
                    <p className="text-xs text-slate-400 font-medium text-center">
                      {isStudentDm
                        ? 'Use the quick replies above to start the conversation.'
                        : isStudentLandlordThread && !isTeamLeader
                          ? 'You are viewing this conversation as a team member.'
                          : 'Select a message template above to send a reply.'}
                    </p>
                  </div>
                ) : (
                  <form onSubmit={handleSend} className="p-4 flex gap-2">
                    <textarea
                      value={draft}
                      onChange={handleDraftChange}
                      onBlur={() => {
                        if (isTypingRef.current) {
                          isTypingRef.current = false;
                          clearTimeout(typingTimeoutRef.current);
                          emitTyping(false);
                        }
                      }}
                      placeholder={t('messages.placeholder')}
                      rows={2}
                      className="flex-1 resize-none bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm font-medium text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                      disabled={sending}
                    />
                    <button
                      type="submit"
                      disabled={sending || !draft.trim()}
                      className="self-end px-5 py-3 rounded-xl bg-blue-600 text-white text-sm font-bold shadow-md shadow-blue-500/25 hover:bg-blue-700 disabled:opacity-50 disabled:pointer-events-none transition-all"
                    >
                      {sending ? t('messages.sending') : t('messages.send')}
                    </button>
                  </form>
                )}
              </div>
            </div>
          </>
        )}

        {!showThread && (
          <div className="md:max-w-xl bg-slate-50/80 rounded-2xl border border-dashed border-slate-200 p-8 text-center">
            <p className="text-slate-600 font-medium">{t('messages.pickOrStart')}</p>
          </div>
        )}
      </div>
    </div>
  );
}
