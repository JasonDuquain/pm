"use client";

import { useCallback, useEffect, useState } from "react";
import { AccountPage } from "@/components/AccountPage";
import { AdminPage } from "@/components/AdminPage";
import { AppHeader } from "@/components/AppHeader";
import { AuthScreen } from "@/components/AuthScreen";
import { BoardPage } from "@/components/BoardPage";
import { BoardsPage } from "@/components/BoardsPage";
import { errorMessage, PageMessage, secondaryButtonClass } from "@/components/ui";
import { ApiError, fetchMe, logout, SESSION_ENDED, type User } from "@/lib/api";
import { navigate, useRoute } from "@/lib/route";

/** "unknown" until the server has said whether there is a session. */
type Session = User | "unknown" | "signed-out";

export default function Home() {
  const [session, setSession] = useState<Session>("unknown");
  const [error, setError] = useState<string | null>(null);
  const route = useRoute();

  const loadSession = useCallback(
    () =>
      fetchMe().then(setSession, (err: unknown) => {
        if (err instanceof ApiError && err.status === 401) {
          setSession("signed-out");
        } else {
          setError(errorMessage(err));
        }
      }),
    []
  );

  useEffect(() => {
    loadSession();
    const handleSessionEnded = () => setSession("signed-out");
    window.addEventListener(SESSION_ENDED, handleSessionEnded);
    return () => window.removeEventListener(SESSION_ENDED, handleSessionEnded);
  }, [loadSession]);

  if (session === "unknown") {
    return error ? (
      <PageMessage title="Unable to connect">
        <p>{error}</p>
        <button
          type="button"
          className={secondaryButtonClass}
          onClick={() => {
            setError(null);
            loadSession();
          }}
        >
          Try again
        </button>
      </PageMessage>
    ) : (
      <PageMessage title="Loading" />
    );
  }

  if (session === "signed-out") {
    return <AuthScreen onSignedIn={setSession} />;
  }

  const handleSignedOut = () => {
    navigate("#/");
    setSession("signed-out");
  };

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh">
      <AppHeader
        user={session}
        page={route.page}
        onLogout={() => logout().finally(handleSignedOut)}
      />
      {route.page === "board" ? (
        <BoardPage
          key={route.boardId}
          boardId={route.boardId}
          openCardId={route.cardId}
          user={session}
        />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          {route.page === "account" ? (
            <AccountPage user={session} onUserChange={setSession} onDeleted={handleSignedOut} />
          ) : route.page === "admin" && session.isAdmin ? (
            <AdminPage currentUser={session} />
          ) : (
            <BoardsPage />
          )}
        </div>
      )}
    </div>
  );
}
