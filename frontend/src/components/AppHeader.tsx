import type { ReactNode } from "react";
import clsx from "clsx";
import { BoardIcon, LogoutIcon, UserIcon, UsersIcon } from "@/components/icons";
import { secondaryButtonClass } from "@/components/ui";
import type { User } from "@/lib/api";

type AppHeaderProps = {
  user: User;
  page: string;
  onLogout: () => void;
};

const NavLink = ({
  href,
  label,
  isCurrent,
  children,
}: {
  href: string;
  label: string;
  isCurrent: boolean;
  children: ReactNode;
}) => (
  <a
    href={href}
    aria-label={label}
    aria-current={isCurrent ? "page" : undefined}
    className={clsx(
      secondaryButtonClass,
      isCurrent && "border-[var(--primary-blue)] text-[var(--primary-blue)]"
    )}
  >
    {children}
    <span className="hidden sm:inline">{label}</span>
  </a>
);

export const AppHeader = ({ user, page, onLogout }: AppHeaderProps) => (
  <header className="flex items-center justify-between gap-3 border-b border-[var(--stroke)] bg-white px-4 py-2">
    <a href="#/" className="flex items-center gap-3" aria-label="Kanban Studio home">
      <span className="rounded-lg bg-[var(--navy-dark)] p-2 text-[var(--accent-yellow)]">
        <BoardIcon />
      </span>
      <span className="hidden font-display text-xl font-semibold text-[var(--navy-dark)] sm:inline">
        Kanban Studio
      </span>
    </a>
    <nav className="flex items-center gap-2">
      <NavLink href="#/" label="Boards" isCurrent={page === "boards"}>
        <BoardIcon />
      </NavLink>
      {user.isAdmin ? (
        <NavLink href="#/admin" label="Users" isCurrent={page === "admin"}>
          <UsersIcon />
        </NavLink>
      ) : null}
      <NavLink href="#/account" label={user.displayName} isCurrent={page === "account"}>
        <UserIcon />
      </NavLink>
      <button
        type="button"
        onClick={onLogout}
        aria-label="Log out"
        title="Log out"
        className={secondaryButtonClass}
      >
        <LogoutIcon />
      </button>
    </nav>
  </header>
);
