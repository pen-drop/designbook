// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ThemeProvider, themes, ensure } from 'storybook/theming';

const hook = vi.hoisted(() => ({ data: null as unknown }));
vi.mock('../addon/hooks/useReferences.js', () => ({
  useReferences: () => ({ data: hook.data, error: null, loading: false }),
}));
vi.mock('storybook/preview-api', () => ({
  addons: { getChannel: () => ({ emit: () => {}, on: () => {}, off: () => {} }) },
}));

import { DeboReferencesOverview } from '../addon/components/pages/DeboReferencesOverview.jsx';
import { DeboReferencePage } from '../addon/components/pages/DeboReferencePage.jsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const Themed = ThemeProvider as React.FC<{ theme: unknown; children?: React.ReactNode }>;

const capture = (revision: string, subject: string, view: string) => ({
  subject,
  view,
  state: 'rest',
  session: '',
  path: `${subject}--${view}--rest.png`,
  width: 100,
  height: 50,
  name: `${subject} · ${view} · rest`,
  storyId: `ref-${revision}--${subject}-${view}-rest`,
});

const revision = (rev: string, number: number, boundStories: string[]) => ({
  id: 'abc',
  revision: rev,
  binding: `abc/${rev}`,
  dir: `references/abc/${rev}`,
  status: 'ok',
  label: rev,
  number,
  publishedAt: '2026-09-28T15:30:00.000Z',
  source: { kind: 'website', identity: 'https://leando.de', revision: null },
  views: [{ id: 'sm', width: 390, height: 844 }],
  captures: [capture(rev, 'header', 'sm'), capture(rev, 'footer', 'xl')],
  approval: 'approved',
  boundStories,
  subjects: [
    { id: 'header', locator: { kind: 'css', value: 'app-site-header' } },
    { id: 'footer', locator: { kind: 'css', value: 'app-footer' } },
  ],
  latest: { revision: 'r2', number: 2, storyId: 'ref-r2--header-sm-rest' },
});

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function render(element: React.ReactElement) {
  await act(async () => {
    root.render(React.createElement(Themed, { theme: ensure(themes.light) }, element));
  });
}
const links = () => [...container.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')]);

describe('DeboReferencesOverview', () => {
  it('shows one row per reference with what was captured, and older revisions as history', async () => {
    hook.data = { references: [revision('r1', 1, ['old--story']), revision('r2', 2, ['new--story'])] };
    await render(React.createElement(DeboReferencesOverview));
    const text = container.textContent!;
    expect(text).toContain('website: https://leando.de');
    expect(text).toContain('Subjects: header, footer');
    expect(text).toContain('Views: sm, xl');
    expect(text).toContain('States: rest');
    expect(text).toContain('History (1)');
    expect(text).toContain('abc/r2');
    expect(links()).toContainEqual(['new--story', '?path=/story/new--story']);
    expect(links()).toContainEqual(['Revision 2', '?path=/story/ref-r2--header-sm-rest']);
    expect(container.querySelectorAll('tbody > tr')).toHaveLength(2);
  });
});

describe('DeboReferencePage', () => {
  it('shows what the capture covers, who uses it, and that a newer revision exists', async () => {
    hook.data = revision('r1', 1, ['old--story']);
    await render(
      React.createElement(DeboReferencePage, {
        id: 'abc',
        revision: 'r1',
        subject: 'header',
        view: 'sm',
        state: 'rest',
      }),
    );
    const text = container.textContent!;
    expect(text).toContain('css: app-site-header');
    expect(text).toContain('Revision 1 of 2');
    expect(text).toContain('A newer revision exists');
    expect(text).toContain('Identifiers');
    expect(links()).toContainEqual(['old--story', '?path=/story/old--story']);
    expect(links()).toContainEqual(['Revision 2', '?path=/story/ref-r2--header-sm-rest']);
  });
});
