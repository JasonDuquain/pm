"use client";

import { useState, type FormEvent } from "react";
import { SendIcon } from "@/components/icons";
import type { ChatMessage } from "@/lib/api";

const initialFormState = { message: "" };

type ChatSidebarProps = {
  messages: ChatMessage[];
  onSend: (message: string) => void;
  isSending?: boolean;
  error?: string | null;
};

export const ChatSidebar = ({
  messages,
  onSend,
  isSending = false,
  error,
}: ChatSidebarProps) => {
  const [formState, setFormState] = useState(initialFormState);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = formState.message.trim();
    if (!trimmed || isSending) {
      return;
    }
    onSend(trimmed);
    setFormState(initialFormState);
  };

  return (
    <aside className="flex h-[480px] flex-col p-4 lg:h-full">
      <h2 className="font-display text-base font-semibold text-[var(--navy-dark)]">
        AI assistant
      </h2>

      <div className="mt-3 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
        {messages.length === 0 ? (
          <p className="text-sm leading-6 text-[var(--gray-text)]">
            Ask the assistant to create, move, or update cards.
          </p>
        ) : (
          messages.map((message, index) => (
            <div
              key={`${message.role}-${index}`}
              className={
                message.role === "user"
                  ? "ml-6 self-end rounded-xl bg-[var(--primary-blue)] px-3 py-2 text-sm text-white"
                  : "mr-6 self-start rounded-xl bg-[var(--column)] px-3 py-2 text-sm text-[var(--navy-dark)]"
              }
            >
              <p className="text-xs font-semibold opacity-70">
                {message.role === "user" ? "You" : "Assistant"}
              </p>
              <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">
                {message.content}
              </p>
            </div>
          ))
        )}
      </div>

      {error ? (
        <p className="mt-4 text-xs font-semibold text-[var(--secondary-purple)]">
          {error}
        </p>
      ) : null}

      <form onSubmit={handleSubmit} className="relative mt-3">
        <textarea
          value={formState.message}
          onChange={(event) =>
            setFormState((prev) => ({ ...prev, message: event.target.value }))
          }
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
          placeholder="Ask the assistant"
          rows={3}
          className="w-full resize-none rounded-xl border border-[var(--navy-dark)]/20 bg-white py-2 pl-3 pr-12 text-sm text-[var(--navy-dark)] outline-none transition focus:border-[var(--primary-blue)]"
          aria-label="Chat message"
        />
        <button
          type="submit"
          disabled={isSending}
          aria-label={isSending ? "Sending" : "Send"}
          title="Send"
          className="absolute bottom-3 right-2 rounded-lg bg-[var(--secondary-purple)] p-2 text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <SendIcon />
        </button>
      </form>
    </aside>
  );
};
