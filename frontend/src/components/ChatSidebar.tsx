"use client";

import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { SendIcon } from "@/components/icons";
import type { ChatMessage } from "@/lib/api";

type ChatSidebarProps = {
  messages: ChatMessage[];
  /** Send a message, returning whether it worked. */
  onSend: (message: string) => Promise<boolean>;
  canEdit: boolean;
};

export const ChatSidebar = ({ messages, onSend, canEdit }: ChatSidebarProps) => {
  const [draft, setDraft] = useState("");
  const [isSending, setIsSending] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const message = draft.trim();
    if (!message || isSending) {
      return;
    }
    setDraft("");
    setIsSending(true);
    const succeeded = await onSend(message);
    setIsSending(false);
    if (!succeeded) {
      // Give the message back, unless another has been started.
      setDraft((current) => current || message);
    }
  };

  return (
    <aside className="flex h-[480px] flex-col p-4 lg:h-full" aria-label="AI assistant">
      <h2 className="font-display text-base font-semibold text-[var(--navy-dark)]">
        AI assistant
      </h2>

      <div
        ref={listRef}
        aria-live="polite"
        className="mt-3 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto"
      >
        {messages.length === 0 ? (
          <p className="text-sm leading-6 text-[var(--gray-text)]">
            {canEdit
              ? "Ask about this board, or ask for changes, such as “Add a high priority card to fix the login page, due Friday”."
              : "Ask about this board. You can view it, so the assistant cannot make changes for you."}
          </p>
        ) : (
          messages.map((message, index) => (
            <div
              key={index}
              className={
                message.role === "user"
                  ? "ml-6 self-end rounded-xl bg-[var(--navy-dark)] px-3 py-2 text-sm text-white"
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
        {isSending ? <p className="text-sm text-[var(--gray-text)]">Thinking...</p> : null}
      </div>

      <form onSubmit={handleSubmit} className="relative mt-3">
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
          placeholder="Ask the assistant"
          rows={3}
          maxLength={4000}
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
