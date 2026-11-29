import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Activity, ArrowRight, BrainCircuit, Database, Sparkles } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAuth } from '../auth/AuthContext';
import EmptyState from '../components/common/EmptyState';
import ErrorAlert, { errorMessage } from '../components/common/ErrorAlert';
import LoadingSkeleton from '../components/common/LoadingSkeleton';
import NodeStatusBadge from '../components/common/NodeStatusBadge';
import ScrollReveal from '../components/common/ScrollReveal';
import parkingService from '../services/parkingService';
import predictionService from '../services/predictionService';
import { buildForecastInput, estimateTimeToFullHours } from '../utils/forecast';

const card = 'card-motion rounded-2xl border border-slate-200 bg-white p-5 shadow-sm';
const input = 'w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-teal focus:ring-2 focus:ring-teal/15';
const label = 'mb-1.5 block text-sm font-semibold text-slate-700';
const localInputTime = (date) => new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
const featureLabels = {
  hour: 'Target hour',
  day: 'Day of month',
  day_of_week: 'Day of week (Mon = 0)',
  is_weekend: 'Weekend flag',
  month: 'Target month',
  capacity: 'Facility capacity',
  occupancy_pct: 'Current occupancy %',
  lag_occupancy_pct: 'Lag occupancy % (estimated)',
};

function nodeLabel(nodeKey) {
  return ({ MALL: 'Mall', HOSPITAL: 'Hospital', UNIVERSITY: 'University' })[nodeKey] ?? nodeKey;
}

function formatTimeToFull(hours) {
  if (hours === 0) return 'Full now';
  if (hours < 1) return `About ${Math.max(1, Math.round(hours * 60))} min`;
  if (hours < 24) return `About ${Math.max(1, Math.round(hours))} hr`;
  const days = hours / 24;
  return `About ${days < 10 ? days.toFixed(1) : Math.round(days)} days`;
}

function Metric({ title, value, note }) {
  return <div className={card}><p className="text-sm font-semibold text-slate-500">{title}</p><p className="mt-2 text-2xl font-black text-ink">{value ?? '—'}</p>{note && <p className="mt-1 text-xs text-slate-500">{note}</p>}</div>;
}

