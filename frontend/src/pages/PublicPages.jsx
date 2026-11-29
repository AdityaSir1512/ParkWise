import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { ArrowRight, CalendarCheck, CarFront, CheckCircle2, Clock3, Loader2, MapPin, Search, ShieldCheck, Sparkles } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAuth } from '../auth/AuthContext';
import api from '../services/api';
import authService from '../services/authService';
import parkingService from '../services/parkingService';
import predictionService from '../services/predictionService';
import reservationService from '../services/reservationService';
import { slotClass, occupancyCounts } from '../utils/parking';
import ConfirmDialog from '../components/common/ConfirmDialog';
import EmptyState from '../components/common/EmptyState';
import ErrorAlert, { errorMessage } from '../components/common/ErrorAlert';
import LoadingSkeleton from '../components/common/LoadingSkeleton';
import NodeStatusBadge from '../components/common/NodeStatusBadge';
import ScrollReveal from '../components/common/ScrollReveal';
import { useToast } from '../components/common/Toast';

const card = 'card-motion rounded-2xl border border-slate-200 bg-white p-5 shadow-sm';
const input = 'w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-teal focus:ring-2 focus:ring-teal/15';
const label = 'mb-1.5 block text-sm font-semibold text-slate-700';
const nodes = ['MALL', 'HOSPITAL', 'UNIVERSITY'];
const types = ['BIKE', 'CAR', 'EV', 'PREMIUM'];
const formatMoney = (value) => `₹${Number(value ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const toLocalInput = (date) => {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 16);
};
const typeTitle = (type) => ({ MALL: 'Mall', HOSPITAL: 'Hospital', UNIVERSITY: 'University' })[type] ?? type;

function PageTitle({ eyebrow, title, description, children }) {
  return <div className="mb-7 flex flex-wrap items-end justify-between gap-4"><div>{eyebrow && <p className="text-xs font-black uppercase tracking-[.18em] text-teal">{eyebrow}</p>}<h1 className="mt-1 text-3xl font-black tracking-tight text-ink md:text-4xl">{title}</h1>{description && <p className="mt-2 max-w-2xl text-slate-600">{description}</p>}</div>{children}</div>;
}

function MetricCard({ label: title, value, note, icon: Icon }) {
  return <div className={card}><div className="flex items-start justify-between"><p className="text-sm font-semibold text-slate-500">{title}</p>{Icon && <Icon size={18} className="text-teal" />}</div><p className="mt-3 text-3xl font-black text-ink">{value ?? '—'}</p>{note && <p className="mt-1 text-xs text-slate-500">{note}</p>}</div>;
}

function AnimatedCount({ value }) {
  const target = Number.isFinite(Number(value)) ? Number(value) : 0;
  const [count, setCount] = useState(0);

  useEffect(() => {
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
    if (reducedMotion || target === 0) {
      setCount(target);
      return undefined;
    }

    const startedAt = performance.now();
    let frame;
    const update = (timestamp) => {
      const progress = Math.min((timestamp - startedAt) / 650, 1);
      setCount(Math.round(target * (1 - (1 - progress) ** 3)));
      if (progress < 1) frame = requestAnimationFrame(update);
    };
    frame = requestAnimationFrame(update);
    return () => cancelAnimationFrame(frame);
  }, [target]);

  return <>{count.toLocaleString()}</>;
}

export function HomePage() {
  const [overview, setOverview] = useState(null);
  const [locationData, setLocationData] = useState(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    Promise.all([parkingService.overview(), parkingService.locations()])
      .then(([metrics, list]) => { setOverview(metrics); setLocationData(list); })
      .catch((err) => setError(errorMessage(err, 'Could not load live network data.')));
  }, []);
  const totals = overview?.totals ?? {};
  const statuses = locationData?.nodeStatus ?? overview?.nodeStatus ?? {};
  return <main className="mx-auto max-w-7xl px-5 pb-16 pt-10 lg:px-8">
    <section className="hero-scenic grid items-center gap-8 overflow-hidden rounded-[2rem] px-6 py-10 text-white md:grid-cols-[1.15fr_.85fr] md:px-12 md:py-14">
      <div className="hero-copy"><p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-bold uppercase tracking-widest text-emerald-200"><Sparkles size={14} />Distributed parking intelligence</p><h1 className="mt-5 max-w-2xl text-4xl font-black leading-tight md:text-6xl">ParkWise Digital Twin</h1><p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-300">See live space availability across connected facilities, compare locations, and plan your arrival with data-aware forecasts.</p>
        <form onSubmit={(event) => { event.preventDefault(); window.location.assign(`/locations?search=${encodeURIComponent(query)}`); }} className="mt-7 flex max-w-xl rounded-2xl bg-white p-2 text-ink shadow-xl"><Search size={20} className="mx-3 my-auto text-slate-400" /><input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search locations" placeholder="Search a place or city" className="min-w-0 flex-1 bg-transparent text-ink placeholder:text-slate-400 outline-none" /><button className="rounded-xl bg-teal px-5 py-3 text-sm font-bold text-white">Search</button></form>
        <div className="mt-5 flex flex-wrap gap-3"><Link className="button-light" to="/locations">Explore locations <ArrowRight size={16} /></Link><Link className="rounded-xl border border-white/25 px-4 py-2.5 text-sm font-bold text-white hover:bg-white/10" to="/predictions">See AI forecast</Link><Link className="rounded-xl border border-white/25 px-4 py-2.5 text-sm font-bold text-white hover:bg-white/10" to="/register">Create account</Link></div>
      </div>
      <div className="hero-status rounded-3xl border border-white/10 p-5 backdrop-blur md:p-7"><div className="flex items-center justify-between"><h2 className="font-bold">Distributed node health</h2><span className="text-xs text-slate-400">Live</span></div><div className="mt-5 grid gap-3 sm:grid-cols-3 md:grid-cols-1">{nodes.map((node) => <div key={node} className="hero-node flex items-center justify-between rounded-xl bg-white/[.07] px-4 py-3"><div><p className="font-bold">{typeTitle(node)}</p><p className="text-xs text-slate-400">{node} node</p></div><NodeStatusBadge status={statuses[node.toLowerCase()] ?? 'OFFLINE'} /></div>)}</div><p className="mt-4 text-xs leading-relaxed text-slate-400">Facility node status and availability reflect backend responses; offline nodes are not treated as live.</p></div>
    </section>
    {error && <div className="mt-5"><ErrorAlert message={error} /></div>}
    <ScrollReveal className="mt-8">
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard label="Total capacity" value={totals.total_capacity?.toLocaleString() ?? '—'} icon={MapPin} />
        <MetricCard label="Available now" value={totals.available?.toLocaleString() ?? '—'} note="Unreserved spaces" icon={CarFront} />
        <MetricCard label="Occupied" value={totals.occupied?.toLocaleString() ?? '—'} icon={ShieldCheck} />
        <MetricCard label="Confirmed reservations" value={totals.confirmed_reservations?.toLocaleString() ?? '—'} icon={CalendarCheck} />
      </section>
    </ScrollReveal>
    <ScrollReveal className="mt-12">
      <section><div className="mb-5 flex items-end justify-between"><div><p className="text-xs font-black uppercase tracking-widest text-teal">Network</p><h2 className="mt-1 text-2xl font-black text-ink">Compare the connected nodes</h2></div><Link to="/locations" className="text-sm font-bold text-teal">Browse all locations →</Link></div><div className="grid gap-4 md:grid-cols-3">{nodes.map((node) => <div key={node} className={card}><NodeStatusBadge status={statuses[node.toLowerCase()] ?? 'OFFLINE'} /><h3 className="mt-4 text-lg font-black text-ink">{typeTitle(node)} facilities</h3><p className="mt-1 text-sm text-slate-500">{(locationData?.locations ?? []).filter((item) => item.node_key === node).length} locations connected</p></div>)}</div></section>
    </ScrollReveal>
    <p className="mt-12 text-center text-xs text-slate-400">Forecasts are estimates, not guarantees. Only validated backend data is displayed.</p>
  </main>;
}

export function AuthPage({ mode = 'login' }) {
  const registerMode = mode === 'register';
  const [form, setForm] = useState({ name: '', email: '', password: '', phone: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  async function submit(event) {
    event.preventDefault();
    setError('');
    if (registerMode && form.name.trim().length < 2) return setError('Name must contain at least 2 characters.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) return setError('Enter a valid email address.');
    if (form.password.length < (registerMode ? 8 : 1)) return setError('Password must be at least 8 characters.');
    setBusy(true);
    try {
      if (registerMode) await register({ name: form.name.trim(), email: form.email.trim(), password: form.password, ...(form.phone.trim() ? { phone: form.phone.trim() } : {}) });
      else await login({ email: form.email.trim(), password: form.password });
      navigate(location.state?.from?.pathname ?? '/locations', { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'Unable to complete sign in.'));
    } finally { setBusy(false); }
  }
  return <main className="mx-auto max-w-6xl px-5 py-10 md:py-16"><div className="card-motion grid overflow-hidden rounded-3xl border bg-white shadow-sm md:grid-cols-2"><div className="auth-scenic hidden p-12 text-white md:block"><p className="text-xs font-black uppercase tracking-widest text-emerald-200">ParkWise Digital Twin</p><h1 className="mt-6 text-4xl font-black leading-tight">{registerMode ? 'Make every arrival more certain.' : 'Welcome back to smarter parking.'}</h1><p className="mt-4 text-slate-300">Manage vehicles, find an available space, and keep your reservation ticket close at hand.</p></div><section className="p-6 md:p-12"><p className="text-xs font-black uppercase tracking-widest text-teal">{registerMode ? 'Get started' : 'Your account'}</p><h2 className="mt-2 text-3xl font-black text-ink">{registerMode ? 'Create your account' : 'Sign in'}</h2><p className="mt-2 text-sm text-slate-500">{registerMode ? 'Registration creates a public account.' : 'Sign in to manage reservations and vehicles.'}</p>
      <form className="mt-7 space-y-4" onSubmit={submit} noValidate>
        {registerMode && <div><label className={label} htmlFor="auth-name">Full name</label><input id="auth-name" autoComplete="name" className={input} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required /></div>}
        <div><label className={label} htmlFor="auth-email">Email</label><input id="auth-email" type="email" autoComplete="email" className={input} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required /></div>
        {registerMode && <div><label className={label} htmlFor="auth-phone">Phone <span className="font-normal text-slate-400">(optional)</span></label><input id="auth-phone" type="tel" autoComplete="tel" className={input} value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></div>}
        <div><label className={label} htmlFor="auth-password">Password</label><input id="auth-password" type="password" autoComplete={registerMode ? 'new-password' : 'current-password'} minLength={registerMode ? 8 : undefined} className={input} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required /></div>
        <ErrorAlert message={error} /><button disabled={busy} className="button-primary w-full disabled:opacity-60">{busy ? 'Please wait…' : registerMode ? 'Create account' : 'Sign in'}</button>
      </form><p className="mt-5 text-sm text-slate-500">{registerMode ? 'Already registered?' : 'New to ParkWise?'} <Link className="font-bold text-teal" to={registerMode ? '/login' : '/register'}>{registerMode ? 'Sign in' : 'Create an account'}</Link></p>
    </section></div></main>;
}

export function LocationsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [filters, setFilters] = useState({ search: searchParams.get('search') ?? '', city: '', type: '' });
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    setLoading(true);
    parkingService.locations(Object.fromEntries(Object.entries(filters).filter(([, value]) => value)))
      .then((data) => { if (active) { setResult(data); setError(''); } })
      .catch((err) => { if (active) setError(errorMessage(err, 'Locations are unavailable.')); })
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [filters]);
  function update(field, value) { setFilters((current) => ({ ...current, [field]: value })); }
  const cities = [...new Set((result?.locations ?? []).map((item) => item.city).filter(Boolean))].sort();
  return <main className="mx-auto max-w-7xl px-5 py-10 lg:px-8">
    <PageTitle eyebrow="Find a space" title="Locations & comparison" description="Compare connected mall, hospital, and university facilities across the distributed network." />
    <section className={`${card} mb-6 grid gap-3 md:grid-cols-[1.5fr_1fr_1fr]`}>
      <label><span className={label}>Search</span><div className="relative"><Search className="absolute left-3 top-3 text-slate-400" size={18} /><input className={`${input} pl-10`} placeholder="Name, city, or address" value={filters.search} onChange={(event) => { update('search', event.target.value); setSearchParams(event.target.value ? { search: event.target.value } : {}); }} /></div></label>
      <label><span className={label}>City</span><select className={input} value={filters.city} onChange={(event) => update('city', event.target.value)}><option value="">All cities</option>{cities.map((city) => <option key={city}>{city}</option>)}</select></label>
      <label><span className={label}>Node type</span><select className={input} value={filters.type} onChange={(event) => update('type', event.target.value)}><option value="">All types</option><option value="MALL">Mall</option><option value="HOSPITAL">Hospital</option><option value="UNIVERSITY">University</option></select></label>
    </section>
    <ErrorAlert message={error} />
    {loading ? <LoadingSkeleton rows={4} className="mt-5" /> : <><div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-500"><span>{result?.locations?.length ?? 0} matching locations</span><div className="flex gap-2">{nodes.map((node) => <NodeStatusBadge key={node} label={typeTitle(node)} status={result?.nodeStatus?.[node.toLowerCase()]} />)}</div></div>
      {result?.locations?.length ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{result.locations.map((location, index) => <article key={`${location.node_key}-${location.location_id}`} style={{ '--location-card-delay': `${Math.min(index, 8) * 55}ms` }} className={`${card} location-card transition hover:-translate-y-0.5 hover:shadow-md`}><div className="flex items-start justify-between gap-3"><span className="rounded-full bg-teal/10 px-3 py-1 text-xs font-bold text-teal">{location.type || typeTitle(location.node_key)}</span><NodeStatusBadge status={result.nodeStatus?.[location.node_key?.toLowerCase()]} /></div><h2 className="mt-4 text-xl font-black text-ink">{location.name}</h2><p className="mt-1 text-sm text-slate-500">{location.address}</p><div className="mt-4 flex items-center justify-between border-t pt-4 text-sm"><span>{location.city} · <AnimatedCount value={location.capacity ?? 0} /> spaces</span><Link className="inline-flex items-center gap-1 font-bold text-teal" to={`/locations/${location.node_key}/${location.location_id}`}>View twin <ArrowRight size={15} /></Link></div></article>)}</div> : <EmptyState title="No locations match" description="Try a different search, city, or facility type." />}</>}
  </main>;
}

export function LocationTwinPage() {
  const { nodeKey, locationId } = useParams();
  const [twin, setTwin] = useState(null);
  const [error, setError] = useState('');
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [vehicleType, setVehicleType] = useState('CAR');
  const [startTime, setStartTime] = useState(() => toLocalInput(new Date(Date.now() + 60 * 60 * 1000)));
  const [duration, setDuration] = useState(2);
  const [estimate, setEstimate] = useState(null);
  const [estimateError, setEstimateError] = useState('');
  const [targetTime, setTargetTime] = useState(() => toLocalInput(new Date(Date.now() + 2 * 60 * 60 * 1000)));
  const [forecast, setForecast] = useState(null);
  const [forecastError, setForecastError] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const { token } = useAuth();
  const [vehicles, setVehicles] = useState([]);
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
  useEffect(() => {
    let active = true;
    parkingService.twin(nodeKey.toUpperCase(), locationId).then((data) => active && setTwin(data))
      .catch((err) => active && setError(errorMessage(err, 'Digital twin could not be loaded.')));
    if (token) api.get('/vehicles').then(({ data }) => active && setVehicles(data.vehicles ?? [])).catch((err) => active && setError(errorMessage(err, 'Could not load your vehicles.')));
    return () => { active = false; };
  }, [nodeKey, locationId, token]);
  const counts = useMemo(() => occupancyCounts(twin?.areas), [twin]);
  const allSlots = useMemo(() => twin?.areas?.flatMap((area) => (area.slots ?? []).map((slot) => ({ ...slot, area_name: area.area_name, floor: area.floor }))) ?? [], [twin]);
  const currentOccupied = counts.occupied;
  const occupancyPct = counts.total ? Math.round((currentOccupied / counts.total) * 100) : 0;
  async function getEstimate(event) {
    event.preventDefault();
    setEstimateError('');
    try {
      const quote = await parkingService.estimate({ node_key: nodeKey.toUpperCase(), location_id: Number(locationId), vehicle_type: vehicleType, start_time: startTime, duration_hours: Number(duration) });
      setEstimate(quote);
    } catch (err) { setEstimateError(errorMessage(err, 'No rate could be calculated for that time.')); setEstimate(null); }
  }
  async function getForecast(event) {
    event.preventDefault();
    setBusy(true);
    setForecast(null);
    setForecastError('');
    try {
      const result = await predictionService.predict({ node_key: nodeKey.toUpperCase(), location_id: Number(locationId), current_occupancy: currentOccupied, target_timestamp: targetTime });
      setForecast(result);
    } catch (err) {
      const payload = err.response?.data;
      if (payload?.status === 'INSUFFICIENT_DATA') setForecast(payload);
      else setForecastError(errorMessage(err, 'Forecast unavailable.'));
    } finally { setBusy(false); }
  }
  function goReserve() {
    if (!selectedSlot) return toast('Choose an available slot first.', 'error');
    const params = new URLSearchParams({ node_key: nodeKey.toUpperCase(), location_id: locationId, slot_id: selectedSlot.slot_id, vehicle_type: selectedSlot.vehicle_type });
    window.location.assign(`/reservations?${params.toString()}`);
  }
  if (!twin && !error) return <main className="mx-auto max-w-7xl px-5 py-10"><LoadingSkeleton rows={5} /></main>;
  const forecastChart = forecast?.status === 'SUCCESS' ? [
    { label: 'Current', occupancy: occupancyPct },
    { label: 'Predicted', occupancy: forecast.predicted_occupancy_pct },
  ] : [];
  return <main className="mx-auto max-w-7xl px-5 py-10 lg:px-8">
    <PageTitle eyebrow={`${twin?.node_key ?? nodeKey} · Digital twin`} title={twin?.location?.name ?? 'Facility twin'} description={`${twin?.location?.address ?? ''}${twin?.location?.city ? `, ${twin.location.city}` : ''}`}><Link className="button-secondary" to="/locations">← Locations</Link></PageTitle>
    <ErrorAlert message={error} />
    {twin && <>
      <section className="mb-7 grid grid-cols-2 gap-3 md:grid-cols-5">{[['Total spaces', counts.total], ['Available', counts.available], ['Occupied', counts.occupied], ['Reserved', counts.reserved], ['Maintenance', counts.maintenance]].map(([name, value]) => <MetricCard key={name} label={name} value={value} />)}</section>
      <div className="grid items-start gap-6 xl:grid-cols-[1.35fr_.65fr]">
        <section className={card}><div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-black text-ink">Floor-by-floor live grid</h2><p className="text-sm text-slate-500">Select an available slot to reserve it.</p></div><div className="flex flex-wrap gap-2 text-xs">{[['AVAILABLE', 'bg-emerald-500'], ['OCCUPIED', 'bg-red-500'], ['RESERVED', 'bg-amber-500'], ['MAINTENANCE', 'bg-slate-500']].map(([status, color]) => <span key={status} className="inline-flex items-center gap-1"><i className={`h-2.5 w-2.5 rounded-full ${color}`} />{status}</span>)}</div></div>
          {twin.areas?.length ? twin.areas.map((area) => <div key={area.area_id} className="mb-5 rounded-xl border border-slate-100 p-4"><div className="mb-3 flex items-center justify-between"><h3 className="font-bold text-ink">{area.area_name} <span className="font-normal text-slate-500">· Floor {area.floor}</span></h3><span className="text-xs text-slate-500">{area.slots?.length ?? 0} slots</span></div><div className="parking-grid">{(area.slots ?? []).map((slot) => <button key={slot.slot_id} disabled={slot.status !== 'AVAILABLE'} onClick={() => setSelectedSlot(slot)} aria-pressed={selectedSlot?.slot_id === slot.slot_id} className={`slot ${slotClass(slot.status)} ${selectedSlot?.slot_id === slot.slot_id ? 'slot-selected ring-4 ring-teal ring-offset-2' : ''}`} title={`${slot.status} · ${slot.vehicle_type}`}>{slot.slot_number}<span className="text-[10px] font-semibold">{slot.vehicle_type}</span></button>)}</div></div>) : <EmptyState title="No areas configured" description="The facility has no areas or slots yet." />}
          {selectedSlot && <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-emerald-50 p-4"><p className="text-sm font-semibold text-emerald-900">Selected {selectedSlot.slot_number} · {selectedSlot.vehicle_type}</p><button className="button-primary" onClick={goReserve}>Continue to reservation <ArrowRight size={15} /></button></div>}
        </section>
        <div className="space-y-6">
          <section className={card}><div className="flex items-center gap-2"><Clock3 className="text-teal" size={19} /><h2 className="text-lg font-black text-ink">Dynamic cost estimator</h2></div><form onSubmit={getEstimate} className="mt-4 space-y-3"><label><span className={label}>Vehicle type</span><select className={input} value={vehicleType} onChange={(event) => setVehicleType(event.target.value)}>{types.map((type) => <option key={type}>{type}</option>)}</select></label><label><span className={label}>Start time</span><input className={input} type="datetime-local" value={startTime} onChange={(event) => setStartTime(event.target.value)} required /></label><label><span className={label}>Duration (hours)</span><input className={input} type="number" min="0.01" step="0.25" max="168" value={duration} onChange={(event) => setDuration(event.target.value)} required /></label><button className="button-primary w-full">Estimate cost</button></form><ErrorAlert message={estimateError} /><div aria-live="polite">{estimate && <div className="mt-4 rounded-xl bg-slate-50 p-4"><div className="flex justify-between"><span className="text-sm text-slate-500">Price per hour</span><b>{formatMoney(estimate.price_per_hour)}</b></div><div className="mt-2 flex justify-between text-lg"><span className="font-bold">Total</span><b className="text-teal">{formatMoney(estimate.total_cost)}</b></div><div className="mt-3 border-t pt-3">{estimate.rate_breakdown?.map((row, index) => <p key={`${row.rate_id}-${index}`} className="flex justify-between py-1 text-xs text-slate-500"><span>{row.day_type} · {row.duration_hours}h @ {formatMoney(row.price_per_hour)}/h</span><span>{formatMoney(row.cost)}</span></p>)}</div></div>}</div></section>
          <section className={card}><div className="flex items-center gap-2"><Sparkles className="text-teal" size={19} /><h2 className="text-lg font-black text-ink">AI occupancy forecast</h2></div><p className="mt-1 text-sm text-slate-500">Current occupancy is {occupancyPct}% based on the live twin.</p><form onSubmit={getForecast} className="mt-4 space-y-3"><label><span className={label}>Target arrival</span><input className={input} type="datetime-local" value={targetTime} onChange={(event) => setTargetTime(event.target.value)} required /></label><button disabled={busy} className="button-primary w-full disabled:opacity-60">{busy ? 'Forecasting…' : 'Forecast occupancy'}</button></form><ErrorAlert message={forecastError} />
            {forecast?.status === 'INSUFFICIENT_DATA' && <div className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-900"><b>INSUFFICIENT_DATA</b><p className="mt-1">{forecast.message ?? 'Validated model data is not available yet.'}</p></div>}
            {forecast?.status === 'SUCCESS' && <div className="mt-4"><div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-sm">Forecast for {new Date(forecast.target_timestamp).toLocaleString()}</strong><span className={`rounded-full px-3 py-1 text-xs font-black ${forecast.demand_level === 'HIGH' ? 'bg-red-100 text-red-800' : forecast.demand_level === 'MODERATE' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>{forecast.demand_level} DEMAND</span></div><div className="my-3 grid grid-cols-2 gap-3"><div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">Predicted occupancy</p><b className="text-xl">{forecast.predicted_occupancy_pct}%</b></div><div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">Available slots</p><b className="text-xl">{forecast.predicted_available_slots}</b></div></div><div className="h-52"><ResponsiveContainer width="100%" height="100%"><BarChart data={forecastChart}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="label" /><YAxis domain={[0, 100]} unit="%" /><Tooltip formatter={(value) => `${value}%`} /><Bar dataKey="occupancy" name="Occupancy" radius={[8, 8, 0, 0]} isAnimationActive={!reducedMotion} animationDuration={850} animationEasing="ease-out">{forecastChart.map((entry) => <Cell key={entry.label} fill={entry.label === 'Current' ? '#94a3b8' : '#0f766e'} />)}</Bar></BarChart></ResponsiveContainer></div><p className="text-xs text-slate-500">Model: {forecast.model_name}. Forecasts are not guarantees.</p></div>}
          </section>
        </div>
      </div>
    </>}
  </main>;
}

