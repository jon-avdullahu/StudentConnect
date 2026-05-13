/**
 * Base URL for the StudentConnect API.
 * - In development the Vite dev server proxies /api and /uploads, so an empty
 *   string is correct.
 * - In production the client is hosted on a different origin than the API, so
 *   set `VITE_API_URL` (e.g. https://studentconnect-api.onrender.com) at build time.
 */
export const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

/** Build a fully-qualified URL for any API path (handles both dev and prod). */
export function apiUrl(path) {
  if (!path) return API_BASE;
  return `${API_BASE}${path.startsWith('/') ? '' : '/'}${path}`;
}

/**
 * Resolve a photo/asset URL returned by the API.
 * Server-stored photos look like "/uploads/123-456.png". In production those
 * live on the API origin, not the client origin, so we prefix them.
 * Absolute URLs (https://...) are returned unchanged.
 */
export function assetUrl(url) {
  if (!url) return url;
  if (/^https?:\/\//i.test(url)) return url;
  return `${API_BASE}${url.startsWith('/') ? '' : '/'}${url}`;
}

/** Read body as text, then JSON; clear errors when the server returns HTML or an empty body (e.g. wrong proxy target). */
export async function parseJsonResponse(res) {
  const text = await res.text();
  if (!res.ok) {
    let detail = '';
    if (text) {
      try {
        const j = JSON.parse(text);
        detail = typeof j.error === 'string' ? j.error : typeof j.message === 'string' ? j.message : '';
      } catch {
        detail = text.slice(0, 280).trim();
      }
    }
    if (detail) throw new Error(detail);
    if (res.status === 403) {
      throw new Error(
        'Server returned 403 with an empty body. Your API may be on a different port than the Vite proxy (check VITE_API_PROXY_TARGET). On macOS, port 5000 is often used by AirPlay Receiver.'
      );
    }
    throw new Error(`Request failed (HTTP ${res.status}).`);
  }
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('Server returned a non-JSON response.');
  }
}

export function getAuthHeaders(extra = {}) {
  const token = localStorage.getItem('token');
  const headers = { ...extra };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

export async function fetchConversations({ archived = false } = {}) {
  const qs = archived ? '?archived=true' : '';
  const res = await fetch(`${API_BASE}/api/messages${qs}`, { headers: getAuthHeaders() });
  return parseJsonResponse(res);
}

export async function archiveConversation(otherUserId, teamId = null, listingId = null) {
  const res = await fetch(`${API_BASE}/api/messages/archive`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ other_user_id: otherUserId, team_id: teamId, listing_id: listingId }),
  });
  return parseJsonResponse(res);
}

export async function unarchiveConversation(otherUserId, teamId = null, listingId = null) {
  const res = await fetch(`${API_BASE}/api/messages/archive`, {
    method: 'DELETE',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ other_user_id: otherUserId, team_id: teamId, listing_id: listingId }),
  });
  return parseJsonResponse(res);
}

export async function fetchMessageThread(chatUserId, { teamId, listingId } = {}) {
  const q = new URLSearchParams();
  if (teamId != null && teamId !== '') q.set('team', String(teamId));
  if (listingId != null && listingId !== '') q.set('listing', String(listingId));
  const qs = q.toString();
  const res = await fetch(`${API_BASE}/api/messages/${chatUserId}${qs ? `?${qs}` : ''}`, {
    headers: getAuthHeaders(),
  });
  return parseJsonResponse(res);
}

export async function sendChatMessage({ receiver_id, listing_id, content, as_team }) {
  const res = await fetch(`${API_BASE}/api/messages`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      receiver_id,
      listing_id: listing_id != null && listing_id !== '' ? listing_id : undefined,
      content,
      ...(as_team ? { as_team: true } : {}),
    }),
  });
  return parseJsonResponse(res);
}

export function notifyAuthUpdated() {
  window.dispatchEvent(new Event('studentconnect-auth'));
}

export function mergeStoredUser(partial) {
  try {
    const raw = localStorage.getItem('user');
    if (!raw) return;
    const u = JSON.parse(raw);
    Object.assign(u, partial);
    localStorage.setItem('user', JSON.stringify(u));
    notifyAuthUpdated();
  } catch {
    /* ignore */
  }
}

export async function fetchMyProfile() {
  const res = await fetch(`${API_BASE}/api/me/profile`, { headers: getAuthHeaders() });
  return parseJsonResponse(res);
}

