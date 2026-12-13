"use client";

import type { SubmitEvent } from "react";
import type { Save } from "@/components/BoardPage";
import {
  Dialog,
  ErrorText,
  Field,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/ui";
import { deleteColumn, updateColumn } from "@/lib/api";
import type { Column } from "@/lib/kanban";

type ColumnDialogProps = {
  column: Column;
  position: number;
  columnCount: number;
  onSave: Save;
  error: string | null;
  onClose: () => void;
};

export const ColumnDialog = ({
  column,
  position,
  columnCount,
  onSave,
  error,
  onClose,
}: ColumnDialogProps) => {
  const saveAndClose = async (action: () => Promise<unknown>) => {
    if (await onSave(action)) {
      onClose();
    }
  };

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    saveAndClose(() =>
      updateColumn(column.id, {
        wipLimit: Number(form.get("wipLimit")) || null,
        isDone: form.has("isDone"),
      })
    );
  };

  const handleDelete = () => {
    const warning = `Delete “${column.title}” with all its cards, including archived ones? This cannot be undone.`;
    if (window.confirm(warning)) {
      saveAndClose(() => deleteColumn(column.id));
    }
  };

  const move = (newPosition: number) =>
    onSave(() => updateColumn(column.id, { position: newPosition }));

  return (
    <Dialog title={`${column.title} column`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <Field label="Card limit (optional)">
          <input
            name="wipLimit"
            type="number"
            min={1}
            max={999}
            defaultValue={column.wipLimit ?? ""}
            className={inputClass}
          />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input name="isDone" type="checkbox" defaultChecked={column.isDone} />
          Cards in this column are finished
        </label>
        <div className="flex gap-2">
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={position === 0}
            onClick={() => move(position - 1)}
          >
            Move left
          </button>
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={position === columnCount - 1}
            onClick={() => move(position + 1)}
          >
            Move right
          </button>
        </div>
        <ErrorText>{error}</ErrorText>
        <div className="flex gap-2 border-t border-[var(--stroke)] pt-4">
          <button type="submit" className={primaryButtonClass}>
            Save column
          </button>
          <button type="button" className={secondaryButtonClass} onClick={handleDelete}>
            Delete column
          </button>
        </div>
      </form>
    </Dialog>
  );
};
