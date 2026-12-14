import { useState, useTransition } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../api/client.js';
import { ApiError } from '../../api/errors.js';
import { koboToNairaText, nairaToKobo } from '../../lib/money.js';
import { ErrorNotice, Loading } from '../../shared/Notice.jsx';

const CATEGORIES = ['Music', 'Business', 'Workshop'];
const newTier = () => ({ key: crypto.randomUUID(), id: null, name: '', price: '', capacity: '', sold: 0 });
const pad = (n) => String(n).padStart(2, '0');
// <input type="datetime-local"> wants local time as YYYY-MM-DDTHH:mm
const toLocalInput = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };

function FormBody({ existing }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [f, setF] = useState(() => ({
    title: existing?.title ?? '', category: existing?.category ?? CATEGORIES[0], city: existing?.city ?? '',
    venue: existing?.venue ?? '', startsAt: existing ? toLocalInput(existing.startsAt) : '',
  }));
  const [tiers, setTiers] = useState(() => existing
    ? existing.tiers.map((t) => ({ key: t.id, id: t.id, name: t.name, price: koboToNairaText(t.priceCents), capacity: String(t.capacity), sold: t.sold }))
    : [newTier()]);
  const [error, setError] = useState(null);
  const [pending, start] = useTransition();
  const field = (k) => ({ value: f[k], onChange: (e) => setF((s) => ({ ...s, [k]: e.target.value })) });
  const setTier = (key, patch) => setTiers((ts) => ts.map((t) => (t.key === key ? { ...t, ...patch } : t)));

  function submit(e) {
    e.preventDefault();
    setError(null);
    if (Number.isNaN(Date.parse(f.startsAt))) return setError(new ApiError('INVALID_EVENT', 'Pick a start date and time.'));
    const out = [];
    for (const t of tiers) {
      const priceCents = nairaToKobo(t.price); // naira text -> whole minor currency units, no decimals ever reach the API
      if (priceCents === null) return setError(new ApiError('INVALID_EVENT', `Enter a valid price for "${t.name || 'the new ticket type'}", like 5000 or 2500.50.`));
      out.push({ id: t.id ?? undefined, name: t.name, priceCents, capacity: Number(t.capacity) });
    }
    const body = { ...f, startsAt: new Date(f.startsAt).toISOString(), tiers: out };
    start(async () => {
      try {
        if (existing) await api.updateEvent({ id: existing.id, ...body }); else await api.createEvent(body);
        await qc.invalidateQueries({ queryKey: ['organizer-events'] });
        qc.invalidateQueries({ queryKey: ['events'] });
        qc.invalidateQueries({ queryKey: ['cities'] });
        navigate('/organizer');
      } catch (err) { setError(err); }
    });
  }

  return (
    <section className="wide-form">
      <Link to="/organizer" className="muted">← Your events</Link>
      <h1>{existing ? 'Edit event' : 'New event'}</h1>
      {!existing && <p className="muted">It saves as a draft. Attendees can't see it until you publish it.</p>}
      <form className="form" onSubmit={submit}>
        <label>Event title<input {...field('title')} required maxLength={80} /></label>
        <div className="row">
          <label>Category
            <select {...field('category')}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
          </label>
          <label>City<input {...field('city')} required placeholder="Lagos" /></label>
        </div>
        <label>Venue<input {...field('venue')} required placeholder="Freedom Park" /></label>
        <label>Starts<input type="datetime-local" {...field('startsAt')} required /></label>

        <fieldset>
          <legend>Ticket types</legend>
          {tiers.map((t, i) => (
            <div className="tier-row" key={t.key}>
              <label>Name<input value={t.name} onChange={(e) => setTier(t.key, { name: e.target.value })} required placeholder="Regular" /></label>
              <label>Price (₦)<input value={t.price} onChange={(e) => setTier(t.key, { price: e.target.value })} required inputMode="decimal" placeholder="5000" /></label>
              <label>Seats<input type="number" min={Math.max(1, t.sold)} step="1" value={t.capacity} onChange={(e) => setTier(t.key, { capacity: e.target.value })} required /></label>
              <button type="button" className="btn ghost" disabled={t.sold > 0 || tiers.length === 1}
                title={t.sold > 0 ? 'Tickets were already sold, so this type can’t be removed' : undefined}
                onClick={() => setTiers((ts) => ts.filter((x) => x.key !== t.key))} aria-label={`Remove ticket type ${i + 1}`}>Remove</button>
              {t.sold > 0 && <p className="muted tier-note">{t.sold} sold. Seats can't go below that.</p>}
            </div>
          ))}
          <div><button type="button" className="btn ghost" onClick={() => setTiers((ts) => [...ts, newTier()])}>Add ticket type</button></div>
        </fieldset>

        <ErrorNotice error={error} />
        <div className="actions">
          <button className="btn" disabled={pending}>{pending ? 'Saving…' : existing ? 'Save changes' : 'Save as draft'}</button>
          <Link className="btn ghost" to="/organizer">Cancel</Link>
        </div>
      </form>
    </section>
  );
}

export default function EventForm() {
  const { id } = useParams(); // no id means we are creating
  const events = useQuery({ queryKey: ['organizer-events'], queryFn: api.organizerEvents, enabled: Boolean(id) });
  if (id && events.isPending) return <Loading />;
  const existing = id ? events.data?.find((e) => e.id === id) : null;
  if (id && !existing) return <><p className="notice bad" role="alert">We couldn't find that event in your list.</p><Link to="/organizer">Back to your events</Link></>;
  return <FormBody key={id ?? 'new'} existing={existing} />;
}