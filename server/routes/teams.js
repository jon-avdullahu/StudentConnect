const express = require('express');
const { authMiddleware } = require('../middleware/auth');
const teamController = require('../controllers/teamController');

const router = express.Router();

router.get('/mine', authMiddleware, teamController.getMine);
router.get('/search', authMiddleware, teamController.searchStudents);
router.get('/invitations', authMiddleware, teamController.getMyInvitations);
router.get('/chat', authMiddleware, teamController.getTeamChat);
router.get('/landlord-convos', authMiddleware, teamController.getLandlordConvos);
router.post('/invite', authMiddleware, teamController.invite);
router.post('/direct-invite', authMiddleware, teamController.directInvite);
router.post('/leave', authMiddleware, teamController.leave);
router.post('/invitations/:invitationId/accept', authMiddleware, teamController.accept);
router.post('/invitations/:invitationId/decline', authMiddleware, teamController.decline);
router.post('/invitations/:invitationId/cancel', authMiddleware, teamController.cancel);
router.post('/chat', authMiddleware, teamController.sendTeamMessage);
router.delete('/members/:userId', authMiddleware, teamController.removeMember);

module.exports = router;
