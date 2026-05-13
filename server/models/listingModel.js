const { pool } = require('../db');

const PROPERTY_TYPES = ['apartment', 'house', 'studio', 'shared_room'];

class ListingModel {
  static async getAllActive(filters = {}) {
    const { max_price, min_price, search, property_type, bedrooms, furnished, max_occupants } = filters;

    let query = `
      SELECT l.*, u.full_name AS owner_full_name,
        COALESCE(json_agg(p.url) FILTER (WHERE p.url IS NOT NULL), '[]') as photos
      FROM listings l
      LEFT JOIN users u ON u.id = l.owner_id
      LEFT JOIN photos p ON l.id = p.listing_id
      WHERE l.status = $1
    `;
    const values = ['active'];
    let i = 2;

    if (max_price) { query += ` AND l.price <= $${i++}`; values.push(parseFloat(max_price)); }
    if (min_price) { query += ` AND l.price >= $${i++}`; values.push(parseFloat(min_price)); }
    if (search)    { query += ` AND (l.title ILIKE $${i} OR l.description ILIKE $${i})`; values.push(`%${search}%`); i++; }
    if (property_type && PROPERTY_TYPES.includes(property_type)) { query += ` AND l.property_type = $${i++}`; values.push(property_type); }
    if (bedrooms)  { query += ` AND l.bedrooms >= $${i++}`; values.push(parseInt(bedrooms, 10)); }
    if (furnished === 'true') { query += ` AND l.furnished = TRUE`; }
    if (max_occupants) { query += ` AND (l.max_occupants IS NULL OR l.max_occupants >= $${i++})`; values.push(parseInt(max_occupants, 10)); }

    query += ' GROUP BY l.id, u.full_name ORDER BY l.created_at DESC';
    const result = await pool.query(query, values);
    return result.rows;
  }

  static async getAllForOwner(ownerId) {
    const result = await pool.query(
      `SELECT l.*, u.full_name AS owner_full_name,
        COALESCE(json_agg(p.url) FILTER (WHERE p.url IS NOT NULL), '[]') as photos
       FROM listings l
       LEFT JOIN users u ON u.id = l.owner_id
       LEFT JOIN photos p ON l.id = p.listing_id
       WHERE l.owner_id = $1
       GROUP BY l.id, u.full_name
       ORDER BY l.created_at DESC`,
      [ownerId]
    );
    return result.rows;
  }

  static async getById(id) {
    const result = await pool.query(
      `SELECT l.*, u.full_name AS owner_full_name,
        COALESCE(json_agg(p.url) FILTER (WHERE p.url IS NOT NULL), '[]') as photos
       FROM listings l
       LEFT JOIN users u ON u.id = l.owner_id
       LEFT JOIN photos p ON l.id = p.listing_id
       WHERE l.id = $1
       GROUP BY l.id, u.full_name`,
      [id]
    );
    return result.rows[0];
  }

  static async create(owner_id, title, description, price, location_lat, location_lng, photos, extra = {}) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(
        `INSERT INTO listings
           (owner_id, title, description, price, location_lat, location_lng, status,
            property_type, bedrooms, bathrooms, max_occupants, furnished, utilities_included, available_from)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
         RETURNING *`,
        [
          owner_id, title, description, parseFloat(price),
          location_lat || null, location_lng || null, 'active',
          extra.property_type || 'apartment',
          extra.bedrooms || 1,
          extra.bathrooms || 1,
          extra.max_occupants || null,
          Boolean(extra.furnished),
          Boolean(extra.utilities_included),
          extra.available_from || null,
        ]
      );

      const listing = result.rows[0];
      listing.photos = [];
      for (const url of (photos || [])) {
        await client.query('INSERT INTO photos (listing_id, url) VALUES ($1, $2)', [listing.id, url]);
        listing.photos.push(url);
      }
      await client.query('COMMIT');
      return listing;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  static async update(id, updates, values, valIndex, photos) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      if (updates.length > 0) {
        values.push(id);
        await client.query(`UPDATE listings SET ${updates.join(', ')} WHERE id = $${valIndex}`, values);
      }
      if (photos && Array.isArray(photos)) {
        await client.query('DELETE FROM photos WHERE listing_id = $1', [id]);
        for (const url of photos) {
          await client.query('INSERT INTO photos (listing_id, url) VALUES ($1, $2)', [id, url]);
        }
      }
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  static async checkOwnership(id, userId) {
    const result = await pool.query('SELECT owner_id FROM listings WHERE id = $1', [id]);
    if (result.rowCount === 0) return null;
    return result.rows[0].owner_id === userId;
  }

  static async delete(id) {
    await pool.query('DELETE FROM listings WHERE id = $1', [id]);
  }
}

module.exports = ListingModel;
