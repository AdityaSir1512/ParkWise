import { ArrowUpRight, CircleParking } from 'lucide-react';
import { Link } from 'react-router-dom';

const linkClass = 'text-sm font-medium text-slate-600 transition-colors hover:text-teal';

export default function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto max-w-7xl px-5 py-10 lg:px-8">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr]">
          <div>
            <Link to="/" className="inline-flex items-center gap-2 text-lg font-black tracking-tight text-ink">
              <CircleParking className="text-teal" size={23} />
              ParkWise
            </Link>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-slate-500">
              A clearer view of parking availability, facility pricing, and arrival-time forecasts.
            </p>
          </div>

          <nav aria-label="Explore ParkWise">
            <h2 className="text-xs font-black uppercase tracking-widest text-slate-400">Explore</h2>
            <ul className="mt-3 space-y-2.5">
              <li><Link className={linkClass} to="/locations">Locations & digital twins</Link></li>
              <li><Link className={linkClass} to="/predictions">AI occupancy forecast</Link></li>
            </ul>
          </nav>

          <nav aria-label="Your ParkWise account">
            <h2 className="text-xs font-black uppercase tracking-widest text-slate-400">Your account</h2>
            <ul className="mt-3 space-y-2.5">
              <li><Link className={linkClass} to="/reservations">Reservations</Link></li>
              <li><Link className={linkClass} to="/profile">Profile & vehicles</Link></li>
              <li><Link className={linkClass} to="/login">Sign in</Link></li>
            </ul>
          </nav>
        </div>

        <div className="mt-8 flex flex-col gap-3 border-t border-slate-100 pt-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} ParkWise · Forecasts are estimates; availability can change.</p>
          <Link className="inline-flex items-center gap-1 font-bold text-teal" to="/locations">
            Find parking <ArrowUpRight size={14} />
          </Link>
        </div>
      </div>
    </footer>
  );
}
