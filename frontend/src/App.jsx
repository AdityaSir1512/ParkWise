import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './auth/ProtectedRoute';
import { AuthProvider } from './auth/AuthContext';
import Navbar from './components/common/Navbar';
import Footer from './components/common/Footer';
import { ToastProvider } from './components/common/Toast';
import LoadingSkeleton from './components/common/LoadingSkeleton';

const AdminDashboard = lazy(() => import('./pages/AdminPages').then((module) => ({ default: module.AdminDashboard })));
const AdminResourcePage = lazy(() => import('./pages/AdminPages').then((module) => ({ default: module.AdminResourcePage })));
const AuthPage = lazy(() => import('./pages/PublicPages').then((module) => ({ default: module.AuthPage })));
const HomePage = lazy(() => import('./pages/PublicPages').then((module) => ({ default: module.HomePage })));
const LocationTwinPage = lazy(() => import('./pages/PublicPages').then((module) => ({ default: module.LocationTwinPage })));
const LocationsPage = lazy(() => import('./pages/PublicPages').then((module) => ({ default: module.LocationsPage })));
const ProfilePage = lazy(() => import('./pages/PublicPages').then((module) => ({ default: module.ProfilePage })));
const ReservationsPage = lazy(() => import('./pages/PublicPages').then((module) => ({ default: module.ReservationsPage })));
const PredictionPage = lazy(() => import('./pages/PredictionPage'));

function Shell({ children }) {
  return <div className="flex min-h-screen flex-col"><Navbar /><div className="flex-1">{children}</div><Footer /></div>;
}

export default function App() {
  return <AuthProvider><ToastProvider><Shell><Suspense fallback={<div className="mx-auto max-w-7xl px-5 py-10"><LoadingSkeleton rows={4} /></div>}><Routes>
    <Route path="/" element={<HomePage />} />
    <Route path="/login" element={<AuthPage />} />
    <Route path="/register" element={<AuthPage mode="register" />} />
    <Route path="/locations" element={<LocationsPage />} />
    <Route path="/locations/:nodeKey/:locationId" element={<LocationTwinPage />} />
    <Route path="/predictions" element={<PredictionPage />} />
    <Route element={<ProtectedRoute roles={['PUBLIC', 'ADMIN']} />}>
      <Route path="/reservations" element={<ReservationsPage />} />
      <Route path="/profile" element={<ProfilePage />} />
    </Route>
    <Route element={<ProtectedRoute roles={['ADMIN']} />}>
      <Route path="/admin" element={<AdminDashboard />} />
      <Route path="/admin/:resource" element={<AdminResourcePage />} />
    </Route>
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes></Suspense></Shell></ToastProvider></AuthProvider>;
}
