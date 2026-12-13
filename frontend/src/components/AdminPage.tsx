"use client";

import { useCallback, useEffect, useState, type SubmitEvent } from "react";
import clsx from "clsx";
import {
  Dialog,
  errorMessage,
  ErrorText,
  Field,
  inputClass,
  panelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/ui";
import {
  deleteUser,
  fetchUsers,
  resetPassword,
  updateUser,
  type AdminUser,
  type User,
} from "@/lib/api";

type ResetPasswordDialogProps = { user: AdminUser; onClose: () => void };

const ResetPasswordDialog = ({ user, onClose }: ResetPasswordDialogProps) => {
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await resetPassword(user.id, String(form.get("password")));
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Dialog title={`Reset password for ${user.displayName}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <Field label="New password (at least 8 characters)">
          <input
            name="password"
            autoComplete="off"
            minLength={8}
            maxLength={128}
            required
            className={inputClass}
          />
        </Field>
        <p className="text-sm">They will be signed out, and need this password to sign in.</p>
        <ErrorText>{error}</ErrorText>
        <button type="submit" className={primaryButtonClass}>
          Reset password
        </button>
      </form>
    </Dialog>
  );
};

export const AdminPage = ({ currentUser }: { currentUser: User }) => {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [resetting, setResetting] = useState<AdminUser | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () => fetchUsers().then(setUsers, (err: unknown) => setError(errorMessage(err))),
    []
  );

  useEffect(() => {
    load();
  }, [load]);

  const save = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err));
    }
    await load();
  };

  const handleDelete = (user: AdminUser) => {
    if (window.confirm(`Delete ${user.displayName} and every board they own?`)) {
      save(() => deleteUser(user.id));
    }
  };

  return (
    <main className="mx-auto max-w-5xl space-y-5 px-4 py-6">
      <h1 className="font-display text-2xl font-semibold text-[var(--navy-dark)]">Users</h1>
      <ErrorText>{error}</ErrorText>
      <div className={clsx(panelClass, "overflow-x-auto p-0")}>
        <table className="w-full text-left text-sm">
          <thead className="border-b border-[var(--stroke)]">
            <tr>
              {["Name", "Username", "Boards", "Admin", "Active", "Actions"].map((heading) => (
                <th key={heading} scope="col" className="px-4 py-3 font-semibold">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--stroke)]">
            {users.map((user) => {
              const isSelf = user.id === currentUser.id;
              return (
                <tr key={user.id}>
                  <td className="px-4 py-2 font-semibold">{user.displayName}</td>
                  <td className="px-4 py-2">{user.username}</td>
                  <td className="px-4 py-2">{user.boardCount}</td>
                  <td className="px-4 py-2">
                    <input
                      type="checkbox"
                      aria-label={`${user.displayName} is an admin`}
                      checked={user.isAdmin}
                      disabled={isSelf}
                      onChange={() => save(() => updateUser(user.id, { isAdmin: !user.isAdmin }))}
                    />
                  </td>
                  <td className="px-4 py-2">
                    <input
                      type="checkbox"
                      aria-label={`${user.displayName} is active`}
                      checked={user.isActive}
                      disabled={isSelf}
                      onChange={() => save(() => updateUser(user.id, { isActive: !user.isActive }))}
                    />
                  </td>
                  <td className="px-4 py-2">
                    {isSelf ? (
                      "This is you"
                    ) : (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          className={secondaryButtonClass}
                          onClick={() => setResetting(user)}
                        >
                          Reset password
                        </button>
                        <button
                          type="button"
                          className={secondaryButtonClass}
                          onClick={() => handleDelete(user)}
                        >
                          Delete
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {resetting ? (
        <ResetPasswordDialog user={resetting} onClose={() => setResetting(null)} />
      ) : null}
    </main>
  );
};
