import { messageFor } from '../api/errors.js';

export function ErrorNotice({ error }) {
  if (!error) return null;
  return <p className="notice bad" role="alert">{messageFor(error)}</p>;
}
export const Loading = ({ children = 'Loading…' }) => <p className="muted" role="status">{children}</p>;