export default function PredictionPage() {
  const { token } = useAuth();
  const navigate = useNavigate();
  const [metrics, setMetrics] = useState(null);
  const [locations, setLocations] = useState([]);
  const [selectedKey, setSelectedKey] = useState('');
  const [twin, setTwin] = useState(null);
  const [targetTimestamp, setTargetTimestamp] = useState(() => localInputTime(new Date(Date.now() + 60 * 60 * 1000)));
  const [prediction, setPrediction] = useState(null);
  const [requestSnapshot, setRequestSnapshot] = useState(null);
  const [metricsError, setMetricsError] = useState('');
  const [locationsError, setLocationsError] = useState('');
  const [twinError, setTwinError] = useState('');
  const [predictionError, setPredictionError] = useState('');
  const [loadingMetrics, setLoadingMetrics] = useState(true);
  const [loadingLocations, setLoadingLocations] = useState(true);
  const [loadingTwin, setLoadingTwin] = useState(false);
  const [busy, setBusy] = useState(false);
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;

  useEffect(() => {
    let active = true;
    predictionService.metrics()
      .then((result) => active && setMetrics(result))
      .catch((error) => active && setMetricsError(errorMessage(error, 'Model metrics could not be loaded.')))
      .finally(() => active && setLoadingMetrics(false));
    parkingService.locations()
      .then((result) => active && setLocations(result.locations ?? []))
      .catch((error) => active && setLocationsError(errorMessage(error, 'Locations could not be loaded.')))
      .finally(() => active && setLoadingLocations(false));
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!selectedKey && locations.length) {
      const firstLocation = locations[0];
      setSelectedKey(`${firstLocation.node_key}:${firstLocation.location_id}`);
    }
  }, [locations, selectedKey]);

  const selectedLocation = locations.find((location) => `${location.node_key}:${location.location_id}` === selectedKey);
  useEffect(() => {
    if (!selectedLocation) {
      setTwin(null);
      return undefined;
    }
    let active = true;
    setLoadingTwin(true);
    setTwin(null);
    setTwinError('');
    parkingService.twin(selectedLocation.node_key, selectedLocation.location_id)
      .then((result) => active && setTwin(result))
      .catch((error) => active && setTwinError(errorMessage(error, 'Could not load live facility occupancy.')))
      .finally(() => active && setLoadingTwin(false));
    return () => { active = false; };
  }, [selectedLocation]);

  const inputPreview = useMemo(() => {
    if (!selectedLocation || !twin || !targetTimestamp) return null;
    try {
      return buildForecastInput({
        nodeKey: selectedLocation.node_key,
        location: twin.location,
        areas: twin.areas,
        targetTimestamp,
      });
    } catch (error) {
      return { error: error.message };
    }
  }, [selectedLocation, targetTimestamp, twin]);

  const modelMetrics = metrics?.best_model?.metrics;
  const modelRows = Object.entries(metrics?.models ?? {}).map(([name, values]) => ({
    name: name.replace(' Regressor', ''),
    MAE: Number(values.MAE),
    RMSE: Number(values.RMSE),
  }));
  const comparison = prediction?.status === 'SUCCESS' && requestSnapshot ? [
    { name: 'Current', occupancy: requestSnapshot.currentOccupancyPct },
    { name: 'Forecast', occupancy: prediction.predicted_occupancy_pct },
  ] : [];
  const timeToFullHours = prediction?.status === 'SUCCESS' && requestSnapshot
    ? estimateTimeToFullHours({
      currentOccupancyPct: requestSnapshot.currentOccupancyPct,
      predictedOccupancyPct: prediction.predicted_occupancy_pct,
      targetTimestamp: requestSnapshot.payload.target_timestamp,
      referenceTime: requestSnapshot.requestedAt,
    })
    : null;
  const timeToFullNote = timeToFullHours === 0
    ? 'All recorded spaces are occupied now.'
    : timeToFullHours === null
      ? 'This forecast does not show a clear rise in occupancy.'
      : 'Rough estimate if occupancy rises at the same pace.';

  async function runForecast(event) {
    event.preventDefault();
    setPrediction(null);
    setRequestSnapshot(null);
    setPredictionError('');
    if (!token) {
      navigate('/login', { state: { from: { pathname: '/predictions' } } });
      return;
    }
    if (!inputPreview || inputPreview.error) {
      setPredictionError(inputPreview?.error ?? 'Select a location before running a forecast.');
      return;
    }
    setBusy(true);
    const snapshot = { ...inputPreview, requestedAt: Date.now() };
    try {
      const response = await predictionService.predict(inputPreview.payload);
      setPrediction(response);
      setRequestSnapshot(snapshot);
    } catch (error) {
      const response = error.response?.data;
      if (response?.status === 'INSUFFICIENT_DATA') {
        setPrediction(response);
        setRequestSnapshot(snapshot);
      } else {
        setPredictionError(errorMessage(error, 'The forecast request failed.'));
      }
    } finally {
      setBusy(false);
    }
  }

  const modelReady = metrics?.status === 'TRAINED';
  return   <main className="mx-auto max-w-7xl px-5 py-10 lg:px-8">
    <section className="hero-scenic mb-7 overflow-hidden rounded-3xl px-6 py-8 text-white md:px-10">
      <p className="inline-flex items-center gap-2 text-xs font-black uppercase tracking-[.18em] text-emerald-200"><BrainCircuit size={16} /> Model transparency</p>
      <h1 className="mt-3 text-3xl font-black md:text-4xl">AI occupancy forecast</h1>
      <p className="mt-3 max-w-3xl leading-relaxed text-slate-300">Choose a live facility and target time to follow the whole prediction path: current digital-twin data → model features → forecast output. The model was trained offline on historical Birmingham observations; it does not continuously learn from your bookings.</p>
      <div className="mt-5 flex flex-wrap items-center gap-3"><NodeStatusBadge status={modelReady ? 'ONLINE' : 'OFFLINE'} label={modelReady ? `Model ready · ${metrics.best_model?.name ?? 'trained model'}` : metrics?.status ?? 'CHECKING MODEL'} /><span className="text-xs text-slate-400">Forecasts are estimates, not guaranteed availability.</span></div>
    </section>

    <ScrollReveal>
    <div className="grid gap-6 xl:grid-cols-[.9fr_1.1fr]">
      <section className={card}>
        <div className="flex items-center gap-2"><Activity className="text-teal" size={19} /><h2 className="text-xl font-black text-ink">Run a forecast</h2></div>
        <p className="mt-1 text-sm text-slate-500">The live slot counts and target timestamp become the inputs sent to the backend.</p>
        <ErrorAlert message={locationsError || twinError || predictionError} />
        {loadingLocations ? <LoadingSkeleton rows={2} className="mt-4" /> : locations.length ? <>
          <form onSubmit={runForecast} className="mt-5 space-y-4">
            <label><span className={label}>Facility</span><select className={input} value={selectedKey} onChange={(event) => { setSelectedKey(event.target.value); setPrediction(null); setRequestSnapshot(null); }} required><option value="">Select a facility</option>{locations.map((location) => <option key={`${location.node_key}:${location.location_id}`} value={`${location.node_key}:${location.location_id}`}>{nodeLabel(location.node_key)} · {location.name} · {location.city}</option>)}</select></label>
            <label><span className={label}>Target arrival time</span><input className={input} type="datetime-local" value={targetTimestamp} min={localInputTime(new Date())} onChange={(event) => { setTargetTimestamp(event.target.value); setPrediction(null); setRequestSnapshot(null); }} required /></label>
            {loadingTwin ? <LoadingSkeleton rows={1} /> : inputPreview?.features && <div className="rounded-xl bg-slate-50 p-4">
              <div className="flex items-center justify-between gap-2"><h3 className="font-bold text-ink">Live input snapshot</h3><Link className="text-xs font-bold text-teal" to={`/locations/${selectedLocation.node_key}/${selectedLocation.location_id}`}>Open digital twin <ArrowRight size={13} className="inline" /></Link></div>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div><p className="text-xs text-slate-500">Occupied now</p><p className="font-black text-ink">{inputPreview.currentOccupancy} / {inputPreview.features.capacity}</p></div>
                <div><p className="text-xs text-slate-500">Current occupancy</p><p className="font-black text-ink">{inputPreview.currentOccupancyPct}%</p></div>
                <div><p className="text-xs text-slate-500">Node</p><p className="font-black text-ink">{selectedLocation.node_key}</p></div>
              </div>
              <details className="mt-3">
                <summary className="cursor-pointer text-xs font-bold text-teal">Inspect exact API payload and engineered features</summary>
                <pre className="mt-3 max-h-72 overflow-auto rounded-lg bg-ink p-3 text-[11px] leading-relaxed text-emerald-100">{JSON.stringify({ request: inputPreview.payload, model_features: inputPreview.features }, null, 2)}</pre>
              </details>
            </div>}
            {inputPreview?.error && <ErrorAlert message={inputPreview.error} />}
            {token ? <button className="button-primary w-full" disabled={busy || loadingTwin || !inputPreview?.features}>{busy ? 'Running model…' : <><Sparkles size={16} /> Run AI forecast</>}</button> : <button type="button" className="button-primary w-full" onClick={() => navigate('/login', { state: { from: { pathname: '/predictions' } } })}>Sign in to run a forecast</button>}
          </form>
        </> : <EmptyState title="No locations available" description="The location API did not return any facilities to forecast." />}
      </section>

      <section className={card} aria-live="polite">
        <div className="flex items-center gap-2"><Sparkles size={19} className="text-teal" /><h2 className="text-xl font-black text-ink">What the model returned</h2></div>
        {!prediction && !predictionError && <div className="mt-5 rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6"><p className="font-bold text-ink">Your forecast will appear here</p><p className="mt-1 text-sm text-slate-500">Run the model to see the estimate, demand band, current-vs-predicted chart, and exact serving model.</p></div>}
        {prediction?.status === 'INSUFFICIENT_DATA' && <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950"><p className="font-black">INSUFFICIENT_DATA</p><p className="mt-1 text-sm">{prediction.message ?? 'The model service does not have trained artifacts available.'}</p></div>}
        {prediction?.status === 'SUCCESS' && <div className="mt-5">
          <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-widest text-teal">Forecast for</p><p className="font-bold text-ink">{new Date(prediction.target_timestamp).toLocaleString()}</p></div><span className={`rounded-full px-3 py-1 text-xs font-black ${prediction.demand_level === 'HIGH' ? 'bg-red-100 text-red-800' : prediction.demand_level === 'MODERATE' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>{prediction.demand_level} DEMAND</span></div>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3"><Metric title="Predicted occupancy" value={`${prediction.predicted_occupancy_pct}%`} /><Metric title="Estimated spaces available" value={prediction.predicted_available_slots} note={`${prediction.predicted_occupied_slots} estimated occupied`} /><Metric title="Possible time until full" value={timeToFullHours === null ? 'Not estimated' : formatTimeToFull(timeToFullHours)} note={timeToFullNote} /></div>
          <p className="mt-3 text-xs leading-relaxed text-slate-500">Time until full is a rough straight-line estimate from current occupancy to this forecast—not a separate model output or a guarantee.</p>
          <p className="mt-3 text-xs text-slate-500">Served by {prediction.model_name}. This is a next-observation estimate based on historical patterns, not a live reservation or slot guarantee.</p>
          <div className="mt-4 h-64" aria-label="Current versus forecast occupancy chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={comparison} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis domain={[0, 100]} unit="%" /><Tooltip formatter={(value) => `${value}%`} /><Bar dataKey="occupancy" name="Occupancy" radius={[8, 8, 0, 0]} isAnimationActive={!reducedMotion} animationDuration={850} animationEasing="ease-out">{comparison.map((entry) => <Cell key={entry.name} fill={entry.name === 'Current' ? '#94a3b8' : '#0f766e'} />)}</Bar></BarChart></ResponsiveContainer></div>
          {prediction.note && <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">{prediction.note}</p>}
        </div>}
      </section>
    </div>
    </ScrollReveal>

    <ScrollReveal className="mt-6">
    <section className="grid gap-6 lg:grid-cols-[.75fr_1.25fr]">
      <div className={card}>
        <div className="flex items-center gap-2"><Database size={18} className="text-teal" /><h2 className="text-lg font-black text-ink">Training data</h2></div>
        {loadingMetrics ? <LoadingSkeleton rows={2} className="mt-4" /> : metrics?.dataset ? <><p className="mt-2 text-2xl font-black text-ink">{Number(metrics.dataset.raw_rows).toLocaleString()} observations</p><p className="mt-1 text-sm text-slate-500">{metrics.dataset.name} · historical Birmingham data · 2016</p><div className="mt-4 grid grid-cols-2 gap-3 text-sm"><div className="rounded-xl bg-slate-50 p-3"><span className="text-slate-500">Cleaned rows</span><p className="font-black">{Number(metrics.dataset.clean_rows).toLocaleString()}</p></div><div className="rounded-xl bg-slate-50 p-3"><span className="text-slate-500">Feature samples</span><p className="font-black">{Number(metrics.dataset.feature_samples).toLocaleString()}</p></div></div><p className="mt-3 text-xs leading-relaxed text-slate-500">The model learns historical occupancy patterns. Current facility slot data is supplied at forecast time; it is not used to retrain the model.</p></> : <p className="mt-3 text-sm text-slate-500">{metrics?.message ?? metricsError ?? 'Dataset metadata is not available from the model service.'}</p>}
      </div>
      <div className={card}>
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-black text-ink">Model evaluation</h2><p className="text-sm text-slate-500">Actual backend-reported holdout metrics · chronological 80/20 split</p></div>{metrics?.status && <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold">{metrics.status}</span>}</div>
        {loadingMetrics ? <LoadingSkeleton rows={2} className="mt-4" /> : metricsError ? <ErrorAlert message={metricsError} /> : metrics?.status === 'INSUFFICIENT_DATA' ? <p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">{metrics.message}</p> : modelRows.length ? <div className="mt-4 grid gap-4 md:grid-cols-[1fr_1fr]"><div className="h-56"><ResponsiveContainer width="100%" height="100%"><BarChart data={modelRows}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" tick={{ fontSize: 10 }} /><YAxis /><Tooltip /><Bar dataKey="MAE" fill="#0f766e" /><Bar dataKey="RMSE" fill="#ef6c57" /></BarChart></ResponsiveContainer></div><div>        <div className="grid grid-cols-3 gap-2">{[['MAE', modelMetrics?.MAE], ['RMSE', modelMetrics?.RMSE], ['R²', modelMetrics?.R2]].map(([name, value]) => <div key={name} className="rounded-xl bg-slate-50 p-3"><span className="text-xs text-slate-500">Selected {name}</span><p className="mt-1 font-black text-ink">{Number(value).toFixed(4)}</p></div>)}</div><p className="mt-3 text-xs text-slate-500">Selected by lowest RMSE: {metrics.best_model?.name ?? '—'}. MAE/RMSE are percentage-point errors on the historical test split.</p></div></div> : <EmptyState title="Metrics are unavailable" description="No measured model evaluation was returned by the AI service." />}
      </div>
    </section>
    </ScrollReveal>

    <ScrollReveal className="mt-6">
    <section className={card}>
      <h2 className="text-lg font-black text-ink">How a prediction is made</h2>
      <div className="mt-4 grid gap-3 md:grid-cols-4">{[
        ['01', 'Read live twin', 'Count occupied slots and read facility capacity.'],
        ['02', 'Engineer inputs', 'Derive hour, day, weekday/weekend, month, occupancy %, and lag %.'],
        ['03', 'Run trained model', 'The FastAPI service scores the eight features with the selected model.'],
        ['04', 'Explain output', 'Show occupancy, estimated spaces, demand, and a cautious time-until-full estimate.'],
      ].map(([number, title, description]) => <article key={number} className="rounded-xl bg-slate-50 p-4"><span className="text-xs font-black text-teal">{number}</span><h3 className="mt-2 font-black text-ink">{title}</h3><p className="mt-1 text-sm text-slate-500">{description}</p></article>)}</div>
      <p className="mt-4 text-xs text-slate-500">The feature vector is visible in the request panel before submission. The model does not update itself from a prediction request.</p>
    </section>
    </ScrollReveal>
  </main>;
}
