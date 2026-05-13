import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import ListingCard from '../components/ListingCard';
import { fetchMyListings } from '../api';
import { useLocale } from '../context/LocaleContext';

function readStoredUser() {
  try {
    const raw = localStorage.getItem('user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

const STATUS_KEY = {
  active: 'myListings.statusActive',
  inactive: 'myListings.statusInactive',
  rented: 'myListings.statusRented',
};

const STATUS_CLASS = {
  active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  inactive: 'bg-slate-100 text-slate-600 border-slate-200',
  rented: 'bg-amber-50 text-amber-700 border-amber-200',
};

export default function MyListings() {
  const { t } = useLocale();
  const navigate = useNavigate();
  const [me] = useState(() => readStoredUser());
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!me) {
      navigate('/login', { replace: true, state: { from: '/my-listings' } });
      return;
    }
    if (String(me.role || '').toLowerCase().trim() !== 'landlord') {
      navigate('/', { replace: true });
    }
  }, [me, navigate]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const data = await fetchMyListings();
        if (!cancelled) setListings(Array.isArray(data) ? data : []);
      } catch (e) {
        if (!cancelled) setError(e.message || t('myListings.fetchError'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [t]);

  if (!me || String(me.role || '').toLowerCase().trim() !== 'landlord') return null;

  return (
    <div className="py-16 px-4 max-w-7xl mx-auto">
      <div className="mx-auto max-w-3xl text-center mb-12">
        <h1 className="text-4xl md:text-5xl font-black tracking-tight text-slate-900 mb-4 leading-tight">
          {t('myListings.title')}
        </h1>
        <p className="text-lg leading-relaxed text-slate-500 mb-8 max-w-2xl mx-auto font-medium">
          {t('myListings.subtitle')}
        </p>
        <Link
          to="/create"
          className="inline-flex items-center font-bold bg-blue-600 text-white px-6 py-3 rounded-full shadow-md shadow-blue-500/30 hover:bg-blue-700 hover:shadow-lg transition-all"
        >
          + {t('nav.postListing')}
        </Link>
      </div>

      {error && (
        <div className="text-center py-12 mb-8 bg-red-50/50 rounded-[2rem] border border-red-100" role="alert">
          <p className="text-red-600 font-bold">{error}</p>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {[1, 2, 3].map((i) => (
            <div key={i} className="animate-pulse bg-white rounded-[2rem] h-96 shadow-sm border border-slate-100">
              <div className="bg-slate-100 w-full h-56 rounded-t-[2rem]"></div>
              <div className="p-6 space-y-4">
                <div className="h-6 bg-slate-100 rounded-full w-3/4"></div>
                <div className="h-4 bg-slate-100 rounded-full w-1/2"></div>
                <div className="h-4 bg-slate-100 rounded-full w-full"></div>
              </div>
            </div>
          ))}
        </div>
      ) : listings.length === 0 ? (
        <div className="text-center py-24 bg-blue-50/50 rounded-[3rem] border border-blue-100">
          <div className="w-16 h-16 bg-blue-100 text-blue-600 rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-sm">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-8 h-8">
              <path strokeLinecap="round" strokeLinejoin="round" d="m2.25 12 8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75M8.25 21h8.25" />
            </svg>
          </div>
          <h3 className="text-2xl font-bold text-slate-900 mb-3">{t('myListings.empty')}</h3>
          <Link
            to="/create"
            className="inline-flex items-center mt-2 font-bold bg-blue-600 text-white px-6 py-3 rounded-full shadow-md shadow-blue-500/30 hover:bg-blue-700 hover:shadow-lg transition-all"
          >
            {t('myListings.emptyCta')}
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {listings.map((listing) => {
            const statusKey = String(listing.status || '').toLowerCase();
            const statusLabel = STATUS_KEY[statusKey] ? t(STATUS_KEY[statusKey]) : listing.status;
            const statusClass = STATUS_CLASS[statusKey] || STATUS_CLASS.inactive;
            return (
              <div key={listing.id} className="relative">
                <ListingCard listing={listing} />
                {listing.status && (
                  <span
                    className={`pointer-events-none absolute top-4 left-4 z-20 px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider border ${statusClass}`}
                  >
                    {statusLabel}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
