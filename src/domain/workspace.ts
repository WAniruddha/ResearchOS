export const routes = ['Home', 'Pages', 'Library', 'Sensitive'] as const;
export type Route = typeof routes[number];
export type Theme = 'light' | 'dark';

export const syntheticProfile = 'R04 synthetic' as const;
export const fixtureSeed = 101;

// Two ordered matches and one non-match exercise FTS5 independently of UI state.
export function makeProbeRows(seed: number) {
  return ['quartz sample', 'basalt sample', 'quartz comparison'].map((text, index) => ({
    id: seed + index,
    text,
  }));
}
