import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../api/client.js';
import { formatDate, formatNaira } from '../../lib/money.js';
import { ErrorNotice, Loading } from '../../shared/Notice.jsx';

export default function OrganizerPage() {
  const qc = useQueryClient();
  const { data, isPending, error } = useQuery({ queryKey: ['organizer-events'], queryFn: api.organizerEvents, refetchInterval: 10000 });
  const toggle = useMutation({
    mutationFn: ({ id, published }) => api.setPublished({ id, published }),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['organizer-events'] });
      qc.invalidateQueries({ queryKey: ['events'] }); // attendees' lists change when you publish or unpublish
      qc.invalidateQueries({ queryKey: ['cities'] });
    },
  });

  const removeEvent = useMutation({
    mutationFn: (id) => api.deleteEvent(id),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['organizer-events'] });
      qc.invalidateQueries({ queryKey: ['events'] });
      qc.invalidateQueries({ queryKey: ['cities'] });
    },
  });
  if (isPending) return <Loading />;
  return (
    <section>
      <div className="page-head">
        <h1>Your events</h1>
        <Link className="btn" to="/organizer/new">New event</Link>
      </div>
      <p className="muted">You only see bookings for events you own. New events start as drafts and stay hidden from attendees until you publish them.</p>
      <ErrorNotice error={error} />
      {data?.length === 0 && <p className="notice">You haven't created any events yet. Press "New event" to start.</p>}
      {data?.map((e) => (
        <article key={e.id} className="card">
          <h2>{e.title} <span className={`tag ${e.published ? 'ok' : 'warn'}`}>{e.published ? 'Published' : 'Draft'}</span></h2>
          <p className="muted">{formatDate(e.startsAt)} · {e.venue}{e.city ? `, ${e.city}` : ''}</p>
          <p><strong>{e.paidBookings}</strong> paid bookings · <strong>{formatNaira(e.revenueKobo)}</strong> · {e.waitlistCount} on waitlist</p>
          <table>
            <caption className="sr">Ticket types for {e.title}</caption>
            <thead><tr><th scope="col">Ticket type</th><th scope="col">Price</th><th scope="col">Sold</th><th scope="col">Fill</th></tr></thead>
            <tbody>
              {(e.tiers ?? []).map((t) => (
                <tr key={t.id}>
                  <th scope="row">{t.name}</th><td>{formatNaira(t.priceCents)}</td><td>{t.sold} / {t.capacity}</td>
                  <td><meter min="0" max={t.capacity} value={t.sold} aria-label={`${t.name} sold`} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <ErrorNotice error={toggle.variables?.id === e.id ? toggle.error : null} />
          <div className="actions">
            <Link className="btn ghost" to={`/organizer/${e.id}/edit`}>Edit</Link>
            <button className={e.published ? 'btn ghost' : 'btn'} disabled={toggle.isPending && toggle.variables?.id === e.id}
              onClick={() => toggle.mutate({ id: e.id, published: !e.published })}>
              {e.published ? 'Unpublish' : 'Publish'}
            </button>
            <button
              className="btn danger"
              disabled={removeEvent.isPending && removeEvent.variables === e.id}
              onClick={() => {
                const confirmed = window.confirm(
                  `Delete "${e.title}"? This cannot be undone. Events with bookings cannot be deleted.`
                );
                if (confirmed) removeEvent.mutate(e.id);
              }}
            >
              {removeEvent.isPending && removeEvent.variables === e.id ? 'Deleting…' : 'Delete'}
            </button>
          </div>
          <ErrorNotice error={removeEvent.variables === e.id ? removeEvent.error : null} />
        </article>
      ))}
    </section>
  );
}