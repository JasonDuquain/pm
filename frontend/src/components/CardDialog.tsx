"use client";

import { useCallback, useEffect, useState, type SubmitEvent, type ReactNode } from "react";
import { ActivityList } from "@/components/ActivityDialog";
import type { Save } from "@/components/BoardPage";
import { TrashIcon } from "@/components/icons";
import {
  Dialog,
  errorMessage,
  ErrorText,
  Field,
  iconButtonClass,
  inputClass,
  LabelChip,
  primaryButtonClass,
  secondaryButtonClass,
  SectionTitle,
} from "@/components/ui";
import {
  addChecklistItem,
  addComment,
  deleteCard,
  deleteChecklistItem,
  deleteComment,
  fetchCard,
  updateCard,
  updateChecklistItem,
  type CardExtras,
  type User,
} from "@/lib/api";
import {
  capitalize,
  formatDateTime,
  PRIORITIES,
  type BoardData,
  type Card,
  type Priority,
} from "@/lib/kanban";

type AddFormProps = {
  label: string;
  button: string;
  multiline?: boolean;
  onAdd: (text: string) => Promise<boolean>;
};

const AddForm = ({ label, button, multiline = false, onAdd }: AddFormProps) => {
  const [text, setText] = useState("");
  const Input = multiline ? "textarea" : "input";

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (text.trim() && (await onAdd(text.trim()))) {
      setText("");
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex items-start gap-2">
      <Input
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={label}
        aria-label={label}
        maxLength={multiline ? 5000 : 200}
        className={inputClass}
      />
      <button type="submit" className={secondaryButtonClass}>
        {button}
      </button>
    </form>
  );
};

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section aria-label={title} className="space-y-3 border-t border-[var(--stroke)] pt-4">
    <SectionTitle>{title}</SectionTitle>
    {children}
  </section>
);

type CardDialogProps = {
  card: Card;
  board: BoardData;
  user: User;
  onSave: Save;
  error: string | null;
  onClose: () => void;
};

