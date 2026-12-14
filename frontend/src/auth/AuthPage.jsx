import { useState, useTransition } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuthActions } from './AuthContext.jsx';
import { ErrorNotice } from '../shared/Notice.jsx';
import { apiMode } from '../api/client.js';
import { getRoleRedirect } from '../lib/roleHome.js';


export default function AuthPage({ mode }) {
  const { login, signup } = useAuthActions();
  const navigate = useNavigate();
  const from = useLocation().state?.from;
  const [error, setError] = useState(null);
  const [pending, start] = useTransition();
  const isSignup = mode === 'signup';

  function submit(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setError(null);
    start(async () => {
      try {
        const user = await (isSignup ? signup({ name: f.get('name'), email: f.get('email'), password: f.get('password'), role: f.get('role') }) : login({ email: f.get('email'), password: f.get('password') }));
        navigate(getRoleRedirect(user.role, from), { replace: true });
      } catch (err) { setError(err); }
    });
  }

  return (
    <section className="narrow">
      <h1>{isSignup ? 'Create your account' : 'Log in'}</h1>
      <form onSubmit={submit} className="form">
        {isSignup && <>
          <label>Full name<input name="name" required autoComplete="name" /></label>
          <label>Account type
            <select name="role" defaultValue="attendee">
              <option value="attendee">Attendee</option>
              <option value="organizer">Organizer</option>
              <option value="staff">Staff</option>
            </select>
          </label>
        </>}
        <label>Email<input name="email" type="email" required autoComplete="email" /></label>
        <label>Password<input name="password" type="password" required minLength={isSignup ? 8 : 1} autoComplete={isSignup ? 'new-password' : 'current-password'} /></label>
        <ErrorNotice error={error} />
        <button className="btn" disabled={pending}>{pending ? 'Please wait…' : isSignup ? 'Create account' : 'Log in'}</button>
      </form>
      <p>{isSignup ? <>Already registered? <Link to="/login" state={{ from }}>Log in</Link></> : <>New here? <Link to="/signup" state={{ from }}>Create an account</Link></>}</p>
      {apiMode === 'mock' && (
        <p className="muted">Demo logins (password: <code>password</code>): <code>ada@example.com</code> attendee, <code>organizer@example.com</code>, <code>staff@example.com</code>.</p>
      )}
    </section>
  );
}
