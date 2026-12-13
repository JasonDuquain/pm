import clsx from "clsx";
import { useDndContext, useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { SettingsIcon } from "@/components/icons";
import { KanbanCard } from "@/components/KanbanCard";
import { NewCardForm } from "@/components/NewCardForm";
import { iconButtonClass } from "@/components/ui";
import type { Card, Column, Label, Member } from "@/lib/kanban";

type KanbanColumnProps = {
  column: Column;
  /** The column's cards that pass the filters. */
  cards: Card[];
  labels: Label[];
  members: Member[];
  today: string;
  isFiltered: boolean;
  canEdit: boolean;
  onOpenCard: (cardId: number) => void;
  onAddCard: (columnId: number, title: string, details: string) => void;
  onRename: (columnId: number, title: string) => void;
  onEdit: (columnId: number) => void;
};

export const KanbanColumn = ({
  column,
  cards,
  labels,
  members,
  today,
  isFiltered,
  canEdit,
  onOpenCard,
  onAddCard,
  onRename,
  onEdit,
}: KanbanColumnProps) => {
  const { over } = useDndContext();
  const { setNodeRef } = useDroppable({
    id: `column-${column.id}`,
    data: { columnId: column.id },
  });
  const isOver = over?.data.current?.columnId === column.id;
  const total = column.cardIds.length;
  const isOverLimit = column.wipLimit !== null && total > column.wipLimit;

  const handleTitleBlur = (input: HTMLInputElement) => {
    const title = input.value.trim();
    if (title && title !== column.title) {
      onRename(column.id, title);
    } else {
      input.value = column.title;
    }
  };

  return (
    <section
      ref={setNodeRef}
      className={clsx(
        "flex min-h-[320px] min-w-[260px] flex-1 flex-col rounded-xl border border-[var(--stroke)] bg-[var(--column)] transition lg:min-w-[180px]",
        isOver && "ring-2 ring-[var(--accent-yellow)]"
      )}
      data-testid={`column-${column.id}`}
    >
      <div className="flex items-center gap-1.5 px-3 pt-3">
        <span className="h-5 w-1 shrink-0 rounded-full bg-[var(--accent-yellow)]" />
        <input
          key={column.title}
          defaultValue={column.title}
          readOnly={!canEdit}
          maxLength={200}
          onBlur={(event) => handleTitleBlur(event.currentTarget)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.currentTarget.value = column.title;
            }
            if (event.key === "Escape" || event.key === "Enter") {
              event.currentTarget.blur();
            }
          }}
          className="w-full min-w-0 rounded-md bg-transparent px-1 py-1 font-display text-base font-semibold text-[var(--navy-dark)] outline-none transition hover:bg-white focus:bg-white focus:ring-2 focus:ring-[var(--primary-blue)]"
          aria-label="Column title"
        />
        <span
          className={clsx(
            "shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold",
            isOverLimit ? "bg-red-600 text-white" : "bg-white text-[var(--navy-dark)]"
          )}
          aria-label={`${total} cards${column.wipLimit ? `, limit ${column.wipLimit}` : ""}`}
          title={isOverLimit ? "Over the card limit" : undefined}
        >
          {total}
          {column.wipLimit ? ` / ${column.wipLimit}` : ""}
        </span>
        {canEdit ? (
          <button
            type="button"
            onClick={() => onEdit(column.id)}
            aria-label={`Settings for ${column.title}`}
            title="Column settings"
            className={iconButtonClass}
          >
            <SettingsIcon />
          </button>
        ) : null}
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2">
        <SortableContext
          id={String(column.id)}
          items={cards.map((card) => `card-${card.id}`)}
          strategy={verticalListSortingStrategy}
        >
          {cards.map((card) => (
            <KanbanCard
              key={card.id}
              card={card}
              columnId={column.id}
              isDone={column.isDone}
              labels={labels}
              members={members}
              today={today}
              canEdit={canEdit}
              onOpen={onOpenCard}
            />
          ))}
        </SortableContext>
        {cards.length === 0 && (
          <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-[var(--navy-dark)]/20 px-3 py-6 text-center text-sm text-[var(--gray-text)]">
            {isFiltered && total > 0 ? "No matching cards" : canEdit ? "Drop a card here" : "No cards"}
          </div>
        )}
      </div>
      {canEdit ? (
        <NewCardForm onAdd={(title, details) => onAddCard(column.id, title, details)} />
      ) : null}
    </section>
  );
};
