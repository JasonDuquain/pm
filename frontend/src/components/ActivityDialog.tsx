"use client";

import { useEffect, useState } from "react";
import { Dialog, errorMessage, ErrorText } from "@/components/ui";
import { fetchActivity, type Activity } from "@/lib/api";
import { formatDateTime } from "@/lib/kanban";

export const ActivityList = ({ entries }: { entries: Activity[] }) =>
  entries.length ? (
    <ul className="space-y-2 text-sm">
      {entries.map((entry) => (
        <li key={entry.id} className="break-words">
          <strong>{entry.user}</strong>
          {entry.viaAi ? " (using the AI assistant)" : ""} {entry.message}{" "}
          <span className="text-[var(--gray-text)]">{formatDateTime(entry.createdAt)}</span>
        </li>
      ))}
    </ul>
  ) : (
    <p className="text-sm text-[var(--gray-text)]">Nothing has changed yet.</p>
  );

type ActivityDialogProps = { boardId: number; onClose: () => void };

export const ActivityDialog = ({ boardId, onClose }: ActivityDialogProps) => {
  const [entries, setEntries] = useState<Activity[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchActivity(boardId).then(setEntries, (err: unknown) => setError(errorMessage(err)));
  }, [boardId]);

  return (
    <Dialog title="Recent activity" onClose={onClose}>
      <ErrorText>{error}</ErrorText>
      {entries ? <ActivityList entries={entries} /> : null}
    </Dialog>
  );
};
