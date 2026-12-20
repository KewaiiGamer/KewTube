"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useState, type ComponentType, type ReactNode, type SVGProps } from "react";

import { ImportDialog } from "./import-dialog";
import {
  CompassIcon,
  HomeIcon,
  LibraryIcon,
  MenuIcon,
  PlusIcon,
  SearchIcon,
  UserIcon,
} from "./icons";

const navItems: { href: string; label: string; icon: ComponentType<SVGProps<SVGSVGElement>> }[] = [
  { href: "/", label: "Home", icon: HomeIcon },
  { href: "/library", label: "Library", icon: LibraryIcon },
  { href: "/search", label: "Search", icon: CompassIcon },
];

function KewTubeLogo() {
  return (
    <svg className="brand__mark" viewBox="0 0 32 24" aria-hidden="true">
      <rect x="1" y="1" width="30" height="22" rx="7" fill="#ff0000" />
      <path d="m13 7 9 5-9 5z" fill="white" />
    </svg>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const closeImport = useCallback(() => setImportOpen(false), []);

  function isActive(href: string): boolean {
    return href === "/" ? pathname === "/" : pathname.startsWith(href);
  }

  return (
    <>
      <header className="masthead">
        <div className="masthead__left">
          <button
            className="icon-button masthead__menu"
            type="button"
            aria-label={collapsed ? "Expand guide" : "Collapse guide"}
            aria-expanded={!collapsed}
            onClick={() => setCollapsed((value) => !value)}
          >
            <MenuIcon />
          </button>
          <Link className="brand" href="/" aria-label="KewTube home">
            <KewTubeLogo />
            <span>KewTube</span>
          </Link>
        </div>
        <form className="masthead__search" action="/search" method="get" role="search">
          <label className="sr-only" htmlFor="global-search">Search YouTube</label>
          <input id="global-search" name="q" type="search" placeholder="Search" autoComplete="off" />
          <button className="masthead__search-button" type="submit" aria-label="Search"><SearchIcon /></button>
        </form>
        <div className="masthead__actions">
          <button className="button button--secondary masthead__import" type="button" onClick={() => setImportOpen(true)}>
            <PlusIcon /><span>Import</span>
          </button>
          <Link className="icon-button masthead__library" href="/library" aria-label="Open library"><LibraryIcon /></Link>
          <Link className="icon-button masthead__account" href="/login" aria-label="Sign in"><UserIcon /></Link>
        </div>
      </header>

      <aside className={`guide${collapsed ? " guide--collapsed" : ""}`} aria-label="Main navigation">
        <nav className="guide__nav">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`guide__link${active ? " guide__link--active" : ""}`}
                title={item.label}
                aria-current={active ? "page" : undefined}
              >
                <span className="guide__icon"><Icon /></span>
                <span className="guide__label">{item.label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="guide__footer">
          <span className="guide__footer-dot" />
          <span className="guide__label">Your saved YouTube backup</span>
        </div>
      </aside>

      <main className={`app-content${collapsed ? " app-content--collapsed" : ""}`}>{children}</main>

      <nav className="mobile-nav" aria-label="Mobile navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <Link key={item.href} href={item.href} className={isActive(item.href) ? "mobile-nav__link mobile-nav__link--active" : "mobile-nav__link"}>
              <Icon /><span>{item.label}</span>
            </Link>
          );
        })}
        <button type="button" className="mobile-nav__link" onClick={() => setImportOpen(true)}><PlusIcon /><span>Import</span></button>
      </nav>
      <ImportDialog open={importOpen} onClose={closeImport} />
    </>
  );
}
