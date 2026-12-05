// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { DesktopAPI } from '../../src/contracts/desktop';
import type { WorkspaceAPI } from '../../src/contracts/pages';
import { Shell } from '../../src/renderer/Shell';

afterEach(cleanup);
const workspace: WorkspaceAPI = { listTree: vi.fn(), createPage: vi.fn(), renamePage: vi.fn(), movePage: vi.fn(),
  archivePage: vi.fn(), createBackup: vi.fn(), restoreBackup: vi.fn(), selectProfile: vi.fn() };

it('shows the main-process denial in Library and gives a different result if the check is unavailable', async () => {
  const api: DesktopAPI = {
    workspace,
    getInfo: async () => ({ ok: false, code: 'DENIED', message: 'Operation unavailable.' }),
    requestSample: vi.fn<DesktopAPI['requestSample']>()
      .mockResolvedValueOnce({ ok: false, code: 'RESTRICTED', message: 'Restricted sample blocked. Nothing was imported.' })
      .mockRejectedValueOnce(new Error('synthetic disconnect')),
    inspectSample: vi.fn(),
  };
  render(<Shell api={api} />);
  fireEvent.click(screen.getByRole('button', { name: 'Library' }));
  const check = screen.getByRole('button', { name: 'Check restricted sample' });
  fireEvent.click(check);
  expect(await screen.findByText('Restricted sample blocked. Nothing was imported.')).toBeDefined();
  fireEvent.click(check);
  expect(await screen.findByText('Sample check unavailable. Try again.')).toBeDefined();
  expect(api.inspectSample).not.toHaveBeenCalled();
});

it('starts on Home with an accessible workspace navigation', () => {
  render(<Shell />);
  expect(screen.getByRole('heading', { level: 1, name: 'Home' })).toBeDefined();
  expect(screen.getByRole('navigation', { name: 'Workspace' })).toBeDefined();
});

it('recovers from an unavailable build identity through the named read-only call', async () => {
  const getInfo = vi.fn<DesktopAPI['getInfo']>()
    .mockRejectedValueOnce(new Error('synthetic disconnect'))
    .mockResolvedValueOnce({ ok: true, data: { profile: 'R05 synthetic', revision: 'b'.repeat(40), version: '0.1.2' } });
  render(<Shell api={{ workspace, getInfo, requestSample: vi.fn(), inspectSample: vi.fn() }} />);
  expect(screen.getByRole('status').textContent).toContain('Checking');
  expect(await screen.findByRole('alert')).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('R05 synthetic')).toBeDefined();
  expect(getInfo).toHaveBeenCalledTimes(2);
});

it('keeps restricted data actions unavailable while allowing keyboard navigation to its status', () => {
  render(<Shell />);
  fireEvent.click(screen.getByRole('button', { name: 'Sensitive, locked' }));
  expect(screen.getByRole('heading', { name: 'Sensitive workspace locked' })).toBeDefined();
  expect(screen.getByRole('heading', { name: 'Sensitive', level: 1 })).toBe(document.activeElement);
  expect(screen.queryByRole('textbox')).toBeNull();
});
