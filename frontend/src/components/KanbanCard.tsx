import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import clsx from "clsx";
import { CardSummary, type CardSummaryProps } from "@/components/KanbanCardPreview";

type KanbanCardProps = CardSummaryProps & {
  columnId: number;
  canEdit: boolean;
  onOpen: (cardId: number) => void;
};

export const KanbanCard = ({ columnId, canEdit, onOpen, ...summary }: KanbanCardProps) => {
  const { card } = summary;
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: `card-${card.id}`,
    data: { cardId: card.id, columnId },
    disabled: !canEdit,
  });

  return (
    <article
      // With the card itself as the activator, pressing Enter on the title
      // button opens the card instead of picking it up.
      ref={(node) => {
        setNodeRef(node);
        setActivatorNodeRef(node);
      }}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={clsx(
        "shrink-0 rounded-lg border border-[var(--stroke)] bg-white p-3 shadow-[0_1px_3px_rgba(3,33,71,0.08)] outline-none transition-all duration-150 hover:shadow-[0_4px_12px_rgba(3,33,71,0.12)] focus-visible:ring-2 focus-visible:ring-[var(--primary-blue)]",
        canEdit && "cursor-grab",
        isDragging && "opacity-40"
      )}
      {...(canEdit ? { ...attributes, ...listeners } : {})}
      role="group"
      aria-roledescription={canEdit ? "draggable card" : undefined}
      aria-label={card.title}
      data-testid={`card-${card.id}`}
    >
      <CardSummary
        {...summary}
        title={
          <button
            type="button"
            onClick={() => onOpen(card.id)}
            className="max-w-full cursor-pointer break-words text-left hover:text-[var(--primary-blue)]"
          >
            {card.title}
          </button>
        }
      />
    </article>
  );
};
