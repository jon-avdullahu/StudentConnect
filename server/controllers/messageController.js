const { pool } = require('../db');
const MessageModel = require('../models/messageModel');
const ListingModel = require('../models/listingModel');
const UserModel = require('../models/userModel');
const TeamModel = require('../models/teamModel');
const { emitToUser } = require('../services/socketService');

async function enrichThreadWithInvitationStatus(rows) {
  const ids = [];
  for (const m of rows) {
    const meta = m.metadata;
    if (m.message_type === 'team_invite' && meta && meta.invitation_id != null) {
      ids.push(Number(meta.invitation_id));
    }
  }
  if (ids.length === 0) return rows;
  const unique = [...new Set(ids.filter((n) => Number.isFinite(n)))];
  if (unique.length === 0) return rows;
  const result = await pool.query(`SELECT id, status FROM team_invitations WHERE id = ANY($1::int[])`, [unique]);
  const map = new Map(result.rows.map((r) => [r.id, r.status]));
  return rows.map((m) => {
    const meta = m.metadata;
    if (m.message_type !== 'team_invite' || !meta || meta.invitation_id == null) return m;
    return {
      ...m,
      invitation_status: map.get(Number(meta.invitation_id)) || 'unknown',
    };
  });
}

async function enrichThreadWithTeamLabels(rows) {
  const teamIds = [...new Set(rows.map((r) => r.team_id).filter((id) => id != null))];
  if (teamIds.length === 0) return rows;
  const result = await pool.query(
    `SELECT tm.team_id, u.full_name, u.id
     FROM team_members tm
     INNER JOIN users u ON u.id = tm.user_id
     WHERE tm.team_id = ANY($1::int[])
     ORDER BY tm.team_id, tm.joined_at ASC`,
    [teamIds]
  );
  const byTeam = new Map();
  for (const row of result.rows) {
    if (!byTeam.has(row.team_id)) byTeam.set(row.team_id, []);
    byTeam.get(row.team_id).push(row.full_name);
  }
  return rows.map((m) => {
    if (m.team_id == null) return m;
    const names = byTeam.get(m.team_id) || [];
    return {
      ...m,
      team_pair_label: names.filter(Boolean).join(' & '),
    };
  });
}

exports.getRecentConversations = async (req, res) => {
  try {
    const archived = req.query.archived === 'true';
    const conversations = await MessageModel.getRecentConversations(req.userId, { archived });
    res.json(conversations);
  } catch (err) {
    console.error('Error fetching conversations:', err);
    res.status(500).json({ error: 'Failed to fetch conversations' });
  }
};

exports.getThread = async (req, res) => {
  try {
    const { chatUserId } = req.params;
    const otherId = parseInt(chatUserId, 10);
    if (!Number.isFinite(otherId) || otherId === req.userId) {
      return res.status(400).json({ error: 'Invalid conversation user.' });
    }
    const teamQ = req.query.team;
    const listingQ = req.query.listing;
    const rawThread = await MessageModel.getThread(req.userId, otherId, { teamId: teamQ, listingId: listingQ });
    const withInvites = await enrichThreadWithInvitationStatus(rawThread);
    const thread = await enrichThreadWithTeamLabels(withInvites);

    const unreadMsgs = thread.filter(msg => msg.receiver_id === req.userId && !msg.is_read);
    const unreadIds = unreadMsgs.map(msg => msg.id);

    if (unreadIds.length > 0) {
      await MessageModel.markAsRead(unreadIds);
      // Notify each sender that their messages were read
      const senderIds = [...new Set(unreadMsgs.map(msg => msg.sender_id))];
      for (const senderId of senderIds) {
        emitToUser(senderId, 'messages_read', { readBy: req.userId, messageIds: unreadIds });
      }
    }
    res.json(thread);
  } catch (err) {
    console.error('Error fetching thread:', err);
    res.status(500).json({ error: 'Failed to fetch thread' });
  }
};

