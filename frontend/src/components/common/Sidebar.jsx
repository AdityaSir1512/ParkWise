import { NavLink } from 'react-router-dom';
import { Activity, CircleParking, LayoutDashboard, MapPin, Users, Wallet } from 'lucide-react';

const items = [
  ['/admin', 'Overview', LayoutDashboard],
  ['/admin/locations', 'Locations', MapPin],
  ['/admin/areas', 'Areas', CircleParking],
  ['/admin/slots', 'Slots', Activity],
  ['/admin/rates', 'INR Rates', Wallet],
  ['/admin/reservations', 'Reservations', CircleParking],
  ['/admin/users', 'Users', Users],
];

export default function Sidebar() {
  return (
    <aside className="rounded-2xl border border-slate-200 bg-white p-3">
      <p className="px-3 py-2 text-xs font-black uppercase tracking-widest text-slate-400">Management</p>
      <nav className="flex gap-1 overflow-x-auto lg:flex-col">
        {items.map(([path, label, Icon]) => <NavLink key={path} end={path === '/admin'} to={path} className={({ isActive }) => `flex shrink-0 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold ${isActive ? 'bg-teal/10 text-teal' : 'text-slate-600 hover:bg-slate-50'}`}><Icon size={17} />{label}</NavLink>)}
      </nav>
    </aside>
  );
}
