import { CircleAlert } from 'lucide-react';

export function errorMessage(error, fallback = 'Something went wrong. Please try again.') {
  return error?.response?.data?.error ?? error?.response?.data?.detail ?? error?.message ?? fallback;
}

export default function ErrorAlert({ message, onDismiss }) {
  if (!message) return null;
  return (
    <div role="alert" className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
      <CircleAlert size={18} className="mt-0.5 shrink-0" />
      <span className="flex-1">{message}</span>
      {onDismiss && <button className="font-bold" onClick={onDismiss} aria-label="Dismiss error">×</button>}
    </div>
  );
}
