// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { DesktopAPI } from '../../src/contracts/desktop';
import { Shell } from '../../src/renderer/Shell';

afterEach(cleanup);

it('starts on Home with an accessible workspace navigation', () => {
  render(<Shell />);
  expect(screen.getByRole('heading', { level: 1, name: 'Home' })).toBeDefined();
  expect(screen.getByRole('navigation', { name: 'Workspace' })).toBeDefined();
});

it('recovers from an unavailable build identity through the named read-only call', async () => {
  const getInfo = vi.fn<DesktopAPI['getInfo']>()
    .mockRejectedValueOnce(new Error('synthetic disconnect'))
    .mockResolvedValueOnce({ ok: true, data: { profile: 'R01 synthetic', revision: 'b'.repeat(40), version: '0.1.0' } });
  render(<Shell api={{ getInfo }} />);
  expect(screen.getByRole('status').textContent).toContain('Checking');
  expect(await screen.findByRole('alert')).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('R01 synthetic')).toBeDefined();
  expect(getInfo).toHaveBeenCalledTimes(2);
});

it('keeps restricted data actions unavailable while allowing keyboard navigation to its status', () => {
  render(<Shell />);
  fireEvent.click(screen.getByRole('button', { name: 'Sensitive, locked' }));
  expect(screen.getByRole('heading', { name: 'Sensitive workspace locked' })).toBeDefined();
  expect(screen.getByRole('heading', { name: 'Sensitive', level: 1 })).toBe(document.activeElement);
  expect(screen.queryByRole('textbox')).toBeNull();
});
