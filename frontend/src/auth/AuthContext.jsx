import { createContext, useContext, useEffect, useMemo, useReducer } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client.js';


const StateCtx = createContext(null);
const ActionsCtx = createContext(null);

function reducer(state, action) {
  switch (action.type) {
    case 'loaded': return { status: 'ready', user: action.user };
    case 'logout': return { status: 'ready', user: null };
    default: return state;
  }
}

export function AuthProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, { status: 'loading', user: null });
  const qc = useQueryClient();

  useEffect(() => {
    let live = true;
    api.me().then((user) => live && dispatch({ type: 'loaded', user })).catch(() => live && dispatch({ type: 'loaded', user: null }));
    const expired = () => { qc.clear(); dispatch({ type: 'logout' }); }; // 401 anywhere -> signed out
    window.addEventListener('auth:expired', expired);
    return () => { live = false; window.removeEventListener('auth:expired', expired); };
  }, [qc]);

  const actions = useMemo(() => ({
    async login(creds) { const user = await api.login(creds); qc.clear(); dispatch({ type: 'loaded', user }); return user; },
    async signup(data) { const user = await api.signup(data); qc.clear(); dispatch({ type: 'loaded', user }); return user; },
    async logout() { await api.logout().catch(() => {}); qc.clear(); dispatch({ type: 'logout' }); },
  }), [qc]);

  return <StateCtx.Provider value={state}><ActionsCtx.Provider value={actions}>{children}</ActionsCtx.Provider></StateCtx.Provider>;
}

export const useAuth = () => useContext(StateCtx);
export const useAuthActions = () => useContext(ActionsCtx);

export const useCan = () => { const { user } = useAuth(); return (...roles) => !!user && roles.includes(user.role); };
