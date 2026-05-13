import { useState, useEffect } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { apiUrl, assetUrl, parseJsonResponse } from '../api';

function getToken() {
  try { return localStorage.getItem('token') || ''; } catch { return ''; }
}
function readStoredUser() {
  try { const r = localStorage.getItem('user'); return r ? JSON.parse(r) : null; } catch { return null; }
}

export default function EditListing() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [existingPhotos, setExistingPhotos] = useState([]);
  const [newFiles, setNewFiles] = useState([]);
  const [newPreviews, setNewPreviews] = useState([]);
  const [formData, setFormData] = useState({
    title: '', description: '', price: '',
    property_type: 'apartment', bedrooms: '1', bathrooms: '1',
    max_occupants: '', furnished: false, utilities_included: false, available_from: '',
    status: 'active',
  });

  useEffect(() => {
    const user = readStoredUser();
    if (!user || user.role !== 'landlord') { navigate('/'); return; }

    (async () => {
      try {
        const res = await fetch(apiUrl(`/api/listings/${id}`));
        const data = await parseJsonResponse(res);
        if (String(data.owner_id) !== String(user.id)) { navigate(`/listing/${id}`); return; }
        setFormData({
          title: data.title || '',
          description: data.description || '',
          price: data.price != null ? String(data.price) : '',
          property_type: data.property_type || 'apartment',
          bedrooms: data.bedrooms != null ? String(data.bedrooms) : '1',
          bathrooms: data.bathrooms != null ? String(data.bathrooms) : '1',
          max_occupants: data.max_occupants != null ? String(data.max_occupants) : '',
          furnished: Boolean(data.furnished),
          utilities_included: Boolean(data.utilities_included),
          available_from: data.available_from
            ? data.available_from.slice(0, 10)
            : '',
          status: data.status || 'active',
        });
        setExistingPhotos(Array.isArray(data.photos) ? data.photos : []);
      } catch (e) {
        setError(e.message || 'Could not load listing.');
      } finally {
        setLoading(false);
      }
    })();
  }, [id, navigate]);

  const handleFileChange = (e) => {
    const selected = Array.from(e.target.files);
    setNewFiles((prev) => [...prev, ...selected]);
    setNewPreviews((prev) => [...prev, ...selected.map((f) => URL.createObjectURL(f))]);
  };

  const removeExisting = (idx) => setExistingPhotos((prev) => prev.filter((_, i) => i !== idx));
  const removeNew = (idx) => {
    URL.revokeObjectURL(newPreviews[idx]);
    setNewFiles((prev) => prev.filter((_, i) => i !== idx));
    setNewPreviews((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const token = getToken();
    if (!token) return;
    setSaving(true);
    setError('');
    try {
      const payload = new FormData();
      payload.append('title', formData.title);
      payload.append('description', formData.description);
      payload.append('price', formData.price);
      payload.append('property_type', formData.property_type);
      payload.append('bedrooms', formData.bedrooms);
      payload.append('bathrooms', formData.bathrooms);
      if (formData.max_occupants) payload.append('max_occupants', formData.max_occupants);
      payload.append('furnished', String(formData.furnished));
      payload.append('utilities_included', String(formData.utilities_included));
      if (formData.available_from) payload.append('available_from', formData.available_from);
      payload.append('status', formData.status);
      // Keep surviving existing photos
      existingPhotos.forEach((url) => payload.append('photos', url));
      // Append brand-new files
      newFiles.forEach((f) => payload.append('photos', f));

      const res = await fetch(apiUrl(`/api/listings/${id}`), {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` },
        body: payload,
      });
      await parseJsonResponse(res);
      navigate(`/listing/${id}`);
    } catch (err) {
      setError(err.message || 'Failed to save changes.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-16 animate-pulse">
        <div className="h-10 bg-slate-100 rounded-xl w-48 mb-8" />
        <div className="space-y-6">{[1, 2, 3].map((i) => <div key={i} className="h-14 bg-slate-100 rounded-2xl" />)}</div>
      </div>
    );
  }

  const inputCls = 'w-full bg-slate-50 border border-slate-200 rounded-2xl px-5 py-4 text-slate-900 font-medium placeholder-slate-400 focus:outline-none focus:ring-4 focus:ring-blue-500/20 focus:border-blue-500 transition-all';

  return (
    <div className="w-full max-w-5xl mx-auto bg-white min-h-[90vh] shadow-sm border-x border-slate-100 p-8 md:p-12">
      <Link to={`/listing/${id}`} className="inline-flex items-center text-sm font-bold text-slate-500 hover:text-blue-600 mb-8 transition-colors">
        ← Back to listing
      </Link>

      <h2 className="text-4xl font-black text-slate-900 mb-2 tracking-tight">Edit Listing</h2>
      <p className="text-slate-500 font-medium mb-10 text-lg">Update the details below and save.</p>

      {error && <div className="bg-red-50 text-red-600 px-5 py-4 rounded-xl mb-8 text-sm font-bold border border-red-100">{error}</div>}

      <form onSubmit={handleSubmit} className="space-y-8">
        <div>
          <label className="text-sm font-bold text-slate-700 block mb-2 px-1">Title</label>
          <input type="text" required className={inputCls} value={formData.title} onChange={(e) => setFormData({ ...formData, title: e.target.value })} />
        </div>
        <div>
          <label className="text-sm font-bold text-slate-700 block mb-2 px-1">Description</label>
          <textarea required rows={5} className={`${inputCls} resize-none leading-relaxed`} value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className="text-sm font-bold text-slate-700 block mb-2 px-1">Price (€/mo)</label>
            <input type="number" required min="1" className={inputCls} value={formData.price} onChange={(e) => setFormData({ ...formData, price: e.target.value })} />
          </div>
          <div>
            <label className="text-sm font-bold text-slate-700 block mb-2 px-1">Status</label>
            <select className={inputCls} value={formData.status} onChange={(e) => setFormData({ ...formData, status: e.target.value })}>
              <option value="active">Active</option>
              <option value="inactive">Inactive (hidden)</option>
              <option value="rented">Rented</option>
            </select>
          </div>
          <div>
            <label className="text-sm font-bold text-slate-700 block mb-2 px-1">Property Type</label>
            <select className={inputCls} value={formData.property_type} onChange={(e) => setFormData({ ...formData, property_type: e.target.value })}>
              <option value="apartment">Apartment</option>
              <option value="house">House</option>
              <option value="studio">Studio</option>
              <option value="shared_room">Shared Room</option>
            </select>
          </div>
          <div>
            <label className="text-sm font-bold text-slate-700 block mb-2 px-1">Available From</label>
            <input type="date" className={inputCls} value={formData.available_from} onChange={(e) => setFormData({ ...formData, available_from: e.target.value })} />
          </div>
          <div>
            <label className="text-sm font-bold text-slate-700 block mb-2 px-1">Bedrooms</label>
            <input type="number" min="1" max="20" className={inputCls} value={formData.bedrooms} onChange={(e) => setFormData({ ...formData, bedrooms: e.target.value })} />
          </div>
          <div>
            <label className="text-sm font-bold text-slate-700 block mb-2 px-1">Bathrooms</label>
            <input type="number" min="1" max="10" className={inputCls} value={formData.bathrooms} onChange={(e) => setFormData({ ...formData, bathrooms: e.target.value })} />
          </div>
          <div>
            <label className="text-sm font-bold text-slate-700 block mb-2 px-1">
              Max Occupants
              <span className="ml-2 text-xs font-semibold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full">Limits team size</span>
            </label>
            <input type="number" min="1" max="20" placeholder="No limit" className={inputCls} value={formData.max_occupants} onChange={(e) => setFormData({ ...formData, max_occupants: e.target.value })} />
          </div>
          <div className="flex flex-col gap-4 justify-center">
            {[['furnished', 'Furnished'], ['utilities_included', 'Utilities Included']].map(([key, label]) => (
              <label key={key} className="flex items-center gap-3 cursor-pointer">
                <div className="relative">
                  <input type="checkbox" checked={formData[key]} onChange={(e) => setFormData({ ...formData, [key]: e.target.checked })} className="sr-only peer" />
                  <div className="w-11 h-6 bg-slate-200 rounded-full peer-checked:bg-blue-600 transition-colors" />
                  <div className="absolute left-0.5 top-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform peer-checked:translate-x-5" />
                </div>
                <span className="text-sm font-bold text-slate-700">{label}</span>
              </label>
            ))}
          </div>
        </div>

        {/* Photos */}
        <div className="bg-slate-50 rounded-3xl border border-slate-200 p-6">
          <p className="text-lg font-black text-slate-900 mb-4">Photos</p>
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {existingPhotos.map((url, i) => (
              <div key={url} className="relative aspect-square rounded-2xl overflow-hidden group border border-slate-200">
                <img src={assetUrl(url)} alt="" className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-300" />
                <button type="button" onClick={() => removeExisting(i)}
                  className="absolute top-1.5 right-1.5 w-7 h-7 bg-red-600 text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-md text-xs font-bold">✕</button>
              </div>
            ))}
            {newPreviews.map((url, i) => (
              <div key={url} className="relative aspect-square rounded-2xl overflow-hidden group border border-blue-200">
                <img src={url} alt="" className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-300" />
                <div className="absolute top-1 left-1 bg-blue-600 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">New</div>
                <button type="button" onClick={() => removeNew(i)}
                  className="absolute top-1.5 right-1.5 w-7 h-7 bg-red-600 text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-md text-xs font-bold">✕</button>
              </div>
            ))}
            <label className="aspect-square rounded-2xl border-2 border-dashed border-slate-300 bg-white hover:bg-blue-50 hover:border-blue-400 flex flex-col items-center justify-center cursor-pointer transition-colors group">
              <div className="w-10 h-10 bg-blue-100 text-blue-600 rounded-full flex items-center justify-center mb-1 group-hover:scale-110 transition-transform">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4.5v15m7.5-7.5h-15" /></svg>
              </div>
              <span className="text-xs font-bold text-slate-500 group-hover:text-blue-600">Add photos</span>
              <input type="file" multiple accept="image/*" onChange={handleFileChange} className="hidden" />
            </label>
          </div>
        </div>

        <div className="flex gap-3 pt-2">
          <button type="submit" disabled={saving}
            className="flex-1 sm:flex-none bg-blue-600 text-white font-bold py-4 px-10 rounded-2xl shadow-xl shadow-blue-500/30 hover:bg-blue-700 transition-all disabled:opacity-60">
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
          <Link to={`/listing/${id}`} className="flex-1 sm:flex-none inline-flex items-center justify-center bg-slate-100 text-slate-700 font-bold py-4 px-8 rounded-2xl hover:bg-slate-200 transition-colors">
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
