// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ThemeProvider, themes, ensure } from 'storybook/theming';

const api = vi.hoisted(() => ({ storyId: 'bound--story', selectStory: vi.fn() }));
vi.mock('storybook/manager-api', () => ({
  useGlobals: () => [{}, () => {}],
  useStorybookApi: () => ({ getCurrentStoryData: () => ({ id: api.storyId }), selectStory: api.selectStory }),
}));
// The real tooltip opens on click in a portal; rendering its content inline shows the menu itself.
vi.mock('storybook/internal/components', () => ({
  IconButton: ({ children }: { children?: React.ReactNode }) => React.createElement('button', null, children),
  WithTooltip: ({ tooltip, children }: { tooltip: () => React.ReactNode; children?: React.ReactNode }) =>
    React.createElement('div', null, tooltip(), children),
}));

import { VisualCompareTool } from '../addon/components/VisualCompareTool';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const Themed = ThemeProvider as React.FC<{ theme: unknown; children?: React.ReactNode }>;

const boundStory = {
  reference: 'abc/r1',
  referenceElements: [{ id: 'header', views: [{ id: 'sm', width: 390, height: 844 }] }],
  referenceCaptures: [{ subject: 'header', view: 'sm', state: 'rest', path: 'header--sm--rest.png' }],
  referenceEntry: {
    number: 1,
    latest: { number: 1 },
    captures: [{ subject: 'header', view: 'sm', state: 'rest', storyId: 'ref-r1--header-sm-rest' }],
  },
};

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  api.selectStory.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

async function renderWith(body: unknown) {
  vi.stubGlobal('fetch', async () => ({ ok: true, status: 200, json: async () => body }));
  await act(async () => {
    root.render(React.createElement(Themed, { theme: ensure(themes.light) }, React.createElement(VisualCompareTool)));
  });
}
const openReference = () =>
  [...container.querySelectorAll('button')].find((b) => b.textContent?.startsWith('Open reference'));

describe('VisualCompareTool', () => {
  it('shows "Open reference" for a bound story and opens the reference capture', async () => {
    await renderWith(boundStory);
    const button = openReference();
    expect(button?.textContent).toBe('Open reference — Revision 1');
    act(() => button!.click());
    expect(api.selectStory).toHaveBeenCalledWith('ref-r1--header-sm-rest');
  });

  it('shows no "Open reference" for an unbound story', async () => {
    await renderWith({ reference: null });
    expect(container.textContent).toContain('No reference bound');
    expect(openReference()).toBeUndefined();
  });
});