export async function patchMyProfile(body) {
  const res = await fetch(`${API_BASE}/api/me/profile`, {
    method: 'PATCH',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
  });
  return parseJsonResponse(res);
}

export async function fetchStudents({ search = '' } = {}) {
  const q = new URLSearchParams();
  if (search) q.set('search', search);
  const res = await fetch(`${API_BASE}/api/students?${q}`, { headers: getAuthHeaders() });
  return parseJsonResponse(res);
}

export async function fetchStudentPublic(id) {
  const res = await fetch(`${API_BASE}/api/students/${id}`, { headers: getAuthHeaders() });
  return parseJsonResponse(res);
}

export async function fetchMyTeam() {
  const res = await fetch(`${API_BASE}/api/teams/mine`, { headers: getAuthHeaders() });
  return parseJsonResponse(res);
}

export async function inviteToTeam(peer_id) {
  const res = await fetch(`${API_BASE}/api/teams/invite`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ peer_id }),
  });
  return parseJsonResponse(res);
}

export async function acceptTeamInvitation(invitationId) {
  const res = await fetch(`${API_BASE}/api/teams/invitations/${invitationId}/accept`, {
    method: 'POST',
    headers: getAuthHeaders(),
  });
  return parseJsonResponse(res);
}

export async function declineTeamInvitation(invitationId) {
  const res = await fetch(`${API_BASE}/api/teams/invitations/${invitationId}/decline`, {
    method: 'POST',
    headers: getAuthHeaders(),
  });
  return parseJsonResponse(res);
}

export function notifyTeamUpdated() {
  window.dispatchEvent(new Event('studentconnect-team'));
}

export async function leaveTeam() {
  const res = await fetch(`${API_BASE}/api/teams/leave`, {
    method: 'POST',
    headers: getAuthHeaders(),
  });
  return parseJsonResponse(res);
}

export async function resendVerificationEmail(email) {
  const res = await fetch(`${API_BASE}/api/auth/resend-verification`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  return parseJsonResponse(res);
}

export async function forgotPassword(email) {
  const res = await fetch(`${API_BASE}/api/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  return parseJsonResponse(res);
}

export async function resetPassword(email, code, newPassword) {
  const res = await fetch(`${API_BASE}/api/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, code, newPassword }),
  });
  return parseJsonResponse(res);
}

// ── Team Management ────────────────────────────────────────────────────────────

export async function fetchTeamChat() {
  const res = await fetch(`${API_BASE}/api/teams/chat`, { headers: getAuthHeaders() });
  return parseJsonResponse(res);
}

export async function sendTeamMessage(content) {
  const res = await fetch(`${API_BASE}/api/teams/chat`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ content }),
  });
  return parseJsonResponse(res);
}

export async function removeTeamMember(userId) {
  const res = await fetch(`${API_BASE}/api/teams/members/${userId}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  return parseJsonResponse(res);
}

export async function searchStudentsForTeam(q) {
  const res = await fetch(`${API_BASE}/api/teams/search?q=${encodeURIComponent(q)}`, {
    headers: getAuthHeaders(),
  });
  return parseJsonResponse(res);
}

export async function fetchMyInvitations() {
  const res = await fetch(`${API_BASE}/api/teams/invitations`, { headers: getAuthHeaders() });
  return parseJsonResponse(res);
}

export async function directInviteToTeam(peerId) {
  const res = await fetch(`${API_BASE}/api/teams/direct-invite`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ peer_id: peerId }),
  });
  return parseJsonResponse(res);
}

export async function fetchTeamLandlordConvos() {
  const res = await fetch(`${API_BASE}/api/teams/landlord-convos`, { headers: getAuthHeaders() });
  return parseJsonResponse(res);
}

export async function acceptTeamInvitation(invitationId) {
  const res = await fetch(`${API_BASE}/api/teams/invitations/${invitationId}/accept`, {
    method: 'POST',
    headers: getAuthHeaders(),
  });
  return parseJsonResponse(res);
}

export async function declineTeamInvitation(invitationId) {
  const res = await fetch(`${API_BASE}/api/teams/invitations/${invitationId}/decline`, {
    method: 'POST',
    headers: getAuthHeaders(),
  });
  return parseJsonResponse(res);
}

export async function cancelTeamInvitation(invitationId) {
  const res = await fetch(`${API_BASE}/api/teams/invitations/${invitationId}/cancel`, {
    method: 'POST',
    headers: getAuthHeaders(),
  });
  return parseJsonResponse(res);
}

