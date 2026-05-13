const { pool } = require('../db');
const TeamModel = require('./teamModel');

/**
 * Messaging model.
 *
 * Conversations are split along two independent axes:
 *   - team_id IS NULL    → "solo" thread: just sender ↔ receiver
 *   - team_id IS NOT NULL → "team" thread: between a team's members (collectively)
 *                           and the counterparty (landlord)
 *
 * The same (student, landlord, listing) pair can therefore have *two* threads
 * — one private and one as a team representative — and each conversation cell
 * in the UI corresponds to one of them.
 */
class MessageModel {
  static async archiveConversation(userId, otherUserId, teamId = 0, listingId = 0) {
    await pool.query(
      `INSERT INTO archived_conversations (user_id, other_user_id, team_id, listing_id)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, other_user_id, team_id, listing_id) DO NOTHING`,
      [userId, otherUserId, teamId, listingId]
    );
  }

  static async unarchiveConversation(userId, otherUserId, teamId = 0, listingId = 0) {
    await pool.query(
      `DELETE FROM archived_conversations
       WHERE user_id = $1 AND other_user_id = $2 AND team_id = $3 AND listing_id = $4`,
      [userId, otherUserId, teamId, listingId]
    );
  }

  static async isArchived(userId, otherUserId, teamId = 0, listingId = 0) {
    const r = await pool.query(
      `SELECT 1 FROM archived_conversations
       WHERE user_id = $1 AND other_user_id = $2 AND team_id = $3 AND listing_id = $4`,
      [userId, otherUserId, teamId, listingId]
    );
    return r.rowCount > 0;
  }

  static async getArchivedKeys(userId) {
    const r = await pool.query(
      `SELECT other_user_id, team_id, listing_id FROM archived_conversations WHERE user_id = $1`,
      [userId]
    );
    return r.rows;
  }

  // ── Conversation list ──────────────────────────────────────────────────────

