import cytoscape from 'cytoscape';
import { useEffect, useRef } from 'react';
import type { GraphResult } from '../contracts/knowledge';
import type { Theme } from '../domain/workspace';

export default function KnowledgeDiagram({ graph, theme, select }: { graph: GraphResult; theme: Theme; select: (id: string) => void }) {
  const host = useRef<HTMLDivElement>(null), core = useRef<cytoscape.Core | null>(null);
  const neighbors = new Map(graph.edges.map(edge => [edge.other.id, edge.other]));
  const incoming = [...neighbors.keys()].filter(id => graph.edges.every(edge => edge.to !== id));
  const outgoing = [...neighbors.keys()].filter(id => !incoming.includes(id));
  const height = Math.max(220, 50 + Math.max(incoming.length, outgoing.length) * 72);
  useEffect(() => {
    const el = host.current!, css = getComputedStyle(el);
    const nodes = [graph.node, ...new Map(graph.edges.map(edge => [edge.other.id, edge.other])).values()];
    const cy = cytoscape({
      container: el,
      elements: [
        ...nodes.map(node => ({ data: { id: node.id, label: node.title.length > 70 ? node.title.slice(0, 69) + '…' : node.title }, classes: node.id === graph.node.id ? 'current' : '' })),
        ...graph.edges.map(edge => ({ data: { id: edge.id, source: edge.from, target: edge.to, label: edge.relation } })),
      ],
      layout: { name: 'preset', fit: false }, minZoom: .25, maxZoom: 4, userZoomingEnabled: false,
      style: [
        { selector: 'node', style: { 'background-color': css.getPropertyValue('--muted').trim(), label: 'data(label)', color: css.getPropertyValue('--ink').trim(),
          'font-size': 15, 'text-valign': 'bottom', 'text-margin-y': 5, 'text-wrap': 'wrap', 'text-max-width': '145px', width: 19, height: 19 } },
        { selector: '.current', style: { 'background-color': css.getPropertyValue('--accent').trim(), width: 25, height: 25 } },
        { selector: 'edge', style: { 'line-color': css.getPropertyValue('--muted').trim(), 'target-arrow-color': css.getPropertyValue('--muted').trim(),
          'target-arrow-shape': 'triangle', 'curve-style': 'bezier', width: 2, label: 'data(label)', 'font-size': 14, color: css.getPropertyValue('--ink').trim(),
          'text-background-color': css.getPropertyValue('--sidebar').trim(), 'text-background-opacity': 1, 'text-background-padding': '3px' } },
      ],
    });
    function arrange() {
      cy.resize();
      const w = el.clientWidth, h = el.clientHeight, margin = Math.min(88, w * .22);
      const centerX = incoming.length && !outgoing.length ? w - margin : outgoing.length && !incoming.length ? margin : w / 2;
      const column = (ids: string[], x: number) => ids.forEach((id, index) => {
        const y = ids.length === 1 ? h * .42 : 26 + index * (h - 96) / Math.max(1, ids.length - 1);
        cy.$id(id).position({ x, y });
      });
      cy.batch(() => { cy.$id(graph.node.id).position({ x: centerX, y: h * .42 }); column(incoming, margin); column(outgoing, w - margin); });
      cy.reset();
    }
    cy.on('tap', 'node', event => select(event.target.id()));
    core.current = cy;
    const observer = new ResizeObserver(arrange);
    observer.observe(el); arrange();
    return () => { observer.disconnect(); core.current = null; cy.destroy(); };
  }, [graph, theme, select]);
  function zoom(factor: number) {
    const cy = core.current;
    if (cy) cy.zoom({ level: cy.zoom() * factor, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
  }
  return <div className="diagram"><div className="diagram-canvas" ref={host} style={{height}} role="img"
    aria-label={'Directed relationships for ' + graph.node.title + '. The connection list gives the same links.'}/>
    <div className="diagram-tools"><button type="button" aria-label="Zoom graph out" onClick={() => zoom(1 / 1.25)}>−</button>
      <button type="button" onClick={() => core.current?.reset()}>Reset graph zoom</button>
      <button type="button" aria-label="Zoom graph in" onClick={() => zoom(1.25)}>+</button></div></div>;
}