export const CardDialog = ({ card, board, user, onSave, error, onClose }: CardDialogProps) => {
  const [extras, setExtras] = useState<CardExtras | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [labelIds, setLabelIds] = useState(card.labelIds);
  const canEdit = board.board.role !== "viewer";

  const loadExtras = useCallback(
    () => fetchCard(card.id).then(setExtras, (err: unknown) => setLoadError(errorMessage(err))),
    [card.id]
  );

  useEffect(() => {
    loadExtras();
  }, [loadExtras]);

  const saveExtras = async (action: () => Promise<unknown>) => {
    const succeeded = await onSave(action);
    await loadExtras();
    return succeeded;
  };

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const assigneeId = form.get("assigneeId");
    const succeeded = await onSave(() =>
      updateCard(card.id, {
        title: String(form.get("title")),
        details: String(form.get("details")),
        priority: form.get("priority") as Priority,
        dueDate: String(form.get("dueDate")) || null,
        assigneeId: assigneeId ? Number(assigneeId) : null,
        labelIds,
      })
    );
    if (succeeded) {
      onClose();
    }
  };

  const closeAfter = async (action: () => Promise<unknown>) => {
    if (await onSave(action)) {
      onClose();
    }
  };

  const toggleLabel = (labelId: number) =>
    setLabelIds((prev) =>
      prev.includes(labelId) ? prev.filter((id) => id !== labelId) : [...prev, labelId]
    );

  return (
    <Dialog title={card.title} onClose={onClose} wide>
      <div className="space-y-5">
        <form onSubmit={handleSubmit} aria-label="Card">
          <fieldset disabled={!canEdit} className="space-y-4">
            <Field label="Title">
              <input
                name="title"
                defaultValue={card.title}
                maxLength={200}
                required
                className={inputClass}
              />
            </Field>
            <Field label="Details">
              <textarea
                name="details"
                defaultValue={card.details}
                rows={4}
                maxLength={10000}
                className={inputClass}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Priority">
                <select name="priority" defaultValue={card.priority} className={inputClass}>
                  {PRIORITIES.map((priority) => (
                    <option key={priority} value={priority}>
                      {capitalize(priority)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Due date">
                <input
                  name="dueDate"
                  type="date"
                  defaultValue={card.dueDate ?? ""}
                  className={inputClass}
                />
              </Field>
              <Field label="Assignee">
                <select
                  name="assigneeId"
                  defaultValue={card.assigneeId ?? ""}
                  className={inputClass}
                >
                  <option value="">Nobody</option>
                  {board.members.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.displayName}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <legend className="mb-1 text-sm font-semibold">Labels</legend>
              {board.labels.map((label) => (
                <label key={label.id} className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={labelIds.includes(label.id)}
                    onChange={() => toggleLabel(label.id)}
                  />
                  <LabelChip label={label} />
                </label>
              ))}
              {board.labels.length ? null : (
                <p className="text-sm text-[var(--gray-text)]">
                  This board has no labels. Add some in the board settings.
                </p>
              )}
            </fieldset>
            <ErrorText>{error ?? loadError}</ErrorText>
            {canEdit ? (
              <div className="flex flex-wrap gap-2">
                <button type="submit" className={primaryButtonClass}>
                  Save card
                </button>
                <button
                  type="button"
                  className={secondaryButtonClass}
                  onClick={() => closeAfter(() => updateCard(card.id, { archived: true }))}
                >
                  Archive
                </button>
                <button
                  type="button"
                  className={secondaryButtonClass}
                  onClick={() => {
                    if (window.confirm(`Delete “${card.title}”? This cannot be undone.`)) {
                      closeAfter(() => deleteCard(card.id));
                    }
                  }}
                >
                  Delete
                </button>
              </div>
            ) : null}
          </fieldset>
        </form>

        {extras ? (
          <>
            <Section title="Checklist">
              <ul className="space-y-1">
                {extras.checklist.map((item) => (
                  <li key={item.id} className="flex items-center gap-2 text-sm">
                    <label className="flex min-w-0 flex-1 items-center gap-2">
                      <input
                        type="checkbox"
                        checked={item.done}
                        disabled={!canEdit}
                        onChange={() =>
                          saveExtras(() => updateChecklistItem(card.id, item.id, !item.done))
                        }
                      />
                      <span className={item.done ? "break-words line-through" : "break-words"}>
                        {item.text}
                      </span>
                    </label>
                    {canEdit ? (
                      <button
                        type="button"
                        aria-label={`Delete ${item.text}`}
                        className={iconButtonClass}
                        onClick={() => saveExtras(() => deleteChecklistItem(card.id, item.id))}
                      >
                        <TrashIcon />
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
              {canEdit ? (
                <AddForm
                  label="New checklist item"
                  button="Add item"
                  onAdd={(text) => saveExtras(() => addChecklistItem(card.id, text))}
                />
              ) : null}
            </Section>

            <Section title="Comments">
              <ul className="space-y-3">
                {extras.comments.map((comment) => (
                  <li key={comment.id} className="flex items-start gap-2 text-sm">
                    <div className="min-w-0 flex-1">
                      <p>
                        <strong>{comment.user}</strong>{" "}
                        <span className="text-[var(--gray-text)]">
                          {formatDateTime(comment.createdAt)}
                        </span>
                      </p>
                      <p className="whitespace-pre-wrap break-words">{comment.body}</p>
                    </div>
                    {canEdit && (comment.userId === user.id || board.board.role === "owner") ? (
                      <button
                        type="button"
                        aria-label={`Delete comment by ${comment.user}`}
                        className={iconButtonClass}
                        onClick={() => saveExtras(() => deleteComment(card.id, comment.id))}
                      >
                        <TrashIcon />
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
              {canEdit ? (
                <AddForm
                  label="New comment"
                  button="Comment"
                  multiline
                  onAdd={(text) => saveExtras(() => addComment(card.id, text))}
                />
              ) : null}
            </Section>

            <Section title="Activity">
              <ActivityList entries={extras.activity} />
            </Section>
          </>
        ) : null}
      </div>
    </Dialog>
  );
};
