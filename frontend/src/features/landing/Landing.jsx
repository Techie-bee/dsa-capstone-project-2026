import { Link, Navigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../api/client.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { ROLE_HOME } from '../../lib/roleHome.js';
import { formatDate, formatNaira } from '../../lib/money.js';
import { Loading } from '../../shared/Notice.jsx';

export default function Landing() {
  const { status, user } = useAuth();
  const soon = useQuery({ queryKey: ['events', 'landing'], queryFn: () => api.listEvents({ sort: 'date' }), enabled: !user });
  if (status === 'loading') return <Loading />;
  if (user) return <Navigate to={ROLE_HOME[user.role]} replace />;

  return (
    <>
      <section className="hero">
        <h1>Tickets for the events in your city</h1>
        <p className="lede">Browse, pay and walk in with a QR code. Sold out? Join the waitlist and get the next free seat.</p>
        <div className="row">
          <Link className="btn alt" to="/signup">Create a free account</Link>
          <Link className="btn ghost" to="/events">Browse events</Link>
        </div>
      </section>

      <section aria-labelledby="soon">
        <h2 id="soon">Happening soon</h2>
        {soon.isPending && <Loading />}
        <ul className="stubs">
          {soon.data?.slice(0, 3).map((e) => (
            <li key={e.id} className="stub">
              <div className="stub-main"><h3><Link to={`/events/${e.id}`}>{e.title}</Link></h3><p>{formatDate(e.startsAt)}</p><p className="muted">{e.venue}</p></div>
              <div className="stub-side"><p className="price">From {formatNaira(Math.min(...e.tiers.map((t) => t.priceKobo)))}</p><Link className="btn" to={`/events/${e.id}`}>See tickets</Link></div>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="who" className="trio">
        <h2 id="who" className="sr">Who it is for</h2>
        <div><h3>Going to an event</h3><p>Pick your city, choose tickets, pay, and keep your QR ticket on your phone. Cancel and see exactly what you get back.</p></div>
        <div><h3>Running an event</h3><p>Publish events and ticket types, and watch sales and the waitlist for your own events.</p></div>
        <div><h3>Working the door</h3><p>Check tickets in. Fake and repeated tickets are caught for you.</p></div>
      </section>
      <p className="muted">Already have an account? <Link to="/login">Log in</Link></p>
    </>
  );
}
