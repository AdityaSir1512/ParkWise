export default function NodeStatusBadge({ status = 'OFFLINE', label }) {
  const online = status === 'ONLINE';
  return (
    <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-bold ${online ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}`}>
      <span className={`h-2 w-2 rounded-full ${online ? 'bg-emerald-500' : 'bg-slate-500'}`} />
      {label ?? status}
    </span>
  );
}
