import React, { useState, useEffect, useCallback } from 'react';
import {
  Bell,
  BellOff,
  CheckCircle2,
  AlertTriangle,
  Share,
  PlusSquare,
  Compass,
  Smartphone,
  ShieldX,
  Send,
  Download,
  RefreshCw,
} from 'lucide-react';
import {
  checkSubscriptionOnServer,
  deleteSubscription,
  fetchVapidPublicKey,
  saveSubscription,
  sendSelfTestNotification,
  urlBase64ToUint8Array,
} from '../lib/api';
import { detectDeviceCapabilities, DeviceCapabilities } from '../lib/device';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const JoinPage: React.FC = () => {
  const [device, setDevice] = useState<DeviceCapabilities>(() =>
    detectDeviceCapabilities()
  );
  const [isSubscribed, setIsSubscribed] = useState<boolean>(false);
  const [checking, setChecking] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);
  const [testBusy, setTestBusy] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [deferredInstall, setDeferredInstall] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [activeGuideTab, setActiveGuideTab] = useState<
    'auto' | 'ios' | 'android' | 'inapp' | 'blocked'
  >('auto');

  const refreshDeviceAndSubscription = useCallback(async () => {
    const caps = detectDeviceCapabilities();
    setDevice(caps);

    if (!caps.supportsPush) {
      setIsSubscribed(false);
      setChecking(false);
      return;
    }

    try {
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      const existingSub = await reg.pushManager.getSubscription();

      if (existingSub && Notification.permission === 'granted') {
        const serverCheck = await checkSubscriptionOnServer(existingSub.endpoint).catch(
          () => ({ subscribed: false })
        );
        if (serverCheck.subscribed) {
          setIsSubscribed(true);
        } else {
          // Re-sync local browser push subscription to Supabase
          await saveSubscription(existingSub.toJSON());
          setIsSubscribed(true);
        }
      } else {
        setIsSubscribed(false);
      }
    } catch {
      setIsSubscribed(false);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    refreshDeviceAndSubscription();

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredInstall(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, [refreshDeviceAndSubscription]);

  const handleEnableAlerts = async () => {
    setFeedback(null);
    const caps = detectDeviceCapabilities();
    setDevice(caps);

    if (caps.isInAppBrowser) {
      setFeedback({
        type: 'error',
        text: `In-app browsers (${caps.inAppName || 'WebView'}) block Web Push. Tap the menu (•••) and choose "Open in Safari" or "Open in Chrome".`,
      });
      return;
    }

    if (caps.isIOS && !caps.isStandalone) {
      setFeedback({
        type: 'info',
        text: 'On iPhone, Apple requires adding ALERT RCB to your Home Screen first. Follow the 3 quick steps below, open from your Home Screen icon, then tap Enable alerts!',
      });
      return;
    }

    if (!caps.supportsPush) {
      setFeedback({
        type: 'error',
        text: 'This browser does not support Web Push notifications. Use Safari 16.4+ (added to Home Screen on iPhone) or Chrome.',
      });
      return;
    }

    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      setDevice(detectDeviceCapabilities());

      if (permission !== 'granted') {
        setFeedback({
          type: 'error',
          text:
            permission === 'denied'
              ? 'Notification permission is blocked. See the guide below to re-enable it in your browser/OS settings.'
              : 'Permission prompt was dismissed. Tap "Enable alerts" again when ready.',
        });
        setBusy(false);
        return;
      }

      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      await navigator.serviceWorker.ready;

      const vapidPublicKey = await fetchVapidPublicKey();
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        });
      }

      await saveSubscription(sub.toJSON());
      setIsSubscribed(true);
      setFeedback({
        type: 'success',
        text: 'Alerts enabled! This device is now locked onto Sophie’s ALERT RCB frequency.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Could not enable push notifications. Please check browser permissions.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleTestOwnDevice = async () => {
    setFeedback(null);
    setTestBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (!sub) {
        setIsSubscribed(false);
        setFeedback({
          type: 'error',
          text: 'No active push subscription found. Tap "Enable alerts" first.',
        });
        return;
      }

      await sendSelfTestNotification(sub.toJSON());
      setFeedback({
        type: 'success',
        text: 'Test dispatch sent ONLY to your device! Check your notification banner.',
      });
    } catch (err) {
      const typedErr = err as Error & { expired?: boolean };
      if (typedErr.expired) {
        setIsSubscribed(false);
      }
      setFeedback({
        type: 'error',
        text: typedErr.message || 'Test notification failed.',
      });
    } finally {
      setTestBusy(false);
    }
  };

  const handleUnsubscribe = async () => {
    setFeedback(null);
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        const endpoint = sub.endpoint;
        await sub.unsubscribe().catch(() => {});
        await deleteSubscription(endpoint).catch(() => {});
      }
      setIsSubscribed(false);
      setFeedback({
        type: 'info',
        text: 'Unsubscribed. This device will no longer receive Sophie’s alerts.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to unsubscribe.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleInstallPrompt = async () => {
    if (!deferredInstall) return;
    await deferredInstall.prompt();
    await deferredInstall.userChoice;
    setDeferredInstall(null);
  };

  // Determine which guidance card should show automatically
  const detectedMode: 'blocked' | 'inapp' | 'ios' | 'android' = (() => {
    if (device.notificationPermission === 'denied') return 'blocked';
    if (device.isInAppBrowser) return 'inapp';
    if (device.isIOS) return 'ios';
    return 'android';
  })();

  const displayedMode = activeGuideTab === 'auto' ? detectedMode : activeGuideTab;

  return (
    <div className="stack-lg">
      {/* Receiver Status & Primary CTA Card */}
      <section className="panel panel-hazard">
        <div className="hazard-tape" aria-hidden="true" />

        <div className="flex-between" style={{ marginBottom: '0.85rem' }}>
          <div
            className={`panel-header-tag ${
              isSubscribed
                ? 'tag-emerald'
                : device.notificationPermission === 'denied'
                ? 'tag-red'
                : 'tag-amber'
            }`}
            style={{ marginBottom: 0 }}
          >
            {isSubscribed ? <CheckCircle2 size={14} /> : <Bell size={14} />}
            <span>
              {checking
                ? 'SCANNING RECEIVER...'
                : isSubscribed
                ? 'STATUS: SUBSCRIBED & ACTIVE'
                : device.notificationPermission === 'denied'
                ? 'STATUS: PERMISSION BLOCKED'
                : 'STATUS: NOT SUBSCRIBED'}
            </span>
          </div>

          <button
            type="button"
            className="icon-btn"
            onClick={refreshDeviceAndSubscription}
            title="Re-check status"
            aria-label="Re-check status"
          >
            <RefreshCw size={14} />
          </button>
        </div>

        <div className="y2k-card-strip" aria-hidden="true">
          <img
            src="/retro/lesbian-flag.webp"
            alt=""
            className="mini-pride-ribbon"
          />
        </div>
        <h2 className="panel-title">
          <img src="/retro/skull.gif" alt="" className="inline-skull" aria-hidden="true" />{' '}
          Sophie’s Emergency Alert Network
        </h2>
        <p className="panel-desc">
          Receive official <strong className="text-amber">☢️ ALERT RCB</strong>{' '}
          dispatches whenever Sophie is dangerously bored or issuing an urgent hangout
          directive.
        </p>

        {/* Feedback alert */}
        {feedback && (
          <div
            className={`alert-banner ${
              feedback.type === 'success'
                ? 'alert-success'
                : feedback.type === 'error'
                ? 'alert-error'
                : 'alert-info'
            }`}
            style={{ marginBottom: '1rem' }}
            role="status"
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 size={18} />
            ) : (
              <AlertTriangle size={18} />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {!isSubscribed ? (
          <div className="stack-sm">
            <button
              type="button"
              className="btn btn-siren"
              disabled={busy || checking}
              onClick={handleEnableAlerts}
            >
              <Bell size={19} />
              <span>{busy ? 'Arming Receiver...' : 'Enable alerts'}</span>
            </button>

            {deferredInstall && (
              <button
                type="button"
                className="btn btn-outline"
                onClick={handleInstallPrompt}
              >
                <Download size={16} />
                <span>Install ALERT RCB App (Optional)</span>
              </button>
            )}
          </div>
        ) : (
          <div className="subscribed-controls">
            <div className="active-receiver-box">
              <span className="status-dot status-live" />
              <div>
                <strong>Receiver Armed</strong>
                <p className="mono-small">
                  Push channel verified. Keep notifications enabled for ALERT RCB.
                </p>
              </div>
            </div>

            <div className="button-row">
              <button
                type="button"
                className="btn btn-amber"
                disabled={testBusy || busy}
                onClick={handleTestOwnDevice}
              >
                <Send size={16} />
                <span>{testBusy ? 'Sending...' : 'Send test to my device'}</span>
              </button>

              <button
                type="button"
                className="btn btn-ghost"
                disabled={busy || testBusy}
                onClick={handleUnsubscribe}
              >
                <BellOff size={16} />
                <span>Unsubscribe</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Device-Aware Step-by-Step Guidance */}
      <section className="panel">
        <div className="panel-header-tag tag-amber">
          <Smartphone size={14} />
          <span>
            DEVICE DETECTED:{' '}
            {device.isInAppBrowser
              ? `${device.inAppName?.toUpperCase() || 'IN-APP'} BROWSER`
              : device.isIOS
              ? `IPHONE / IOS${device.iosVersion ? ` ${device.iosVersion}` : ''}${
                  device.isStandalone ? ' (HOME SCREEN)' : ' (BROWSER)'
                }`
              : device.isAndroid
              ? 'ANDROID'
              : 'DESKTOP / WEB'}
          </span>
        </div>

        {/* Switcher pills so users can inspect any device instructions too */}
        <div className="guide-tabs" role="tablist">
          <button
            type="button"
            className={`guide-tab ${displayedMode === 'ios' ? 'active' : ''}`}
            onClick={() => setActiveGuideTab('ios')}
          >
            iPhone
          </button>
          <button
            type="button"
            className={`guide-tab ${displayedMode === 'android' ? 'active' : ''}`}
            onClick={() => setActiveGuideTab('android')}
          >
            Android
          </button>
          <button
            type="button"
            className={`guide-tab ${displayedMode === 'inapp' ? 'active' : ''}`}
            onClick={() => setActiveGuideTab('inapp')}
          >
            In-App Browser
          </button>
          <button
            type="button"
            className={`guide-tab ${displayedMode === 'blocked' ? 'active' : ''}`}
            onClick={() => setActiveGuideTab('blocked')}
          >
            Blocked?
          </button>
        </div>

        {displayedMode === 'ios' && (
          <div className="guide-body">
            <h3 className="guide-heading">iPhone Setup (iOS 16.4+)</h3>
            {device.iosVersion !== null && device.iosVersion < 16.4 && (
              <div className="alert-banner alert-error" style={{ marginBottom: '0.85rem' }}>
                <AlertTriangle size={16} />
                <span>
                  Your iPhone reports iOS {device.iosVersion}. Update to iOS 16.4 or newer
                  for Home Screen Web Push notifications.
                </span>
              </div>
            )}
            <div className="formula-ribbon">
              Safari &gt; Share &gt; Add to Home Screen &gt; open from the icon &gt; Enable
              alerts
            </div>
            <div className="steps-list">
              <div className="step-row">
                <div className="step-num">1</div>
                <div className="step-content">
                  <h4 className="step-title">Open in Safari &amp; tap Share</h4>
                  <p className="step-detail">
                    Make sure you’re in <strong>Safari</strong>, then tap the{' '}
                    <Share size={13} style={{ verticalAlign: 'middle' }} />{' '}
                    <strong>Share</strong> icon in the bottom bar.
                  </p>
                </div>
              </div>
              <div className="step-row">
                <div className="step-num">2</div>
                <div className="step-content">
                  <h4 className="step-title">Add to Home Screen</h4>
                  <p className="step-detail">
                    Scroll down and tap{' '}
                    <PlusSquare size={13} style={{ verticalAlign: 'middle' }} />{' '}
                    <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.
                  </p>
                </div>
              </div>
              <div className="step-row">
                <div className="step-num">3</div>
                <div className="step-content">
                  <h4 className="step-title">Open from the icon &gt; Enable alerts</h4>
                  <p className="step-detail">
                    Launch <strong>ALERT RCB</strong> from your Home Screen icon, tap{' '}
                    <strong>Enable alerts</strong> above, and tap <strong>Allow</strong>.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {displayedMode === 'android' && (
          <div className="guide-body">
            <h3 className="guide-heading">Android Setup</h3>
            <div className="formula-ribbon">
              Open in Chrome &gt; Enable alerts, optionally install
            </div>
            <div className="steps-list">
              <div className="step-row">
                <div className="step-num">1</div>
                <div className="step-content">
                  <h4 className="step-title">Open in Google Chrome</h4>
                  <p className="step-detail">
                    Ensure this link is open in <strong>Chrome</strong> (not inside
                    Instagram or Messenger).
                  </p>
                </div>
              </div>
              <div className="step-row">
                <div className="step-num">2</div>
                <div className="step-content">
                  <h4 className="step-title">Tap "Enable alerts" &amp; Allow</h4>
                  <p className="step-detail">
                    Tap the big red <strong>Enable alerts</strong> button above and confirm{' '}
                    <strong>Allow</strong> on the permission prompt.
                  </p>
                </div>
              </div>
              <div className="step-row">
                <div className="step-num">3</div>
                <div className="step-content">
                  <h4 className="step-title">Optionally install the app</h4>
                  <p className="step-detail">
                    Tap Chrome’s <strong>⋮</strong> menu &gt;{' '}
                    <strong>Add to Home screen / Install app</strong> for a dedicated
                    emergency icon.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {displayedMode === 'inapp' && (
          <div className="guide-body">
            <h3 className="guide-heading">
              <Compass size={18} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
              Escape the In-App Browser
            </h3>
            <p className="panel-desc" style={{ marginBottom: '0.85rem' }}>
              Instagram, Messenger, WhatsApp, and TikTok use restricted embedded browsers
              that disable Web Push notifications.
            </p>
            <div className="steps-list">
              <div className="step-row">
                <div className="step-num">1</div>
                <div className="step-content">
                  <h4 className="step-title">Tap the ••• or Compass icon</h4>
                  <p className="step-detail">
                    Look at the top-right or bottom-right corner of your screen.
                  </p>
                </div>
              </div>
              <div className="step-row">
                <div className="step-num">2</div>
                <div className="step-content">
                  <h4 className="step-title">Choose "Open in Safari" or "Open in Chrome"</h4>
                  <p className="step-detail">
                    Or copy <code>{window.location.href}</code> and paste it directly into
                    Safari (iPhone) or Chrome (Android).
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {displayedMode === 'blocked' && (
          <div className="guide-body">
            <h3 className="guide-heading">
              <ShieldX size={18} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
              How to Re-Enable Blocked Notifications
            </h3>
            <div className="steps-list">
              <div className="step-row">
                <div className="step-num">iOS</div>
                <div className="step-content">
                  <h4 className="step-title">iPhone (Home Screen App)</h4>
                  <p className="step-detail">
                    Open iPhone <strong>Settings &gt; Notifications &gt; ALERT RCB</strong>{' '}
                    and toggle on <strong>Allow Notifications</strong>. Then return here
                    and tap <strong>Enable alerts</strong>.
                  </p>
                </div>
              </div>
              <div className="step-row">
                <div className="step-num">AND</div>
                <div className="step-content">
                  <h4 className="step-title">Android (Chrome)</h4>
                  <p className="step-detail">
                    Tap the <strong>tune / lock icon</strong> left of the address bar in
                    Chrome &gt; <strong>Permissions &gt; Notifications &gt; Allow</strong>,
                    then tap <strong>Enable alerts</strong>.
                  </p>
                </div>
              </div>
              <div className="step-row">
                <div className="step-num">WEB</div>
                <div className="step-content">
                  <h4 className="step-title">Desktop Browser</h4>
                  <p className="step-detail">
                    Click the site settings icon next to the URL bar, reset{' '}
                    <strong>Notifications</strong> from Block to <strong>Allow</strong>,
                    reload, and click <strong>Enable alerts</strong>.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
