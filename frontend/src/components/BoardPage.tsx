"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityDialog } from "@/components/ActivityDialog";
import { BoardSettingsDialog } from "@/components/BoardSettingsDialog";
import { BoardToolbar } from "@/components/BoardToolbar";
import { CardDialog } from "@/components/CardDialog";
import { ChatSidebar } from "@/components/ChatSidebar";
import { ColumnDialog } from "@/components/ColumnDialog";
import { KanbanBoard } from "@/components/KanbanBoard";
import { errorMessage, PageMessage, secondaryButtonClass } from "@/components/ui";
import {
  ApiError,
  createCard,
  createColumn,
  fetchBoard,
  sendChat,
  updateCard,
  updateColumn,
  type ChatMessage,
  type User,
} from "@/lib/api";
import {
  findCardLocation,
  moveCard,
  NO_FILTERS,
  type BoardData,
  type DropTarget,
} from "@/lib/kanban";
import { boardHref, navigate } from "@/lib/route";

/** How often to look for changes made by other people. */
const REFRESH_INTERVAL_MS = 15_000;

/** Run a change, show its result, and report whether it worked. */
export type Save = (action: () => Promise<unknown>) => Promise<boolean>;

type BoardPageProps = {
  boardId: number;
  openCardId: number | null;
  user: User;
};

export const BoardPage = ({ boardId, openCardId, user }: BoardPageProps) => {
  const [board, setBoard] = useState<BoardData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [filters, setFilters] = useState(NO_FILTERS);
  const [dialog, setDialog] = useState<"settings" | "activity" | null>(null);
  const [editingColumnId, setEditingColumnId] = useState<number | null>(null);
  const [isChatOpen, setIsChatOpen] = useState(true);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  // A refresh is ignored if it was overtaken by a newer one or by a change in
  // progress, because it would briefly bring back the old board.
  const latestRefresh = useRef(0);
  const savesInProgress = useRef(0);

  const refresh = useCallback(async () => {
    const thisRefresh = ++latestRefresh.current;
    try {
      const next = await fetchBoard(boardId);
      if (thisRefresh === latestRefresh.current && savesInProgress.current === 0) {
        setBoard(next);
        setLoadError(null);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setBoard(null);
        setLoadError("This board does not exist, or you no longer have access to it.");
      } else {
        setLoadError(errorMessage(err));
      }
    }
  }, [boardId]);

  useEffect(() => {
    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") {
        refresh();
      }
    };
    refresh();
    const timer = setInterval(refreshIfVisible, REFRESH_INTERVAL_MS);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [refresh]);

  const save: Save = useCallback(
    async (action) => {
      setSaveError(null);
      savesInProgress.current += 1;
      let succeeded = true;
      try {
        await action();
      } catch (err) {
        succeeded = false;
        setSaveError(errorMessage(err));
      } finally {
        savesInProgress.current -= 1;
      }
      await refresh();
      return succeeded;
    },
    [refresh]
  );

  if (!board) {
    return loadError ? (
      <PageMessage title="Unable to open the board">
        <p>{loadError}</p>
        <div className="flex gap-2">
          <button type="button" className={secondaryButtonClass} onClick={refresh}>
            Try again
          </button>
          <a href="#/" className={secondaryButtonClass}>
            Back to boards
          </a>
        </div>
      </PageMessage>
    ) : (
      <PageMessage title="Loading your board" />
    );
  }

  const canEdit = board.board.role !== "viewer";
  const editingColumn = board.columns.find((column) => column.id === editingColumnId);
  const openCard = openCardId === null ? undefined : board.cards[openCardId];

  const handleMoveCard = (cardId: number, target: DropTarget) => {
    const columns = moveCard(board.columns, cardId, target);
    const location = findCardLocation(columns, cardId);
    if (columns === board.columns || !location) {
      return;
    }
    setBoard({ ...board, columns });
    save(() => updateCard(cardId, { columnId: location.columnId, position: location.index }));
  };

  const handleRenameColumn = (columnId: number, title: string) => {
    setBoard({
      ...board,
      columns: board.columns.map((column) =>
        column.id === columnId ? { ...column, title } : column
      ),
    });
    save(() => updateColumn(columnId, { title }));
  };

  const handleSendChat = async (message: string) => {
    const history = messages;
    setMessages([...history, { role: "user", content: message }]);
    const succeeded = await save(async () => {
      const { response, skipped } = await sendChat(boardId, message, history);
      const notes = skipped.map((reason) => `Not done: ${reason}.`);
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: [response, ...notes].join("\n") },
      ]);
    });
    if (!succeeded) {
      setMessages(history);
    }
    return succeeded;
  };

  return (
    <>
      {saveError || loadError ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 border-b border-[var(--stroke)] bg-white px-4 py-2 text-sm font-semibold text-[var(--secondary-purple)]"
        >
          {saveError ?? loadError}
          <button
            type="button"
            className={secondaryButtonClass}
            onClick={() => {
              setSaveError(null);
              setLoadError(null);
            }}
          >
            Dismiss
          </button>
        </div>
      ) : null}
      <BoardToolbar
        board={board}
        filters={filters}
        onFiltersChange={setFilters}
        isChatOpen={isChatOpen}
        onToggleChat={() => setIsChatOpen((prev) => !prev)}
        onOpenSettings={() => setDialog("settings")}
        onOpenActivity={() => setDialog("activity")}
      />
      <main className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <KanbanBoard
          board={board}
          filters={filters}
          canEdit={canEdit}
          onMoveCard={handleMoveCard}
          onOpenCard={(cardId) => navigate(boardHref(boardId, cardId))}
          onAddCard={(columnId, title, details) =>
            save(() => createCard(columnId, title, details))
          }
          onRenameColumn={handleRenameColumn}
          onEditColumn={setEditingColumnId}
          onAddColumn={(title) => save(() => createColumn(boardId, title))}
        />
        <div
          hidden={!isChatOpen}
          className="shrink-0 border-t border-[var(--stroke)] bg-white lg:w-[300px] lg:border-l lg:border-t-0 2xl:w-[380px]"
        >
          <ChatSidebar messages={messages} onSend={handleSendChat} canEdit={canEdit} />
        </div>
      </main>

      {openCard ? (
        <CardDialog
          key={openCard.id}
          card={openCard}
          board={board}
          user={user}
          onSave={save}
          error={saveError}
          onClose={() => navigate(boardHref(boardId))}
        />
      ) : null}
      {editingColumn ? (
        <ColumnDialog
          key={editingColumn.id}
          column={editingColumn}
          position={board.columns.indexOf(editingColumn)}
          columnCount={board.columns.length}
          onSave={save}
          error={saveError}
          onClose={() => setEditingColumnId(null)}
        />
      ) : null}
      {dialog === "settings" ? (
        <BoardSettingsDialog
          board={board}
          user={user}
          onSave={save}
          error={saveError}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog === "activity" ? (
        <ActivityDialog boardId={boardId} onClose={() => setDialog(null)} />
      ) : null}
    </>
  );
};
