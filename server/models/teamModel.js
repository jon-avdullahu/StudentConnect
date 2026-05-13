const { pool } = require('../db');

const TEAM_MAX = 6;

class TeamModel {
  /** Team where user is a member (most recent if multiple — should be at most one with our rules). */
  static async getTeamForUser(userId) {
    const result = await pool.query(
      `SELECT t.id, t.created_at,
        (SELECT COUNT(*)::int FROM team_members tm WHERE tm.team_id = t.id) AS member_count
       FROM teams t
       INNER JOIN team_members tm ON tm.team_id = t.id AND tm.user_id = $1
       ORDER BY t.id DESC
       LIMIT 1`,
      [userId]
    );
    return result.rows[0] || null;
  }

  static async getTeamMembers(teamId) {
    const result = await pool.query(
      `SELECT u.id, u.full_name
       FROM team_members tm
       JOIN users u ON u.id = tm.user_id
       WHERE tm.team_id = $1
       ORDER BY tm.joined_at ASC`,
      [teamId]
    );
    return result.rows;
  }

  /** Returns true when the user's team has reached the maximum size (TEAM_MAX). */
  static async userInFullTeam(userId) {
    const row = await this.getTeamForUser(userId);
    if (!row) return false;
    return row.member_count >= TEAM_MAX;
  }

  /** Both users already in the same team */
  static async sameTeam(userA, userB) {
    const result = await pool.query(
      `SELECT t.id
       FROM teams t
       JOIN team_members tm1 ON tm1.team_id = t.id AND tm1.user_id = $1
       JOIN team_members tm2 ON tm2.team_id = t.id AND tm2.user_id = $2
       LIMIT 1`,
      [userA, userB]
    );
    return result.rows[0] || null;
  }

  /** @deprecated use sameTeam */
  static async sameFullTeam(userA, userB) {
    return this.sameTeam(userA, userB);
  }

  /** Pending invitation from inviter to invitee */
  static async findPendingInviteBetween(inviterId, inviteeId) {
    const result = await pool.query(
      `SELECT ti.*
       FROM team_invitations ti
       WHERE ti.inviter_id = $1 AND ti.invitee_id = $2 AND ti.status = 'pending'
       ORDER BY ti.id DESC
       LIMIT 1`,
      [inviterId, inviteeId]
    );
    return result.rows[0] || null;
  }

  /** Inviter already has a 1-member team with a pending invite they sent (cannot start another team). */
  static async inviterHasPendingOutstandingTeam(inviterId) {
    const result = await pool.query(
      `SELECT t.id
       FROM teams t
       INNER JOIN team_members tm ON tm.team_id = t.id AND tm.user_id = $1
       WHERE (SELECT COUNT(*)::int FROM team_members tm2 WHERE tm2.team_id = t.id) = 1
         AND EXISTS (
           SELECT 1 FROM team_invitations ti
           WHERE ti.team_id = t.id AND ti.status = 'pending' AND ti.inviter_id = $1
         )
       LIMIT 1`,
      [inviterId]
    );
    return result.rows[0] || null;
  }

  static async inviteeHasPendingInvite(inviteeId) {
    const result = await pool.query(
      `SELECT 1 FROM team_invitations WHERE invitee_id = $1 AND status = 'pending' LIMIT 1`,
      [inviteeId]
    );
    return result.rowCount > 0;
  }

  /** The first member to join a team (by joined_at) is considered the team leader. */
  static async getTeamLeaderId(teamId) {
    const r = await pool.query(
      `SELECT user_id FROM team_members WHERE team_id = $1 ORDER BY joined_at ASC, user_id ASC LIMIT 1`,
      [teamId]
    );
    return r.rows[0]?.user_id ?? null;
  }

