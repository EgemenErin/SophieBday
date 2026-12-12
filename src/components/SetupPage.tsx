import React, { useState, useEffect } from 'react';
import {
  Copy,
  Check,
  Smartphone,
  CreditCard,
  ExternalLink,
  AlertCircle,
  Sparkles,
} from 'lucide-react';

const SHORTCUT_STEPS = [
  {
    step: '01',
    title: 'Shortcuts > Automation > +',
    detail: 'Open the Apple Shortcuts app on Sophie’s iPhone, tap the Automation tab at the bottom, and tap + in the top-right corner.',
  },
  {
    step: '02',
    title: 'NFC > Scan the card and name it',
    detail: 'Scroll down and choose "NFC". Tap "Scan", hold the top of the iPhone against her existing card (nothing is written to the card!), and name it e.g. "Alert RCB Card".',
  },
  {
    step: '03',
    title: 'Run Immediately > Next',
    detail: 'Select "Run Immediately" (and toggle off "Notify When Run" if she wants instant zero-tap launch), then tap Next.',
  },
  {
    step: '04',
    title: 'New Blank Automation > Open URLs',
    detail: 'Tap "New Blank Automation", search for the "Open URLs" action in Safari/Web, and add it.',
  },
  {
    step: '05',
    title: 'Paste link > Done',
    detail: 'Tap the blue "URL" placeholder, paste Sophie’s secret link copied from above, and tap Done!',
  },
];

export const SetupPage: React.FC = () => {
  const [token, setToken] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    const readHash = () => {
      setToken(window.location.hash.replace(/^#/, '').trim());
    };
    readHash();
    window.addEventListener('hashchange', readHash);
    return () => window.removeEventListener('hashchange', readHash);
  }, []);

  const origin = window.location.origin;
  const senderLink = token ? `${origin}/s#${token}` : '';

  const handleCopy = async () => {
    if (!senderLink) return;
    try {
      await navigator.clipboard.writeText(senderLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2600);
    } catch {
      // Fallback textarea copy for older iOS WebViews
      const el = document.createElement('textarea');
      el.value = senderLink;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopied(true);
      setTimeout(() => setCopied(false), 2600);
    }
  };

  return (
    <div className="stack-lg">
      <section className="panel panel-hazard">
        <div className="hazard-tape" aria-hidden="true" />
        <div className="flex-between" style={{ marginBottom: '0.5rem' }}>
          <div className="panel-header-tag tag-amber" style={{ marginBottom: 0 }}>
            <CreditCard size={14} />
            <span>NFC TRANSPONDER PAIRING • IPHONE</span>
          </div>
          <img
            src="/retro/pyramid-eye.png"
            alt=""
            className="retro-pixel sprite-pyramid-sm"
            aria-hidden="true"
          />
        </div>

        <h2 className="panel-title">Sophie’s NFC Card Setup</h2>
        <p className="panel-desc">
          Pair any existing contactless card (student ID, transit card, hotel key, etc.)
          using iPhone Shortcuts. <strong>Nothing is written to the card</strong> — iOS
          simply recognizes its unique hardware ID and opens Sophie’s dispatch console in
          Safari.
        </p>

        {token ? (
          <div className="secret-link-box">
            <div className="mono-label">SOPHIE’S SECRET SENDER URL</div>
            <div className="secret-url-preview" title={senderLink}>
              {origin}/s#<span className="token-mask">{token.slice(0, 10)}•••</span>
            </div>

            <div className="button-row">
              <button
                type="button"
                className={`btn ${copied ? 'btn-emerald' : 'btn-amber'}`}
                onClick={handleCopy}
              >
                {copied ? <Check size={18} /> : <Copy size={18} />}
                <span>{copied ? 'Copied to Clipboard!' : 'Copy my link'}</span>
              </button>

              <a href={`/s#${token}`} className="btn btn-outline">
                <ExternalLink size={16} />
                <span>Open Console</span>
              </a>
            </div>
          </div>
        ) : (
          <div className="alert-banner alert-error">
            <AlertCircle size={18} />
            <div>
              <strong>Missing secret token in URL</strong>
              <p className="mono-small" style={{ marginTop: '0.25rem' }}>
                Open this page using your full setup URL:{' '}
                <code>/setup#&lt;secret-token&gt;</code> so the "Copy my link" button can
                embed Sophie’s private key.
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Exact Shortcut Formula */}
      <section className="panel">
        <div className="panel-header-tag tag-amber">
          <Smartphone size={14} />
          <span>APPLE SHORTCUTS BLUEPRINT</span>
        </div>

        <div className="formula-ribbon">
          Shortcuts &gt; Automation &gt; + &gt; NFC &gt; Scan the card and name it &gt;
          Run Immediately &gt; Next &gt; New Blank Automation &gt; Open URLs &gt; paste
          link &gt; Done
        </div>

        <div className="steps-list">
          {SHORTCUT_STEPS.map((item) => (
            <div key={item.step} className="step-row">
              <div className="step-num">{item.step}</div>
              <div className="step-content">
                <h3 className="step-title">{item.title}</h3>
                <p className="step-detail">{item.detail}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="panel panel-subtle">
        <div className="flex-between">
          <div>
            <div className="mono-label text-amber">
              <Sparkles size={13} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              RECRUIT FRIENDS
            </div>
            <p className="mono-small" style={{ marginTop: '0.25rem' }}>
              Share the subscriber link with friends so they receive Sophie’s alerts:
            </p>
          </div>
          <a href="/join" className="btn btn-outline btn-sm">
            /join
          </a>
        </div>
      </section>
    </div>
  );
};
