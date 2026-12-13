"use client";

import { useState, type SubmitEvent } from "react";
import { errorMessage, ErrorText, Field, inputClass, primaryButtonClass } from "@/components/ui";
import { login, register, type User } from "@/lib/api";

type AuthScreenProps = { onSignedIn: (user: User) => void };

export const AuthScreen = ({ onSignedIn }: AuthScreenProps) => {
  const [isRegistering, setIsRegistering] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const username = String(form.get("username")).trim();
    const password = String(form.get("password"));
    setError(null);
    setIsSending(true);
    try {
      onSignedIn(
        isRegistering
          ? await register(username, String(form.get("displayName")), password)
          : await login(username, password)
      );
    } catch (err) {
      setError(errorMessage(err));
      setIsSending(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-md items-center px-6 py-16">
      <section className="w-full rounded-2xl border border-[var(--stroke)] bg-white p-8 shadow-[var(--shadow)]">
        <p className="font-display text-sm font-semibold text-[var(--primary-blue)]">
          Kanban Studio
        </p>
        <h1 className="mt-2 font-display text-3xl font-semibold text-[var(--navy-dark)]">
          {isRegistering ? "Create your account" : "Welcome back"}
        </h1>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <Field label="Username">
            <input
              name="username"
              autoComplete="username"
              autoFocus
              required
              className={inputClass}
            />
          </Field>
          {isRegistering ? (
            <Field label="Name">
              <input
                name="displayName"
                autoComplete="name"
                maxLength={50}
                required
                className={inputClass}
              />
            </Field>
          ) : null}
          <Field label={isRegistering ? "Password (at least 8 characters)" : "Password"}>
            <input
              name="password"
              type="password"
              autoComplete={isRegistering ? "new-password" : "current-password"}
              minLength={isRegistering ? 8 : undefined}
              maxLength={128}
              required
              className={inputClass}
            />
          </Field>
          <ErrorText>{error}</ErrorText>
          <button type="submit" disabled={isSending} className={`${primaryButtonClass} w-full py-3`}>
            {isRegistering ? "Create account" : "Sign in"}
          </button>
        </form>

        <p className="mt-5 text-sm text-[var(--gray-text)]">
          {isRegistering ? "Already have an account?" : "New here?"}{" "}
          <button
            type="button"
            onClick={() => {
              setIsRegistering((prev) => !prev);
              setError(null);
            }}
            className="font-semibold text-[var(--primary-blue)] hover:underline"
          >
            {isRegistering ? "Sign in instead" : "Create an account"}
          </button>
        </p>
        {isRegistering ? null : (
          <p className="mt-2 text-sm text-[var(--gray-text)]">Demo account: user / password</p>
        )}
      </section>
    </main>
  );
};
