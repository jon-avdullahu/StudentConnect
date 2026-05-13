import { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { apiUrl, assetUrl, parseJsonResponse } from '../api';
import { useLocale } from '../context/LocaleContext';
import { useTeam } from '../context/TeamContext';
import ReportModal from '../components/ReportModal';

function readStoredUser() {
  try {
    const raw = localStorage.getItem('user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

const PLACEHOLDER =
  'https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&q=80&w=1200';

export default function ListingDetail() {
  const { id } = useParams();
  const { t } = useLocale();
  const { team } = useTeam();
  const navigate = useNavigate();
  const [me, setMe] = useState(() => readStoredUser());
  const [listing, setListing] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activePhoto, setActivePhoto] = useState(0);
  const [showReport, setShowReport] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useEffect(() => {
    setMe(readStoredUser());
    const onStorage = (e) => {
      if (e.key === 'user' || e.key === null) setMe(readStoredUser());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setLightboxOpen(false);
      } else if (e.key === 'ArrowRight') {
        setActivePhoto((i) => i + 1);
      } else if (e.key === 'ArrowLeft') {
        setActivePhoto((i) => i - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [lightboxOpen]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError('');
      setActivePhoto(0);
      try {
        const res = await fetch(apiUrl(`/api/listings/${id}`));
        const data = await parseJsonResponse(res);
        if (!cancelled) setListing(data);
      } catch (e) {
        if (!cancelled) {
          setListing(null);
          setError(e.message || 'Could not load this listing.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-16 animate-pulse">
        <div className="h-10 bg-slate-100 rounded-xl w-48 mb-8" />
        <div className="h-44 md:h-52 bg-slate-100 rounded-[2rem] mb-8" />
        <div className="h-8 bg-slate-100 rounded-lg w-2/3 mb-4" />
        <div className="h-4 bg-slate-100 rounded w-full mb-2" />
        <div className="h-4 bg-slate-100 rounded w-5/6" />
      </div>
    );
  }

  if (error || !listing) {
    return (
      <div className="max-w-lg mx-auto px-4 py-24 text-center">
        <div className="w-16 h-16 bg-red-50 text-red-500 rounded-2xl flex items-center justify-center mx-auto mb-6">
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-8 h-8">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z" />
          </svg>
        </div>
        <h1 className="text-2xl font-black text-slate-900 mb-2">{t('listingDetail.unavailable')}</h1>
        <p className="text-slate-500 font-medium mb-8">{error || t('listingDetail.unavailableSub')}</p>
        <Link
          to="/"
          className="inline-flex items-center font-bold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100 px-6 py-3 rounded-full transition-colors"
        >
          ← {t('listingDetail.backToListings')}
        </Link>
      </div>
    );
  }

  const photos = Array.isArray(listing.photos) && listing.photos.length > 0
    ? listing.photos.map(assetUrl)
    : [PLACEHOLDER];
  const safeActive = ((activePhoto % photos.length) + photos.length) % photos.length;
  const mainSrc = photos[safeActive] || PLACEHOLDER;
  const goPrevPhoto = () => setActivePhoto((i) => (((i - 1) % photos.length) + photos.length) % photos.length);
  const goNextPhoto = () => setActivePhoto((i) => (i + 1) % photos.length);
  const ownerName = (listing.owner_full_name || '').trim() || t('listing.ownerFallback');
  const ownerId = listing.owner_id;
  const isOwner = me && ownerId != null && Number(me.id) === Number(ownerId);
  const isStudent = me?.role === 'student';
  const canMessage = Boolean(me && isStudent && !isOwner && ownerId != null);

  const handleDelete = async () => {
    const token = localStorage.getItem('token');
    if (!token) return;
    setDeleting(true);
    try {
      const res = await fetch(apiUrl(`/api/listings/${id}`), {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      await parseJsonResponse(res);
      navigate('/');
    } catch (e) {
      setError(e.message || 'Failed to delete listing.');
      setShowDeleteConfirm(false);
    } finally {
      setDeleting(false);
    }
  };

  // Occupancy check
  const teamSize = team ? (team.members?.length ?? team.member_count ?? 1) : 1;
  const maxOcc = listing.max_occupants;
  const occupancyBlocked = isStudent && maxOcc != null && teamSize > maxOcc;

  // Property type label
  const PROP_TYPE_LABELS = { apartment: 'Apartment', house: 'House', studio: 'Studio', shared_room: 'Shared Room' };
  const posted =
    listing.created_at &&
    new Date(listing.created_at).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });

  return (
    <div className="max-w-5xl mx-auto px-4 py-10 pb-20">
      <Link
        to="/"
        className="inline-flex items-center text-sm font-bold text-slate-500 hover:text-blue-600 mb-8 transition-colors"
      >
        <span className="mr-2">←</span> {t('listingDetail.backAll')}
      </Link>

      <div className="bg-white rounded-[2rem] border border-slate-100 shadow-sm overflow-hidden">
        <div className="relative bg-slate-100 px-4 py-5 md:px-6 md:py-6">
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            aria-label="Enlarge photo"
            className="block w-full cursor-zoom-in focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-xl"
          >
            <img
              src={mainSrc}
              alt=""
              className="mx-auto block max-h-40 sm:max-h-44 md:max-h-48 w-auto max-w-full object-contain rounded-xl shadow-sm ring-1 ring-slate-200/60"
            />
          </button>
          <div className="absolute top-3 right-3 md:top-4 md:right-4 bg-white/95 backdrop-blur-md px-3 py-2 md:px-4 md:py-2.5 rounded-xl shadow-md border border-white/20">
            <span className="font-black text-slate-900 text-base md:text-lg tracking-tight">€{listing.price}</span>
            <span className="text-xs text-slate-500 font-bold ml-1 uppercase">{t('listingDetail.priceSuffix')}</span>
          </div>
        </div>

        {photos.length > 1 && (
          <div className="flex gap-2 p-4 overflow-x-auto border-t border-slate-100 bg-slate-50/80">
            {photos.map((url, i) => (
              <button
                key={`${url}-${i}`}
                type="button"
                onClick={() => {
                  setActivePhoto(i);
                  setLightboxOpen(true);
                }}
                className={`shrink-0 w-20 h-20 rounded-xl overflow-hidden border-2 transition-all ${
                  i === safeActive ? 'border-blue-500 ring-2 ring-blue-500/20' : 'border-transparent opacity-70 hover:opacity-100'
                }`}
              >
                <img src={url} alt="" className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        )}

        <div className="p-8 md:p-10">
          <h1 className="text-3xl md:text-4xl font-black text-slate-900 tracking-tight mb-4">{listing.title}</h1>

          <div className="flex flex-wrap items-center gap-4 mb-8 text-sm text-slate-500 font-semibold">
            <div className="flex items-center gap-2">
              <div className="w-10 h-10 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center text-sm font-bold">
                {ownerName.charAt(0).toUpperCase()}
              </div>
              <span className="text-slate-800">{ownerName}</span>
            </div>
            {posted && (
              <>
                <span className="text-slate-300">·</span>
                <span>{t('listingDetail.posted', { date: posted })}</span>
              </>
            )}
          </div>

          {/* ── Owner actions ─────────────────────────────────────────── */}
          {isOwner && (
            <div className="flex gap-3 mb-8">
              <Link
                to={`/listing/${id}/edit`}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold transition-colors"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
                Edit listing
              </Link>
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(true)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 text-sm font-bold transition-colors border border-red-100"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
                Delete listing
              </button>
            </div>
          )}

          {/* ── Delete confirmation dialog ─────────────────────────────── */}
          {showDeleteConfirm && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm px-4">
              <div className="bg-white rounded-2xl shadow-2xl p-8 max-w-sm w-full">
                <h3 className="text-xl font-black text-slate-900 mb-2">Delete this listing?</h3>
                <p className="text-sm text-slate-500 font-medium mb-6">This is permanent and cannot be undone. All photos and messages about this listing will also be removed.</p>
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={deleting}
                    className="flex-1 bg-red-600 text-white font-bold py-3 rounded-xl hover:bg-red-700 disabled:opacity-60 transition-colors"
                  >
                    {deleting ? 'Deleting…' : 'Yes, delete'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowDeleteConfirm(false)}
                    disabled={deleting}
                    className="flex-1 bg-slate-100 text-slate-700 font-bold py-3 rounded-xl hover:bg-slate-200 disabled:opacity-60 transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ── Property detail chips ──────────────────────────────────── */}
          <div className="flex flex-wrap gap-2 mb-8">
            {listing.property_type && (
              <span className="px-3 py-1.5 rounded-full bg-blue-50 text-blue-700 text-xs font-bold border border-blue-100">
                {PROP_TYPE_LABELS[listing.property_type] || listing.property_type}
              </span>
            )}
            {listing.bedrooms != null && (
              <span className="px-3 py-1.5 rounded-full bg-slate-100 text-slate-700 text-xs font-bold">
                🛏 {listing.bedrooms} bed{listing.bedrooms !== 1 ? 's' : ''}
              </span>
            )}
            {listing.bathrooms != null && (
              <span className="px-3 py-1.5 rounded-full bg-slate-100 text-slate-700 text-xs font-bold">
                🚿 {listing.bathrooms} bath{listing.bathrooms !== 1 ? 's' : ''}
              </span>
            )}
            {maxOcc != null && (
              <span className="px-3 py-1.5 rounded-full bg-violet-50 text-violet-700 text-xs font-bold border border-violet-100">
                👥 Max {maxOcc} person{maxOcc !== 1 ? 's' : ''}
              </span>
            )}
            {listing.furnished && (
              <span className="px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold border border-emerald-100">
                ✓ Furnished
              </span>
            )}
            {listing.utilities_included && (
              <span className="px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold border border-emerald-100">
                ✓ Utilities included
              </span>
            )}
            {listing.available_from && (
              <span className="px-3 py-1.5 rounded-full bg-amber-50 text-amber-700 text-xs font-bold border border-amber-100">
                📅 Available {new Date(listing.available_from).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
              </span>
            )}
          </div>

          <div className="mb-8">
            <h2 className="text-lg font-bold text-slate-900 mb-3">{t('listingDetail.about')}</h2>
            <p className="text-slate-600 leading-relaxed whitespace-pre-wrap font-medium">{listing.description}</p>
          </div>

          {/* Occupancy warning */}
          {isStudent && !isOwner && occupancyBlocked && (
            <div className="mb-6 flex items-start gap-3 bg-red-50 border border-red-200 rounded-2xl px-5 py-4">
              <svg className="w-5 h-5 text-red-500 shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <p className="text-sm font-semibold text-red-700">
                This property fits up to <strong>{maxOcc}</strong> person{maxOcc !== 1 ? 's' : ''}. Your team has <strong>{teamSize}</strong> members and cannot apply.
              </p>
            </div>
          )}

          {canMessage && !occupancyBlocked && (
            <div className="mt-10 pt-8 border-t border-slate-100">
              <div className="flex flex-col sm:flex-row gap-3">
                <Link
                  to={{
                    pathname: `/messages/${ownerId}`,
                    search: new URLSearchParams({ listing: String(listing.id) }).toString(),
                  }}
                  state={{ peerName: ownerName }}
                  className="inline-flex items-center justify-center w-full sm:w-auto font-bold bg-blue-600 text-white px-8 py-4 rounded-2xl shadow-lg shadow-blue-500/25 hover:bg-blue-700 transition-all active:scale-[0.99]"
                >
                  {t('listing.contactLandlord')}
                </Link>
                {team && (maxOcc == null || teamSize <= maxOcc) && (
                  <Link
                    to={{
                      pathname: `/messages/${ownerId}`,
                      search: new URLSearchParams({
                        listing: String(listing.id),
                        as_team: '1',
                      }).toString(),
                    }}
                    state={{ peerName: ownerName }}
                    className="inline-flex items-center justify-center w-full sm:w-auto font-bold bg-violet-600 text-white px-8 py-4 rounded-2xl shadow-lg shadow-violet-500/25 hover:bg-violet-700 transition-all active:scale-[0.99]"
                  >
                    {t('listing.messageAsTeam')}
                  </Link>
                )}
              </div>
              <p className="mt-3 text-sm text-slate-500 font-medium">{t('listing.contactHint')}</p>
              {team && (maxOcc == null || teamSize <= maxOcc) && (
                <p className="mt-1 text-sm text-violet-700 font-medium">{t('listing.teamContactHint')}</p>
              )}
            </div>
          )}

          {me && !isOwner && (
            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setShowReport(true)}
                className="text-xs font-bold text-slate-400 hover:text-red-500 transition-colors"
              >
                {t('report.button')}
              </button>
            </div>
          )}
          {showReport && (
            <ReportModal entityType="listing" entityId={listing.id} onClose={() => setShowReport(false)} />
          )}

          {!me && ownerId != null && (
            <div className="mt-10 pt-8 border-t border-slate-100">
              <p className="text-slate-600 font-medium mb-4">{t('listing.signInToContactLead')}</p>
              <Link
                to="/login"
                state={{
                  from: `/messages/${ownerId}?${new URLSearchParams({
                    listing: String(listing.id),
                  }).toString()}`,
                }}
                className="inline-flex items-center justify-center font-bold bg-blue-600 text-white px-8 py-4 rounded-2xl shadow-lg shadow-blue-500/25 hover:bg-blue-700 transition-all"
              >
                {t('listing.signInToContact')}
              </Link>
            </div>
          )}
        </div>
      </div>

      {lightboxOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Photo viewer"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 sm:p-8"
          onClick={() => setLightboxOpen(false)}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setLightboxOpen(false);
            }}
            aria-label="Close photo viewer"
            className="absolute top-4 right-4 z-10 w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center text-2xl font-bold backdrop-blur-md transition-colors"
          >
            ×
          </button>

          {photos.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  goPrevPhoto();
                }}
                aria-label="Previous photo"
                className="absolute left-2 sm:left-6 top-1/2 -translate-y-1/2 z-10 w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center text-2xl font-bold backdrop-blur-md transition-colors"
              >
                ‹
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  goNextPhoto();
                }}
                aria-label="Next photo"
                className="absolute right-2 sm:right-6 top-1/2 -translate-y-1/2 z-10 w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center text-2xl font-bold backdrop-blur-md transition-colors"
              >
                ›
              </button>
            </>
          )}

          <div
            className="relative max-w-6xl w-full h-full flex flex-col items-center justify-center gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={mainSrc}
              alt=""
              className="max-h-[80vh] max-w-full w-auto h-auto object-contain rounded-xl shadow-2xl"
            />
            {photos.length > 1 && (
              <>
                <p className="text-white/80 text-xs font-bold tracking-wide">
                  {safeActive + 1} / {photos.length}
                </p>
                <div className="flex gap-2 overflow-x-auto max-w-full px-2">
                  {photos.map((url, i) => (
                    <button
                      key={`lb-${url}-${i}`}
                      type="button"
                      onClick={() => setActivePhoto(i)}
                      className={`shrink-0 w-14 h-14 rounded-lg overflow-hidden border-2 transition-all ${
                        i === safeActive
                          ? 'border-white ring-2 ring-white/40'
                          : 'border-transparent opacity-60 hover:opacity-100'
                      }`}
                    >
                      <img src={url} alt="" className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
