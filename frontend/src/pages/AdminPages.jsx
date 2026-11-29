import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Activity, ArrowUpRight, CircleParking, Database, MapPin, Wallet } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import adminService from '../services/adminService';
import parkingService from '../services/parkingService';
import predictionService from '../services/predictionService';
import Sidebar from '../components/common/Sidebar';
import NodeStatusBadge from '../components/common/NodeStatusBadge';
import LoadingSkeleton from '../components/common/LoadingSkeleton';
import EmptyState from '../components/common/EmptyState';
import ErrorAlert, { errorMessage } from '../components/common/ErrorAlert';
import ConfirmDialog from '../components/common/ConfirmDialog';
import { useToast } from '../components/common/Toast';

const input = 'w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-teal focus:ring-2 focus:ring-teal/15';
const card = 'card-motion rounded-2xl border border-slate-200 bg-white p-5 shadow-sm';
const nodes = ['MALL', 'HOSPITAL', 'UNIVERSITY'];
const resources = {
  locations: [
    ['name', 'Name', 'text'], ['type', 'Facility type', 'text'], ['address', 'Address', 'text'], ['city', 'City', 'text'], ['capacity', 'Capacity', 'number'],
  ],
  areas: [
    ['location_id', 'Location ID', 'number'], ['area_name', 'Area name', 'text'], ['floor', 'Floor', 'number'], ['capacity', 'Capacity', 'number'],
  ],
  slots: [
    ['area_id', 'Area ID', 'number'], ['slot_number', 'Slot number', 'text'], ['vehicle_type', 'Vehicle type', 'select:BIKE,CAR,EV,PREMIUM'], ['status', 'Status', 'select:AVAILABLE,OCCUPIED,RESERVED,MAINTENANCE'],
  ],
  rates: [
    ['location_id', 'Location ID', 'number'], ['vehicle_type', 'Vehicle type', 'select:BIKE,CAR,EV,PREMIUM'], ['parking_type', 'Parking type', 'text'], ['price_per_hour', 'Price per hour (₹)', 'number'],
    ['start_time', 'Start time', 'time'], ['end_time', 'End time', 'time'], ['day_type', 'Day type', 'select:WEEKDAY,WEEKEND,ALL'],
  ],
  reservations: [
    ['location_id', 'Location ID', 'number'], ['slot_id', 'Slot ID', 'number'], ['user_id', 'User ID', 'number'], ['vehicle_id', 'Vehicle ID (optional)', 'number'],
    ['start_time', 'Start time', 'datetime-local'], ['end_time', 'End time', 'datetime-local'],
  ],
  users: [
    ['name', 'Name', 'text'], ['email', 'Email', 'email'], ['password', 'Password', 'password'], ['phone', 'Phone', 'text'], ['role', 'Role', 'select:PUBLIC,ADMIN'],
  ],
};

