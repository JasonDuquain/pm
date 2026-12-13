"use client";

import { useCallback, useEffect, useState, type SubmitEvent, type ReactNode } from "react";
import type { Save } from "@/components/BoardPage";
import { TrashIcon } from "@/components/icons";
import {
  Avatar,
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
  addMember,
  createLabel,
  deleteBoard,
  deleteLabel,
  fetchArchive,
  removeMember,
  updateBoard,
  updateCard,
  updateMember,
  type ArchivedCard,
  type User,
} from "@/lib/api";
import {
  capitalize,
  LABEL_COLORS,
  type BoardData,
  type LabelColor,
  type Member,
  type Role,
} from "@/lib/kanban";
import { navigate } from "@/lib/route";

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section aria-label={title} className="space-y-3 border-t border-[var(--stroke)] pt-4">
    <SectionTitle>{title}</SectionTitle>
    {children}
  </section>
);

const RoleOptions = () => (
  <>
    <option value="editor">Can edit</option>
    <option value="viewer">Can view</option>
  </>
);

type BoardSettingsDialogProps = {
  board: BoardData;
  user: User;
  onSave: Save;
  error: string | null;
  onClose: () => void;
};

export const BoardSettingsDialog = ({
  board,
  user,
  onSave,
  error,
  onClose,
}: BoardSettingsDialogProps) => {
  const { id: boardId, title, description, role } = board.board;
  const isOwner = role === "owner";
  const canEdit = role !== "viewer";
  const [archive, setArchive] = useState<ArchivedCard[]>([]);
  const [localError, setLocalError] = useState<string | null>(null);

  const showError = useCallback((err: unknown) => setLocalError(errorMessage(err)), []);
  const loadArchive = useCallback(
    () => fetchArchive(boardId).then(setArchive, showError),
    [boardId, showError]
  );

  useEffect(() => {
    loadArchive();
  }, [loadArchive]);

  /** Submit a form, and clear it if that worked. */
  const submit =
    (action: (form: FormData) => Promise<unknown>) =>
    async (event: SubmitEvent<HTMLFormElement>) => {
      event.preventDefault();
      const form = event.currentTarget;
      if (await onSave(() => action(new FormData(form)))) {
        form.reset();
      }
    };

  const leaveBoard = (action: () => Promise<unknown>) => {
    action().then(() => navigate("#/"), showError);
  };

  const handleRemove = (member: Member) => {
    if (member.id !== user.id) {
      onSave(() => removeMember(boardId, member.id));
    } else if (window.confirm("Leave this board?")) {
      leaveBoard(() => removeMember(boardId, member.id));
    }
  };

  return (
    <Dialog title="Board settings" onClose={onClose} wide>
      <div className="space-y-5">
        <ErrorText>{error ?? localError}</ErrorText>
        {isOwner ? (
          <form
            aria-label="Board details"
            // Remounting shows the saved values as the new defaults.
            key={`${title}\n${description}`}
            onSubmit={submit((form) =>
              updateBoard(boardId, {
                title: String(form.get("title")),
                description: String(form.get("description")),
              })
            )}
            className="space-y-4"
          >
            <Field label="Title">
              <input
                name="title"
                defaultValue={title}
                maxLength={200}
                required
                className={inputClass}
              />
            </Field>
            <Field label="Description">
              <textarea
                name="description"
                defaultValue={description}
                rows={2}
                className={inputClass}
              />
            </Field>
            <button type="submit" className={primaryButtonClass}>
              Save board
            </button>
          </form>
        ) : (
          <p className="text-sm">{description || "This board has no description."}</p>
        )}

        <Section title="People">
          <ul className="space-y-2">
            {board.members.map((member) => (
              <li key={member.id} className="flex items-center gap-3 text-sm">
                <Avatar name={member.displayName} />
                <span className="min-w-0 flex-1 truncate">
                  <strong>{member.displayName}</strong> ({member.username})
                </span>
                {member.role === "owner" ? (
                  "Owner"
                ) : isOwner ? (
                  <select
                    aria-label={`Role for ${member.displayName}`}
                    value={member.role}
                    onChange={(event) =>
                      onSave(() => updateMember(boardId, member.id, event.target.value as Role))
                    }
                    className={`${inputClass} w-auto`}
                  >
                    <RoleOptions />
                  </select>
                ) : (
                  capitalize(member.role)
                )}
                {member.role !== "owner" && (isOwner || member.id === user.id) ? (
                  <button
                    type="button"
                    className={secondaryButtonClass}
                    aria-label={
                      member.id === user.id ? "Leave board" : `Remove ${member.displayName}`
                    }
                    onClick={() => handleRemove(member)}
                  >
                    {member.id === user.id ? "Leave" : "Remove"}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
          {isOwner ? (
            <form
              aria-label="Add a person"
              onSubmit={submit((form) =>
                addMember(boardId, String(form.get("username")), form.get("role") as Role)
              )}
              className="flex gap-2"
            >
              <input
                name="username"
                placeholder="Username"
                aria-label="Username to add"
                required
                className={inputClass}
              />
              <select name="role" aria-label="Role" className={`${inputClass} w-auto`}>
                <RoleOptions />
              </select>
              <button type="submit" className={secondaryButtonClass}>
                Add
              </button>
            </form>
          ) : null}
        </Section>

        <Section title="Labels">
          <ul className="flex flex-wrap gap-2">
            {board.labels.map((label) => (
              <li key={label.id} className="flex min-w-0 items-center">
                <LabelChip label={label} />
                {canEdit ? (
                  <button
                    type="button"
                    aria-label={`Delete label ${label.name}`}
                    className={iconButtonClass}
                    onClick={() => onSave(() => deleteLabel(boardId, label.id))}
                  >
                    <TrashIcon />
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
          {canEdit ? (
            <form
              aria-label="Add a label"
              onSubmit={submit((form) =>
                createLabel(boardId, String(form.get("name")), form.get("color") as LabelColor)
              )}
              className="flex gap-2"
            >
              <input
                name="name"
                placeholder="New label"
                aria-label="New label name"
                maxLength={50}
                required
                className={inputClass}
              />
              <select name="color" aria-label="Label color" className={`${inputClass} w-auto`}>
                {LABEL_COLORS.map((color) => (
                  <option key={color} value={color}>
                    {capitalize(color)}
                  </option>
                ))}
              </select>
              <button type="submit" className={secondaryButtonClass}>
                Add
              </button>
            </form>
          ) : null}
        </Section>

        <Section title="Archived cards">
          {archive.length ? (
            <ul className="space-y-2">
              {archive.map((card) => (
                <li key={card.id} className="flex items-center gap-3 text-sm">
                  <span className="min-w-0 flex-1 break-words">
                    {card.title}{" "}
                    <span className="text-[var(--gray-text)]">from {card.columnTitle}</span>
                  </span>
                  {canEdit ? (
                    <button
                      type="button"
                      aria-label={`Restore ${card.title}`}
                      className={secondaryButtonClass}
                      onClick={async () => {
                        await onSave(() => updateCard(card.id, { archived: false }));
                        await loadArchive();
                      }}
                    >
                      Restore
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-[var(--gray-text)]">There are no archived cards.</p>
          )}
        </Section>

        {isOwner ? (
          <Section title="Delete board">
            <button
              type="button"
              className={secondaryButtonClass}
              onClick={() => {
                if (window.confirm(`Delete “${title}” and all its cards? This cannot be undone.`)) {
                  leaveBoard(() => deleteBoard(boardId));
                }
              }}
            >
              <TrashIcon /> Delete this board
            </button>
          </Section>
        ) : null}
      </div>
    </Dialog>
  );
};
