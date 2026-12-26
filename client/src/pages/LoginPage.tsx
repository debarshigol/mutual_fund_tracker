import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch, AuthUser, setToken } from '../lib/api';

interface LoginPageProps {
  role: 'admin' | 'worker';
  onLogin: (user: AuthUser) => void;
}

export function LoginPage({ role, onLogin }: LoginPageProps) {
  const navigate = useNavigate();
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          user_id: userId.trim(),
          password,
          expected_role: role,
        }),
      });
      setToken(res.token);
      onLogin(res.user);
      navigate(role === 'admin' ? '/admin' : '/worker', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  }

  function handleFillTest() {
    setError('');
    if (role === 'admin') {
      setUserId('admin');
      setPassword('admin123');
    } else {
      setUserId('worker1');
      setPassword('worker123');
    }
  }

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <div className="auth-brand">
          <div className="brand-mark">M</div>
          <div>
            <div className="auth-title">Meinvest</div>
            <div className="auth-role">{role === 'admin' ? 'Admin' : 'Worker'}</div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="form-stack">
          {error && <div className="alert-error">{error}</div>}

          <div className="field">
            <label className="field-label" htmlFor="user_id">
              User ID
            </label>
            <input
              id="user_id"
              className="input"
              type="text"
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              autoComplete="username"
              required
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="password">
              Password
            </label>
            <input
              id="password"
              className="input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </div>

          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? 'Signing in...' : 'Sign In'}
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleFillTest}
            disabled={loading}
          >
            {role === 'admin' ? 'Fill Test Admin' : 'Fill Test Worker'}
          </button>
        </form>
      </div>
    </div>
  );
}
