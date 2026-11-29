import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import authService from '../services/authService';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem('parkwise_token'));
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('parkwise_user') ?? 'null');
    } catch {
      localStorage.removeItem('parkwise_user');
      return null;
    }
  });

  const setSession = useCallback((session) => {
    localStorage.setItem('parkwise_token', session.token);
    localStorage.setItem('parkwise_user', JSON.stringify(session.user));
    setToken(session.token);
    setUser(session.user);
    return session.user;
  }, []);

  const login = useCallback(async (credentials) => setSession(await authService.login(credentials)), [setSession]);
  const register = useCallback(async (details) => setSession(await authService.register(details)), [setSession]);
  const logout = useCallback(() => {
    localStorage.removeItem('parkwise_token');
    localStorage.removeItem('parkwise_user');
    setToken(null);
    setUser(null);
  }, []);
  const refreshProfile = useCallback(async () => {
    const updatedUser = await authService.profile();
    localStorage.setItem('parkwise_user', JSON.stringify(updatedUser));
    setUser(updatedUser);
    return updatedUser;
  }, []);

  useEffect(() => {
    const handleUnauthorized = () => {
      localStorage.removeItem('parkwise_token');
      localStorage.removeItem('parkwise_user');
      setToken(null);
      setUser(null);
    };
    window.addEventListener('parkwise:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('parkwise:unauthorized', handleUnauthorized);
  }, []);

  const value = useMemo(() => ({ user, token, login, register, logout, refreshProfile }), [user, token, login, register, logout, refreshProfile]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
