import { useEffect, useOptimistic, useRef, useState, useTransition } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../api/client.js';
import { useCountdown } from '../../lib/useCountdown.js';
import { formatNaira } from '../../lib/money.js';
import { ErrorNotice, Loading } from '../../shared/Notice.jsx';
import { TicketList } from '../checkout/CheckoutPage.jsx';

function CancelDialog({ booking, onClose, onConfirm, pending, error }) {
  const ref = useRef(null);
  // The refund shown here comes from the server. We never calculate it in the browser.
  const preview = useQuery({ queryKey: ['refund', booking.id], queryFn: () => api.refundPreview(booking.id), gcTime: 0, staleTime: 0 });
  useEffect(() => { ref.current?.showModal(); }, []); // native <dialog>: focus trap + Esc for free
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="cancel-title">
      <h2 id="cancel-title">Cancel {booking.eventTitle}?</h2>
      {preview.isPending ? <Loading>Checking your refund…</Loading> : preview.error ? <ErrorNotice error={preview.error} /> : (
        <p>You will get back <strong>{formatNaira(preview.data.refundKobo)}</strong>{booking.status === 'PAID' ? ` (${preview.data.percent}% of what you paid)` : ''}. Your seats go back on sale.</p>
      )}
      <ErrorNotice error={error} />
      <div className="row">
        <button className="btn ghost" onClick={() => ref.current.close()} disabled={pending}>Keep booking</button>
        <button className="btn bad" disabled={pending || !preview.data} onClick={() => onConfirm(preview.data.refundKobo)}>{pending ? 'Cancelling…' : 'Cancel booking'}</button>
      </div>
    </dialog>
  );
}

function Bookings() {
  const qc = useQueryClient();
  const { data, isPending, error } = useQuery({ queryKey: ['bookings'], queryFn: api.myBookings });
  const [bookings, markCancelled] = useOptimistic(data ?? [], (cur, id) => cur.map((b) => (b.id === id ? { ...b, status: 'CANCELLED' } : b)));
  const [target, setTarget] = useState(null);
  const [cancelError, setCancelError] = useState(null);
  const [pending, start] = useTransition();

  function confirm(refundKobo) {
    setCancelError(null);
    start(async () => {
      markCancelled(target.id);
      try {
        await api.cancel({ bookingId: target.id, confirmRefundKobo: refundKobo });
        setTarget(null);
      } catch (e) {
        setCancelError(e);
        if (e.code === 'REFUND_CHANGED') await qc.invalidateQueries({ queryKey: ['refund', target.id] }); // show the new amount
      }
      await qc.invalidateQueries({ queryKey: ['bookings'] });
      qc.invalidateQueries({ queryKey: ['waitlist'] });
    });
  }

  if (isPending) return <Loading />;
  return (
    <section aria-labelledby="bk">
      <h2 id="bk">Bookings</h2>
      <ErrorNotice error={error} />
      {bookings.length === 0 && <p className="notice">No bookings yet. <Link to="/events">Find an event</Link></p>}
      {bookings.map((b) => (
        <article key={b.id} className="card">
          <h3>{b.eventTitle} <span className={`tag ${b.status === 'PAID' ? 'ok' : b.status === 'PENDING_PAYMENT' ? 'warn' : 'bad'}`}>{b.status.replace('_', ' ').toLowerCase()}</span></h3>
          <p>{b.quantity} × {b.tierName} · {formatNaira(b.totalKobo)} · ref {b.ref}</p>
          {b.status === 'CANCELLED' && b.refundKobo > 0 && <p className="muted">Refunded {formatNaira(b.refundKobo)}</p>}
          {b.status === 'PENDING_PAYMENT' && <Link className="btn" to={`/checkout/${b.id}`}>Finish payment</Link>}
          {b.status === 'PAID' && <TicketList tickets={b.tickets} />}
          {['PAID', 'PENDING_PAYMENT'].includes(b.status) && <button className="btn ghost" onClick={() => { setCancelError(null); setTarget(b); }}>Cancel booking</button>}
        </article>
      ))}
      {target && <CancelDialog booking={target} pending={pending} error={cancelError} onConfirm={confirm} onClose={() => setTarget(null)} />}
    </section>
  );
}

function WaitRow({ entry }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { label, expired } = useCountdown(entry.offer?.expiresAt, entry.offer?.serverNow);
  useEffect(() => { if (entry.status === 'OFFERED' && expired) qc.invalidateQueries({ queryKey: ['waitlist'] }); }, [entry.status, expired, qc]);
  const accept = useMutation({ mutationFn: () => api.acceptOffer({ entryId: entry.id }), onSuccess: (b) => { qc.invalidateQueries({ queryKey: ['waitlist'] }); navigate(`/checkout/${b.id}`); }, onError: () => qc.invalidateQueries({ queryKey: ['waitlist'] }) });
  const decline = useMutation({ mutationFn: () => api.declineOffer({ entryId: entry.id }), onSettled: () => qc.invalidateQueries({ queryKey: ['waitlist'] }) });
  const offered = entry.status === 'OFFERED' && !expired;
  return (
    <article className="card">
      <h3>{entry.eventTitle} · {entry.tierName}</h3>
      {entry.status === 'WAITING' && <p role="status">You are <strong>#{entry.position}</strong> in line. We'll offer you a seat when one frees up.</p>}
      {offered && <p role="status">A seat is yours for <strong className="timer">{label}</strong>. After that it goes to the next person.</p>}
      {(entry.status === 'EXPIRED' || (entry.status === 'OFFERED' && expired)) && <p className="notice bad" role="status">Your offer ran out of time and passed to the next person.</p>}
      <ErrorNotice error={accept.error ?? decline.error} />
      {offered && (
        <div className="row">
          <button className="btn" onClick={() => accept.mutate()} disabled={accept.isPending || decline.isPending}>{accept.isPending ? 'Claiming…' : 'Take the seat'}</button>
          <button className="btn ghost" onClick={() => decline.mutate()} disabled={accept.isPending || decline.isPending}>No thanks</button>
        </div>
      )}
    </article>
  );
}

function Waitlist() {
  // Poll so position and offers update without a refresh.
  const { data, isPending, error } = useQuery({ queryKey: ['waitlist'], queryFn: api.myWaitlist, refetchInterval: 5000 });
  if (isPending) return <Loading />;
  return (
    <section aria-labelledby="wl">
      <h2 id="wl">Waitlists</h2>
      <ErrorNotice error={error} />
      {data.length === 0 && <p className="muted">You're not on any waitlist. Sold-out events show a "Join waitlist" button.</p>}
      {data.map((w) => <WaitRow key={w.id} entry={w} />)}
    </section>
  );
}

export default function MyTickets() {
  return (
    <>
      <h1>My tickets</h1>
      <Waitlist />
      <Bookings />
    </>
  );
}
