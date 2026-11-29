export default function LoadingSkeleton({ rows = 3, className = '' }) {
  return (
    <div className={`animate-pulse space-y-3 ${className}`} aria-label="Loading">
      {Array.from({ length: rows }, (_, index) => <div key={index} className="h-16 rounded-xl bg-slate-200" />)}
    </div>
  );
}
