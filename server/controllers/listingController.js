const ListingModel = require('../models/listingModel');
const UserModel = require('../models/userModel');
const { fileToUrl } = require('../services/uploadService');

const PROPERTY_TYPES = ['apartment', 'house', 'studio', 'shared_room'];
const VALID_STATUSES = ['active', 'inactive', 'rented'];

function bodyField(value) {
  if (value == null) return undefined;
  if (Array.isArray(value)) return value[0];
  return value;
}

function parseExtra(body) {
  const pt = bodyField(body.property_type);
  const beds = parseInt(bodyField(body.bedrooms) ?? '', 10);
  const baths = parseInt(bodyField(body.bathrooms) ?? '', 10);
  const maxOcc = parseInt(bodyField(body.max_occupants) ?? '', 10);
  const avail = bodyField(body.available_from);

  return {
    property_type: PROPERTY_TYPES.includes(pt) ? pt : 'apartment',
    bedrooms: Number.isFinite(beds) && beds >= 1 ? beds : 1,
    bathrooms: Number.isFinite(baths) && baths >= 1 ? baths : 1,
    max_occupants: Number.isFinite(maxOcc) && maxOcc >= 1 ? maxOcc : null,
    furnished: bodyField(body.furnished) === 'true' || bodyField(body.furnished) === true,
    utilities_included: bodyField(body.utilities_included) === 'true' || bodyField(body.utilities_included) === true,
    available_from: avail || null,
  };
}

exports.getAllListings = async (req, res) => {
  try {
    const { max_price, min_price, search, property_type, bedrooms, furnished, max_occupants } = req.query;
    const listings = await ListingModel.getAllActive({
      max_price, min_price, search, property_type, bedrooms, furnished, max_occupants,
    });
    res.json(listings);
  } catch (err) {
    console.error('Error fetching listings:', err);
    res.status(500).json({ error: 'Failed to fetch listings' });
  }
};

exports.getMyListings = async (req, res) => {
  try {
    const user = await UserModel.findById(req.userId);
    if (!user || user.role !== 'landlord') {
      return res.status(403).json({ error: 'Only landlords can view their listings.' });
    }
    const listings = await ListingModel.getAllForOwner(req.userId);
    res.json(listings);
  } catch (err) {
    console.error('Error fetching my listings:', err);
    res.status(500).json({ error: 'Failed to fetch your listings' });
  }
};

exports.getListingById = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid listing id.' });
    const listing = await ListingModel.getById(id);
    if (!listing) return res.status(404).json({ error: 'Listing not found' });
    res.json(listing);
  } catch (err) {
    console.error('Error fetching listing:', err);
    res.status(500).json({ error: 'Failed to fetch listing' });
  }
};

exports.createListing = async (req, res) => {
  try {
    const user = await UserModel.findById(req.userId);
    if (!user || user.role !== 'landlord') {
      return res.status(403).json({ error: 'Only landlords can create listings.' });
    }

    const title = String(bodyField(req.body.title) ?? '').trim();
    const description = String(bodyField(req.body.description) ?? '').trim();
    const priceRaw = bodyField(req.body.price);
    const location_lat = bodyField(req.body.location_lat);
    const location_lng = bodyField(req.body.location_lng);

    if (!title || title.length > 200) {
      return res.status(400).json({ error: 'Title is required and must be under 200 characters.' });
    }
    if (!description || description.length > 5000) {
      return res.status(400).json({ error: 'Description is required and must be under 5000 characters.' });
    }
    if (priceRaw == null || String(priceRaw).trim() === '') {
      return res.status(400).json({ error: 'Price is required.' });
    }
    const price = parseFloat(priceRaw);
    if (!Number.isFinite(price) || price <= 0) {
      return res.status(400).json({ error: 'Price must be a positive number.' });
    }

    let photos = [];
    if (req.files?.length) {
      photos = req.files.map((f) => fileToUrl(f));
    } else if (req.body.photosUrls) {
      const urls = bodyField(req.body.photosUrls) ?? req.body.photosUrls;
      photos = String(urls).split(',').map((u) => u.trim()).filter(Boolean);
    }

    const extra = parseExtra(req.body);
    const listing = await ListingModel.create(req.userId, title, description, price, location_lat, location_lng, photos, extra);
    res.status(201).json(listing);
  } catch (err) {
    console.error('Error creating listing:', err);
    res.status(500).json({ error: 'Failed to create listing' });
  }
};

