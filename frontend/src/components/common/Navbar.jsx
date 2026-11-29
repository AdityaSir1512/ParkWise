import { Link, NavLink, useNavigate } from 'react-router-dom';
import { CircleParking, LogOut, Menu, Moon, Sun, X } from 'lucide-react';
import { flushSync } from 'react-dom';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../auth/AuthContext';

export default function Navbar() {
  const { user, token, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const themeTransitionId = useRef(0);
  const [theme, setTheme] = useState(() => (
    window.localStorage.getItem('parkwise-theme') === 'dark' ? 'dark' : 'light'
  ));
  const links = [
    ['AI Forecast', '/predictions'],
    ['Locations', '/locations'],
    ['Reservations', '/reservations'],
    ['Profile', '/profile'],
    ...(user?.role === 'ADMIN' ? [['Admin', '/admin']] : []),
  ];
  function signOut() {
    logout();
    navigate('/');
    setOpen(false);
  }
  function toggleTheme() {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    const root = document.documentElement;
    const applyTheme = () => {
      root.classList.toggle('dark', nextTheme === 'dark');
      root.style.colorScheme = nextTheme;
      window.localStorage.setItem('parkwise-theme', nextTheme);
      setTheme(nextTheme);
    };
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (typeof document.startViewTransition !== 'function' || reducedMotion) {
      applyTheme();
      return;
    }

    const transitionId = ++themeTransitionId.current;
    const transition = document.startViewTransition(() => {
      flushSync(() => {
        root.dataset.themeTransition = nextTheme === 'dark' ? 'to-dark' : 'to-light';
        applyTheme();
      });
    });
    const clearTransition = () => {
      if (themeTransitionId.current === transitionId) delete root.dataset.themeTransition;
    };
    transition.finished.then(clearTransition, clearTransition);
  }
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.style.colorScheme = theme;
    window.localStorage.setItem('parkwise-theme', theme);
  }, [theme]);
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur">
      <nav className="mx-auto flex max-w-7xl items-center justify-between px-5 py-3 lg:px-8" aria-label="Main navigation">
        <Link to="/" className="flex items-center gap-2 text-xl font-black tracking-tight text-ink"><CircleParking className="text-teal" />ParkWise</Link>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="button-secondary !p-2"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            aria-pressed={theme === 'dark'}
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button className="rounded-lg p-2 text-ink md:hidden" onClick={() => setOpen(!open)} aria-label={open ? 'Close menu' : 'Open menu'}>{open ? <X /> : <Menu />}</button>
        </div>
        <div className={`${open ? 'flex' : 'hidden'} absolute left-0 right-0 top-full flex-col gap-1 border-b bg-white p-4 shadow-md md:static md:flex md:flex-row md:items-center md:gap-6 md:border-0 md:p-0 md:shadow-none`}>
          {links.map(([label, path]) => <NavLink key={path} to={path} onClick={() => setOpen(false)} className={({ isActive }) => `rounded-lg px-3 py-2 text-sm font-semibold ${isActive ? 'text-teal' : 'text-slate-600 hover:text-ink'}`}>{label}</NavLink>)}
          {token ? <button onClick={signOut} className="flex items-center gap-2 px-3 py-2 text-left text-sm font-semibold text-slate-600 hover:text-ink"><LogOut size={16} />Sign out</button> : <div className="flex gap-2"><Link onClick={() => setOpen(false)} className="button-secondary" to="/login">Sign in</Link><Link onClick={() => setOpen(false)} className="button-primary" to="/register">Create account</Link></div>}
        </div>
      </nav>
    </header>
  );
}
