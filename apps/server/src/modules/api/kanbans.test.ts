import { expect, it } from 'vitest';
import type { KanbanElement, KanbanViewElement } from '@freero/shared';
import type { BoardView } from '../realtime/index';
import { linkedViewSummary, planAddView, planConfigureView } from './kanbans';

it('add_view links the existing kanban and configure_view can regroup just the linked cards without adding another Board tab', () => {
  const k = { id: 'sprint', type: 'kanban', x: 0, y: 0, w: 600, h: 400, title: 'Sprint', columns: [{ id: 'todo', title: 'To do' }] } as KanbanElement;
  const board: BoardView = { elements: [{ el: k, layer: 'shared' }], collection: () => new Map(), seesHidden: false, suggestions: [], version: '' };
  const owner = { id: 'ann', role: 'owner' as const };
  const { change } = planAddView(board, k.id, { layout: 'kanban' }, owner, () => 'linked');
  expect(change.create).toHaveLength(1);
  const lv = change.create![0] as KanbanViewElement;
  expect(linkedViewSummary(lv, k, () => undefined)).toMatchObject({ sourceId: k.id, layout: 'kanban', groupBy: 'Stage' });
  board.elements.push({ el: lv, layer: 'shared' });
  const patch = planConfigureView(board, lv.id, { groupBy: 'Assignee' }, owner);
  expect(patch.update).toMatchObject([{ id: lv.id, patch: { view: { layout: 'kanban', groupBy: '$assignee' } } }]);
  expect(() => planConfigureView(board, k.id, { addView: { layout: 'kanban', name: 'Another' } }, owner)).toThrow('addView');
});