exports.updateListing = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid listing id.' });

    const isOwner = await ListingModel.checkOwnership(id, req.userId);
    if (isOwner === null) return res.status(404).json({ error: 'Listing not found' });
    if (!isOwner) return res.status(403).json({ error: 'You do not have permission to edit this listing' });

    const { title, description, price, location_lat, location_lng, status,
            property_type, bedrooms, bathrooms, max_occupants,
            furnished, utilities_included, available_from } = req.body;

    const updates = [];
    const values = [];
    let vi = 1;

    if (title) {
      if (String(title).length > 200) return res.status(400).json({ error: 'Title must be under 200 characters.' });
      updates.push(`title = $${vi++}`); values.push(title);
    }
    if (description) {
      if (String(description).length > 5000) return res.status(400).json({ error: 'Description must be under 5000 characters.' });
      updates.push(`description = $${vi++}`); values.push(description);
    }
    if (price != null) {
      const p = parseFloat(price);
      if (!Number.isFinite(p) || p <= 0) return res.status(400).json({ error: 'Price must be a positive number.' });
      updates.push(`price = $${vi++}`); values.push(p);
    }
    if (location_lat !== undefined) { updates.push(`location_lat = $${vi++}`); values.push(location_lat); }
    if (location_lng !== undefined) { updates.push(`location_lng = $${vi++}`); values.push(location_lng); }
    if (status) {
      if (!VALID_STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid status.' });
      updates.push(`status = $${vi++}`); values.push(status);
    }
    if (property_type !== undefined) {
      const pt = PROPERTY_TYPES.includes(property_type) ? property_type : 'apartment';
      updates.push(`property_type = $${vi++}`); values.push(pt);
    }
    if (bedrooms !== undefined) {
      const b = parseInt(bedrooms, 10);
      updates.push(`bedrooms = $${vi++}`); values.push(Number.isFinite(b) && b >= 1 ? b : 1);
    }
    if (bathrooms !== undefined) {
      const b = parseInt(bathrooms, 10);
      updates.push(`bathrooms = $${vi++}`); values.push(Number.isFinite(b) && b >= 1 ? b : 1);
    }
    if (max_occupants !== undefined) {
      const m = parseInt(max_occupants, 10);
      updates.push(`max_occupants = $${vi++}`); values.push(Number.isFinite(m) && m >= 1 ? m : null);
    }
    if (furnished !== undefined) { updates.push(`furnished = $${vi++}`); values.push(furnished === 'true' || furnished === true); }
    if (utilities_included !== undefined) { updates.push(`utilities_included = $${vi++}`); values.push(utilities_included === 'true' || utilities_included === true); }
    if (available_from !== undefined) { updates.push(`available_from = $${vi++}`); values.push(available_from || null); }

    let photos;
    if (req.files?.length) {
      photos = req.files.map((f) => fileToUrl(f));
    } else if (req.body.photos && Array.isArray(req.body.photos)) {
      photos = req.body.photos;
    }

    await ListingModel.update(id, updates, values, vi, photos);
    res.json({ message: 'Listing updated successfully' });
  } catch (err) {
    console.error('Error updating listing:', err);
    res.status(500).json({ error: 'Failed to update listing' });
  }
};

exports.deleteListing = async (req, res) => {
  try {
    const { id } = req.params;
    const isOwner = await ListingModel.checkOwnership(id, req.userId);
    if (isOwner === null) return res.status(404).json({ error: 'Listing not found' });
    if (!isOwner) return res.status(403).json({ error: 'You do not have permission to delete this listing' });
    await ListingModel.delete(id);
    res.json({ message: 'Listing deleted successfully' });
  } catch (err) {
    console.error('Error deleting listing:', err);
    res.status(500).json({ error: 'Failed to delete listing' });
  }
};
