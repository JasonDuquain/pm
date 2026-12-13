import clsx from "clsx";
import { useDndContext, useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import type { Card, Column } from "@/lib/kanban";
import { KanbanCard } from "@/components/KanbanCard";
import { NewCardForm } from "@/components/NewCardForm";

type KanbanColumnProps = {
  column: Column;
  cards: Card[];
  onRename: (columnId: string, title: string) => void;
  onAddCard: (columnId: string, title: string, details: string) => void;
  onDeleteCard: (columnId: string, cardId: string) => void;
};

export const KanbanColumn = ({
  column,
  cards,
  onRename,
  onAddCard,
  onDeleteCard,
}: KanbanColumnProps) => {
  const { over } = useDndContext();
  const { setNodeRef, isOver } = useDroppable({
    id: `column-${column.id}`,
    data: { columnId: column.id },
  });
  const overColumnId = over?.data?.current?.columnId as string | undefined;
  const isColumnOver = isOver || overColumnId === column.id;

  return (
    <section
      ref={setNodeRef}
      className={clsx(
        "flex min-h-[320px] min-w-[260px] flex-1 flex-col rounded-xl lg:min-w-[180px] border border-[var(--stroke)] bg-[var(--column)] transition",
        isColumnOver && "ring-2 ring-[var(--accent-yellow)]"
      )}
      data-testid={`column-${column.id}`}
    >
      <div className="flex items-center gap-2 px-3 pt-3">
        <span className="h-5 w-1 shrink-0 rounded-full bg-[var(--accent-yellow)]" />
        <input
          value={column.title}
          onChange={(event) => onRename(column.id, event.target.value)}
          className="w-full min-w-0 rounded-md bg-transparent px-1 py-1 font-display text-base font-semibold text-[var(--navy-dark)] outline-none transition hover:bg-white focus:bg-white focus:ring-2 focus:ring-[var(--primary-blue)]"
          aria-label="Column title"
        />
        <span
          className="shrink-0 rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-[var(--navy-dark)]"
          aria-label={`${cards.length} cards`}
        >
          {cards.length}
        </span>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2">
        <SortableContext
          id={column.id}
          items={column.cardIds.map((cardId) => `card-${cardId}`)}
          strategy={verticalListSortingStrategy}
        >
          {cards.map((card) => (
            <KanbanCard
              key={card.id}
              card={card}
              columnId={column.id}
              onDelete={(cardId) => onDeleteCard(column.id, cardId)}
            />
          ))}
        </SortableContext>
        {cards.length === 0 && (
          <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-[var(--navy-dark)]/20 px-3 py-6 text-center text-sm text-[var(--gray-text)]">
            Drop a card here
          </div>
        )}
      </div>
      <NewCardForm
        onAdd={(title, details) => onAddCard(column.id, title, details)}
      />
    </section>
  );
};
