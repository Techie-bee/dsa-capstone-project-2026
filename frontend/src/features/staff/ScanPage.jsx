import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api } from '../../api/client.js';
import { formatDate } from '../../lib/money.js';
import { ErrorNotice, Loading } from '../../shared/Notice.jsx';

const VERDICTS = {
  VALID: { cls: 'ok', title: 'Valid. Let them in.', note: 'This ticket is now marked as used.' },
  ALREADY_USED: { cls: 'bad', title: 'Already scanned.', note: 'This ticket was used before. Do not admit.' },
  FORGED: { cls: 'bad', title: 'Not a real ticket.', note: 'The code failed verification. Do not admit.' },
  WRONG_EVENT: { cls: 'warn', title: 'Wrong event.', note: 'This ticket is for a different event.' },
};

export default function ScanPage() {
  const events = useQuery({ queryKey: ['staff-events'], queryFn: api.staffEvents });
  const [eventId, setEventId] = useState('');
  const [payload, setPayload] = useState('');
  const activeId = eventId || events.data?.[0]?.id;
  const scan = useMutation({ mutationFn: () => api.scan({ eventId: activeId, payload }), onSuccess: () => setPayload('') });
  const verdict = scan.data && VERDICTS[scan.data.result];

  if (events.isPending) return <Loading />;
  if (events.data?.length === 0) return <p className="notice">You aren't assigned to any events yet. Ask the organizer.</p>;
  return (
    <section className="narrow">
      <h1>Check-in</h1>
      <ErrorNotice error={events.error} />
      <form className="form" onSubmit={(e) => { e.preventDefault(); scan.mutate(); }}>
        <label>Event
          <select value={activeId} onChange={(e) => setEventId(e.target.value)}>
            {events.data.map((e) => <option key={e.id} value={e.id}>{e.title} · {formatDate(e.startsAt)}</option>)}
          </select>
        </label>
        <label>Ticket code<input value={payload} onChange={(e) => setPayload(e.target.value)} required autoFocus autoComplete="off" placeholder="Paste or type the code under the QR" /></label>
        <button className="btn" disabled={scan.isPending}>{scan.isPending ? 'Checking…' : 'Check ticket'}</button>
      </form>
      <ErrorNotice error={scan.error} />
      <div role="status" aria-live="assertive">
        {verdict && <div className={`verdict ${verdict.cls}`}><strong>{verdict.title}</strong><p>{verdict.note}</p></div>}
      </div>
      <p className="muted">Camera scanning arrives with the signed QR work in Build 9. For now, type the code shown on the attendee's ticket.</p>
    </section>
  );
}
