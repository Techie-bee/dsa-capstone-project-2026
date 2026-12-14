import { useOptimistic, useState, useTransition } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../api/client.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { formatDate, formatNaira } from '../../lib/money.js';
import { ErrorNotice, Loading } from '../../shared/Notice.jsx';

function TierStub({ tier, eventId, user }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [qty, setQty] = useState(1);
  const [error, setError] = useState(null);
  const [pending, start] = useTransition();
  // Seats drop on screen the instant you press Book; React rolls it back by itself if the server says no.
  const [left, takeSeats] = useOptimistic(tier.left, (cur, n) => Math.max(0, cur - n));
  const soldOut = left <= 0;
  const canBook = user?.role === 'attendee';

  function book() {
    setError(null);
    start(async () => {
      takeSeats(qty);
      try {
        const b = await api.book({ eventId, tierId: tier.id, quantity: qty, idempotencyKey: crypto.randomUUID() });
        navigate(`/checkout/${b.id}`);
      } catch (e) {
        setError(e);
        await qc.invalidateQueries({ queryKey: ['event', eventId] });
      }
    });
  }
  function joinWaitlist() {
    setError(null);
    start(async () => {
      try { await api.joinWaitlist({ eventId, tierId: tier.id }); navigate('/me'); } catch (e) { setError(e); }
    });
  }

  return (
    <li className={`stub ${soldOut ? 'is-out' : ''}`}>
      <div className="stub-main">
        <h3>{tier.name}</h3>
        <p className="muted" aria-live="polite">{soldOut ? 'Sold out' : `${left} of ${tier.capacity} left`}</p>
        <ErrorNotice error={error} />
      </div>
      <div className="stub-side">
        <p className="price">{formatNaira(tier.priceCents)}</p>
        {!user ? (
          <Link className="btn" to="/login" state={{ from: `/events/${eventId}` }}>Log in to book</Link>
        ) : !canBook ? (
          <p className="muted">Only attendee accounts can book.</p>
        ) : soldOut ? (
          <button className="btn alt" onClick={joinWaitlist} disabled={pending}>{pending ? 'Joining…' : 'Join waitlist'}</button>
        ) : (
          <>
            <label className="qty">Tickets
              <select value={qty} onChange={(e) => setQty(Number(e.target.value))} disabled={pending}>
                {Array.from({ length: Math.min(left, 10) }, (_, i) => i + 1).map((n) => <option key={n}>{n}</option>)}
              </select>
            </label>
            <button className="btn" onClick={book} disabled={pending}>{pending ? 'Holding seats…' : `Book ${formatNaira(tier.priceCents * qty)}`}</button>
          </>
        )}
      </div>
    </li>
  );
}

export default function EventDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const { data: event, isPending, error } = useQuery({ queryKey: ['event', id], queryFn: () => api.getEvent(id), refetchInterval: 15000 }); // keeps seat counts fresh
  if (isPending) return <Loading />;
  if (error) return <><ErrorNotice error={error} /><Link to="/events">Back to events</Link></>;
  return (
    <article>
      <Link to="/events" className="muted">← All events</Link>
      <h1>{event.title}</h1>
      <p>{formatDate(event.startsAt)} · {event.venue}</p>
      {event.image && <img className="event-hero" src={event.image} alt="" />}
      <h2>Choose your ticket</h2>
      <ul className="stubs">{event.tiers.map((t) => <TierStub key={t.id} tier={t} eventId={event.id} user={user} />)}</ul>
    </article>
  );
}
