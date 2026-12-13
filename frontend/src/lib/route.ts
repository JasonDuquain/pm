import { useSyncExternalStore } from "react";

/** The page to show, kept in the URL's hash because the site is a static export. */
export type Route =
  | { page: "boards" }
  | { page: "board"; boardId: number; cardId: number | null }
  | { page: "account" }
  | { page: "admin" };

export const boardHref = (boardId: number, cardId?: number) =>
  `#/boards/${boardId}${cardId === undefined ? "" : `/cards/${cardId}`}`;

export const parseRoute = (hash: string): Route => {
  const match = hash.match(/^#\/boards\/(\d+)(?:\/cards\/(\d+))?$/);
  if (match) {
    return {
      page: "board",
      boardId: Number(match[1]),
      cardId: match[2] ? Number(match[2]) : null,
    };
  }
  if (hash === "#/account") {
    return { page: "account" };
  }
  if (hash === "#/admin") {
    return { page: "admin" };
  }
  return { page: "boards" };
};

export const navigate = (href: string) => {
  window.location.hash = href;
};

const subscribe = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};

export const useRoute = () =>
  parseRoute(
    useSyncExternalStore(
      subscribe,
      () => window.location.hash,
      () => ""
    )
  );
