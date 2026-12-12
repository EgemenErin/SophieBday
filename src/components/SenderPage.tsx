import React, { useState, useEffect, useCallback } from 'react';
import {
  Radio,
  AlertTriangle,
  Send,
  ShieldAlert,
  Clock,
  CheckCircle2,
  Users,
  X,
  RefreshCw,
  Lock,
} from 'lucide-react';
import {
  dispatchAlert,
  fetchSenderStatus,
  SendAlertResponse,
  SenderStatusResponse,
} from '../lib/api';

const PRESET_TITLE = '☢️ ALERT RCB';
const PRESET_BODY = 'Sophie is bored! Be cautious and dont leave your house! ☢️';
const CUSTOM_TITLE = 'SOPHIE RCB';

export const SenderPage: React.FC = () => {
  const [token, setToken] = useState<string>('');
  const [status, setStatus] = useState<SenderStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const [customMessage, setCustomMessage] = useState<string>('');
  const [cooldown, setCooldown] = useState<number>(0);

  // Confirmation modal state
  const [confirmKind, setConfirmKind] = useState<'preset' | 'custom' | null>(null);
  const [isSending, setIsSending] = useState<boolean>(false);
  const [lastResult, setLastResult] = useState<SendAlertResponse | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  // Read token from URL fragment (#<secret-token>) without exposing it to servers in URL path
  useEffect(() => {
    const readHash = () => {
      const rawHash = window.location.hash.replace(/^#/, '').trim();
      setToken(rawHash);
    };
    readHash();
    window.addEventListener('hashchange', readHash);
    return () => window.removeEventListener('hashchange', readHash);
  }, []);

  const loadStatus = useCallback(async (currentToken: string) => {
    if (!currentToken) {
      setLoadingStatus(false);
      setAuthError('No secret key found in link. Scan Sophie’s NFC card to open.');
      return;
    }

    setLoadingStatus(true);
    setAuthError(null);
    try {
      const res = await fetchSenderStatus(currentToken);
      setStatus(res);
      setCooldown(res.cooldownRemainingSeconds || 0);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Invalid or unauthorized dispatch key.'
      );
      setStatus(null);
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    loadStatus(token);
  }, [token, loadStatus]);

  // Countdown timer for 30-second rate limit
  useEffect(() => {
    if (cooldown <= 0) return;
    const interval = setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [cooldown]);

  const handleOpenConfirm = (kind: 'preset' | 'custom') => {
    setSendError(null);
    if (cooldown > 0) return;
    if (kind === 'custom' && !customMessage.trim()) {
      setSendError('Type a custom emergency message first (up to 200 characters).');
      return;
    }
    setConfirmKind(kind);
  };

  const handleConfirmSend = async () => {
    if (!confirmKind || !token) return;
    setIsSending(true);
    setSendError(null);

    try {
      const result = await dispatchAlert(
        token,
        confirmKind,
        confirmKind === 'custom' ? customMessage.trim() : undefined
      );
      setLastResult(result);
      setCooldown(result.cooldownSeconds || 30);
      if (confirmKind === 'custom') {
        setCustomMessage('');
      }
      setConfirmKind(null);
      // Refresh subscriber count cleanly
      fetchSenderStatus(token)
        .then((updated) => setStatus(updated))
        .catch(() => {});
    } catch (err) {
      const typedErr = err as Error & { retryAfterSeconds?: number };
      if (typedErr.retryAfterSeconds) {
        setCooldown(typedErr.retryAfterSeconds);
      }
      setSendError(typedErr.message || 'Broadcast failed');
      setConfirmKind(null);
    } finally {
      setIsSending(false);
    }
  };

  if (loadingStatus) {
    return (
      <div className="panel panel-center">
        <div className="pulse-ring" />
        <p className="mono-label">AUTHENTICATING NFC TRANSPONDER...</p>
      </div>
    );
  }

  if (authError || !status?.authorized) {
    return (
      <div className="panel panel-danger y2k-bevel">
        <div className="locked-shrine-top" aria-hidden="true">
          <img
            src="/retro/pyramid-eye.png"
            alt=""
            className="retro-pixel sprite-pyramid"
          />
          <img
            src="/retro/goth-angel.png"
            alt=""
            className="retro-pixel sprite-angel-lg"
          />
          <img
            src="/retro/eyeball.png"
            alt=""
            className="retro-pixel sprite-eyeball"
          />
        </div>
        <div className="panel-header-tag tag-red">
          <Lock size={14} />
          <span>CLEARANCE REQUIRED</span>
        </div>
        <h2 className="panel-title">TERMINAL LOCKED</h2>
        <p className="panel-desc">
          {authError ||
            'This dispatch console only unlocks via Sophie’s private NFC Shortcut link (/s#secret).'}
        </p>
        <div className="hint-box">
          <p className="mono-small">
            Are you one of Sophie’s friends looking to receive alerts?
          </p>
          <a href="/join" className="btn btn-outline" style={{ marginTop: '0.75rem' }}>
            Go to Subscriber Receiver (/join)
          </a>
        </div>
      </div>
    );
  }

  const trimmedCustom = customMessage.trim();
  const previewTitle = confirmKind === 'preset' ? PRESET_TITLE : CUSTOM_TITLE;
  const previewBody = confirmKind === 'preset' ? PRESET_BODY : trimmedCustom;

  return (
    <div className="stack-lg">
      {/* Live Telemetry Bar */}
      <div className="telemetry-bar">
        <div className="telemetry-item">
          <span className="status-dot status-live" />
          <span className="mono-small">SOPHIE DISPATCH ARMED</span>
        </div>
        <div className="telemetry-actions">
          <span className="subscriber-pill">
            <Users size={13} />
            <strong>{status.subscriberCount}</strong>{' '}
            {status.subscriberCount === 1 ? 'device' : 'devices'}
          </span>
          <button
            type="button"
            className="icon-btn"
            onClick={() => loadStatus(token)}
            title="Refresh subscriber count"
            aria-label="Refresh subscriber count"
          >
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      {/* Cooldown Banner */}
      {cooldown > 0 && (
        <div className="cooldown-banner" role="status">
          <div className="cooldown-row">
            <Clock size={18} />
            <div>
              <strong>TRANSMITTER COOLING DOWN</strong>
              <p className="mono-small">Next broadcast available in {cooldown}s</p>
            </div>
            <span className="cooldown-timer">{cooldown}s</span>
          </div>
          <div className="cooldown-track">
            <div
              className="cooldown-fill"
              style={{ width: `${Math.min(100, (cooldown / 30) * 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* Delivery Receipt Banner */}
      {lastResult && (
        <div className="receipt-card" role="alert">
          <div className="receipt-header">
            <CheckCircle2 size={20} className="text-emerald" />
            <div>
              <div className="mono-label text-emerald">TRANSMISSION COMPLETE</div>
              <div className="receipt-count">
                Delivered to <strong>{lastResult.deliveredCount}</strong>{' '}
                {lastResult.deliveredCount === 1 ? 'device' : 'devices'}
                {lastResult.removedExpiredCount > 0 && (
                  <span className="mono-muted">
                    {' '}
                    ({lastResult.removedExpiredCount} expired cleaned)
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="receipt-preview">
            <strong>{lastResult.title}</strong>
            <p>{lastResult.body}</p>
          </div>
        </div>
      )}

      {/* Error Banner */}
      {sendError && (
        <div className="alert-banner alert-error" role="alert">
          <AlertTriangle size={18} />
          <span>{sendError}</span>
        </div>
      )}

      {/* BUTTON 1: Preset Emergency Boredom Alert */}
      <section className="panel panel-hazard y2k-bevel">
        <div className="hazard-tape" aria-hidden="true" />
        <div className="flex-between" style={{ marginBottom: '0.6rem' }}>
          <div className="panel-header-tag tag-red" style={{ marginBottom: 0 }}>
            <Radio size={14} />
            <span>PRIORITY CHANNEL 01 • INSTANT SIREN</span>
          </div>
          <img
            src="/retro/eyeball.png"
            alt=""
            className="retro-pixel sprite-eyeball-sm"
            aria-hidden="true"
          />
        </div>

        <div className="notification-mockup">
          <div className="mockup-top">
            <span className="mockup-badge">☢️ ALERT RCB</span>
            <span className="mockup-time">now</span>
          </div>
          <p className="mockup-body">{PRESET_BODY}</p>
        </div>

        <button
          type="button"
          className="btn btn-siren"
          disabled={cooldown > 0 || isSending}
          onClick={() => handleOpenConfirm('preset')}
        >
          <span className="siren-icon">☢️</span>
          <span>
            {cooldown > 0
              ? `Locked (${cooldown}s)`
              : 'Send alertRCB notification'}
          </span>
        </button>
      </section>

      {/* BUTTON 2: Custom Message Dispatch */}
      <section className="panel">
        <div className="panel-header-tag tag-amber">
          <Send size={14} />
          <span>CHANNEL 02 • CUSTOM DIRECTIVE</span>
        </div>
        <h2 className="section-heading">Custom Broadcast</h2>
        <p className="section-sub">
          Sent with title <code className="inline-code">SOPHIE RCB</code> to all{' '}
          {status.subscriberCount} subscribed devices.
        </p>

        <div className="textarea-wrap">
          <textarea
            className="emergency-textarea"
            rows={3}
            maxLength={200}
            placeholder="e.g. Emergency gelato run in 15 mins. Report to headquarters immediately!"
            value={customMessage}
            onChange={(e) => setCustomMessage(e.target.value.slice(0, 200))}
            disabled={isSending}
          />
          <div className="char-counter">
            <span className={customMessage.length >= 185 ? 'text-amber' : ''}>
              {customMessage.length}
            </span>
            /200
          </div>
        </div>

        <button
          type="button"
          className="btn btn-amber"
          disabled={cooldown > 0 || isSending || !trimmedCustom}
          onClick={() => handleOpenConfirm('custom')}
        >
          <Send size={17} />
          <span>
            {cooldown > 0
              ? `Cooldown (${cooldown}s)`
              : 'Send Custom SOPHIE RCB'}
          </span>
        </button>
      </section>

      {/* Quick shortcut footer for Sophie */}
      <div className="footer-links">
        <a href={`/setup#${token}`} className="mono-link">
          NFC Shortcut Setup
        </a>
        <span className="dot-sep">•</span>
        <a href="/join" className="mono-link">
          Friends’ /join Page
        </a>
      </div>

      {/* Confirmation Modal */}
      {confirmKind && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div className="hazard-tape" aria-hidden="true" />
            <div className="modal-header">
              <div className="panel-header-tag tag-red">
                <ShieldAlert size={14} />
                <span>CONFIRM LIVE BROADCAST</span>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => !isSending && setConfirmKind(null)}
                aria-label="Cancel"
              >
                <X size={18} />
              </button>
            </div>

            <h3 className="modal-title">Transmit to {status.subscriberCount} devices?</h3>
            <p className="modal-sub">
              This will immediately push an emergency alert notification to everyone
              subscribed.
            </p>

            <div className="notification-mockup mockup-highlight">
              <div className="mockup-top">
                <span className="mockup-badge">{previewTitle}</span>
                <span className="mockup-time">LIVE</span>
              </div>
              <p className="mockup-body">{previewBody}</p>
            </div>

            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-ghost"
                disabled={isSending}
                onClick={() => setConfirmKind(null)}
              >
                Abort
              </button>
              <button
                type="button"
                className="btn btn-siren btn-compact"
                disabled={isSending}
                onClick={handleConfirmSend}
              >
                {isSending ? 'Transmitting...' : 'Confirm & Send Now'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