export function ReservationsPage() {
  const [reservations, setReservations] = useState([]);
  const [locations, setLocations] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [slots, setSlots] = useState([]);
  const [form, setForm] = useState({ node_key: '', location_id: '', slot_id: '', vehicle_id: '', start_time: '', end_time: '' });
  const [created, setCreated] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [cancelItem, setCancelItem] = useState(null);
  const [removeItem, setRemoveItem] = useState(null);
  const toast = useToast();
  async function load() {
    const [list, locationResult, vehicleResult] = await Promise.all([reservationService.list(), parkingService.locations(), api.get('/vehicles')]);
    setReservations(list.reservations ?? []);
    setLocations(locationResult.locations ?? []);
    setVehicles(vehicleResult.data.vehicles ?? []);
  }
  useEffect(() => { load().catch((err) => setError(errorMessage(err, 'Sign in to manage reservations.'))).finally(() => setLoading(false)); }, []);
  const availableLocations = locations.filter((item) => !form.node_key || item.node_key === form.node_key);
  useEffect(() => {
    if (!form.node_key || !form.location_id) { setSlots([]); return; }
    let active = true;
    parkingService.twin(form.node_key, form.location_id).then((data) => active && setSlots(data.areas?.flatMap((area) => area.slots ?? []) ?? []))
      .catch((err) => active && setError(errorMessage(err, 'Could not load slots for this location.')));
    return () => { active = false; };
  }, [form.node_key, form.location_id]);
  const [searchParams] = useSearchParams();
  useEffect(() => {
    const nodeKey = searchParams.get('node_key') ?? '';
    const locationId = searchParams.get('location_id') ?? '';
    const slotId = searchParams.get('slot_id') ?? '';
    if (nodeKey && locationId) setForm((current) => ({ ...current, node_key: nodeKey, location_id: locationId, slot_id: slotId }));
  }, [searchParams]);
  async function submit(event) {
    event.preventDefault();
    setError('');
    if (new Date(form.end_time) <= new Date(form.start_time)) return setError('End time must be after start time.');
    setSubmitting(true);
    let reservation;
    try {
      reservation = await reservationService.create({
        node_key: form.node_key,
        location_id: Number(form.location_id),
        slot_id: Number(form.slot_id),
        ...(form.vehicle_id ? { vehicle_id: Number(form.vehicle_id) } : {}),
        start_time: form.start_time,
        end_time: form.end_time,
      });
    } catch (err) {
      setError(errorMessage(err, 'Unable to create reservation.'));
      return;
    } finally {
      setSubmitting(false);
    }
    setCreated(reservation);
    toast('Reservation confirmed.');
    setForm((current) => ({ ...current, slot_id: '' }));
    try {
      await load();
    } catch (err) {
      setError(errorMessage(err, 'Reservation confirmed, but the list could not be refreshed.'));
    }
  }
  async function cancelReservation() {
    if (!cancelItem) return;
    try {
      await reservationService.cancel(cancelItem.node_key, cancelItem.reservation_id);
      toast('Reservation cancelled.');
      setCancelItem(null);
      await load();
    } catch (err) { setError(errorMessage(err, 'Unable to cancel reservation.')); setCancelItem(null); }
  }
  async function removeReservationFromHistory() {
    if (!removeItem) return;
    try {
      await reservationService.removeFromHistory(removeItem.node_key, removeItem.reservation_id);
      setReservations((current) => current.filter((item) => item.node_key !== removeItem.node_key || item.reservation_id !== removeItem.reservation_id));
      toast('Reservation removed from your history.');
      setRemoveItem(null);
    } catch (err) {
      setError(errorMessage(err, 'Unable to remove reservation from history.'));
      setRemoveItem(null);
    }
  }
  const eligibleSlots = slots.filter((slot) => slot.status === 'AVAILABLE' && (!form.vehicle_id || vehicles.find((vehicle) => String(vehicle.vehicle_id) === form.vehicle_id)?.vehicle_type === slot.vehicle_type));
  return <main className="mx-auto max-w-7xl px-5 py-10 lg:px-8">
    <PageTitle eyebrow="Bookings" title="Reservations & QR tickets" description="Reserve a space at a connected facility and keep your scannable ticket ready." />
    <ErrorAlert message={error} />
    {created && <section key={created.reservation_code} className={`${card} reservation-confirmation mb-6 flex flex-wrap items-center gap-5 border-emerald-200 bg-emerald-50`} role="status" aria-live="polite"><div className="reservation-qr"><QRCodeSVG value={created.qr_payload} size={112} level="M" includeMargin /></div><div className="flex-1"><p className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-emerald-800"><CheckCircle2 className="reservation-success-mark" size={18} />Reservation confirmed</p><h2 className="mt-1 text-xl font-black text-ink">{created.reservation_code}</h2><p className="mt-1 text-sm text-slate-600">{created.node_key} · {created.slot_id} · {formatMoney(created.total_cost)}</p><p className="mt-1 break-all text-xs text-slate-500">{created.qr_payload}</p></div><button className="button-secondary" onClick={() => setCreated(null)}>Dismiss</button></section>}
    <div className="grid items-start gap-6 lg:grid-cols-[.8fr_1.2fr]"><section className={card}><h2 className="text-xl font-black text-ink">Book a parking space</h2><form onSubmit={submit} className="mt-5 space-y-4">
      <label><span className={label}>Facility node</span><select className={input} required value={form.node_key} onChange={(event) => setForm({ ...form, node_key: event.target.value, location_id: '', slot_id: '' })}><option value="">Select a node</option>{nodes.map((node) => <option key={node} value={node}>{typeTitle(node)}</option>)}</select></label>
      <label><span className={label}>Location</span><select className={input} required value={form.location_id} onChange={(event) => setForm({ ...form, location_id: event.target.value, slot_id: '' })}><option value="">Select location</option>{availableLocations.map((location) => <option key={location.location_id} value={location.location_id}>{location.name} · {location.city}</option>)}</select></label>
      <label><span className={label}>Available slot</span><select className={input} required value={form.slot_id} onChange={(event) => setForm({ ...form, slot_id: event.target.value })}><option value="">Select slot</option>{eligibleSlots.map((slot) => <option key={slot.slot_id} value={slot.slot_id}>{slot.slot_number} · {slot.vehicle_type}</option>)}</select></label>
      <label><span className={label}>Vehicle <span className="font-normal text-slate-400">(optional)</span></span><select className={input} value={form.vehicle_id} onChange={(event) => setForm({ ...form, vehicle_id: event.target.value, slot_id: '' })}><option value="">No registered vehicle</option>{vehicles.map((vehicle) => <option key={vehicle.vehicle_id} value={vehicle.vehicle_id}>{vehicle.vehicle_number} · {vehicle.vehicle_type}</option>)}</select></label>
      <div className="grid grid-cols-2 gap-3"><label><span className={label}>Start</span><input className={input} required type="datetime-local" min={toLocalInput(new Date())} value={form.start_time} onChange={(event) => setForm({ ...form, start_time: event.target.value })} /></label><label><span className={label}>End</span><input className={input} required type="datetime-local" value={form.end_time} onChange={(event) => setForm({ ...form, end_time: event.target.value })} /></label></div>
      <button className="button-primary w-full" disabled={submitting} aria-busy={submitting}>{submitting ? <><Loader2 className="animate-spin" size={17} /> Confirming reservation…</> : <><CalendarCheck size={17} /> Confirm reservation</>}</button>
    </form><p className="mt-3 text-xs text-slate-500">The final price is calculated by the backend pricing engine for your selected slot and time.</p></section>
      <section><h2 className="mb-4 text-xl font-black text-ink">Your reservations</h2>{loading ? <LoadingSkeleton rows={3} /> : reservations.length ? <div className="space-y-3">{reservations.map((item) => <article key={`${item.node_key}-${item.reservation_id}`} className={`${card} flex flex-wrap items-center gap-4`}><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="font-black text-ink">{item.reservation_code}</h3><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${item.status === 'CONFIRMED' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>{item.status}</span></div><p className="mt-1 text-sm text-slate-600">{item.location_name} · {item.slot_number} · {item.node_key}</p><p className="mt-1 text-xs text-slate-500">{new Date(item.start_time).toLocaleString()} — {new Date(item.end_time).toLocaleString()}</p></div><div className="flex items-center gap-3"><b>{formatMoney(item.total_cost)}</b>{item.status === 'CONFIRMED' ? <button className="text-sm font-bold text-red-700 hover:underline" onClick={() => setCancelItem(item)}>Cancel</button> : ['CANCELLED', 'COMPLETED'].includes(item.status) && <button className="text-sm font-bold text-red-700 hover:underline" onClick={() => setRemoveItem(item)}>Delete</button>}</div><QRCodeSVG value={item.qr_payload ?? `parkwise://reservation/${item.reservation_code}`} size={64} level="M" includeMargin /></article>)}</div> : <EmptyState title="No reservations yet" description="Choose a connected facility and create your first booking." />}</section></div>
    <ConfirmDialog open={Boolean(cancelItem)} title="Cancel this reservation?" description={`Reservation ${cancelItem?.reservation_code ?? ''} will be cancelled.`} confirmLabel="Cancel reservation" danger onCancel={() => setCancelItem(null)} onConfirm={cancelReservation} />
    <ConfirmDialog open={Boolean(removeItem)} title="Delete from your history?" description={`Reservation ${removeItem?.reservation_code ?? ''} will be removed from your list. Its record stays for analytics; this does not change the facility's live slot status.`} confirmLabel="Delete reservation" danger onCancel={() => setRemoveItem(null)} onConfirm={removeReservationFromHistory} />
  </main>;
}

export function ProfilePage() {
  const { user, refreshProfile } = useAuth();
  const [profile, setProfile] = useState({ name: user?.name ?? user?.fullName ?? '', phone: user?.phone ?? '' });
  const [vehicles, setVehicles] = useState([]);
  const [vehicleForm, setVehicleForm] = useState({ vehicle_number: '', vehicle_type: 'CAR' });
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');
  const toast = useToast();
  async function loadVehicles() {
    const { data } = await api.get('/vehicles');
    setVehicles(data.vehicles ?? []);
  }
  useEffect(() => { loadVehicles().catch((err) => setError(errorMessage(err, 'Could not load vehicles.'))); }, []);
  async function saveProfile(event) {
    event.preventDefault();
    setError('');
    try {
      await authService.updateProfile({ name: profile.name.trim(), phone: profile.phone.trim() || null });
      await refreshProfile();
      toast('Profile updated.');
    } catch (err) { setError(errorMessage(err, 'Could not update profile.')); }
  }
  async function saveVehicle(event) {
    event.preventDefault();
    setError('');
    try {
      if (editing) await api.patch(`/vehicles/${editing}`, vehicleForm);
      else await api.post('/vehicles', vehicleForm);
      setEditing(null);
      setVehicleForm({ vehicle_number: '', vehicle_type: 'CAR' });
      await loadVehicles();
      toast(editing ? 'Vehicle updated.' : 'Vehicle added.');
    } catch (err) { setError(errorMessage(err, 'Could not save vehicle.')); }
  }
  function editVehicle(vehicle) {
    setEditing(vehicle.vehicle_id);
    setVehicleForm({ vehicle_number: vehicle.vehicle_number, vehicle_type: vehicle.vehicle_type });
  }
  async function deleteVehicle(id) {
    if (!window.confirm('Delete this vehicle?')) return;
    try { await api.delete(`/vehicles/${id}`); await loadVehicles(); toast('Vehicle removed.'); }
    catch (err) { setError(errorMessage(err, 'Could not delete vehicle.')); }
  }
  return <main className="mx-auto max-w-5xl px-5 py-10 lg:px-8"><PageTitle eyebrow="Account" title="Profile & vehicles" description="Keep your contact details and vehicle information up to date." /><ErrorAlert message={error} />
    <div className="grid gap-6 lg:grid-cols-2"><section className={card}><h2 className="text-xl font-black text-ink">Personal information</h2><form onSubmit={saveProfile} className="mt-5 space-y-4"><label><span className={label}>Name</span><input className={input} required minLength="2" value={profile.name} onChange={(event) => setProfile({ ...profile, name: event.target.value })} /></label><label><span className={label}>Email</span><input className={`${input} bg-slate-50`} readOnly value={user?.email ?? ''} /></label><label><span className={label}>Phone</span><input className={input} type="tel" value={profile.phone} onChange={(event) => setProfile({ ...profile, phone: event.target.value })} /></label><button className="button-primary">Save profile</button></form></section>
      <section className={card}><h2 className="text-xl font-black text-ink">Vehicles</h2><form onSubmit={saveVehicle} className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto]"><div className="space-y-3"><input className={input} aria-label="Vehicle number" placeholder="Registration number" required value={vehicleForm.vehicle_number} onChange={(event) => setVehicleForm({ ...vehicleForm, vehicle_number: event.target.value })} /><select className={input} aria-label="Vehicle type" value={vehicleForm.vehicle_type} onChange={(event) => setVehicleForm({ ...vehicleForm, vehicle_type: event.target.value })}>{types.map((type) => <option key={type}>{type}</option>)}</select></div><div className="flex items-start gap-2"><button className="button-primary">{editing ? 'Update' : 'Add vehicle'}</button>{editing && <button type="button" className="button-secondary" onClick={() => { setEditing(null); setVehicleForm({ vehicle_number: '', vehicle_type: 'CAR' }); }}>Cancel</button>}</div></form><div className="mt-5 space-y-2">{vehicles.length ? vehicles.map((vehicle) => <div key={vehicle.vehicle_id} className="flex items-center justify-between rounded-xl border p-3"><div><p className="font-bold text-ink">{vehicle.vehicle_number}</p><p className="text-xs text-slate-500">{vehicle.vehicle_type}</p></div><div className="flex gap-3 text-sm font-bold"><button className="text-teal" onClick={() => editVehicle(vehicle)}>Edit</button><button className="text-red-700" onClick={() => deleteVehicle(vehicle.vehicle_id)}>Delete</button></div></div>) : <p className="text-sm text-slate-500">No registered vehicles.</p>}</div></section></div>
  </main>;
}