  static async getMyTeamPayload(userId) {
    const team = await this.getTeamForUser(userId);
    if (!team) return null;
    const members = await this.getTeamMembers(team.id);
    const leaderId = await this.getTeamLeaderId(team.id);
    return {
      id: team.id,
      member_count: team.member_count,
      max: TEAM_MAX,
      full: team.member_count >= 2,    // unlocks team features
      maxed: team.member_count >= TEAM_MAX,
      leader_id: leaderId,
      members,
    };
  }

  static async hasMessagedTogether(a, b) {
    const result = await pool.query(
      `SELECT 1 FROM messages
       WHERE (sender_id = $1 AND receiver_id = $2) OR (sender_id = $2 AND receiver_id = $1)
       LIMIT 1`,
      [a, b]
    );
    return result.rowCount > 0;
  }

  /** Add a new invitation to an already-existing team (inviter already has teammates). */
  static async addInvitationToExistingTeam(teamId, inviterId, inviteeId) {
    const invRes = await pool.query(
      `INSERT INTO team_invitations (team_id, inviter_id, invitee_id, status)
       VALUES ($1, $2, $3, 'pending') RETURNING id`,
      [teamId, inviterId, inviteeId]
    );
    return { teamId, invitationId: invRes.rows[0].id };
  }

  static async createTeamAndInvitation(inviterId, inviteeId) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const teamRes = await client.query(`INSERT INTO teams DEFAULT VALUES RETURNING id`);
      const teamId = teamRes.rows[0].id;

      await client.query(`INSERT INTO team_members (team_id, user_id) VALUES ($1, $2)`, [teamId, inviterId]);

      const invRes = await client.query(
        `INSERT INTO team_invitations (team_id, inviter_id, invitee_id, status)
         VALUES ($1, $2, $3, 'pending') RETURNING id`,
        [teamId, inviterId, inviteeId]
      );
      const invitationId = invRes.rows[0].id;

      await client.query('COMMIT');
      return { teamId, invitationId };
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  static async attachMessageToInvitation(invitationId, messageId) {
    await pool.query(`UPDATE team_invitations SET message_id = $2 WHERE id = $1`, [invitationId, messageId]);
  }

  static async getInvitationById(id) {
    const result = await pool.query(`SELECT * FROM team_invitations WHERE id = $1`, [id]);
    return result.rows[0] || null;
  }

