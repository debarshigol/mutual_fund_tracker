import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { apiFetch, AuthUser, clearToken, getToken } from './lib/api';
import { LoginPage } from './pages/LoginPage';
import { AdminPortal } from './pages/AdminPortal';
import { WorkerPortal } from './pages/WorkerPortal';

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setChecking(false);
      return;
    }

    apiFetch<{ user: AuthUser }>('/auth/me')
      .then((res) => setUser(res.user))
      .catch(() => {
        clearToken();
        setUser(null);
      })
      .finally(() => setChecking(false));
  }, []);

  function handleLogout() {
    clearToken();
    setUser(null);
  }

  if (checking) {
    return <div className="auth-shell">Loading...</div>;
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/admin/login" element={<LoginPage role="admin" onLogin={setUser} />} />
        <Route
          path="/admin/*"
          element={
            user?.role === 'admin' ? (
              <AdminPortal user={user} onLogout={handleLogout} />
            ) : (
              <Navigate to="/admin/login" replace />
            )
          }
        />

        <Route path="/worker/login" element={<LoginPage role="worker" onLogin={setUser} />} />
        <Route
          path="/worker/*"
          element={
            user?.role === 'worker' ? (
              <WorkerPortal user={user} onLogout={handleLogout} />
            ) : (
              <Navigate to="/worker/login" replace />
            )
          }
        />

        <Route
          path="*"
          element={
            user?.role === 'admin' ? (
              <Navigate to="/admin" replace />
            ) : (
              <Navigate to="/worker" replace />
            )
          }
        />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
