import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

/**
 * Route guard for pages that need a session (the original did this with an
 * inline <script> at the top of every protected .html file).
 */
export default function ProtectedRoute() {
  const { isLoggedIn, loading } = useAuth();
  if (loading) return <div role="status" className="resource-state">Restoring your session…</div>;
  return isLoggedIn ? <Outlet /> : <Navigate to="/login" replace />;
}
