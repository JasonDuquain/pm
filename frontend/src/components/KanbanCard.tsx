import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import clsx from "clsx";
import { TrashIcon } from "@/components/icons";
import type { Card } from "@/lib/kanban";

type KanbanCardProps = {
  card: Card;
  columnId: string;
  onDelete: (cardId: string) => void;
};

export const KanbanCard = ({ card, columnId, onDelete }: KanbanCardProps) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({
      id: `card-${card.id}`,
      data: { cardId: card.id, columnId },
    });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <article
      ref={setNodeRef}
      style={style}
      className={clsx(
        "relative shrink-0 cursor-grab rounded-lg border border-[var(--stroke)] bg-white p-3 shadow-[0_1px_3px_rgba(3,33,71,0.08)] hover:shadow-[0_4px_12px_rgba(3,33,71,0.12)]",
        "transition-all duration-150",
        isDragging && "opacity-40"
      )}
      {...attributes}
      {...listeners}
      data-testid={`card-${card.id}`}
    >
      <h4 className="break-words pr-7 font-display text-sm font-semibold leading-5 text-[var(--navy-dark)]">
        {card.title}
      </h4>
      <p className="mt-1 break-words text-sm leading-5 text-[var(--gray-text)]">
        {card.details}
      </p>
      <button
        type="button"
        onClick={() => onDelete(card.id)}
        className="absolute right-1.5 top-1.5 rounded-md p-1.5 text-[var(--gray-text)] transition hover:bg-[var(--secondary-purple)]/10 hover:text-[var(--secondary-purple)]"
        aria-label={`Delete ${card.title}`}
        title="Delete card"
      >
        <TrashIcon />
      </button>
    </article>
  );
};