  static async getRecentConversations(userId, { archived = false } = {}) {
    const roleRes = await pool.query(
      `SELECT LOWER(TRIM(role)) AS role FROM users WHERE id = $1`,
      [userId]
    );
    if (roleRes.rows[0]?.role === 'landlord') {
      return MessageModel.getRecentConversationsForLandlord(userId, { archived });
    }

    // Solo (team_id IS NULL) — keyed by (other_user, listing)
    const soloResult = await pool.query(
      `
      WITH ranked AS (
        SELECT
          CASE WHEN sender_id = $1 THEN receiver_id ELSE sender_id END AS other_user_id,
          listing_id,
          id, content, timestamp, is_read, sender_id, receiver_id,
          ROW_NUMBER() OVER (
            PARTITION BY
              CASE WHEN sender_id = $1 THEN receiver_id ELSE sender_id END,
              COALESCE(listing_id, 0)
            ORDER BY timestamp DESC
          ) AS rn
        FROM messages
        WHERE (sender_id = $1 OR receiver_id = $1) AND team_id IS NULL
      )
      SELECT
        r.other_user_id,
        u.full_name AS other_user_name,
        r.listing_id,
        l.title AS listing_title,
        NULL::int AS thread_team_id,
        r.id AS last_message_id,
        r.content AS last_message_content,
        r.timestamp AS last_message_time,
        r.is_read,
        (r.sender_id <> $1 AND r.is_read = FALSE) AS unread_for_me
      FROM ranked r
      JOIN users u ON u.id = r.other_user_id
      LEFT JOIN listings l ON l.id = r.listing_id
      WHERE r.rn = 1
      `,
      [userId]
    );

    const byKey = new Map();
    for (const row of soloResult.rows) {
      const k = `${row.other_user_id}:${row.listing_id ?? 0}:0`;
      byKey.set(k, row);
    }

    // Team thread(s) — only if the student is currently on a team.
    // We list every (landlord, listing) the team has corresponded with, so a
    // teammate's outgoing message also surfaces in MY inbox.
    const teamRow = await TeamModel.getTeamForUser(userId);
    if (teamRow) {
      const memberRes = await pool.query(
        `SELECT user_id FROM team_members WHERE team_id = $1`,
        [teamRow.id]
      );
      const mids = memberRes.rows.map((r) => r.user_id);
      if (mids.length > 0) {
        const teamResult = await pool.query(
          `
          WITH ranked AS (
            SELECT
              CASE WHEN sender_id = ANY($2::int[]) THEN receiver_id ELSE sender_id END AS other_user_id,
              listing_id,
              id, content, timestamp, is_read, sender_id, receiver_id,
              ROW_NUMBER() OVER (
                PARTITION BY
                  CASE WHEN sender_id = ANY($2::int[]) THEN receiver_id ELSE sender_id END,
                  COALESCE(listing_id, 0)
                ORDER BY timestamp DESC
              ) AS rn
            FROM messages
            WHERE team_id = $1
              AND (sender_id = ANY($2::int[]) OR receiver_id = ANY($2::int[]))
          )
          SELECT
            r.other_user_id,
            u.full_name AS other_user_name,
            r.listing_id,
            l.title AS listing_title,
            $1::int AS thread_team_id,
            r.id AS last_message_id,
            r.content AS last_message_content,
            r.timestamp AS last_message_time,
            r.is_read,
            r.sender_id,
            r.receiver_id
          FROM ranked r
          JOIN users u ON u.id = r.other_user_id
          LEFT JOIN listings l ON l.id = r.listing_id
          WHERE r.rn = 1
          `,
          [teamRow.id, mids]
        );

        for (const row of teamResult.rows) {
          // Aggregate unread across the whole team thread (not just the last
          // message) so a teammate-received reply still flags my inbox.
          const unreadRes = await pool.query(
            `SELECT 1 FROM messages
             WHERE team_id = $1
               AND receiver_id = $2
               AND is_read = FALSE
               AND COALESCE(listing_id, 0) = $3
             LIMIT 1`,
            [teamRow.id, userId, row.listing_id ?? 0]
          );
          const k = `${row.other_user_id}:${row.listing_id ?? 0}:${row.thread_team_id}`;
          byKey.set(k, {
            other_user_id: row.other_user_id,
            other_user_name: row.other_user_name,
            listing_id: row.listing_id,
            listing_title: row.listing_title,
            thread_team_id: row.thread_team_id,
            last_message_id: row.last_message_id,
            last_message_content: row.last_message_content,
            last_message_time: row.last_message_time,
            is_read: Number(row.receiver_id) === Number(userId) ? row.is_read : true,
            unread_for_me: unreadRes.rowCount > 0,
          });
        }
      }
    }

    return MessageModel._applyArchiveFilter([...byKey.values()], userId, archived);
  }

