// A second Kanban on the canvas (#207). Only the source lays out real elements. Each column
// draws previews at local positions, keeping the source geometry for field values and colours.
import { useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Pencil, Plus } from 'lucide-react';
import {
  collectionSchema, groupFieldId, groupKeyOf, groupKeyValue, groupKeys, groupTitle,
  linkedKanbanGroup, projectionGroupValue, projectionRows, type CardElement, type KanbanProjection,
} from '@freero/shared';
import { ElementPreview, plainToRichText, richTextToPlain } from '@engine';
import { t } from '../messages';
import { useKanbanCards } from './hooks';
import { colLeft, colWidth, ITEM_GAP, PAD } from './layout';
import { useKanbanPeople } from './people';
import type { ProjectionBodyProps } from './ProjectionTab';

type Props = ProjectionBodyProps & { view: KanbanProjection };
const ORIGIN = { x: 0, y: 0 };

export function LinkedKanban({ k, editor, view, box, canEdit, interactive, name, of }: Props) {
  const { cards } = useKanbanCards(editor, k.id);
  const people = useKanbanPeople(editor);
  const root = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; x: number; y: number; moved: boolean } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ card: string } | { column: string } | null>(null);
  const { field, columns, followsSource } = useMemo(() => {
    const field = linkedKanbanGroup(k, view, collectionSchema(k));
    const followsSource = field?.id === groupFieldId(k);
    const byKey = new Map<string, CardElement[]>();
    for (const card of projectionRows(k, cards, view, { me: editor.user.id })) {
      const key = field ? groupKeyOf(field, projectionGroupValue(k, card, field)) : '';
      const list = byKey.get(key) ?? [];
      list.push(card);
      byKey.set(key, list);
    }
    // Empty columns remain drop targets, even with a filter. Preserve the actual source order,
    // including empty person columns. A regroup in flight must never make a card disappear.
    const keys = followsSource ? k.columns.map((c) => c.id) : field ? groupKeys(field, byKey.keys()) : [];
    const columns = [...new Set([...keys, ...byKey.keys()])].map((key) => {
      const source = followsSource ? k.columns.find((c) => c.id === key) : undefined;
      const option = field?.options?.find((o) => o.id === key);
      const title = field ? groupTitle(field, key, (id) => people.find((p) => p.id === id)?.name) : t('cards');
      return { key, title, color: source?.color ?? option?.color, readOnly: source?.readOnly || option?.readOnly, cards: byKey.get(key) ?? [] };
    });
    return { field, columns, followsSource };
  }, [k, cards, view, people, editor]);

  const move = (card: CardElement, key: string | null) => {
    if (!field || !interactive || !canEdit || card.locked || key === null) return;
    if (groupKeyOf(field, projectionGroupValue(k, card, field)) === key || !columns.some((c) => c.key === key && !c.readOnly)) return;
    editor.runCommand('card.setValues', { id: card.id, values: { [field.id]: groupKeyValue(field, key) } });
  };
  const target = (e: ReactPointerEvent) => {
    const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-kanban-column]');
    return hit && root.current?.contains(hit) ? hit.dataset.kanbanColumn ?? null : null;
  };
  const add = (key: string, title: string) => {
    const i = k.columns.findIndex((c) => c.id === key);
    if (!title || !canEdit || !followsSource || !editor.mayAdd('card') || i < 0 || k.columns[i].readOnly) return;
    const w = k.colW - 2 * PAD;
    editor.create<'card'>({
      type: 'card', frameId: k.id, title: plainToRichText(title), description: '', color: k.columns[i].color,
      x: k.x + colLeft(k, i) + (colWidth(k, i) - w) / 2, y: k.y + k.h - 45, w, h: 80,
    });
  };

  return (
    <div
      ref={root}
      className="fr-kanban-mirror"
      style={box}
      role="group"
      aria-label={t('nameCardsOfOf', { name, of })}
      {...(interactive ? { 'data-fr-interactive': '', 'data-fr-keyboard-trap': '', 'data-fr-scrollable': '' } : {})}
      onPointerDown={(e) => { if (interactive) e.stopPropagation(); }}
    >
      {columns.map((col, i) => (
        <section key={col.key} data-kanban-column={col.key} aria-label={col.title}
          className={over === col.key && !col.readOnly ? 'is-over' : ''} style={{ minWidth: k.colW }}>
          <header style={{ borderColor: col.color ?? 'var(--fr-ink-3)' }}>
            <strong>{col.title}</strong>
            <span>{col.cards.length}</span>
            {interactive && canEdit && followsSource && !col.readOnly && editor.mayAdd('card') && (
              <button type="button" aria-label={t('addInColumn', { title: col.title })} onClick={() => setEdit({ column: col.key })}>
                <Plus size={16} />
              </button>
            )}
          </header>
          {interactive && canEdit && edit && 'column' in edit && edit.column === col.key && (
            <TitleInput initial="" onClose={() => setEdit(null)} onSave={(title) => add(col.key, title)} />
          )}
          <Stack cards={col.cards} height={box.height} render={(card) => {
            const writable = interactive && canEdit && !card.locked;
            const title = richTextToPlain(card.title);
            if (writable && edit && 'card' in edit && edit.card === card.id)
              return <TitleInput initial={title} onClose={() => setEdit(null)} onSave={(value) => editor.runCommand('card.setValues', { id: card.id, values: { $title: value } })} />;
            return (
              <div className="fr-kanban-mirror__item">
                <button type="button" data-card={card.id} aria-label={title || t('untitled')} tabIndex={interactive ? 0 : -1}
                  className="fr-kanban-mirror__card" style={{ width: card.w, height: card.h }}
                  onPointerDown={(e) => {
                    drag.current = null;
                    if (!writable || e.button !== 0 || e.pointerType === 'touch') return;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    drag.current = { id: card.id, x: e.clientX, y: e.clientY, moved: false };
                  }}
                  onPointerMove={(e) => {
                    const d = drag.current;
                    if (!d || d.id !== card.id || !e.buttons || Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return;
                    d.moved = true;
                    setOver(target(e));
                  }}
                  onPointerCancel={() => { drag.current = null; setOver(null); }}
                  onPointerUp={(e) => {
                    if (drag.current?.moved) move(card, target(e));
                    setOver(null);
                  }}
                  onClick={(e) => {
                    if (interactive && (!drag.current?.moved || !e.detail)) editor.runCommand('card.showDetails', { id: card.id, readOnly: !canEdit });
                    drag.current = null;
                  }}
                  onKeyDown={(e) => {
                    if (!writable) return;
                    if (e.key === 'F2') { e.preventDefault(); setEdit({ card: card.id }); }
                    if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
                      e.preventDefault();
                      move(card, columns[i + (e.key === 'ArrowLeft' ? -1 : 1)]?.key ?? null);
                    }
                  }}
                >
                  <ElementPreview element={card} at={ORIGIN} />
                </button>
                {writable && (
                  <button type="button" className="fr-kanban-mirror__rename" title={t('rename')} aria-label={t('rename')} onClick={() => setEdit({ card: card.id })}>
                    <Pencil size={14} />
                  </button>
                )}
              </div>
            );
          }} />
        </section>
      ))}
    </div>
  );
}

