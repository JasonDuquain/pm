"use client";

import { useState, type SubmitEvent } from "react";
import {
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MeasuringStrategy,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { KanbanCardPreview } from "@/components/KanbanCardPreview";
import { KanbanColumn } from "@/components/KanbanColumn";
import { PlusIcon } from "@/components/icons";
import { inputClass } from "@/components/ui";
import {
  getToday,
  hasFilters,
  matchesFilters,
  type BoardData,
  type CardFilters,
  type DropTarget,
} from "@/lib/kanban";

export type KanbanBoardProps = {
  board: BoardData;
  filters: CardFilters;
  canEdit: boolean;
  onMoveCard: (cardId: number, target: DropTarget) => void;
  onOpenCard: (cardId: number) => void;
  onAddCard: (columnId: number, title: string, details: string) => void;
  onRenameColumn: (columnId: number, title: string) => void;
  onEditColumn: (columnId: number) => void;
  onAddColumn: (title: string) => void;
};

const detectCollisions: CollisionDetection = (args) => {
  const others = {
    ...args,
    droppableContainers: args.droppableContainers.filter(
      (container) => container.id !== args.active.id
    ),
  };
  for (const detect of [pointerWithin, rectIntersection]) {
    const collisions = detect(others);
    if (collisions.length > 0) {
      const cards = collisions.filter(({ id }) => String(id).startsWith("card-"));
      return cards.length > 0 ? cards : collisions;
    }
  }
  return closestCorners(others);
};

/**
 * Prefer what is under the pointer, and cards over the column they are in. Each
 * collision also says whether the drop would be after, rather than before, the card.
 */
const collisionDetection: CollisionDetection = (args) => {
  // Keyboard drags have no pointer, so use the top of the dragged card.
  const y = args.pointerCoordinates?.y ?? args.collisionRect.top;
  return detectCollisions(args).map((collision) => {
    const rect = args.droppableRects.get(collision.id);
    const after = rect !== undefined && y > rect.top + rect.height / 2;
    return { ...collision, data: { ...collision.data, after } };
  });
};

const toDropTarget = ({ over, collisions }: DragEndEvent): DropTarget | null => {
  if (!over) {
    return null;
  }
  const { columnId, cardId } = over.data.current as DropTarget;
  return { columnId, cardId, after: collisions?.[0]?.data?.after };
};

const NewColumnForm = ({ onAdd }: { onAdd: (title: string) => void }) => {
  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const title = String(new FormData(form).get("title")).trim();
    if (title) {
      onAdd(title);
      form.reset();
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex w-44 shrink-0 items-start gap-1">
      <input
        name="title"
        placeholder="Add a column"
        aria-label="New column title"
        maxLength={200}
        className={inputClass}
      />
      <button
        type="submit"
        aria-label="Add column"
        title="Add column"
        className="rounded-lg p-2.5 text-[var(--primary-blue)] transition hover:bg-white"
      >
        <PlusIcon />
      </button>
    </form>
  );
};

export const KanbanBoard = ({
  board,
  filters,
  canEdit,
  onMoveCard,
  onOpenCard,
  onAddCard,
  onRenameColumn,
  onEditColumn,
  onAddColumn,
}: KanbanBoardProps) => {
  const [activeCardId, setActiveCardId] = useState<number | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const today = getToday();
  const activeCard = activeCardId === null ? undefined : board.cards[activeCardId];

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveCardId(null);
    const target = toDropTarget(event);
    if (target) {
      onMoveCard(event.active.data.current?.cardId, target);
    }
  };

  return (
    <DndContext
      sensors={sensors}
      measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
      collisionDetection={collisionDetection}
      onDragStart={({ active }) => setActiveCardId(active.data.current?.cardId)}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveCardId(null)}
    >
      <section
        aria-label="Board columns"
        className="flex min-w-0 flex-1 gap-3 overflow-x-auto p-4"
      >
        {board.columns.map((column) => (
          <KanbanColumn
            key={column.id}
            column={column}
            cards={column.cardIds
              .map((cardId) => board.cards[cardId])
              .filter((card) => matchesFilters(card, filters, today, column.isDone))}
            labels={board.labels}
            members={board.members}
            today={today}
            isFiltered={hasFilters(filters)}
            canEdit={canEdit}
            onOpenCard={onOpenCard}
            onAddCard={onAddCard}
            onRename={onRenameColumn}
            onEdit={onEditColumn}
          />
        ))}
        {canEdit ? <NewColumnForm onAdd={onAddColumn} /> : null}
      </section>
      <DragOverlay>
        {activeCard ? (
          <KanbanCardPreview
            card={activeCard}
            labels={board.labels}
            members={board.members}
            today={today}
          />
        ) : null}
      </DragOverlay>
    </DndContext>
  );
};
