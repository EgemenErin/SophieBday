import React, { useEffect, useState } from 'react';
import { SenderPage } from './components/SenderPage';
import { JoinPage } from './components/JoinPage';
import { SetupPage } from './components/SetupPage';

type RouteMode = 'sender' | 'setup' | 'join';

function resolveRoute(pathname: string): RouteMode {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/s' || clean.startsWith('/s/')) return 'sender';
  if (clean === '/setup' || clean.startsWith('/setup/')) return 'setup';
  return 'join';
}

export const App: React.FC = () => {
  const [route, setRoute] = useState<RouteMode>(() =>
    resolveRoute(window.location.pathname)
  );

  useEffect(() => {
    const onPop = () => setRoute(resolveRoute(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const subtitle =
    route === 'sender'
      ? 'SOPHIE COMMAND & DISPATCH TERMINAL'
      : route === 'setup'
      ? 'NFC SHORTCUT PAIRING MANUAL'
      : 'CIVILIAN BOREDOM RECEIVER NETWORK';

  return (
    <div className="app-shell">
      {/* Y2K Blood Drip Overlay on Right Margin */}
      <div className="retro-blood-rail" aria-hidden="true">
        <img
          src="/retro/blood-drip.png"
          alt=""
          className="retro-pixel blood-drip-img"
        />
      </div>

      {/* Top Emergency Marquee Ticker */}
      <div className="top-ticker" aria-hidden="true">
        <div className="ticker-track">
          <span>
            ☢️ *** WELCOME TO SOPHIE&apos;S CYBER-EMERGENCY PORTAL (EST. 2003) *** RZĄDOWE
            CENTRUM SOPHIE • STAY ALERT • DO NOT LEAVE YOUR HOUSE!! ☢️{' '}
          </span>
          <span>
            ☢️ *** WELCOME TO SOPHIE&apos;S CYBER-EMERGENCY PORTAL (EST. 2003) *** RZĄDOWE
            CENTRUM SOPHIE • STAY ALERT • DO NOT LEAVE YOUR HOUSE!! ☢️{' '}
          </span>
        </div>
      </div>

      <main className="container">
        {/* Y2K Blinkie / Top Shrine Banner */}
        <div className="y2k-top-shrine" aria-hidden="true">
          <img
            src="/retro/pyramid-eye.png"
            alt=""
            className="retro-pixel sprite-pyramid"
          />
          <span className="y2k-blink-tag">★ xX_SOPHIE_ALERT_RCB_Xx ★</span>
          <img
            src="/retro/eyeball.png"
            alt=""
            className="retro-pixel sprite-eyeball"
          />
        </div>

        {/* Masthead */}
        <header className="masthead y2k-window">
          <div className="y2k-titlebar" aria-hidden="true">
            <span>☢️ C:\SOPHIE\ALERT_RCB.EXE</span>
            <div className="y2k-win-btns">
              <span>_</span>
              <span>□</span>
              <span className="win-close">×</span>
            </div>
          </div>

          <div className="masthead-inner">
            <div className="brand-badge" aria-hidden="true">
              <span className="trefoil">☢️</span>
            </div>
            <div className="brand-copy">
              <div className="brand-kicker">GOV-SOPHIE // FREQ 108.4 FM</div>
              <h1 className="brand-title">ALERT RCB</h1>
              <p className="brand-sub">{subtitle}</p>
            </div>
            <div className="angel-guardian" aria-hidden="true">
              <img
                src="/retro/goth-angel.png"
                alt=""
                className="retro-pixel sprite-angel"
              />
            </div>
          </div>
        </header>

        {/* Page Content */}
        {route === 'sender' && <SenderPage />}
        {route === 'setup' && <SetupPage />}
        {route === 'join' && <JoinPage />}

        {/* Classic Early-2000s Webring, 88x31 Badges & Hit Counter Footer */}
        <footer className="y2k-footer">
          <div className="y2k-divider">
            <img
              src="/retro/pyramid-eye.png"
              alt=""
              className="retro-pixel sprite-pyramid-sm"
            />
            <span>~*~ SOPHIE&apos;S OFFICIAL WEBRING ~*~</span>
            <img
              src="/retro/pyramid-eye.png"
              alt=""
              className="retro-pixel sprite-pyramid-sm"
            />
          </div>

          {/* 88x31 Retro Web Badges */}
          <div className="badges-88x31">
            <div className="web-badge badge-flag" title="Sophie Pride">
              <img
                src="/retro/lesbian-flag.webp"
                alt="Lesbian pride flag"
                className="flag-badge-img"
              />
              <span className="badge-overlay-text">SOPHIE HQ</span>
            </div>

            <div className="web-badge badge-hazard">
              <span className="badge-big">☢️ RCB</span>
              <span className="badge-sub">CERTIFIED</span>
            </div>

            <div className="web-badge badge-eye">
              <img
                src="/retro/eyeball.png"
                alt=""
                className="retro-pixel badge-eye-icon"
              />
              <span>WATCHING U</span>
            </div>

            <div className="web-badge badge-netscape">
              <span className="badge-sub">BEST VIEWED</span>
              <span className="badge-big">SAFARI 16+</span>
            </div>
          </div>

          {/* Y2K Visitor Hit Counter */}
          <div className="hit-counter-row">
            <span className="hit-label">VISITORS:</span>
            <div className="hit-digits" aria-label="0042069">
              <span>0</span>
              <span>0</span>
              <span>4</span>
              <span>2</span>
              <span>0</span>
              <span>6</span>
              <span>9</span>
            </div>
          </div>

          <div className="site-footer-meta">
            <span>© 2003–2026 xX_SOPHIE_Xx</span>
            <span>•</span>
            <span>VAPID ENCRYPTED</span>
          </div>
        </footer>
      </main>

      {/* Bottom 2000s Tiled Flame Strip */}
      <div className="bottom-flames-wrap" aria-hidden="true">
        <div className="bottom-flames-bar" />
      </div>
    </div>
  );
};

export default App;
