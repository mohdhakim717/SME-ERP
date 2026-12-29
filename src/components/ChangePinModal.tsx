import React, { useState } from 'react';
import { changePin } from '../auth/auth';
import type { UserAccount } from '../types/erp';
import { Modal } from './Modal';

interface ChangePinModalProps {
  user: UserAccount;
  forced: boolean;
  onDone: () => void;
  onCancel: () => void;
}

export function ChangePinModal({ user, forced, onDone, onCancel }: ChangePinModalProps) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const digits = (v: string) => v.replace(/\D/g, '').slice(0, 6);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (next !== confirm) {
      setError('New PIN and confirmation do not match.');
      return;
    }
    setBusy(true);
    const err = await changePin(user, forced ? null : current, next);
    setBusy(false);
    if (err) setError(err);
    else onDone();
  }

  return (
    <Modal
      title={forced ? 'Set your personal PIN' : 'Change PIN'}
      onClose={forced ? onCancel : onCancel}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onCancel}>
            {forced ? 'Log out' : 'Cancel'}
          </button>
          <button type="submit" form="pin-form" className="btn btn-primary" disabled={busy}>
            Save PIN
          </button>
        </>
      }
    >
      {forced && (
        <div className="banner info">
          Welcome, {user.name}. You signed in with a temporary PIN — choose a new 6-digit PIN only you know.
        </div>
      )}
      <form id="pin-form" className="form-grid" onSubmit={handleSubmit}>
        {!forced && (
          <div className="field full">
            <label htmlFor="pin-current">Current PIN</label>
            <input id="pin-current" className="input mono" type="password" inputMode="numeric" value={current} onChange={(e) => setCurrent(digits(e.target.value))} required />
          </div>
        )}
        <div className="field">
          <label htmlFor="pin-new">New PIN</label>
          <input id="pin-new" className="input mono" type="password" inputMode="numeric" value={next} onChange={(e) => setNext(digits(e.target.value))} required />
        </div>
        <div className="field">
          <label htmlFor="pin-confirm">Confirm new PIN</label>
          <input id="pin-confirm" className="input mono" type="password" inputMode="numeric" value={confirm} onChange={(e) => setConfirm(digits(e.target.value))} required />
        </div>
        <p className="full text-muted" style={{ fontSize: 12 }}>
          6 digits. Avoid repeated digits (111111) or sequences (123456).
        </p>
        {error && <div className="form-error full">{error}</div>}
      </form>
    </Modal>
  );
}
