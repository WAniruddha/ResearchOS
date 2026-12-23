import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { SearchPalette } from './SearchPalette';
import { AppZoom } from './AppZoom';
import { Library } from './Library';
import { Knowledge } from './Knowledge';
import type { KnowledgeTarget, PaperTarget } from './KnowledgeLinks';
import { Pages } from './Pages';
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
        result = grant.message;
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
  const flush = useRef<() => Promise<boolean>>(async () => true);
  const [palette, setPalette] = useState(false);
  const [requestedPage, setRequestedPage] = useState<{ id: string } | null>(null);
  const [requestedPaper,setRequestedPaper]=useState<PaperTarget|null>(null);
  const [knowledgeTarget,setKnowledgeTarget] = useState<KnowledgeTarget|null>(null);
  const rememberNode = useCallback((id: string, profile: string) => setKnowledgeTarget({ kind: 'node', id, profile }), []);
  const [paperCount,setPaperCount]=useState(0);
  useEffect(()=>{let live=true;if(route==='Home' && api?.library) void (async()=>{const state=await api.workspace.listTree();if(state.ok){const papers=await api.library!.list({profile:state.data.profile});if(live && papers.ok)setPaperCount(papers.data.length);}})().catch(()=>{});return ()=>{live=false;};},[route,api]);
  const navigation = useRef(0);
  const focusBeforeSearch = useRef<HTMLElement | null>(null);
  const themeTouched = useRef(false);
  function openPage(id: string) { setRequestedPage({ id }); setRoute('Pages'); }
  async function navigate(next: Route) {
    navigation.current++;
    if (route === 'Pages' && !(await flush.current())) return;
    setPalette(false); setRequestedPage(null); setRequestedPaper(null); setKnowledgeTarget(previous => previous?.kind === 'node' ? previous : null); setRoute(next);
  }
  async function search() {
    const token = navigation.current;
    if (route === 'Sensitive' || !api?.editor || !(await flush.current())) return;
    if (token !== navigation.current) return;
    focusBeforeSearch.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setPalette(true);
  }
  function closeSearch() { setPalette(false); requestAnimationFrame(() => focusBeforeSearch.current?.focus()); }
  useEffect(() => api?.onCloseRequest?.(() => flush.current()), [api]);
  useEffect(() => {
    let live = true;
    void api?.editor?.preferences({}).then(reply => { if (live && !themeTouched.current && reply.ok) setTheme(reply.data.theme); }).catch(() => {});
    return () => { live = false; };
  }, [api]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !event.altKey) {
        event.preventDefault(); if (!palette) void search();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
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
          onClick={() => void navigate(item)}>
          <RouteIcon route={item} /><span>{item}</span>{item === 'Sensitive' && <small>Locked</small>}
        </button>,
      )}</nav>
      <div className="connectivity"><i aria-hidden="true" /> Offline workspace</div>
    </aside>
    <div className="surface">
      <header><span>Workspace <b aria-hidden="true">/</b> <strong>{route}</strong></span>
        <div className="header-actions">{api?.editor && <AppZoom api={api.editor} />}
        {route !== 'Sensitive' && <button className="back" onClick={() => void search()}>Search <kbd>Ctrl K</kbd></button>}
        <button className="theme" aria-label={'Switch to ' + nextTheme + ' theme'}
          onClick={() => { themeTouched.current = true; setTheme(nextTheme); void api?.editor?.setTheme({ theme: nextTheme }); }}><i aria-hidden="true" />{nextTheme === 'dark' ? 'Dark theme' : 'Light theme'}</button></div>
      </header>
      <main id="content" className={route === 'Pages' || route === 'Library' || route === 'Knowledge' ? 'workspace-main' : undefined}>
        <div className="page-heading"><RouteIcon route={route} /><h1 ref={heading} tabIndex={-1}>{route}</h1></div>
        {route === 'Home' ? <section aria-label="Collections" className="collections">
          {(['Pages', 'Library', 'Knowledge'] as const).map(item => <button className="collection" key={item} onClick={() => void navigate(item)}>
            <RouteIcon route={item} /><span><strong>{item}</strong><small>{item === 'Pages' ? 'Browse pages' : item === 'Knowledge' ? 'Concepts and evidence' : paperCount ? paperCount+' '+(paperCount===1?'paper':'papers') : 'No papers yet'}</small></span>
            <span className="arrow" aria-hidden="true">→</span>
          </button>)}
        </section> : route === 'Pages' ? <Pages api={api?.workspace} editor={api?.editor} flush={flush} requested={requestedPage} /> : route === 'Library' ? <>
          <Library desktop={api} requested={requestedPaper} openKnowledge={target => { setKnowledgeTarget(target); setRoute('Knowledge'); }}/><SampleReview api={api}/>
          <button className="back" onClick={() => void navigate('Home')}>Return to Home</button>
        </> : route === 'Knowledge' ? <Knowledge desktop={api} theme={theme} target={knowledgeTarget} rememberNode={rememberNode}
          openPaper={paper => { setRequestedPaper(paper); setRoute('Library'); }} /> : <section className="empty">
          <h2>Sensitive workspace locked</h2><p>Restricted records cannot be opened or stored in this workspace.</p>
          <button className="back" onClick={() => void navigate('Home')}>Return to Home</button>
        </section>}
      </main>
      {palette && route !== 'Sensitive' && api && <SearchPalette api={api} close={closeSearch} openPaper={hit=>{setPalette(false);setRequestedPaper(hit);setRoute('Library');}} open={id => { setPalette(false); openPage(id); }} />}
      <footer><BuildStatus api={api} /></footer>
    </div>
  </div>;
}
