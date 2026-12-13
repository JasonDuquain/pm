"use client";

import { useEffect, useState, type SubmitEvent } from "react";
import clsx from "clsx";
import { PlusIcon, UsersIcon } from "@/components/icons";
import {
  Dialog,
  errorMessage,
  ErrorText,
  Field,
  inputClass,
  PageMessage,
  panelClass,
  primaryButtonClass,
  PriorityBadge,
} from "@/components/ui";
import {
  createBoard,
  fetchBoards,
  fetchMyCards,
  type AssignedCard,
  type BoardSummary,
  type Template,
} from "@/lib/api";
import { formatDueDate, getToday } from "@/lib/kanban";
import { boardHref, navigate } from "@/lib/route";

const TEMPLATES: { value: Template; label: string }[] = [
  { value: "kanban", label: "Kanban: Backlog, To Do, In Progress, Review, Done" },
  { value: "sprint", label: "Sprint: Product Backlog, Sprint Backlog, In Progress, Testing, Done" },
  { value: "bugs", label: "Bug tracker: Reported, Confirmed, Fixing, Verifying, Closed" },
  { value: "blank", label: "Blank" },
];

const NewBoardDialog = ({ onClose }: { onClose: () => void }) => {
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const { id } = await createBoard({
        title: String(form.get("title")),
        description: String(form.get("description")),
        template: form.get("template") as Template,
      });
      navigate(boardHref(id));
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Dialog title="New board" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <Field label="Title">
          <input name="title" maxLength={200} required className={inputClass} />
        </Field>
        <Field label="Description">
          <textarea name="description" rows={2} className={inputClass} />
        </Field>
        <Field label="Template">
          <select name="template" className={inputClass}>
            {TEMPLATES.map((template) => (
              <option key={template.value} value={template.value}>
                {template.label}
              </option>
            ))}
          </select>
        </Field>
        <ErrorText>{error}</ErrorText>
        <button type="submit" className={primaryButtonClass}>
          Create board
        </button>
      </form>
    </Dialog>
  );
};

const BoardTile = ({ board }: { board: BoardSummary }) => {
  const percent = board.cardCount ? Math.round((board.doneCount / board.cardCount) * 100) : 0;
  return (
    <a
      href={boardHref(board.id)}
      className={clsx(
        panelClass,
        "flex flex-col gap-3 transition hover:border-[var(--primary-blue)] hover:shadow-[var(--shadow)]"
      )}
    >
      <span className="break-words font-display text-lg font-semibold text-[var(--navy-dark)]">
        {board.title}
      </span>
      {board.description ? (
        <span className="line-clamp-2 break-words text-sm text-[var(--gray-text)]">
          {board.description}
        </span>
      ) : null}
      <span className="mt-auto h-1.5 overflow-hidden rounded-full bg-[var(--column)]">
        <span
          className="block h-full rounded-full bg-[var(--primary-blue)]"
          style={{ width: `${percent}%` }}
        />
      </span>
      <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[var(--navy-dark)]">
        <span>
          {board.doneCount} of {board.cardCount} done
        </span>
        {board.overdueCount ? (
          <span className="font-semibold text-red-700">{board.overdueCount} overdue</span>
        ) : null}
        {board.memberCount > 1 ? (
          <span className="flex items-center gap-1">
            <UsersIcon /> {board.memberCount}
          </span>
        ) : null}
        {board.role === "owner" ? null : <span className="capitalize">{board.role}</span>}
      </span>
    </a>
  );
};

const MyCards = ({ cards }: { cards: AssignedCard[] }) => {
  const today = getToday();
  return (
    <ul className={clsx(panelClass, "divide-y divide-[var(--stroke)] py-1")}>
      {cards.map((card) => (
        <li key={card.id}>
          <a
            href={boardHref(card.boardId, card.id)}
            className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm hover:text-[var(--primary-blue)]"
          >
            <span className="min-w-0 break-words font-semibold">{card.title}</span>
            <PriorityBadge priority={card.priority} />
            {card.dueDate ? (
              <span className={card.dueDate < today ? "font-semibold text-red-700" : undefined}>
                {card.dueDate < today ? "Overdue: " : "Due "}
                {formatDueDate(card.dueDate, today)}
              </span>
            ) : null}
            <span className="ml-auto text-[var(--gray-text)]">
              {card.boardTitle}, {card.columnTitle}
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
};

export const BoardsPage = () => {
  const [boards, setBoards] = useState<BoardSummary[] | null>(null);
  const [cards, setCards] = useState<AssignedCard[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  useEffect(() => {
    Promise.all([fetchBoards(getToday()), fetchMyCards()]).then(
      ([nextBoards, nextCards]) => {
        setBoards(nextBoards);
        setCards(nextCards);
      },
      (err: unknown) => setError(errorMessage(err))
    );
  }, []);

  if (error) {
    return (
      <PageMessage title="Unable to load your boards">
        <p>{error}</p>
      </PageMessage>
    );
  }
  if (!boards) {
    return <PageMessage title="Loading your boards" />;
  }

  return (
    <main className="mx-auto max-w-6xl space-y-8 px-4 py-6">
      <section>
        <div className="mb-4 flex items-center justify-between gap-3">
          <h1 className="font-display text-2xl font-semibold text-[var(--navy-dark)]">Boards</h1>
          <button
            type="button"
            onClick={() => setIsCreating(true)}
            className={clsx(primaryButtonClass, "flex items-center gap-2")}
          >
            <PlusIcon /> New board
          </button>
        </div>
        {boards.length ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {boards.map((board) => (
              <BoardTile key={board.id} board={board} />
            ))}
          </div>
        ) : (
          <p className="text-sm text-[var(--gray-text)]">
            You have no boards yet. Create one to get started.
          </p>
        )}
      </section>

      <section>
        <h2 className="mb-4 font-display text-xl font-semibold text-[var(--navy-dark)]">
          Assigned to you
        </h2>
        {cards.length ? (
          <MyCards cards={cards} />
        ) : (
          <p className="text-sm text-[var(--gray-text)]">
            Nothing to do. Cards assigned to you on any board appear here.
          </p>
        )}
      </section>

      {isCreating ? <NewBoardDialog onClose={() => setIsCreating(false)} /> : null}
    </main>
  );
};
