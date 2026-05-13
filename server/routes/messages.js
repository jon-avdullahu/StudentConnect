const express = require('express');
const { authMiddleware } = require('../middleware/auth');
const messageController = require('../controllers/messageController');

const router = express.Router();

router.get('/', authMiddleware, messageController.getRecentConversations);
// Archive routes must come before /:chatUserId to avoid being swallowed
router.post('/archive', authMiddleware, messageController.archiveConversation);
router.delete('/archive', authMiddleware, messageController.unarchiveConversation);
router.get('/:chatUserId', authMiddleware, messageController.getThread);
router.post('/', authMiddleware, messageController.createMessage);

module.exports = router;
