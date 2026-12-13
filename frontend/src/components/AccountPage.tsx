"use client";

import { useState, type SubmitEvent, type ReactNode } from "react";
import clsx from "clsx";
import {
  errorMessage,
  ErrorText,
  Field,
  inputClass,
  panelClass,
  primaryButtonClass,
  SectionTitle,
} from "@/components/ui";
import { changePassword, deleteAccount, updateProfile, type User } from "@/lib/api";

type FormPanelProps = {
  title: string;
  button: string;
  onSubmit: (form: FormData) => Promise<string | void>;
  children: ReactNode;
};

/** A form that shows the message its onSubmit returns, or the error it throws. */
const FormPanel = ({ title, button, onSubmit, children }: FormPanelProps) => {
  const [message, setMessage] = useState<string | void>();
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    setMessage(undefined);
    setError(null);
    try {
      setMessage(await onSubmit(new FormData(form)));
      form.reset();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <form onSubmit={handleSubmit} aria-label={title} className={clsx(panelClass, "space-y-4")}>
      <SectionTitle>{title}</SectionTitle>
      {children}
      <ErrorText>{error}</ErrorText>
      {message ? <p role="status" className="text-sm">{message}</p> : null}
      <button type="submit" className={primaryButtonClass}>
        {button}
      </button>
    </form>
  );
};

type AccountPageProps = {
  user: User;
  onUserChange: (user: User) => void;
  onDeleted: () => void;
};

export const AccountPage = ({ user, onUserChange, onDeleted }: AccountPageProps) => {
  const handleDelete = async (form: FormData) => {
    if (!window.confirm("Delete your account and every board you own? This cannot be undone.")) {
      return;
    }
    await deleteAccount(String(form.get("password")));
    onDeleted();
  };

  return (
    <main className="mx-auto max-w-xl space-y-5 px-4 py-6">
      <h1 className="font-display text-2xl font-semibold text-[var(--navy-dark)]">Account</h1>

      <FormPanel
        title="Profile"
        button="Save profile"
        onSubmit={async (form) => {
          onUserChange(await updateProfile(String(form.get("displayName"))));
          return "Profile saved.";
        }}
      >
        <p className="text-sm">
          Username: <strong>{user.username}</strong>
        </p>
        <Field label="Name">
          <input
            key={user.displayName}
            name="displayName"
            defaultValue={user.displayName}
            maxLength={50}
            required
            className={inputClass}
          />
        </Field>
      </FormPanel>

      <FormPanel
        title="Change password"
        button="Change password"
        onSubmit={async (form) => {
          await changePassword(String(form.get("current")), String(form.get("new")));
          return "Password changed. Your other devices have been signed out.";
        }}
      >
        <Field label="Current password">
          <input
            name="current"
            type="password"
            autoComplete="current-password"
            required
            className={inputClass}
          />
        </Field>
        <Field label="New password (at least 8 characters)">
          <input
            name="new"
            type="password"
            autoComplete="new-password"
            minLength={8}
            maxLength={128}
            required
            className={inputClass}
          />
        </Field>
      </FormPanel>

      <FormPanel title="Delete account" button="Delete account" onSubmit={handleDelete}>
        <p className="text-sm">
          This also deletes every board you own, for everyone you have shared it with.
        </p>
        <Field label="Confirm with your password">
          <input
            name="password"
            type="password"
            autoComplete="off"
            required
            className={inputClass}
          />
        </Field>
      </FormPanel>
    </main>
  );
};
