import { useState } from 'react';
import { Copy, ShieldAlert } from 'lucide-react';
import { Modal } from './Modal';

interface CredentialModalProps {
  title: string;
  name: string;
  userId: string;
  pin: string;
  onClose: () => void;
}

/** Shows a newly issued User ID + temporary PIN exactly once so HR can hand it over. */
export function CredentialModal({ title, name, userId, pin, onClose }: CredentialModalProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    const text = `BinaCore ERP login for ${name}\nUser ID: ${userId}\nTemporary PIN: ${pin}\nYou will be asked to set a new PIN on first sign-in.`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={handleCopy}>
            <Copy size={14} /> {copied ? 'Copied' : 'Copy details'}
          </button>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Done
          </button>
        </>
      }
    >
      <div className="credential-card">
        <div className="credential-name">{name}</div>
        <div className="credential-grid">
          <div>
            <div className="credential-label">User ID</div>
            <div className="credential-value mono">{userId}</div>
          </div>
          <div>
            <div className="credential-label">Temporary PIN</div>
            <div className="credential-value mono">{pin}</div>
          </div>
        </div>
      </div>
      <div className="banner">
        <ShieldAlert size={16} />
        <span>
          This PIN is shown only once. Hand it to the staff member privately — they must set a new PIN on first sign-in.
        </span>
      </div>
    </Modal>
  );
}
