import { useCallback, useEffect, useState } from 'react';
import type { AppZoomAction, EditorAPI } from '../contracts/editor';
import { appZoomLimits } from '../domain/workspace';

function shortcut(event: KeyboardEvent): AppZoomAction | undefined {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.isComposing) return;
  switch (event.key) {
    case '+':
    case '=': return 'in';
    case '-': return 'out';
    case '0': return 'reset';
  }
}

export function AppZoom({ api }: { api: EditorAPI }) {
  const [percent, setPercent] = useState(100);
  const [failed, setFailed] = useState(false);
  const change = useCallback(async (action: AppZoomAction) => {
    try {
      const reply = await api.appZoom({ action });
      if (reply.ok) setPercent(reply.data.percent);
      setFailed(!reply.ok);
    } catch { setFailed(true); }
  }, [api]);

  useEffect(() => {
    void change('get');
    function onKey(event: KeyboardEvent) {
      const action = shortcut(event);
      if (!action) return;
      event.preventDefault();
      event.stopPropagation();
      void change(action);
    }
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [change]);

  return <div className="app-zoom" role="group" aria-label="App zoom">
    <span>App zoom</span>
    <div className="zoom-buttons">
      <button type="button" aria-label="Zoom out" title="Zoom out (Ctrl+−)" disabled={percent <= appZoomLimits.min}
        onClick={() => void change('out')}>−</button>
      <button type="button" aria-label={`Reset app zoom, currently ${percent}%`} title="Reset to 100% (Ctrl+0)"
        onClick={() => void change('reset')}>{percent}%</button>
      <button type="button" aria-label="Zoom in" title="Zoom in (Ctrl++)" disabled={percent >= appZoomLimits.max}
        onClick={() => void change('in')}>+</button>
    </div>
    {failed && <span role="alert">App zoom unavailable. Try again.</span>}
  </div>;
}
