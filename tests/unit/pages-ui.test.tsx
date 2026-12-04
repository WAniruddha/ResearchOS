// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { Shell } from '../../src/renderer/Shell';

afterEach(cleanup);
it('gives a disconnected Pages view a visible retry instead of claiming the workspace is empty', async () => {
  render(<Shell />);
  fireEvent.click(screen.getByRole('navigation').querySelector('[aria-label="Pages"]')!);
  expect(await screen.findByText('Could not load pages.')).toBeDefined();
  expect(screen.getByRole('button', { name: 'Reload pages' })).toBeDefined();
  expect(screen.queryByText('No pages yet')).toBeNull();
});
