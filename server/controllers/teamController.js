const { pool } = require('../db');
const TeamModel = require('../models/teamModel');
const { TEAM_MAX } = require('../models/teamModel');
const UserModel = require('../models/userModel');
const MessageModel = require('../models/messageModel');
const { emitToUser } = require('../services/socketService');

const INVITE_LINE =
  `Team invite: hunt for housing together (up to ${TEAM_MAX} students). Tap Join team if you are in.`;

const TEAM_COMPLETE_LINE =
  `Team updated — a new member joined your group! You can have up to ${TEAM_MAX} members.`;

exports.getMine = async (req, res) => {
  try {
    const me = await UserModel.findById(req.userId);
    if (!me || me.role !== 'student') {
      return res.json({ team: null });
    }
    const team = await TeamModel.getMyTeamPayload(req.userId);
    res.json({ team });
  } catch (err) {
    console.error('getMine team:', err);
    res.status(500).json({ error: 'Failed to load team.' });
  }
};

exports.invite = async (req, res) => {
  try {
    const peerId = parseInt(req.body.peer_id, 10);
    const inviterId = req.userId;
    if (!Number.isFinite(peerId) || peerId === inviterId) {
      return res.status(400).json({ error: 'Invalid peer.' });
    }

    const inviter = await UserModel.findById(inviterId);
    const peer = await UserModel.findById(peerId);
    if (!inviter || inviter.role !== 'student' || !peer || peer.role !== 'student') {
      return res.status(403).json({ error: 'Only students can form roommate teams.' });
    }

    // Inviter's team must not be at the size limit
    if (await TeamModel.userInFullTeam(inviterId)) {
      return res.status(400).json({ error: `Your team is already full (${TEAM_MAX}/${TEAM_MAX}).` });
    }
    // Invitee must not already be in any team
    const peerTeam = await TeamModel.getTeamForUser(peerId);
    if (peerTeam) {
      return res.status(400).json({ error: 'That student is already part of a team.' });
    }
    if (await TeamModel.sameTeam(inviterId, peerId)) {
      return res.status(400).json({ error: 'You are already teammates.' });
    }
    if (await TeamModel.findPendingInviteBetween(inviterId, peerId)) {
      return res.status(400).json({ error: 'You already have a pending invitation to this student.' });
    }
    if (await TeamModel.inviteeHasPendingInvite(peerId)) {
      return res.status(400).json({ error: 'That student already has a pending team invitation.' });
    }

    const messaged = await TeamModel.hasMessagedTogether(inviterId, peerId);
    if (!messaged) {
      return res.status(400).json({ error: 'Exchange at least one message before sending a team invite.' });
    }

    // Reuse the inviter's existing team if they already have one; otherwise create a new team.
    const existingTeam = await TeamModel.getTeamForUser(inviterId);
    let teamId, invitationId;
    if (existingTeam) {
      ({ teamId, invitationId } = await TeamModel.addInvitationToExistingTeam(existingTeam.id, inviterId, peerId));
    } else {
      ({ teamId, invitationId } = await TeamModel.createTeamAndInvitation(inviterId, peerId));
    }

    const msg = await MessageModel.createMessage(inviterId, peerId, null, INVITE_LINE, 'team_invite', {
      invitation_id: invitationId,
      team_id: teamId,
    });

    await TeamModel.attachMessageToInvitation(invitationId, msg.id);

    // Real-time: push the new invite message to the invitee
    emitToUser(peerId, 'new_message', { from: inviterId, message: msg });
    emitToUser(peerId, 'team_update', { action: 'invited' });

    res.status(201).json({ invitation_id: invitationId, team_id: teamId, message: msg });
  } catch (err) {
    console.error('team invite:', err);
    res.status(500).json({ error: 'Failed to send team invite.' });
  }
};

