import { lazy, Suspense } from 'react';
import { Link, NavLink, Route, Routes, useNavigate } from 'react-router-dom';
import { useAuth, useAuthActions } from './auth/AuthContext.jsx';
import RequireRole from './auth/RequireRole.jsx';
import ErrorBoundary from './shared/ErrorBoundary.jsx';
import { Loading } from './shared/Notice.jsx';
import { apiMode } from './api/client.js';

const Landing = lazy(() => import('./features/landing/Landing.jsx'));
const EventsPage = lazy(() => import('./features/events/EventsPage.jsx'));
const EventDetail = lazy(() => import('./features/events/EventDetail.jsx'));
const CheckoutPage = lazy(() => import('./features/checkout/CheckoutPage.jsx'));
const MyTickets = lazy(() => import('./features/tickets/MyTickets.jsx'));
const AuthPage = lazy(() => import('./auth/AuthPage.jsx'));
const OrganizerPage = lazy(() => import('./features/organizer/OrganizerPage.jsx'));
const EventForm = lazy(() => import('./features/organizer/EventForm.jsx'));
const ScanPage = lazy(() => import('./features/staff/ScanPage.jsx'));

function Header() {
  const { user } = useAuth();
  const { logout } = useAuthActions();
  const navigate = useNavigate();
  return (
    <header className="top">
      <Link to="/" className="brand">DoorList</Link>
      <nav aria-label="Main">
        <NavLink to="/events" end>Events</NavLink>
        {user?.role === 'attendee' && <NavLink to="/me">My tickets</NavLink>}
        {user?.role === 'organizer' && <NavLink to="/organizer">My events</NavLink>}
        {user?.role === 'staff' && <NavLink to="/staff">Check-in</NavLink>}
      </nav>
      <div className="who">
        {user ? (
          <>
            <span>{user.name} <small>({user.role})</small></span>
            <button className="btn ghost" onClick={async () => { await logout(); navigate('/'); }}>Log out</button>
          </>
        ) : (
          <Link className="btn ghost" to="/login">Log in</Link>
        )}
      </div>
    </header>
  );
}

// One boundary per route: a crash in one page never takes the header down.
const Page = ({ children }) => (
  <ErrorBoundary>
    <Suspense fallback={<Loading />}>{children}</Suspense>
  </ErrorBoundary>
);

export default function App() {
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <Header />
      <p className="banner">{apiMode === 'mock' && ' Demo data resets when you refresh.'}</p>
      <main id="main">
        <Routes>
          <Route path="/" element={<Page><Landing /></Page>} />
          <Route path="/events" element={<Page><EventsPage /></Page>} />
          <Route path="/events/:id" element={<Page><EventDetail /></Page>} />
          <Route path="/login" element={<Page><AuthPage mode="login" /></Page>} />
          <Route path="/signup" element={<Page><AuthPage mode="signup" /></Page>} />
          <Route path="/checkout/:bookingId" element={<RequireRole roles={['attendee']}><Page><CheckoutPage /></Page></RequireRole>} />
          <Route path="/me" element={<RequireRole roles={['attendee']}><Page><MyTickets /></Page></RequireRole>} />
          <Route path="/organizer" element={<RequireRole roles={['organizer']}><Page><OrganizerPage /></Page></RequireRole>} />
          <Route path="/organizer/new" element={<RequireRole roles={['organizer']}><Page><EventForm /></Page></RequireRole>} />
          <Route path="/organizer/:id/edit" element={<RequireRole roles={['organizer']}><Page><EventForm /></Page></RequireRole>} />
          <Route path="/staff" element={<RequireRole roles={['staff']}><Page><ScanPage /></Page></RequireRole>} />
          <Route path="*" element={<p className="notice">That page doesn't exist. <Link to="/events">See events</Link></p>} />
        </Routes>
      </main>
    </>
  );
}
