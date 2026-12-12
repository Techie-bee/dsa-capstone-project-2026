import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { api } from '../../api/client.js';
import { useCountdown } from '../../lib/useCountdown.js';
import { formatNaira } from '../../lib/money.js';
import { ErrorNotice, Loading } from '../../shared/Notice.jsx';

export function TicketList({ tickets }) {
  const list = tickets ?? [];
  if (list.length === 0) return <p className="muted">No tickets yet.</p>;
  return (
    <ul className="tickets">
      {list.map((t) => (
        <li key={t.id} className="stub">
          <div className="stub-main">
            <h3>Ticket {t.id}</h3>
            <p className="muted">{t.used ? 'Already used' : 'Show this at the door'}</p>
            <code className="payload">{t.payload}</code>
          </div>
          <div className="stub-side">
            <QRCodeSVG value={t.payload} size={112} title={`QR code for ticket ${t.id}`} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function CheckoutPage() {
  const { bookingId } = useParams();
  const qc = useQueryClient();

  const { data: booking, error, isPending, refetch } = useQuery({
    queryKey: ['booking', bookingId],
    queryFn: () => api.getBooking(bookingId),
  });

  // Resolve event/tier names (backend booking has no eventTitle/tierName).
  const { data: event } = useQuery({
    queryKey: ['event', booking?.eventId],
    queryFn: () => api.getEvent(booking.eventId),
    enabled: !!booking?.eventId,
  });

  const tierName =
    booking?.tierName ||
    event?.tiers?.find((t) => t.id === booking?.tierId)?.name ||
    '';
  const eventTitle = booking?.eventTitle || event?.title || 'your booking';

  const holding = booking?.status === 'PENDING_PAYMENT';
  const { label, expired } = useCountdown(holding ? booking.expiresAt : null, booking?.serverNow);
  const payKey = useRef(crypto.randomUUID());
  const [card, setCard] = useState({ name: '', number: '', expiry: '', cvc: '' });
  const field = (k) => ({ value: card[k], onChange: (e) => setCard((c) => ({ ...c, [k]: e.target.value })) });

  useEffect(() => { if (holding && expired) refetch(); }, [holding, expired, refetch]);

  const pay = useMutation({
    mutationFn: () => api.pay({ bookingId, card, idempotencyKey: payKey.current }),
    onSuccess: (b) => {
      qc.setQueryData(['booking', bookingId], b);
      qc.invalidateQueries({ queryKey: ['bookings'] });
      qc.invalidateQueries({ queryKey: ['event'] });
    },
    onError: (e) => { if (e.code === 'BOOKING_EXPIRED') refetch(); },
  });

  if (isPending) return <Loading />;
  if (error) return <><ErrorNotice error={error} /><Link to="/me">Go to my tickets</Link></>;

  if (booking.status === 'PAID') {
    return (
      <section>
        <h1>You're booked</h1>
        <p className="notice ok" role="status">Payment received. Your reference is <strong>{booking.ref}</strong>.</p>
        <TicketList tickets={booking.tickets ?? []} />
        <p><Link to="/me">See all my tickets</Link></p>
      </section>
    );
  }
  if (booking.status !== 'PENDING_PAYMENT') {
    return (
      <section>
        <h1>This booking is {booking.status === 'EXPIRED' ? 'no longer held' : 'cancelled'}</h1>
        <p className="notice bad" role="alert">
          {booking.status === 'EXPIRED'
            ? 'Your hold ran out and the seats went back on sale.'
            : 'The seats have been released.'}
        </p>
        <Link className="btn" to={`/events/${booking.eventId ?? ''}`}>Choose tickets again</Link>
      </section>
    );
  }

  return (
    <section className="narrow">
      <h1>Pay for {eventTitle}</h1>
      <p>{booking.quantity} × {tierName || 'ticket'} · <strong>{formatNaira(booking.totalKobo)}</strong></p>
      <p className={`timer ${expired ? 'bad' : ''}`} role="timer" aria-live="off">
        Seats held for <strong>{label}</strong>
      </p>
      <form className="form" onSubmit={(e) => { e.preventDefault(); pay.mutate(); }}>
        <label>Name on card<input {...field('name')} required autoComplete="cc-name" /></label>
        <label>Card number<input {...field('number')} required inputMode="numeric" autoComplete="cc-number" placeholder="4242 4242 4242 4242" /></label>
        <div className="row">
          <label>Expiry<input {...field('expiry')} required autoComplete="cc-exp" placeholder="MM/YY" /></label>
          <label>CVC<input {...field('cvc')} required inputMode="numeric" autoComplete="cc-csc" maxLength={4} /></label>
        </div>
        <ErrorNotice error={pay.error} />
        <button className="btn" disabled={pay.isPending || expired}>
          {pay.isPending ? 'Paying…' : expired ? 'Hold expired' : `Pay ${formatNaira(booking.totalKobo)}`}
        </button>
        <p className="muted">Test payment only. No real money moves. Card ending 0002 is always declined.</p>
      </form>
    </section>
  );
}