  static async getRecentConversationsForLandlord(landlordId, { archived = false } = {}) {
    // Solo (team_id IS NULL) — keyed by (other_user, listing)
    const soloResult = await pool.query(
      `
      WITH ranked AS (
        SELECT
          CASE WHEN sender_id = $1 THEN receiver_id ELSE sender_id END AS other_user_id,
          listing_id,
          id, content, timestamp, is_read, sender_id, receiver_id,
          ROW_NUMBER() OVER (
            PARTITION BY
              CASE WHEN sender_id = $1 THEN receiver_id ELSE sender_id END,
              COALESCE(listing_id, 0)
            ORDER BY timestamp DESC
          ) AS rn
        FROM messages
        WHERE (sender_id = $1 OR receiver_id = $1) AND team_id IS NULL
      )
      SELECT
        r.other_user_id,
        u.full_name AS other_user_name,
        r.listing_id,
        l.title AS listing_title,
        NULL::int AS thread_team_id,
        r.id AS last_message_id,
        r.content AS last_message_content,
        r.timestamp AS last_message_time,
        r.is_read,
        r.sender_id,
        r.receiver_id,
        (r.sender_id <> $1 AND r.is_read = FALSE) AS unread_for_me
      FROM ranked r
      JOIN users u ON u.id = r.other_user_id
      LEFT JOIN listings l ON l.id = r.listing_id
      WHERE r.rn = 1
      `,
      [landlordId]
    );

    // Team threads — keyed by (team_id, listing). counterparty in the row is
    // whichever team member happens to be on the latest message; we replace it
    // with a stable anchor + concatenated team names below.
    const teamResult = await pool.query(
      `
      WITH ranked AS (
        SELECT
          team_id,
          listing_id,
          id, content, timestamp, is_read, sender_id, receiver_id,
          ROW_NUMBER() OVER (
            PARTITION BY team_id, COALESCE(listing_id, 0)
            ORDER BY timestamp DESC
          ) AS rn
        FROM messages
        WHERE (sender_id = $1 OR receiver_id = $1) AND team_id IS NOT NULL
      )
      SELECT
        r.team_id,
        r.listing_id,
        l.title AS listing_title,
        r.id AS last_message_id,
        r.content AS last_message_content,
        r.timestamp AS last_message_time,
        r.is_read,
        r.sender_id,
        r.receiver_id
      FROM ranked r
      LEFT JOIN listings l ON l.id = r.listing_id
      WHERE r.rn = 1
      `,
      [landlordId]
    );

    const combined = soloResult.rows.map((r) => ({
      other_user_id: r.other_user_id,
      other_user_name: r.other_user_name,
      listing_id: r.listing_id,
      listing_title: r.listing_title,
      thread_team_id: null,
      last_message_id: r.last_message_id,
      last_message_content: r.last_message_content,
      last_message_time: r.last_message_time,
      is_read: Number(r.receiver_id) === Number(landlordId) ? r.is_read : true,
      unread_for_me: Number(r.receiver_id) === Number(landlordId) && !r.is_read,
    }));

    for (const r of teamResult.rows) {
      const members = await TeamModel.getTeamMembers(r.team_id);
      if (members.length === 0) continue; // team was deleted — its messages have team_id NULLed by FK
      const mids = members.map((m) => Number(m.id));
      const anchor = Math.min(...mids);
      const names = members.map((m) => m.full_name).filter(Boolean).join(' & ');

      const unreadRes = await pool.query(
        `SELECT 1 FROM messages
         WHERE team_id = $1 AND receiver_id = $2 AND is_read = FALSE
           AND COALESCE(listing_id, 0) = $3
         LIMIT 1`,
        [r.team_id, landlordId, r.listing_id ?? 0]
      );

      combined.push({
        other_user_id: anchor,
        other_user_name: names,
        listing_id: r.listing_id,
        listing_title: r.listing_title,
        thread_team_id: r.team_id,
        last_message_id: r.last_message_id,
        last_message_content: r.last_message_content,
        last_message_time: r.last_message_time,
        is_read: Number(r.receiver_id) === Number(landlordId) ? r.is_read : true,
        unread_for_me: unreadRes.rowCount > 0,
      });
    }

    combined.sort((a, b) => new Date(b.last_message_time) - new Date(a.last_message_time));
    return MessageModel._applyArchiveFilter(combined, landlordId, archived);
  }

  static async _applyArchiveFilter(rows, userId, archived) {
    const archivedKeys = await MessageModel.getArchivedKeys(userId);
    const archivedSet = new Set(
      archivedKeys.map((k) => `${k.other_user_id}:${k.team_id}:${k.listing_id ?? 0}`)
    );
    return rows
      .sort((a, b) => new Date(b.last_message_time) - new Date(a.last_message_time))
      .map((c) => {
        const teamKey = c.thread_team_id != null ? c.thread_team_id : 0;
        const listKey = c.listing_id != null ? c.listing_id : 0;
        const isArc = archivedSet.has(`${c.other_user_id}:${teamKey}:${listKey}`);
        return { ...c, is_archived: isArc };
      })
      .filter((c) => (archived ? c.is_archived : !c.is_archived));
  }

  // ── Thread fetch ───────────────────────────────────────────────────────────

