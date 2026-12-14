import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '../../api/client.js';
import { formatDate, formatNaira, nairaToKobo } from '../../lib/money.js';
import { ErrorNotice, Loading } from '../../shared/Notice.jsx';

const CATEGORIES = ['Music', 'Business', 'Workshop'];
const CITY_KEY = 'doorlist.city';
// localStorage is only a convenience (remember your city). If it is blocked or empty, the page still works.
const savedCity = () => { try { return localStorage.getItem(CITY_KEY) ?? ''; } catch { return ''; } };
const saveCity = (c) => { try { c ? localStorage.setItem(CITY_KEY, c) : localStorage.removeItem(CITY_KEY); } catch { /* ignore */ } };

export default function EventsPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const category = params.get('category') ?? '';
  const city = params.get('city') ?? '';
  const sort = params.get('sort') ?? 'date';
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const [fromDate, setFromDate] = useState(from);
  const [toDate, setToDate] = useState(to);
  const maxPrice = params.get('maxPrice') ?? '';
  const maxPriceCents = maxPrice ? nairaToKobo(maxPrice) : null;
  const set = (key, value) => setParams((p) => { const n = new URLSearchParams(p); if (value) n.set(key, value); else n.delete(key); return n; }, { replace: true });

 
  useEffect(() => { const c = savedCity(); if (c && !params.has('city')) set('city', c); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  useEffect(() => {
    setFromDate(from);
    setToDate(to);
  }, [from, to]);

  const cities = useQuery({ queryKey: ['cities'], queryFn: api.listCities, staleTime: 60000 });
  const { data: events, isPending, error } = useQuery({
    queryKey: ['events', { q, category, city, sort, from, to, maxPriceCents }],
    queryFn: () => api.listEvents({
      q, category, city, sort, from, to,
      ...(maxPriceCents !== null && { maxPriceCents }),
    }),
    placeholderData: keepPreviousData,
  });

  return (
    <section>
      <h1>{city ? `Events in ${city}` : 'All upcoming events'}</h1>
      <form className="filters" role="search" onSubmit={(e) => e.preventDefault()}>
        <label>City
          <select value={city} onChange={(e) => { saveCity(e.target.value); set('city', e.target.value); }}>
            <option value="">All cities</option>
            {cities.data?.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label>Search<input type="search" value={q} onChange={(e) => set('q', e.target.value)} placeholder="Title or venue" /></label>
        <label>Category
          <select value={category} onChange={(e) => set('category', e.target.value)}>
            <option value="">All</option>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label>From date
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            onBlur={() => set('from', fromDate)}
          />
        </label>
        <label>To date
          <input
            type="date"
            value={toDate}
            min={fromDate || undefined}
            onChange={(e) => setToDate(e.target.value)}
            onBlur={() => set('to', toDate)}
          />
        </label>
        <label>Maximum price (₦)
          <input
            type="number"
            min="0"
            step="0.01"
            value={maxPrice}
            onChange={(e) => set('maxPrice', e.target.value)}
            placeholder="e.g. 5000"
          />
        </label>
        <label>Sort by
          <select value={sort} onChange={(e) => set('sort', e.target.value)}>
            <option value="date">Soonest first</option>
            <option value="price">Lowest price</option>
            <option value="availability">Most seats available</option>
          </select>
        </label>
      </form>
      <ErrorNotice error={error} />
      {isPending && <Loading />}
      {events?.length === 0 && (
        <p className="notice">
          No events match.{' '}
          <button
            className="link"
            onClick={() => {
              saveCity('');
              setFromDate('');
              setToDate('');
              setParams({});
            }}
          >
            Clear filters
          </button>
        </p>
      )}
      <ul className="grid" aria-live="polite">
        {events?.map((e) => {
          // const totalLeft = e.tiers.reduce((s, t) => s + t.left, 0);
          // const from = Math.min(...e.tiers.map((t) => t.priceCents));
          const totalLeft = e.seatsLeft ?? 0;
          const from = e.minPriceCents ?? 0;
          return (
            <li key={e.id} className="card">
              {e.image && <img className="card-img" src={e.image} alt="" loading="lazy" />}
              <p className="muted">{e.category} · {formatDate(e.startsAt)}</p>
              <h2><Link to={`/events/${e.id}`}>{e.title}</Link></h2>
              <p>{e.venue}</p>
              <p><strong>From {formatNaira(from)}</strong> {totalLeft === 0 ? <span className="tag bad">Sold out · waitlist open</span> : totalLeft <= 5 ? <span className="tag warn">Only {totalLeft} left</span> : null}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
