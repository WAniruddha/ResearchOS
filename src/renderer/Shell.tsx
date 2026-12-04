import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { routes, type Route, type Theme } from '../domain/workspace';
import type { DesktopAPI, DesktopInfo, SampleName } from '../contracts/desktop';

function RouteIcon({ route }: { route: Route }) {
  return <span aria-hidden="true" className={'route-icon icon-' + route.toLowerCase()} />;
}

function SampleReview({ api }: { api: DesktopAPI | undefined }) {
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  async function check(name: SampleName) {
    setPending(true);
    setMessage('Checking sample…');
    let result = 'Sample check unavailable. Try again.';
    try {
      const grant = await api?.requestSample(name);
      if (grant?.ok && name === 'public') {
        const receipt = await api?.inspectSample(grant.data.handle);
        if (receipt?.ok) result = 'Public sample verified (' + receipt.data.bytes + ' bytes).';
      } else if (grant?.ok === false && grant.code === 'RESTRICTED' && name === 'restricted') {
        result = 'Restricted sample blocked. Nothing was imported.';
      }
    } catch {
      // A lost desktop connection must be shown as unavailable, never as a policy decision.
    } finally {
      setMessage(result);
      setPending(false);
    }
  }
  return <div className="sample-review">
    <div className="sample-actions">
      <button className="back" disabled={pending} onClick={() => void check('public')}>Check public sample</button>
      <button className="back" disabled={pending} onClick={() => void check('restricted')}>Check restricted sample</button>
    </div>
    <p role="status">{message}</p>
  </div>;
}

function BuildStatus({ api }: { api: DesktopAPI | undefined }) {
  const [info, setInfo] = useState<DesktopInfo | 'loading' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const reply = await api?.getInfo();
        if (active) setInfo(reply?.ok ? reply.data : 'failed');
      } catch {
        if (active) setInfo('failed');
      }
    }
    void load();
    return () => { active = false; };
  }, [api, attempt]);
  if (info === 'loading') return <span role="status">Checking build identity…</span>;
  if (info === 'failed') return <span role="alert">Build identity unavailable.{' '}
    <button onClick={() => { setInfo('loading'); setAttempt(n => n + 1); }}>Retry</button></span>;
  return <span className="identity" role="status">
    <span>{info.profile}</span>
    <code title={info.revision} aria-label={'Build ' + info.revision}>
      v{info.version} · {info.revision.slice(0, 10)}{info.revision.includes('-working.') ? ' (working tree)' : ''}
    </code>
  </span>;
}

export function Shell({ api = window.researchOS }: { api?: DesktopAPI } = {}) {
  const [route, setRoute] = useState<Route>('Home');
  const [theme, setTheme] = useState<Theme>('light');
  const heading = useRef<HTMLHeadingElement>(null);
  const lastRoute = useRef(route);
  useLayoutEffect(() => {
    if (lastRoute.current !== route) heading.current?.focus();
    lastRoute.current = route;
    document.title = route + ' · ResearchOS';
  }, [route]);
  const nextTheme = theme === 'light' ? 'dark' : 'light';
  return <div className="shell" data-theme={theme}>
    <a className="skip" href="#content" onClick={event => { event.preventDefault(); heading.current?.focus(); }}>Skip to content</a>
    <aside>
      <div className="brand"><span className="brand-mark" aria-hidden="true">R</span>ResearchOS</div>
      <nav aria-label="Workspace">{routes.map(item =>
        <button key={item} className="nav-item" aria-label={item === 'Sensitive' ? 'Sensitive, locked' : item} aria-current={item === route ? 'page' : undefined}
          onClick={() => setRoute(item)}>
          <RouteIcon route={item} /><span>{item}</span>{item === 'Sensitive' && <small>Locked</small>}
        </button>,
      )}</nav>
      <div className="connectivity"><i aria-hidden="true" /> Offline workspace</div>
    </aside>
    <div className="surface">
      <header><span>Workspace <b aria-hidden="true">/</b> <strong>{route}</strong></span>
        <button className="theme" aria-label={'Switch to ' + nextTheme + ' theme'}
          onClick={() => setTheme(nextTheme)}><i aria-hidden="true" />{nextTheme === 'dark' ? 'Dark theme' : 'Light theme'}</button>
      </header>
      <main id="content">
        <div className="page-heading"><RouteIcon route={route} /><h1 ref={heading} tabIndex={-1}>{route}</h1></div>
        {route === 'Home' ? <section aria-label="Collections" className="collections">
          {(['Pages', 'Library'] as const).map(item => <button className="collection" key={item} onClick={() => setRoute(item)}>
            <RouteIcon route={item} /><span><strong>{item}</strong><small>{item === 'Pages' ? 'No pages yet' : 'No papers yet'}</small></span>
            <span className="arrow" aria-hidden="true">→</span>
          </button>)}
        </section> : <section className="empty">
          <h2>{route === 'Pages' ? 'No pages yet' : route === 'Library' ? 'No papers yet' : 'Sensitive workspace locked'}</h2>
          <p>{route === 'Pages' ? 'Page editing is unavailable in this build.' : route === 'Library'
            ? 'Try the built-in samples to check import permissions.' : 'Restricted records cannot be opened or stored in this workspace.'}</p>
          {route === 'Library' && <SampleReview api={api} />}
          <button className="back" onClick={() => setRoute('Home')}>Return to Home</button>
        </section>}
      </main>
      <footer><BuildStatus api={api} /></footer>
    </div>
  </div>;
}