exports.createMessage = async (req, res) => {
  try {
    const { receiver_id, listing_id, content, as_team: asTeamRaw, team_id: teamIdRaw } = req.body;
    const asTeam = asTeamRaw === true || asTeamRaw === 'true';
    if (!receiver_id || !content) {
      return res.status(400).json({ error: 'Receiver ID and content are required' });
    }

    const receiverId = parseInt(receiver_id, 10);
    if (!Number.isFinite(receiverId) || receiverId === req.userId) {
      return res.status(400).json({ error: 'Invalid receiver.' });
    }

    const text = String(content).trim();
    if (!text) {
      return res.status(400).json({ error: 'Message cannot be empty.' });
    }
    if (text.length > 5000) {
      return res.status(400).json({ error: 'Message is too long.' });
    }

    const sender = await UserModel.findById(req.userId);
    const receiver = await UserModel.findById(receiverId);
    if (!sender || !receiver) {
      return res.status(400).json({ error: 'Invalid participant.' });
    }

    let listingFk = null;
    if (listing_id != null && listing_id !== '') {
      const lid = parseInt(listing_id, 10);
      if (!Number.isFinite(lid)) {
        return res.status(400).json({ error: 'Invalid listing.' });
      }
      const listing = await ListingModel.getById(lid);
      if (!listing) {
        return res.status(404).json({ error: 'Listing not found.' });
      }
      if (sender.role === 'student') {
        if (receiver.role !== 'landlord') {
          return res.status(400).json({ error: 'Invalid recipient for a listing message.' });
        }
        if (Number(listing.owner_id) !== receiverId) {
          return res.status(400).json({ error: 'You can only contact the owner of that listing.' });
        }

        // Leader check: if the student is in a team, only the leader can message landlords
        const tinfo = await TeamModel.getMyTeamPayload(req.userId);
        if (tinfo && tinfo.leader_id !== req.userId) {
          return res.status(403).json({
            error: 'Only the team leader can send messages to landlords. You can view this conversation.',
            leaderRestricted: true,
          });
        }

        // Occupancy check: team size must not exceed the listing's max_occupants
        if (listing.max_occupants != null) {
          const teamSize = tinfo?.member_count ?? 1; // solo = 1
          if (teamSize > listing.max_occupants) {
            return res.status(403).json({
              error: `This property fits a maximum of ${listing.max_occupants} person(s). Your team has ${teamSize} members.`,
              occupancyExceeded: true,
              max_occupants: listing.max_occupants,
              team_size: teamSize,
            });
          }
        }

        listingFk = lid;
      } else if (sender.role === 'landlord') {
        if (receiver.role !== 'student') {
          return res.status(400).json({ error: 'Invalid recipient for a listing reply.' });
        }
        if (Number(listing.owner_id) !== req.userId) {
          return res.status(400).json({ error: 'That listing is not yours.' });
        }
        listingFk = lid;
      } else {
        return res.status(403).json({ error: 'Only students and landlords can use listing messages.' });
      }
    } else {
      if (sender.role === 'student' && receiver.role === 'student') {
        /* roommate DM */
      } else if (sender.role === 'landlord' && receiver.role === 'student') {
        /* landlord follow-up without listing id */
      } else if (sender.role === 'student' && receiver.role === 'landlord') {
        return res.status(403).json({
          error:
            'Chat without a listing is only between students (for roommates). To reach a landlord, use Message on their listing.',
        });
      } else {
        return res.status(403).json({ error: 'Invalid conversation.' });
      }
    }

    if (asTeam && !listingFk) {
      return res.status(400).json({
        error: 'Team messaging is only available when you include a listing with the landlord.',
      });
    }

    let teamIdForMessage = null;
    if (listingFk && asTeam && sender.role === 'student') {
      const tinfo = await TeamModel.getMyTeamPayload(req.userId);
      if (!tinfo) {
        return res.status(400).json({
          error: 'You must be on a team to send a team message.',
        });
      }
      teamIdForMessage = tinfo.id;
    }

    // Landlord replying inside a team thread: the client tells us which team
    // context to attach so the reply lands in the correct conversation (and
    // every team member sees it). We verify the receiver actually belongs to
    // the requested team to prevent spoofing.
    if (sender.role === 'landlord' && teamIdRaw != null && teamIdRaw !== '') {
      const tid = parseInt(teamIdRaw, 10);
      if (Number.isFinite(tid)) {
        const mem = await pool.query(
          `SELECT 1 FROM team_members WHERE team_id = $1 AND user_id = $2`,
          [tid, receiverId]
        );
        if (mem.rowCount > 0) teamIdForMessage = tid;
      }
    }

    const msg = await MessageModel.createMessage(req.userId, receiverId, listingFk, text, 'text', null, teamIdForMessage);
    const enriched = (await enrichThreadWithTeamLabels([msg]))[0];

    // Real-time fan-out:
    //  - For a team-tagged message every member should see the new bubble pop
    //    up (not just whoever happens to be addressed on the envelope), so we
    //    emit to all current team members.
    //  - For a solo message only the receiver and sender are involved.
    const recipientIds = new Set([receiverId]);
    if (teamIdForMessage) {
      const teamMembers = await pool.query(
        `SELECT user_id FROM team_members WHERE team_id = $1`,
        [teamIdForMessage]
      );
      for (const row of teamMembers.rows) {
        recipientIds.add(Number(row.user_id));
      }
      recipientIds.delete(req.userId); // don't echo to self
    }
    for (const uid of recipientIds) {
      emitToUser(uid, 'new_message', { from: req.userId, message: enriched });
      emitToUser(uid, 'conversations_update', {});
    }
    emitToUser(req.userId, 'conversations_update', {});

    res.status(201).json(enriched);
  } catch (err) {
    console.error('Error sending message:', err);
    res.status(500).json({ error: 'Failed to send message' });
  }
};

exports.archiveConversation = async (req, res) => {
  try {
    const otherUserId = parseInt(req.body.other_user_id, 10);
    if (!Number.isFinite(otherUserId)) return res.status(400).json({ error: 'Invalid other_user_id.' });
    const teamId = req.body.team_id != null ? parseInt(req.body.team_id, 10) : 0;
    const listingId = req.body.listing_id != null ? parseInt(req.body.listing_id, 10) : 0;
    await MessageModel.archiveConversation(
      req.userId, otherUserId,
      Number.isFinite(teamId) ? teamId : 0,
      Number.isFinite(listingId) ? listingId : 0
    );
    res.json({ archived: true });
  } catch (err) {
    console.error('archiveConversation error:', err);
    res.status(500).json({ error: 'Failed to archive conversation.' });
  }
};

exports.unarchiveConversation = async (req, res) => {
  try {
    const otherUserId = parseInt(req.body.other_user_id, 10);
    if (!Number.isFinite(otherUserId)) return res.status(400).json({ error: 'Invalid other_user_id.' });
    const teamId = req.body.team_id != null ? parseInt(req.body.team_id, 10) : 0;
    const listingId = req.body.listing_id != null ? parseInt(req.body.listing_id, 10) : 0;
    await MessageModel.unarchiveConversation(
      req.userId, otherUserId,
      Number.isFinite(teamId) ? teamId : 0,
      Number.isFinite(listingId) ? listingId : 0
    );
    res.json({ archived: false });
  } catch (err) {
    console.error('unarchiveConversation error:', err);
    res.status(500).json({ error: 'Failed to unarchive conversation.' });
  }
};