// The real cards have different heights. Keep the scroll range of the whole stack but only
// mount the preview components in and near the visible part.
function Stack({ cards, height, render }: { cards: CardElement[]; height: number; render: (c: CardElement) => React.ReactNode }) {
  const [scroll, setScroll] = useState(0);
  const offsets = useMemo(() => {
    const y: number[] = [PAD];
    for (const c of cards) y.push(y[y.length - 1] + c.h + ITEM_GAP);
    return y;
  }, [cards]);
  const total = offsets[cards.length];
  const top = Math.min(scroll, total);
  let first = 0;
  while (first < cards.length && offsets[first + 1] < top - 200) first++;
  const visible = [];
  for (let i = first; i < cards.length && offsets[i] < top + height + 200; i++) {
    visible.push(<div key={cards[i].id} className="fr-kanban-mirror__row" style={{ top: offsets[i] }}>{render(cards[i])}</div>);
  }
  return (
    <div className="fr-kanban-mirror__stack" data-fr-scrollable="" onScroll={(e) => setScroll(e.currentTarget.scrollTop)}>
      <div style={{ position: 'relative', height: total }}>{visible}</div>
    </div>
  );
}

function TitleInput({ initial, onSave, onClose }: { initial: string; onSave: (title: string) => void; onClose: () => void }) {
  return (
    <input autoFocus aria-label={t('card')} placeholder={t('card')} defaultValue={initial} maxLength={500}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={onClose}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') onClose();
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
          e.preventDefault();
          const title = e.currentTarget.value.trim();
          if (title && title !== initial) onSave(title);
          onClose();
        }
      }}
    />
  );
}