  static async declineInvitation(invitationId, inviteeId) {
    const inv = await this.getInvitationById(invitationId);
    if (!inv || inv.status !== 'pending' || inv.invitee_id !== inviteeId) {
      return { ok: false, reason: 'invalid' };
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`UPDATE team_invitations SET status = 'declined' WHERE id = $1`, [invitationId]);

      // If the team has only the inviter (no accepted members besides them), dissolve it
      // so the inviter isn't stuck and can accept other invitations or send new ones.
      const accepted = await client.query(
        `SELECT COUNT(*)::int AS c FROM team_members WHERE team_id = $1 AND user_id <> $2`,
        [inv.team_id, inv.inviter_id]
      );
      if (accepted.rows[0].c === 0) {
        // Solo team — remove inviter and delete the team
        await client.query(`DELETE FROM team_members WHERE team_id = $1`, [inv.team_id]);
        await client.query(`DELETE FROM teams WHERE id = $1`, [inv.team_id]);
      }

      await client.query('COMMIT');
      return { ok: true, inviter_id: inv.inviter_id, invitee_id: inv.invitee_id, team_id: inv.team_id };
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  static async cancelInvitation(invitationId, inviterId) {
    const inv = await this.getInvitationById(invitationId);
    if (!inv || inv.status !== 'pending' || inv.inviter_id !== inviterId) {
      return { ok: false, reason: 'invalid' };
    }
    await pool.query(`UPDATE team_invitations SET status = 'cancelled' WHERE id = $1`, [invitationId]);
    return { ok: true, inviter_id: inv.inviter_id, invitee_id: inv.invitee_id, team_id: inv.team_id };
  }

  static async acceptInvitation(invitationId, inviteeId) {
    const inv = await this.getInvitationById(invitationId);
    if (!inv || inv.status !== 'pending' || inv.invitee_id !== inviteeId) return { ok: false, reason: 'invalid' };

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const lock = await client.query(`SELECT team_id, inviter_id, invitee_id, status FROM team_invitations WHERE id = $1 FOR UPDATE`, [
        invitationId,
      ]);
      const row = lock.rows[0];
      if (!row || row.status !== 'pending' || row.invitee_id !== inviteeId) {
        await client.query('ROLLBACK');
        return { ok: false, reason: 'invalid' };
      }
      const cnt = await client.query(
        `SELECT COUNT(*)::int AS c FROM team_members WHERE team_id = $1`,
        [row.team_id]
      );
      if (cnt.rows[0].c >= TEAM_MAX) {
        await client.query('ROLLBACK');
        return { ok: false, reason: 'full' };
      }
      await client.query(`UPDATE team_invitations SET status = 'accepted' WHERE id = $1`, [invitationId]);
      await client.query(
        `INSERT INTO team_members (team_id, user_id) VALUES ($1, $2)
         ON CONFLICT (team_id, user_id) DO NOTHING`,
        [row.team_id, inviteeId]
      );
      await client.query('COMMIT');
      return { ok: true, team_id: row.team_id, inviter_id: row.inviter_id, invitee_id: row.invitee_id };
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  /** Latest N team-internal chat messages (ascending order for display). */
  static async getTeamChat(teamId, limit = 200) {
    const result = await pool.query(
      `SELECT tm.*, u.full_name AS sender_name
       FROM team_messages tm
       JOIN users u ON u.id = tm.sender_id
       WHERE tm.team_id = $1
       ORDER BY tm.timestamp ASC
       LIMIT $2`,
      [teamId, limit]
    );
    return result.rows;
  }

  static async addTeamMessage(teamId, senderId, content, messageType = 'text', metadata = null) {
    const result = await pool.query(
      `INSERT INTO team_messages (team_id, sender_id, content, message_type, metadata)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [teamId, senderId, content, messageType, metadata ? JSON.stringify(metadata) : null]
    );
    const row = result.rows[0];
    const userRes = await pool.query('SELECT full_name FROM users WHERE id = $1', [senderId]);
    return { ...row, sender_name: userRes.rows[0]?.full_name || '' };
  }

  /**
   * Remove a member from a team (called by another member or the user themselves).
   * A team is automatically dissolved when fewer than 2 members would remain — a
   * 1-person team is not meaningful and shouldn't keep its team-scoped state.
   * Returns `remaining_member_ids` (excluding the removed user) so callers can
   * notify them in real time.
   */
  static async removeTeamMember(teamId, targetUserId) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // Snapshot members other than the target so we can notify them and decide
      // whether the team should be dissolved after the removal.
      const beforeRes = await client.query(
        `SELECT user_id FROM team_members
         WHERE team_id = $1 AND user_id <> $2
         ORDER BY joined_at ASC`,
        [teamId, targetUserId]
      );
      const remainingMemberIds = beforeRes.rows.map((r) => r.user_id);

      await client.query(
        `UPDATE team_invitations SET status = 'cancelled'
         WHERE team_id = $1 AND status = 'pending'
           AND (inviter_id = $2 OR invitee_id = $2)`,
        [teamId, targetUserId]
      );
      await client.query('DELETE FROM team_members WHERE team_id = $1 AND user_id = $2', [teamId, targetUserId]);

      // A team needs at least 2 members to keep its "team" identity. If removing
      // the target leaves 0 or 1 members, dissolve the team (ON DELETE CASCADE
      // cleans up any straggling team_members rows).
      let dissolved = false;
      if (remainingMemberIds.length <= 1) {
        await client.query('DELETE FROM teams WHERE id = $1', [teamId]);
        dissolved = true;
      }

      await client.query('COMMIT');
      return { ok: true, teamId, remaining_member_ids: remainingMemberIds, dissolved };
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  /** Search students who are not in any team (for direct invite from Team page). */
  static async searchAvailableStudents(query, excludeUserId) {
    const pattern = `%${query}%`;
    const result = await pool.query(
      `SELECT u.id, u.full_name
       FROM users u
       WHERE LOWER(TRIM(u.role)) = 'student'
         AND u.id <> $1
         AND NOT EXISTS (SELECT 1 FROM team_members tm WHERE tm.user_id = u.id)
         AND (u.full_name ILIKE $2 OR u.email ILIKE $2)
       ORDER BY u.full_name
       LIMIT 20`,
      [excludeUserId, pattern]
    );
    return result.rows;
  }

  /** Get all pending invitations where the user is inviter OR invitee. */
  static async getMyPendingInvitations(userId) {
    const result = await pool.query(
      `SELECT ti.*,
              inv.full_name AS inviter_name,
              inv2.full_name AS invitee_name
       FROM team_invitations ti
       JOIN users inv  ON inv.id  = ti.inviter_id
       JOIN users inv2 ON inv2.id = ti.invitee_id
       WHERE (ti.inviter_id = $1 OR ti.invitee_id = $1)
         AND ti.status = 'pending'
       ORDER BY ti.created_at DESC`,
      [userId]
    );
    return result.rows;
  }

  /** Landlords the team has messaged as a team (for Team page quick links). */
  static async getTeamLandlordConversations(teamId) {
    const result = await pool.query(
      `SELECT DISTINCT ON (m.receiver_id, COALESCE(m.listing_id, 0))
              m.receiver_id AS landlord_id,
              u.full_name   AS landlord_name,
              m.listing_id,
              l.title       AS listing_title,
              m.timestamp   AS last_message_time
       FROM messages m
       JOIN users u ON u.id = m.receiver_id
       LEFT JOIN listings l ON l.id = m.listing_id
       WHERE m.team_id = $1
       ORDER BY m.receiver_id, COALESCE(m.listing_id, 0), m.timestamp DESC`,
      [teamId]
    );
    return result.rows;
  }

  /**
   * Remove a user from their team.
   * - Cancels any pending invitations for the team.
   * - Auto-dissolves the team when fewer than 2 members would remain. A team
   *   reduced to a single member is not meaningful, so that user is freed up to
   *   create or join a new team from scratch.
   * Returns { ok, team_id, remaining_member_ids, dissolved, partner_id }.
   * `partner_id` is kept for back-compat (first remaining member, or null).
   */
  static async leaveTeam(userId) {
    const teamRow = await this.getTeamForUser(userId);
    if (!teamRow) return { ok: false, reason: 'not_in_team' };

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const membersRes = await client.query(
        `SELECT user_id FROM team_members
         WHERE team_id = $1 AND user_id <> $2
         ORDER BY joined_at ASC`,
        [teamRow.id, userId]
      );
      const remainingMemberIds = membersRes.rows.map((r) => r.user_id);

      await client.query(
        `UPDATE team_invitations SET status = 'cancelled'
         WHERE team_id = $1 AND status = 'pending'`,
        [teamRow.id]
      );

      await client.query(
        `DELETE FROM team_members WHERE team_id = $1 AND user_id = $2`,
        [teamRow.id, userId]
      );

      let dissolved = false;
      if (remainingMemberIds.length <= 1) {
        // CASCADE on team_members removes the lone leftover member's row, so the
        // remaining student is treated as if they were never on a team.
        await client.query(`DELETE FROM teams WHERE id = $1`, [teamRow.id]);
        dissolved = true;
      }

      await client.query('COMMIT');
      return {
        ok: true,
        team_id: teamRow.id,
        partner_id: remainingMemberIds[0] ?? null,
        remaining_member_ids: remainingMemberIds,
        dissolved,
      };
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }
}

module.exports = TeamModel;
module.exports.TEAM_MAX = TEAM_MAX;

