import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, LogIn, MapPin, ShieldCheck, WifiOff } from 'lucide-react';
import { DEMO_ACCOUNTS, DEMO_PIN, login, persistSession } from '../auth/auth';
import { ROLE_INFO } from '../auth/permissions';
import type { UserAccount } from '../types/erp';

interface LoginPageProps {
  onLogin: (user: UserAccount) => void;
  notice?: string | null;
}

export function LoginPage({ onLogin, notice }: LoginPageProps) {
  const [userId, setUserId] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showDemo, setShowDemo] = useState(true);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!userId.trim() || pin.length !== 6) {
      setError('Enter your User ID and 6-digit PIN.');
      return;
    }
    setBusy(true);
    setError('');
    const result = await login(userId, pin);
    setBusy(false);
    if (result.ok) {
      persistSession(result.user.id);
      onLogin(result.user);
    } else {
      setError(result.error);
      setPin('');
    }
  }

  return (
    <div className="login-shell">
      <section className="login-brand" aria-hidden="false">
        <div className="login-brand-top">
          <img src="./pwa-icon.svg" alt="" width={44} height={44} />
          <div>
            <div className="login-brand-name">BinaCore ERP</div>
            <div className="login-brand-sub">Malaysian SME Contractor Suite</div>
          </div>
        </div>
        <div className="login-brand-copy">
          <h2>One app for the office and every site.</h2>
          <ul>
            <li><ShieldCheck size={16} /> Personal User ID with role-based access</li>
            <li><MapPin size={16} /> GPS check-in verified against site geofence</li>
            <li><WifiOff size={16} /> Keeps working when site signal drops</li>
          </ul>
        </div>
        <div className="login-brand-foot">BinaCore Construction Sdn Bhd &middot; CIDB G5</div>
      </section>

      <section className="login-panel">
        <form className="login-form" onSubmit={handleSubmit} noValidate>
          <div>
            <h1>Sign in</h1>
            <p className="page-subtitle">Use the User ID and PIN given by HR.</p>
          </div>

          {notice && <div className="banner info">{notice}</div>}

          <div className="field">
            <label htmlFor="login-userid">User ID</label>
            <input
              id="login-userid"
              className="input mono login-input"
              placeholder="BC-0001"
              autoComplete="username"
              autoCapitalize="characters"
              value={userId}
              onChange={(e) => setUserId(e.target.value.toUpperCase())}
            />
          </div>

          <div className="field">
            <label htmlFor="login-pin">6-digit PIN</label>
            <div className="pin-wrap">
              <input
                id="login-pin"
                className="input mono login-input pin-input"
                type={showPin ? 'text' : 'password'}
                inputMode="numeric"
                autoComplete="current-password"
                maxLength={6}
                placeholder="••••••"
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              />
              <button
                type="button"
                className="pin-toggle"
                onClick={() => setShowPin((v) => !v)}
                aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
              >
                {showPin ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}

          <button id="login-submit" type="submit" className="btn btn-primary login-submit" disabled={busy}>
            <LogIn size={16} /> {busy ? 'Signing in…' : 'Sign in'}
          </button>

          <p className="login-help">
            <KeyRound size={13} /> Forgot your PIN? Ask HR or an administrator to reset it.
          </p>
        </form>

        <div className="demo-box">
          <button type="button" className="demo-toggle" onClick={() => setShowDemo((v) => !v)}>
            Demo accounts (PIN <span className="mono">{DEMO_PIN}</span>) {showDemo ? '▴' : '▾'}
          </button>
          {showDemo && (
            <div className="demo-list">
              {DEMO_ACCOUNTS.map((a) => (
                <button
                  key={a.userId}
                  type="button"
                  className="demo-item"
                  onClick={() => {
                    setUserId(a.userId);
                    setPin(DEMO_PIN);
                    setError('');
                  }}
                >
                  <span className="mono font-semibold">{a.userId}</span>
                  <span className={`badge ${ROLE_INFO[a.role].badge}`}>{a.role}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