const titleFor = (value) => value ? value[0].toUpperCase() + value.slice(1) : '';
const nodeName = (node) => ({ MALL: 'Mall', HOSPITAL: 'Hospital', UNIVERSITY: 'University' })[node] ?? node;
const money = (value) => `₹${Number(value ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const toLocalInput = (date) => new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
const idFor = (resource, row) => ({
  locations: row.location_id,
  areas: row.area_id,
  slots: row.slot_id,
  rates: row.rate_id,
  reservations: row.reservation_id,
  users: row.user_id,
})[resource];

function AdminLayout({ title, children }) {
  return <main className="mx-auto max-w-7xl px-5 py-8 lg:px-8"><div className="mb-6"><p className="text-xs font-black uppercase tracking-widest text-teal">Administration</p><h1 className="mt-1 text-3xl font-black text-ink">{title}</h1></div><div className="grid items-start gap-5 lg:grid-cols-[230px_1fr]"><Sidebar /><div className="min-w-0">{children}</div></div></main>;
}

function Kpi({ name, value, icon: Icon }) {
  return <div className={card}><div className="flex items-center justify-between"><p className="text-sm font-semibold text-slate-500">{name}</p><Icon size={18} className="text-teal" /></div><p className="mt-3 text-3xl font-black text-ink">{value ?? '—'}</p></div>;
}

export function AdminDashboard() {
  const [kpis, setKpis] = useState(null);
  const [nodeStatus, setNodeStatus] = useState({});
  const [locations, setLocations] = useState([]);
  const [selected, setSelected] = useState({ node: '', location: '' });
  const [occupancy, setOccupancy] = useState([]);
  const [revenue, setRevenue] = useState([]);
  const [metrics, setMetrics] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    Promise.all([adminService.kpis(), adminService.nodes(), parkingService.locations(), predictionService.metrics()])
      .then(([metricData, health, locationData, modelData]) => {
        setKpis(metricData);
        setNodeStatus(health ?? {});
        setLocations(locationData.locations ?? []);
        setMetrics(modelData);
        const first = locationData.locations?.[0];
        if (first) setSelected({ node: first.node_key, location: String(first.location_id) });
      })
      .catch((err) => setError(errorMessage(err, 'Could not load dashboard data.')))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    if (!selected.node || !selected.location) return;
    let active = true;
    Promise.all([
      predictionService.occupancy({ node_key: selected.node, location_id: selected.location, interval: 'daily' }),
      predictionService.revenue({ node_key: selected.node }),
    ]).then(([occupancyData, revenueData]) => {
      if (active) {
        setOccupancy([...(occupancyData.occupancy ?? [])].reverse().map((row) => ({ ...row, occupied_slots: Number(row.occupied_slots), available_slots: Number(row.available_slots) })));
        setRevenue([...(revenueData.revenue ?? [])].reverse().map((row) => ({ ...row, revenue: Number(row.revenue) })));
      }
    }).catch((err) => active && setError(errorMessage(err, 'Analytics could not be loaded for this location.')));
    return () => { active = false; };
  }, [selected]);
  const totals = kpis?.totals ?? {};
  const metricsRows = useMemo(() => {
    const models = metrics?.models;
    if (models) return Object.entries(models).map(([name, values]) => ({ model: name.replace(' Regressor', ''), MAE: Number(values.MAE), RMSE: Number(values.RMSE), R2: Number(values.R2) }));
    return [];
  }, [metrics]);
  const availableLocations = locations.filter((item) => !selected.node || item.node_key === selected.node);
  return <AdminLayout title="Overview & node health">
    {error && <div className="mb-4"><ErrorAlert message={error} /></div>}
    {loading ? <LoadingSkeleton rows={5} /> : <>
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Kpi name="Total capacity" value={totals.total_capacity?.toLocaleString()} icon={Database} /><Kpi name="Available" value={totals.available?.toLocaleString()} icon={CircleParking} /><Kpi name="Occupied" value={totals.occupied?.toLocaleString()} icon={Activity} /><Kpi name="Lifetime revenue" value={money(totals.revenue)} icon={Wallet} /></section>
      <section className={`${card} mt-5`}><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-black text-ink">Distributed node health</h2><p className="text-sm text-slate-500">Health check reported by each database node.</p></div><span className="text-xs text-slate-500">Network: {kpis?.status ?? '—'}</span></div><div className="mt-4 grid gap-3 sm:grid-cols-3">{nodes.map((node) => <div key={node} className="flex items-center justify-between rounded-xl bg-slate-50 p-4"><span className="font-bold text-ink">{nodeName(node)}</span><NodeStatusBadge status={nodeStatus[node.toLowerCase()]} /></div>)}</div></section>
      <section className={`${card} mt-5 flex flex-wrap items-end gap-3`}><label className="min-w-[180px] flex-1"><span className="mb-1 block text-xs font-bold uppercase text-slate-500">Facility node</span><select className={input} value={selected.node} onChange={(event) => setSelected({ node: event.target.value, location: '' })}><option value="">Select node</option>{nodes.map((node) => <option key={node}>{node}</option>)}</select></label><label className="min-w-[220px] flex-[2]"><span className="mb-1 block text-xs font-bold uppercase text-slate-500">Location</span><select className={input} value={selected.location} onChange={(event) => setSelected((current) => ({ ...current, location: event.target.value }))}><option value="">Select location</option>{availableLocations.map((location) => <option key={location.location_id} value={location.location_id}>{location.name} (#{location.location_id})</option>)}</select></label><Link className="button-secondary" to="/admin/locations">Manage facilities <ArrowUpRight size={15} /></Link></section>
      <div className="mt-5 grid gap-5 xl:grid-cols-2"><section className={card}><h2 className="font-black text-ink">Occupancy trend</h2><p className="text-xs text-slate-500">Daily occupied and available spaces</p>{occupancy.length ? <div className="mt-4 h-72"><ResponsiveContainer width="100%" height="100%"><LineChart data={occupancy}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="period" tick={{ fontSize: 10 }} /><YAxis /><Tooltip /><Legend /><Line type="monotone" dataKey="occupied_slots" name="Occupied" stroke="#ef6c57" strokeWidth={2} /><Line type="monotone" dataKey="available_slots" name="Available" stroke="#0f766e" strokeWidth={2} /></LineChart></ResponsiveContainer></div> : <EmptyState title="No occupancy history" description="No measured time-series data is available for this location." />}</section>
        <section className={card}><h2 className="font-black text-ink">Revenue breakdown</h2><p className="text-xs text-slate-500">Completed reservation revenue · {selected.node || 'Choose a node'}</p>{revenue.length ? <div className="mt-4 h-72"><ResponsiveContainer width="100%" height="100%"><BarChart data={revenue}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="date" tick={{ fontSize: 10 }} /><YAxis /><Tooltip formatter={(value) => money(value)} /><Bar dataKey="revenue" name="Revenue (₹)" fill="#0f766e" radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer></div> : <EmptyState title="No revenue data" description="Completed reservations will appear here." />}</section></div>
      <section className={`${card} mt-5`}><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-black text-ink">ML evaluation metrics</h2><p className="text-xs text-slate-500">Backend-reported held-out model evaluation. No frontend-generated metrics.</p></div><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold">{metrics?.status ?? 'UNKNOWN'}</span></div>{metrics?.status === 'INSUFFICIENT_DATA' ? <p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">{metrics.message}</p> : metricsRows.length ? <div className="mt-4 grid gap-5 lg:grid-cols-[1.4fr_.6fr]"><div className="h-72"><ResponsiveContainer width="100%" height="100%"><BarChart data={metricsRows}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="model" /><YAxis /><Tooltip /><Legend /><Bar dataKey="MAE" fill="#0f766e" /><Bar dataKey="RMSE" fill="#ef6c57" /></BarChart></ResponsiveContainer></div><div className="space-y-2">{metricsRows.map((row) => <div key={row.model} className="flex justify-between rounded-xl bg-slate-50 p-3 text-sm"><b>{row.model}</b><span>R² {row.R2.toFixed(3)}</span></div>)}</div></div> : <EmptyState title="Model metrics unavailable" description="The prediction metrics endpoint did not return model evaluations." />}</section>
    </>}
  </AdminLayout>;
}

function initialValue(kind) {
  if (kind.startsWith('select:')) return kind.slice(7).split(',')[0];
  if (kind === 'time') return '00:00:00';
  return '';
}

function AdminResourceForm({ resource, initial, nodeKey, onSave, onCancel, busy }) {
  const fields = resources[resource] ?? [];
  const [values, setValues] = useState(() => Object.fromEntries(fields.map(([key, , kind]) => {
    let value = initial?.[key] ?? initialValue(kind);
    if (kind === 'datetime-local' && value) value = toLocalInput(new Date(value));
    return [key, value];
  })));
  function submit(event) {
    event.preventDefault();
    const payload = {};
    for (const [key, , kind] of fields) {
      const value = values[key];
      if (value === '' || value === undefined) continue;
      if (kind === 'number') payload[key] = Number(value);
      else if (kind === 'datetime-local') payload[key] = value;
      else payload[key] = value;
    }
    if (resource !== 'users' && resource !== 'reservations') payload.node_key = nodeKey;
    else if (resource === 'reservations') payload.node_key = nodeKey;
    onSave(payload);
  }
  return <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
    {resource !== 'users' && <label className="sm:col-span-2"><span className="mb-1 block text-sm font-semibold">Node</span><select className={input} value={nodeKey} disabled required onChange={() => {}}>{[nodeKey].map((node) => <option key={node}>{node}</option>)}</select></label>}
    {fields.map(([key, name, kind]) => {
      const selectOptions = kind.startsWith('select:') ? kind.slice(7).split(',') : null;
      return <label key={key} className={key === 'address' ? 'sm:col-span-2' : ''}><span className="mb-1 block text-sm font-semibold">{name}</span>{selectOptions ? <select className={input} value={values[key] ?? ''} onChange={(event) => setValues({ ...values, [key]: event.target.value })}><option value="">Select</option>{selectOptions.map((option) => <option key={option}>{option}</option>)}</select> : <input className={input} type={kind} min={kind === 'number' ? '0' : undefined} step={key === 'price_per_hour' ? '0.01' : kind === 'number' ? '1' : undefined} required={!(resource === 'users' && key === 'password' && initial)} value={values[key] ?? ''} onChange={(event) => setValues({ ...values, [key]: event.target.value })} />}</label>;
    })}
    {resource === 'reservations' && <div className="sm:col-span-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">Create a reservation using an existing user, location, and slot ID from the selected node.</div>}
    <div className="flex gap-2 sm:col-span-2"><button disabled={busy} className="button-primary">{busy ? 'Saving…' : initial ? 'Save changes' : 'Create record'}</button>{onCancel && <button type="button" className="button-secondary" onClick={onCancel}>Cancel</button>}</div>
  </form>;
}

function displayValue(value) {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

export function AdminResourcePage() {
  const { resource = 'locations' } = useParams();
  const toast = useToast();
  const [records, setRecords] = useState([]);
  const [nodeKey, setNodeKey] = useState('MALL');
  const [editing, setEditing] = useState(null);
  const [creating, setCreating] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [detailUserId, setDetailUserId] = useState(null);
  const [detailUser, setDetailUser] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [userLookupWarning, setUserLookupWarning] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const titles = resources[resource] ? titleFor(resource) : 'Management';
  async function load() {
    const params = resource === 'users' ? {} : { node_key: nodeKey };
    const data = await adminService.list(resource, params);
    const rows = data.records ?? data.users ?? data.reservations ?? [];
    setRecords(rows);
    setUserLookupWarning(data.userLookupStatus === 'OFFLINE' ? 'Reservation user names are temporarily unavailable because the canonical user registry could not be reached.' : '');
  }
  useEffect(() => {
    setLoading(true);
    load().catch((err) => setError(errorMessage(err, `Could not load ${resource}.`))).finally(() => setLoading(false));
  }, [resource, nodeKey]);
  useEffect(() => {
    if (!detailUserId) return undefined;
    let active = true;
    setDetailUser(null);
    setDetailError('');
    setDetailLoading(true);
    adminService.get('users', detailUserId)
      .then((data) => active && setDetailUser(data.user))
      .catch((err) => active && setDetailError(errorMessage(err, 'Could not load user details.')))
      .finally(() => active && setDetailLoading(false));
    return () => { active = false; };
  }, [detailUserId]);
  async function save(payload) {
    setBusy(true);
    setError('');
    try {
      if (editing) {
        const id = idFor(resource, editing);
        const params = resource === 'users' ? {} : { node_key: editing.node_key ?? nodeKey };
        if (resource === 'reservations') {
          if (!payload.status) payload.status = editing.status;
          await adminService.update(resource, id, payload, params);
        } else {
          await adminService.update(resource, id, payload, params);
        }
        toast(`${titleFor(resource)} updated.`);
      } else {
        await adminService.create(resource, payload);
        toast(`${titleFor(resource)} created.`);
      }
      setEditing(null);
      setCreating(false);
      await load();
    } catch (err) { setError(errorMessage(err, `Could not save ${resource}.`)); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!confirm) return;
    const params = resource === 'users' ? {} : { node_key: confirm.node_key ?? nodeKey };
    try {
      await adminService.remove(resource, idFor(resource, confirm), params);
      setConfirm(null);
      toast(`${titleFor(resource)} deleted.`);
      await load();
    } catch (err) { setError(errorMessage(err, `Could not delete ${resource}.`)); setConfirm(null); }
  }
  async function toggleSlot(row) {
    const status = row.status === 'AVAILABLE' ? 'OCCUPIED' : 'AVAILABLE';
    try {
      await adminService.updateSlotStatus(row.node_key ?? nodeKey, row.slot_id, status);
      toast(`Slot status changed to ${status}.`);
      await load();
    } catch (err) { setError(errorMessage(err, 'Could not update slot status.')); }
  }
  const columns = useMemo(() => {
    const first = records[0];
    if (!first) return [];
    const preferred = {
      locations: ['location_id', 'name', 'type', 'city', 'capacity', 'node_key'],
      areas: ['area_id', 'location_id', 'area_name', 'floor', 'capacity', 'node_key'],
      slots: ['slot_id', 'area_id', 'slot_number', 'vehicle_type', 'status', 'node_key'],
      rates: ['rate_id', 'location_id', 'vehicle_type', 'parking_type', 'price_per_hour', 'day_type', 'node_key'],
      reservations: ['reservation_id', 'reservation_code', 'user_name', 'location_name', 'slot_number', 'status', 'total_cost', 'node_key'],
      users: ['user_id', 'name', 'email', 'phone', 'role'],
    }[resource] ?? Object.keys(first);
    return preferred.filter((key) => key in first);
  }, [records, resource]);
  return <AdminLayout title={`${titles} management`}>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-slate-500">Create, review, update, and remove {resource}.</p><div className="flex gap-2">{resource !== 'users' && <select className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm" aria-label="Facility node" value={nodeKey} onChange={(event) => setNodeKey(event.target.value)}>{nodes.map((node) => <option key={node}>{node}</option>)}</select>}<button className="button-primary" onClick={() => { setEditing(null); setCreating(!creating); }}>+ Create</button></div></div>
    <ErrorAlert message={error} onDismiss={() => setError('')} />
    {(creating || editing) && resources[resource] && <section className={`${card} my-4`}><h2 className="mb-4 text-lg font-black text-ink">{editing ? `Update ${titles}` : `Create ${titles}`}</h2><AdminResourceForm key={`${resource}-${editing ? idFor(resource, editing) : 'new'}-${nodeKey}`} resource={resource} initial={editing} nodeKey={editing?.node_key ?? nodeKey} busy={busy} onSave={save} onCancel={() => { setEditing(null); setCreating(false); }} /></section>}
    {userLookupWarning && <div className="mt-4"><ErrorAlert message={userLookupWarning} /></div>}
    {loading ? <LoadingSkeleton rows={4} /> : records.length === 0 ? <EmptyState title={`No ${resource} found`} description={resource === 'slots' || resource === 'areas' ? 'Create this record or choose another node.' : 'Create a record to get started.'} /> : <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-200 bg-white"><table className="min-w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr>{columns.map((column) => <th key={column} className="px-4 py-3">{column.replaceAll('_', ' ')}</th>)}<th className="px-4 py-3">Actions</th></tr></thead><tbody className="divide-y divide-slate-100">{records.map((row) => <tr key={`${row.node_key ?? ''}-${idFor(resource, row)}`} className="hover:bg-slate-50/60">{columns.map((column) => <td key={column} className="max-w-56 px-4 py-3 text-slate-700">{column === 'user_name' ? <button type="button" className="font-bold text-teal hover:underline" onClick={() => setDetailUserId(row.user_id)}>{row.user_name || `User #${row.user_id}`}</button> : column === 'total_cost' || column === 'price_per_hour' ? money(row[column]) : column === 'node_key' ? nodeName(row[column]) : displayValue(row[column])}</td>)}<td className="whitespace-nowrap px-4 py-3"><div className="flex items-center gap-3">{resource !== 'reservations' && <button className="font-bold text-teal hover:underline" onClick={() => { setCreating(false); setEditing(row); }}>Edit</button>}{resource === 'slots' && <button className="font-bold text-amber-700 hover:underline" onClick={() => toggleSlot(row)}>{row.status === 'AVAILABLE' ? 'Mark occupied' : 'Mark available'}</button>}{resource === 'reservations' && row.status === 'CONFIRMED' && <><button className="font-bold text-amber-700 hover:underline" onClick={async () => { try { await adminService.update(resource, row.reservation_id, { status: 'COMPLETED' }, { node_key: row.node_key }); toast('Reservation completed.'); await load(); } catch (err) { setError(errorMessage(err)); } }}>Complete</button><button className="font-bold text-red-700 hover:underline" onClick={async () => { try { await adminService.update(resource, row.reservation_id, { status: 'CANCELLED' }, { node_key: row.node_key }); toast('Reservation cancelled.'); await load(); } catch (err) { setError(errorMessage(err)); } }}>Cancel</button></>}{resource !== 'reservations' && <button className="font-bold text-red-700 hover:underline" onClick={() => setConfirm(row)}>Delete</button>}{resource === 'reservations' && row.status === 'CONFIRMED' && <button className="font-bold text-slate-700 hover:underline" onClick={() => setConfirm(row)}>Delete</button>}</div></td></tr>)}</tbody></table></div>}
    {!resources[resource] && <p className="mt-4 text-sm text-slate-500">This resource is not supported by the Stage 3 administration API.</p>}
    <ConfirmDialog open={Boolean(confirm)} title={`Delete ${titleFor(resource).toLowerCase()}?`} description="This operation cannot be undone. Related records may prevent deletion." confirmLabel="Delete" danger onCancel={() => setConfirm(null)} onConfirm={remove} />
    {detailUserId && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setDetailUserId(null)}><section role="dialog" aria-modal="true" aria-labelledby="admin-user-detail-title" className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-2xl"><div className="flex items-start justify-between gap-4"><div><p className="text-xs font-black uppercase tracking-widest text-teal">Reservation user</p><h2 id="admin-user-detail-title" className="mt-1 text-2xl font-black text-ink">{detailUser?.name ?? `User #${detailUserId}`}</h2></div><button type="button" className="button-secondary" onClick={() => setDetailUserId(null)}>Close</button></div>{detailLoading ? <div className="mt-5"><LoadingSkeleton rows={3} /></div> : detailError ? <div className="mt-5"><ErrorAlert message={detailError} /></div> : detailUser && <><dl className="mt-5 grid gap-3 sm:grid-cols-2">{[['Email', detailUser.email], ['Phone', detailUser.phone], ['Role', detailUser.role], ['Joined', detailUser.created_at ? new Date(detailUser.created_at).toLocaleDateString() : null]].map(([label, value]) => <div key={label} className="rounded-xl bg-slate-50 p-3"><dt className="text-xs font-bold uppercase text-slate-500">{label}</dt><dd className="mt-1 break-words text-sm font-semibold text-ink">{value || 'Not provided'}</dd></div>)}</dl><h3 className="mt-6 font-black text-ink">Registered vehicles</h3>{detailUser.vehicles?.length ? <ul className="mt-2 space-y-2">{detailUser.vehicles.map((vehicle) => <li key={vehicle.vehicle_id} className="flex justify-between rounded-xl bg-slate-50 p-3 text-sm"><span className="font-semibold">{vehicle.vehicle_number}</span><span className="text-slate-500">{vehicle.vehicle_type}</span></li>)}</ul> : <p className="mt-2 text-sm text-slate-500">No registered vehicles.</p>}</>}</section></div>}
  </AdminLayout>;
}
