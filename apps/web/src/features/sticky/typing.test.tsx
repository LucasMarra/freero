// @vitest-environment jsdom
// Typing into a new sticky note. Zoomed out, text too small to read turns into lines and its
// text box isn't laid out (engine/text/readable.ts); a sticky note with no text yet must still
// get its text box, or there is nowhere to type the first word (a problem report on 2026-12-16:
// "Cant write text on sticky notes", after empty text was judged unreadable).
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { createTestBoard, type ElementDefinition, type FeatureBundle, type TestBoard } from '@engine';
import manifest from './feature';
import elements from './element';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
HTMLCanvasElement.prototype.getContext = (() => null) as never;

const bundle: FeatureBundle = { manifest, elements: elements as ElementDefinition[], tools: [], formats: [], panels: [], commands: [] };
const boards: TestBoard[] = [];
const roots: Root[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) act(() => r.unmount());
  for (const b of boards.splice(0)) b.destroy();
  document.body.innerHTML = '';
});

it('a new, empty sticky note opens a text editor to type into', () => {
  const board = createTestBoard({ users: ['ann'], features: [bundle] });
  boards.push(board);
  const [ed] = board.editors();
  const id = ed.create({ ...elements[0].defaults!(), x: 0, y: 0 } as never);
  act(() => ed.setCamera({ x: -100, y: -100, zoom: 1 }));
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  roots.push(root);
  act(() => root.render(board.element(0, id)));
  act(() => ed.startEditing(id));
  expect(host.querySelector('[data-fr-text-editor]')).not.toBeNull();
});
