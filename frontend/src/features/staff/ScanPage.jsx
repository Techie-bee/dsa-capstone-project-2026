import { useEffect, useRef, useState } from 'react';
import { BrowserQRCodeReader } from '@zxing/browser';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api, apiMode } from '../../api/client.js';
import { formatDate } from '../../lib/money.js';
import { ErrorNotice, Loading } from '../../shared/Notice.jsx';

export default function ScanPage() {
  const events = useQuery({
    queryKey: ['staff-checkin-events', apiMode],
    queryFn: () => apiMode === 'mock' ? api.staffEvents() : api.listEvents({}),
  });

  const [eventId, setEventId] = useState('');
  const [mode, setMode] = useState('manual');
  const [ticketReference, setTicketReference] = useState('');
  const [cameraError, setCameraError] = useState('');
  const [cameraSession, setCameraSession] = useState(0);
  const videoRef = useRef(null);
  const controlsRef = useRef(null);
  const activeId = eventId || events.data?.[0]?.id;

  const scan = useMutation({
    mutationFn: (credentials) => api.scan({
      eventId: activeId,
      ...credentials,
    }),
    onSuccess: () => {
      setTicketReference('');
    },
  });

  useEffect(() => {
    if (mode !== 'camera' || !activeId || !videoRef.current) return undefined;

    let cancelled = false;
    const reader = new BrowserQRCodeReader();

    const startCamera = async () => {
      try {
        const controls = await reader.decodeFromVideoDevice(
          undefined,
          videoRef.current,
          (result, error, controls) => {
            if (cancelled || scan.isPending) return;

            if (result) {
              cancelled = true;
              controls.stop();
              controlsRef.current = null;
              scan.mutate({
                ticketToken: result.getText(),
              });
            }
          }
        );

        if (cancelled) {
          controls.stop();
        } else {
          controlsRef.current = controls;
        }
      } catch {
        if (!cancelled) {
          setCameraError(
            'Could not start the camera. Check browser permission and camera availability.'
          );
        }
      }
    };

    setCameraError('');
    startCamera();

    return () => {
      cancelled = true;
      controlsRef.current?.stop();
      controlsRef.current = null;
    };
  }, [mode, activeId, cameraSession]);

  useEffect(() => () => {
    controlsRef.current?.stop();
    controlsRef.current = null;
  }, []);

  if (events.isPending) return <Loading />;

  const verdict = scan.data?.status === 'checked_in'
    ? { cls: 'ok', title: 'Valid. Let them in.', note: `Ticket ${scan.data.reference} checked in at ${scan.data.checkedInAt}.` }
    : scan.data?.result === 'VALID'
      ? { cls: 'ok', title: 'Valid. Let them in.', note: 'This ticket is now marked as used.' }
      : scan.data?.result === 'ALREADY_USED'
        ? { cls: 'bad', title: 'Already scanned.', note: 'This ticket was used before. Do not admit.' }
        : scan.data?.result === 'FORGED'
          ? { cls: 'bad', title: 'Not a real ticket.', note: 'The code failed verification. Do not admit.' }
          : scan.data?.result === 'WRONG_EVENT'
            ? { cls: 'warn', title: 'Wrong event.', note: 'This ticket is for a different event.' }
            : null;

  if (events.data?.length === 0) {
    return <p className="notice">No published events are available for check-in.</p>;
  }

  return (
    <section className="narrow">
      <h1>Check-in</h1>
      <ErrorNotice error={events.error} />

      <label>Event
        <select
          value={activeId ?? ''}
          onChange={(e) => {
            setEventId(e.target.value);
            scan.reset();
          }}
          required
        >
          {events.data.map((event) => (
            <option key={event.id} value={event.id}>
              {event.title} · {event.startsAt ? formatDate(event.startsAt) : ''}
            </option>
          ))}
        </select>
      </label>

      <div className="form">
        <button
          type="button"
          className="btn btn-secondary"
          aria-pressed={mode === 'camera'}
          onClick={() => {
            setMode(mode === 'camera' ? 'manual' : 'camera');
            scan.reset();
            setCameraError('');
          }}
        >
          {mode === 'camera' ? 'Stop scanning' : 'Scan QR code'}
        </button>

        {mode === 'manual' ? (
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              scan.mutate({ ticketId: ticketReference });
            }}
          >
            <label>Ticket ID or booking reference
              <input
                value={ticketReference}
                onChange={(e) => setTicketReference(e.target.value)}
                required
                autoFocus
                autoComplete="off"
                placeholder="e.g. tk_101 or BK-ABC123"
              />
            </label>
            <button
              className="btn"
              disabled={scan.isPending || !activeId || !ticketReference.trim()}
            >
              {scan.isPending ? 'Checking…' : 'Check ticket'}
            </button>
          </form>
        ) : (
          <div>
            <p>Allow camera access and hold the attendee's QR ticket in front of the camera.</p>
            <video
              ref={videoRef}
              style={{ width: '100%', maxWidth: '420px' }}
              muted
              playsInline
            />
            {cameraError && <p className="notice" role="alert">{cameraError}</p>}
            {scan.isPending && <p role="status">Checking scanned ticket…</p>}
            {scan.isSuccess && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  scan.reset();
                  setCameraError('');
                  setCameraSession((session) => session + 1);
                }}
              >
                Scan another ticket
              </button>
            )}
          </div>
        )}
      </div>

      <ErrorNotice error={scan.error} />

      <div role="status" aria-live="assertive">
        {verdict && (
          <div className={`verdict ${verdict.cls}`}>
            <strong>{verdict.title}</strong>
            <p>{verdict.note}</p>
          </div>
        )}
      </div>

      <p className="muted">
        Manual entry uses the booking reference printed on the attendee's ticket.
        QR scanning verifies the signed ticket code.
      </p>
    </section>
  );
}
