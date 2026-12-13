import type { ReactNode } from "react";
import clsx from "clsx";
import { CalendarIcon, ChatIcon, CheckIcon } from "@/components/icons";
import { Avatar, LabelChip, PriorityBadge } from "@/components/ui";
import { formatDueDate, type Card, type Label, type Member } from "@/lib/kanban";

export type CardSummaryProps = {
  card: Card;
  labels: Label[];
  members: Member[];
  today: string;
  /** Finished cards are never shown as overdue. */
  isDone?: boolean;
};

/** A card's contents, as shown on the board. */
export const CardSummary = ({
  card,
  labels,
  members,
  today,
  isDone = false,
  title = card.title,
}: CardSummaryProps & { title?: ReactNode }) => {
  const cardLabels = labels.filter((label) => card.labelIds.includes(label.id));
  const assignee = members.find((member) => member.id === card.assigneeId);
  const isOverdue = !isDone && card.dueDate !== null && card.dueDate < today;
  const hasDetailsRow =
    card.priority !== "none" ||
    card.dueDate ||
    card.checklistTotal > 0 ||
    card.commentCount > 0 ||
    assignee;

  return (
    <>
      {cardLabels.length ? (
        <div className="mb-1.5 flex flex-wrap gap-1">
          {cardLabels.map((label) => (
            <LabelChip key={label.id} label={label} />
          ))}
        </div>
      ) : null}
      <h3 className="break-words font-display text-sm font-semibold leading-5 text-[var(--navy-dark)]">
        {title}
      </h3>
      {card.details ? (
        <p className="mt-1 line-clamp-3 break-words text-sm leading-5 text-[var(--gray-text)]">
          {card.details}
        </p>
      ) : null}
      {hasDetailsRow ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[var(--navy-dark)]">
          <PriorityBadge priority={card.priority} />
          {card.dueDate ? (
            <span
              className={clsx(
                "flex items-center gap-1",
                isOverdue && "font-semibold text-red-700"
              )}
            >
              <CalendarIcon />
              {isOverdue ? "Overdue: " : ""}
              {formatDueDate(card.dueDate, today)}
            </span>
          ) : null}
          {card.checklistTotal ? (
            <span className="flex items-center gap-1" title="Checklist">
              <CheckIcon />
              {card.checklistDone}/{card.checklistTotal}
            </span>
          ) : null}
          {card.commentCount ? (
            <span className="flex items-center gap-1" title="Comments">
              <ChatIcon />
              {card.commentCount}
            </span>
          ) : null}
          {assignee ? (
            <span className="ml-auto">
              <Avatar name={assignee.displayName} />
            </span>
          ) : null}
        </div>
      ) : null}
    </>
  );
};

/** The copy of a card that follows the pointer while it is dragged. */
export const KanbanCardPreview = (props: CardSummaryProps) => (
  <article className="cursor-grabbing rounded-lg border border-[var(--primary-blue)] bg-white p-3 shadow-[0_18px_32px_rgba(3,33,71,0.16)]">
    <CardSummary {...props} />
  </article>
);