  /**
   * Returns the messages for a single conversation thread.
   *
   * Behaviour:
   *   - If `opts.teamId` is supplied AND the relevant student is a member of
   *     that team, return the *team* thread (all messages with that team_id
   *     between the team's members and the other party).
   *   - Otherwise return the *solo* thread (only messages where team_id IS NULL
   *     directly between the two users).
   *
   * This is intentionally strict: solo and team conversations are independent
   * threads and never bleed into each other.
   */
  static async getThread(userId, chatUserId, opts = {}) {
    const viewerRes = await pool.query(
      `SELECT LOWER(TRIM(role)) AS role FROM users WHERE id = $1`,
      [userId]
    );
    const viewerRole = viewerRes.rows[0]?.role || '';

    const peerRes = await pool.query(
      `SELECT LOWER(TRIM(role)) AS role FROM users WHERE id = $1`,
      [chatUserId]
    );
    const peerRole = peerRes.rows[0]?.role || '';

    const listingId =
      opts.listingId != null && opts.listingId !== ''
        ? parseInt(opts.listingId, 10)
        : null;

    let teamId =
      opts.teamId != null && opts.teamId !== ''
        ? parseInt(opts.teamId, 10)
        : null;
    if (!Number.isFinite(teamId)) teamId = null;

    if (teamId != null) {
      // The "student side" of the conversation must actually be on this team.
      const studentForTeam = viewerRole === 'student' ? userId : chatUserId;
      const mem = await pool.query(
        `SELECT 1 FROM team_members WHERE team_id = $1 AND user_id = $2`,
        [teamId, studentForTeam]
      );
      if (mem.rowCount === 0) teamId = null;
    }

    if (teamId != null) {
      const otherParty = viewerRole === 'student' ? chatUserId : userId;
      const membersRes = await pool.query(
        `SELECT user_id FROM team_members WHERE team_id = $1`,
        [teamId]
      );
      const mids = membersRes.rows.map((r) => Number(r.user_id));
      if (mids.length > 0) {
        const params = [teamId, mids, otherParty];
        let listingClause = '';
        if (Number.isFinite(listingId)) {
          params.push(listingId);
          listingClause = ` AND m.listing_id = $${params.length}`;
        }
        const result = await pool.query(
          `SELECT m.*, u.full_name AS sender_name
           FROM messages m
           JOIN users u ON u.id = m.sender_id
           WHERE m.team_id = $1
             AND (
               (m.sender_id = ANY($2::int[]) AND m.receiver_id = $3)
               OR (m.sender_id = $3 AND m.receiver_id = ANY($2::int[]))
             )
             ${listingClause}
           ORDER BY m.timestamp ASC`,
          params
        );
        return result.rows;
      }
    }

    // Solo thread
    const params = [userId, chatUserId];
    let listingFilter = '';
    if (Number.isFinite(listingId)) {
      params.push(listingId);
      listingFilter = ` AND m.listing_id = $${params.length}`;
    }
    // Silence the unused warning — peerRole isn't needed in the solo branch
    // but is computed for symmetry with the team branch above.
    void peerRole;
    const result = await pool.query(
      `SELECT m.*, u.full_name as sender_name
       FROM messages m
       JOIN users u ON u.id = m.sender_id
       WHERE m.team_id IS NULL
         AND ((m.sender_id = $1 AND m.receiver_id = $2)
          OR  (m.sender_id = $2 AND m.receiver_id = $1))
       ${listingFilter}
       ORDER BY m.timestamp ASC`,
      params
    );
    return result.rows;
  }

  static async markAsRead(unreadIds) {
    await pool.query(
      'UPDATE messages SET is_read = TRUE WHERE id = ANY($1::int[])',
      [unreadIds]
    );
  }

  static async createMessage(
    sender_id,
    receiver_id,
    listing_id,
    content,
    message_type = 'text',
    metadata = null,
    team_id = null
  ) {
    const metaJson = metadata == null ? null : JSON.stringify(metadata);
    const result = await pool.query(
      `INSERT INTO messages (sender_id, receiver_id, listing_id, content, message_type, metadata, team_id)
       VALUES ($1, $2, $3, $4, COALESCE($5, 'text'), $6::jsonb, $7) RETURNING *`,
      [sender_id, receiver_id, listing_id || null, content, message_type || 'text', metaJson, team_id || null]
    );
    return result.rows[0];
  }
}

module.exports = MessageModel;