exports.decline = async (req, res) => {
  try {
    const invitationId = parseInt(req.params.invitationId, 10);
    if (!Number.isFinite(invitationId)) {
      return res.status(400).json({ error: 'Invalid invitation.' });
    }
    const me = await UserModel.findById(req.userId);
    if (!me || me.role !== 'student') {
      return res.status(403).json({ error: 'Only students can decline invitations.' });
    }

    const result = await TeamModel.declineInvitation(invitationId, req.userId);
    if (!result.ok) {
      return res.status(400).json({ error: 'Invitation is not valid or already handled.' });
    }

    await MessageModel.createMessage(req.userId, result.inviter_id, null, 'Team invitation declined.', 'team_system', {
      team_id: result.team_id,
    });

    emitToUser(result.inviter_id, 'team_update', { action: 'declined' });
    res.json({ ok: true });
  } catch (err) {
    console.error('team decline:', err);
    res.status(500).json({ error: 'Failed to decline invitation.' });
  }
};

exports.cancel = async (req, res) => {
  try {
    const invitationId = parseInt(req.params.invitationId, 10);
    if (!Number.isFinite(invitationId)) {
      return res.status(400).json({ error: 'Invalid invitation.' });
    }
    const me = await UserModel.findById(req.userId);
    if (!me || me.role !== 'student') {
      return res.status(403).json({ error: 'Only students can cancel invitations.' });
    }

    const result = await TeamModel.cancelInvitation(invitationId, req.userId);
    if (!result.ok) {
      return res.status(400).json({ error: 'Invitation is not valid or already handled.' });
    }

    await MessageModel.createMessage(req.userId, result.invitee_id, null, 'Team invitation cancelled.', 'team_system', {
      team_id: result.team_id,
    });

    emitToUser(result.invitee_id, 'team_update', { action: 'cancelled' });
    res.json({ ok: true });
  } catch (err) {
    console.error('team cancel:', err);
    res.status(500).json({ error: 'Failed to cancel invitation.' });
  }
};

exports.accept = async (req, res) => {
  try {
    const invitationId = parseInt(req.params.invitationId, 10);
    const inviteeId = req.userId;
    if (!Number.isFinite(invitationId)) {
      return res.status(400).json({ error: 'Invalid invitation.' });
    }

    const me = await UserModel.findById(inviteeId);
    if (!me || me.role !== 'student') {
      return res.status(403).json({ error: 'Only students can join a team.' });
    }

    // Enforce 1-team-at-a-time: check BEFORE accepting
    const alreadyInTeam = await pool.query(
      `SELECT 1 FROM team_members WHERE user_id = $1 LIMIT 1`,
      [inviteeId]
    );
    if (alreadyInTeam.rowCount > 0) {
      return res.status(400).json({
        error: 'You are already part of a team. Leave your current team before joining another.',
      });
    }

    const result = await TeamModel.acceptInvitation(invitationId, inviteeId);
    if (!result.ok) {
      if (result.reason === 'full') {
        return res.status(409).json({ error: `This team is already full (${TEAM_MAX}/${TEAM_MAX}).` });
      }
      return res.status(400).json({ error: 'Invitation is not valid or already handled.' });
    }

    const { inviter_id: inviterId, invitee_id: acceptedInvitee } = result;
    await MessageModel.createMessage(acceptedInvitee, inviterId, null, TEAM_COMPLETE_LINE, 'team_system', {
      team_id: result.team_id,
    });

    // Real-time: notify both members their team is now complete
    emitToUser(inviterId, 'team_update', { action: 'accepted', team_id: result.team_id });
    emitToUser(inviteeId, 'team_update', { action: 'accepted', team_id: result.team_id });

    const team = await TeamModel.getMyTeamPayload(inviteeId);
    res.json({ ok: true, team });
  } catch (err) {
    console.error('team accept:', err);
    res.status(500).json({ error: 'Failed to join team.' });
  }
};

exports.leave = async (req, res) => {
  try {
    const me = await UserModel.findById(req.userId);
    if (!me || me.role !== 'student') {
      return res.status(403).json({ error: 'Only students can leave a team.' });
    }

    const result = await TeamModel.leaveTeam(req.userId);
    if (!result.ok) {
      return res.status(400).json({ error: 'You are not currently in a team.' });
    }

    // Notify partner (if any) in real-time
    if (result.partner_id) {
      emitToUser(result.partner_id, 'team_update', { action: 'partner_left', team_id: result.team_id });
    }

    res.json({ ok: true });
  } catch (err) {
    console.error('team leave:', err);
    res.status(500).json({ error: 'Failed to leave team.' });
  }
};
