import type { ReactNode } from "react";
import clsx from "clsx";
import { ActivityIcon, ChatIcon, SettingsIcon } from "@/components/icons";
import { Avatar, secondaryButtonClass } from "@/components/ui";
import {
  capitalize,
  hasFilters,
  NO_FILTERS,
  PRIORITIES,
  type BoardData,
  type CardFilters,
} from "@/lib/kanban";

const filterClass =
  "rounded-lg border border-[var(--navy-dark)]/15 bg-white px-2 py-2 text-sm text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]";

const ToolbarButton = ({
  label,
  isOn,
  onClick,
  children,
}: {
  label: string;
  isOn?: boolean;
  onClick: () => void;
  children: ReactNode;
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={label}
    aria-expanded={isOn}
    title={label}
    className={clsx(
      secondaryButtonClass,
      isOn && "border-[var(--primary-blue)] text-[var(--primary-blue)]"
    )}
  >
    {children}
  </button>
);

/** Read a filter's value, which is an ID or a word such as "any". */
const idOr = <T extends string>(value: string) =>
  (/^\d+$/.test(value) ? Number(value) : value) as number | T;

type BoardToolbarProps = {
  board: BoardData;
  filters: CardFilters;
  onFiltersChange: (filters: CardFilters) => void;
  isChatOpen: boolean;
  onToggleChat: () => void;
  onOpenSettings: () => void;
  onOpenActivity: () => void;
};

export const BoardToolbar = ({
  board,
  filters,
  onFiltersChange,
  isChatOpen,
  onToggleChat,
  onOpenSettings,
  onOpenActivity,
}: BoardToolbarProps) => {
  const change = (changes: Partial<CardFilters>) => onFiltersChange({ ...filters, ...changes });

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-[var(--stroke)] bg-white px-4 py-2">
      <h1
        className="mr-2 max-w-64 truncate font-display text-lg font-semibold text-[var(--navy-dark)]"
        title={board.board.description || board.board.title}
      >
        {board.board.title}
      </h1>
      <div className="mr-auto flex -space-x-1.5">
        {board.members.slice(0, 5).map((member) => (
          <Avatar key={member.id} name={member.displayName} />
        ))}
        {board.members.length > 5 ? (
          <span className="pl-3 text-sm">+{board.members.length - 5}</span>
        ) : null}
      </div>

      <input
        type="search"
        value={filters.text}
        onChange={(event) => change({ text: event.target.value })}
        placeholder="Search cards"
        aria-label="Search cards"
        className={clsx(filterClass, "w-36 px-3")}
      />
      <select
        aria-label="Filter by assignee"
        value={filters.assigneeId}
        onChange={(event) => change({ assigneeId: idOr<"any" | "nobody">(event.target.value) })}
        className={clsx(filterClass, "w-32")}
      >
        <option value="any">Anyone</option>
        <option value="nobody">Unassigned</option>
        {board.members.map((member) => (
          <option key={member.id} value={member.id}>
            {member.displayName}
          </option>
        ))}
      </select>
      <select
        aria-label="Filter by label"
        value={filters.labelId}
        onChange={(event) => change({ labelId: idOr<"any">(event.target.value) })}
        className={clsx(filterClass, "w-28")}
      >
        <option value="any">Any label</option>
        {board.labels.map((label) => (
          <option key={label.id} value={label.id}>
            {label.name}
          </option>
        ))}
      </select>
      <select
        aria-label="Filter by priority"
        value={filters.priority}
        onChange={(event) => change({ priority: event.target.value as CardFilters["priority"] })}
        className={clsx(filterClass, "w-28")}
      >
        <option value="any">Any priority</option>
        {PRIORITIES.map((priority) => (
          <option key={priority} value={priority}>
            {priority === "none" ? "No priority" : capitalize(priority)}
          </option>
        ))}
      </select>
      <select
        aria-label="Filter by due date"
        value={filters.due}
        onChange={(event) => change({ due: event.target.value as CardFilters["due"] })}
        className={clsx(filterClass, "w-28")}
      >
        <option value="any">Any date</option>
        <option value="overdue">Overdue</option>
        <option value="week">Next 7 days</option>
      </select>
      {hasFilters(filters) ? (
        <button
          type="button"
          className="px-1 text-sm font-semibold text-[var(--primary-blue)] hover:underline"
          onClick={() => onFiltersChange(NO_FILTERS)}
        >
          Clear
        </button>
      ) : null}

      <ToolbarButton label="Activity" onClick={onOpenActivity}>
        <ActivityIcon />
      </ToolbarButton>
      <ToolbarButton label="Board settings" onClick={onOpenSettings}>
        <SettingsIcon />
      </ToolbarButton>
      <ToolbarButton label="AI assistant" isOn={isChatOpen} onClick={onToggleChat}>
        <ChatIcon />
      </ToolbarButton>
    </div>
  );
};
