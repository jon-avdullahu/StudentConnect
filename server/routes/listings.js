const express = require('express');
const { authMiddleware } = require('../middleware/auth');
const listingController = require('../controllers/listingController');
const { upload } = require('../services/uploadService');

const router = express.Router();

router.get('/', listingController.getAllListings);
router.get('/mine', authMiddleware, listingController.getMyListings);
router.get('/:id', listingController.getListingById);
router.post('/', authMiddleware, upload.array('photos', 5), listingController.createListing);
router.put('/:id', authMiddleware, upload.array('photos', 5), listingController.updateListing);
router.delete('/:id', authMiddleware, listingController.deleteListing);

module.exports = router;
