import * as React from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Bell,
  ChevronRight,
  Cpu,
  Database,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  User as UserIcon,
} from "lucide-react";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { formatRelativeTime } from "@/lib/format";
import type { AuthSessionResponse, EnvironmentScope } from "@/lib/types";
import { SYSTEM_SETTINGS_KEY, useLogoutMutation, useSyncUserPreferences } from "@/hooks/use-auth";
import { useRealtimePolling } from "@/hooks/use-realtime-polling";
import { useUiStore } from "@/stores/ui-store";
import { NetPhantomLogo } from "@/components/brand/NetPhantomLogo";
import { Badge, ProvenanceBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DrawerContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/toaster";
import { findNavItem, MOBILE_QUICK_NAV_IDS, NAV_GROUPS, NAV_ITEMS } from "./navigation";

interface AppShellProps {
  session: AuthSessionResponse;
}

export function AppShell({ session }: AppShellProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const currentNav = findNavItem(location.pathname);

  const sidebarCollapsed = useUiStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useUiStore((s) => s.toggleSidebar);
  const mobileMenuOpen = useUiStore((s) => s.mobileMenuOpen);
  const setMobileMenuOpen = useUiStore((s) => s.setMobileMenuOpen);
  const environmentScope = useUiStore((s) => s.environmentScope);
  const setEnvironmentScope = useUiStore((s) => s.setEnvironmentScope);
  const notifications = useUiStore((s) => s.notifications);
  const markAllNotificationsRead = useUiStore((s) => s.markAllNotificationsRead);
  const polling = useUiStore((s) => s.polling);

  const logoutMutation = useLogoutMutation();
  const isDemo = session.session_mode === "DEMO_SANDBOX";

  // Sync persisted user preferences & active HTTP polling transport (ADR-019)
  useSyncUserPreferences(true);
  useRealtimePolling(session);

  const systemQuery = useQuery({
    queryKey: SYSTEM_SETTINGS_KEY,
    queryFn: api.getSystemSettings,
    staleTime: 60_000,
    retry: 1,
  });

  const overviewQuery = useQuery({
    queryKey: ["telemetry", "overview"],
    queryFn: api.getOverview,
    staleTime: 15_000,
    retry: 1,
  });

  // Keyboard shortcut: Ctrl+\ toggles desktop sidebar rail per 04_INFORMATION_ARCHITECTURE.md
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "\\") {
        e.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggleSidebar]);

  const unreadCount = notifications.filter((n) => !n.read).length;
  const realOnlineCount = overviewQuery.data?.real.online_agents ?? 0;

  const handleSignOutToLogin = async () => {
    await logoutMutation.mutateAsync();
    navigate("/login", { replace: true });
  };

  const scopeOptions: Array<{ value: EnvironmentScope; label: string }> = [
    { value: "split", label: "Split View" },
    { value: "real", label: "Real" },
    { value: "simulated", label: "Simulated" },
  ];

  const transportDotClass =
    polling.status === "connected"
      ? "bg-[#38bdf8]"
      : polling.status === "degraded"
        ? "bg-[#fbbf24]"
        : "bg-[#7c8fa9]";

  const transportLabel =
    systemQuery.data?.realtime_transport_mode === "websocket"
      ? "Local WS"
      : polling.status === "connected"
        ? "Live · HTTP Sync"
        : polling.status === "paused"
          ? "Paused · Tab Hidden"
          : polling.status === "degraded"
            ? "Sync Degraded"
            : "HTTP Sync";

  const aiModeLabel =
    systemQuery.data?.ai_mode === "gemini_configured"
      ? "Gemini Ready"
      : "Deterministic Mode";

  const renderNavLinks = (collapsed: boolean, onSelect?: () => void) => (
    <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto px-2 py-3">
      {NAV_GROUPS.map((group) => {
        const items = NAV_ITEMS.filter((i) => i.group === group);
        return (
          <div key={group} className="mb-4 last:mb-0">
            {!collapsed && (
              <div className="mb-1 px-2.5 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                {group}
              </div>
            )}
            <ul className="space-y-0.5">
              {items.map((item) => {
                const Icon = item.icon;
                const isActive =
                  item.path === "/"
                    ? location.pathname === "/"
                    : location.pathname.startsWith(item.path);
                const link = (
                  <NavLink
                    to={item.path}
                    end={item.path === "/"}
                    onClick={onSelect}
                    aria-label={collapsed ? item.label : undefined}
                    className={cn(
                      "group relative flex h-9 max-lg:h-11 items-center gap-2.5 rounded-[var(--radius-md)] px-2.5 text-[13px] font-medium transition-colors duration-[120ms]",
                      collapsed && "justify-center px-0",
                      isActive
                        ? "bg-[var(--bg-hover)] text-[var(--text-primary)] before:absolute before:inset-y-1.5 before:left-0 before:w-[2px] before:rounded-r before:bg-[var(--accent-primary)]"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]/60 hover:text-[var(--text-primary)]",
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {!collapsed && (
                      <>
                        <span className="truncate">{item.label}</span>
                        {item.id === "local-monitor" && !isDemo && realOnlineCount > 0 && (
                          <span
                            className="ml-auto h-2 w-2 rounded-full bg-[#10b981]"
                            aria-label={`${realOnlineCount} local agents online`}
                          />
                        )}
                      </>
                    )}
                  </NavLink>
                );

                return (
                  <li key={item.id}>
                    {collapsed ? (
                      <Tooltip delayDuration={250}>
                        <TooltipTrigger asChild>{link}</TooltipTrigger>
                        <TooltipContent side="right">{item.label}</TooltipContent>
                      </Tooltip>
                    ) : (
                      link
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-app)] text-[var(--text-primary)]">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Pinned 32px Demo Sandbox Guardrail Bar (DEC-003, 04_INFORMATION_ARCHITECTURE.md) */}
      {isDemo && (
        <div
          role="region"
          aria-label="Demo Sandbox active banner"
          className="no-print sticky top-0 z-40 flex min-h-[32px] flex-wrap items-center justify-between gap-2 border-b border-[#d97706]/60 bg-[#2d210b] px-3 py-1 text-[12px] text-[#fcd34d] sm:px-4"
        >
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="font-medium">
              Demo Sandbox Active
              <span className="hidden sm:inline font-normal text-[#fde68a]">
                {" "}
                · Simulated Network &amp; PhantomAI Scope · Real Agent Controls Locked
              </span>
            </span>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void handleSignOutToLogin()}
            className="h-6 min-h-[24px] border-[#d97706]/60 bg-[#1a1306] px-2.5 text-[11.5px] text-[#fcd34d] hover:bg-[#3d2c0e]"
          >
            Operator Login
          </Button>
        </div>
      )}

      <div className="flex flex-1 min-w-0">
        {/* Desktop Persistent Sidebar (232px expanded / 64px collapsed icon rail) */}
        <aside
          aria-label="Sidebar"
          className={cn(
            "no-print hidden lg:flex lg:flex-col lg:shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] transition-[width] duration-[180ms]",
            isDemo ? "sticky top-[32px] h-[calc(100vh-32px)]" : "sticky top-0 h-screen",
            sidebarCollapsed ? "w-[64px]" : "w-[232px]",
          )}
        >
          {/* Brand Header */}
          <div
            className={cn(
              "flex h-[52px] items-center border-b border-[var(--border-subtle)] px-3.5",
              sidebarCollapsed && "justify-center px-0",
            )}
          >
            <NavLink
              to="/"
              aria-label="NetPhantom Home"
              className="rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--border-focus)]"
            >
              <NetPhantomLogo compact={sidebarCollapsed} />
            </NavLink>
          </div>

          {renderNavLinks(sidebarCollapsed)}

          {/* Sidebar Footer: Agent Liveness + Rail Collapse */}
          <div className="border-t border-[var(--border-subtle)] p-2.5">
            {!sidebarCollapsed && (
              <div className="mb-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2.5 py-2">
                <div className="flex items-center justify-between text-[11px] font-medium text-[var(--text-muted)]">
                  <span className="inline-flex items-center gap-1.5">
                    <Radio className="h-3 w-3 text-[#6ee7b7]" aria-hidden="true" />
                    Local Agent
                  </span>
                  <span
                    className={cn(
                      "font-mono-tech text-[11px]",
                      isDemo
                        ? "text-[#fcd34d]"
                        : realOnlineCount > 0
                          ? "text-[#34d399]"
                          : "text-[var(--text-secondary)]",
                    )}
                  >
                    {isDemo ? "Locked" : realOnlineCount > 0 ? `${realOnlineCount} Online` : "Offline"}
                  </span>
                </div>
              </div>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={toggleSidebar}
              aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              className={cn("w-full", sidebarCollapsed ? "justify-center px-0" : "justify-between")}
            >
              {!sidebarCollapsed && <span className="text-[12px]">Collapse rail</span>}
              {sidebarCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              )}
            </Button>
          </div>
        </aside>

        {/* Main Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top Utility Header (52px desktop / 56px mobile) */}
          <header
            className={cn(
              "no-print sticky z-30 flex h-[56px] lg:h-[52px] items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/95 px-3 backdrop-blur-sm sm:px-5",
              isDemo ? "top-[32px]" : "top-0",
            )}
          >
            {/* Left: Mobile Menu Button + Breadcrumbs */}
            <div className="flex min-w-0 items-center gap-2">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden"
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </Button>

              <NavLink to="/" aria-label="NetPhantom Home" className="lg:hidden">
                <NetPhantomLogo compact />
              </NavLink>

              <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-[13px]">
                <span className="hidden sm:inline truncate text-[12px] font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">
                  {currentNav.group}
                </span>
                <ChevronRight
                  className="hidden sm:inline h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <span className="truncate font-medium text-[var(--text-primary)]">
                  {currentNav.label}
                </span>
              </nav>
            </div>

            {/* Right: Environment Switcher + Global Status + Notifications + User Menu */}
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              {/* Environment Scope Switcher (or locked provenance badge on single-environment routes) */}
              {currentNav.lockedProvenance ? (
                <div className="hidden md:flex items-center">
                  <ProvenanceBadge source={currentNav.lockedProvenance} size="sm" />
                </div>
              ) : (
                <div
                  role="group"
                  aria-label="Environment scope"
                  className="hidden md:inline-flex items-center rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-0.5"
                >
                  {scopeOptions.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setEnvironmentScope(opt.value, true)}
                      aria-pressed={environmentScope === opt.value}
                      className={cn(
                        "h-7 rounded-[4px] px-2.5 text-[12px] font-medium transition-colors cursor-pointer",
                        environmentScope === opt.value
                          ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-[inset_0_0_0_1px_var(--border-default)]"
                          : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}

              {/* Global System Status Popover */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="System transport and AI status"
                    className="inline-flex h-8 items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2.5 text-[12px] text-[var(--text-secondary)] hover:border-[var(--border-default)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <span className={cn("h-2 w-2 rounded-full", transportDotClass)} aria-hidden="true" />
                    <span className="hidden sm:inline font-mono-tech text-[11.5px]">{transportLabel}</span>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-[290px] p-3">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                    Platform Runtime Status
                  </div>
                  <div className="mt-2.5 space-y-2.5 text-[12.5px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                        <RefreshCw className="h-3.5 w-3.5 text-[#38bdf8]" aria-hidden="true" />
                        Realtime Sync
                      </span>
                      <span className="font-mono-tech text-[11.5px] text-[var(--text-primary)]">
                        {transportLabel}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                        <Sparkles className="h-3.5 w-3.5 text-[#a78bfa]" aria-hidden="true" />
                        PhantomAI Layer 4
                      </span>
                      <Badge
                        variant={systemQuery.data?.ai_mode === "gemini_configured" ? "tier-ai" : "neutral"}
                        size="xs"
                      >
                        {aiModeLabel}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                        <Database className="h-3.5 w-3.5 text-[#34d399]" aria-hidden="true" />
                        Database
                      </span>
                      <span className="font-mono-tech text-[11.5px] text-[#34d399]">
                        PostgreSQL ({systemQuery.data?.database_status ?? "checking"})
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2 text-[11px] text-[var(--text-muted)]">
                      <span className="inline-flex items-center gap-1">
                        <Cpu className="h-3 w-3" aria-hidden="true" />
                        Last poll sync
                      </span>
                      <span className="font-mono-tech">
                        {polling.lastSyncAt ? formatRelativeTime(polling.lastSyncAt) : "Pending"}
                      </span>
                    </div>
                  </div>
                </DropdownMenuContent>
              </DropdownMenu>

              {/* Notification Center */}
              <DropdownMenu
                onOpenChange={(open) => {
                  if (open && unreadCount > 0) markAllNotificationsRead();
                }}
              >
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={
                      unreadCount > 0
                        ? `Notifications (${unreadCount} unread)`
                        : "Notifications"
                    }
                    className="relative"
                  >
                    <Bell className="h-4 w-4" aria-hidden="true" />
                    {unreadCount > 0 && (
                      <span className="absolute right-1 top-1 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-[var(--accent-primary)] px-1 font-mono-tech text-[9.5px] font-semibold text-white">
                        {unreadCount}
                      </span>
                    )}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-[320px] max-w-[calc(100vw-24px)] p-0">
                  <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3.5 py-2.5">
                    <span className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                      Operational Events
                    </span>
                    <span className="font-mono-tech text-[11px] text-[var(--text-muted)]">
                      Cursor #{polling.cursor}
                    </span>
                  </div>
                  <div className="max-h-[280px] overflow-y-auto p-2">
                    {notifications.length === 0 ? (
                      <div className="px-3 py-6 text-center">
                        <p className="text-[12.5px] font-medium text-[var(--text-primary)]">
                          No recent events
                        </p>
                        <p className="mt-1 text-[11.5px] text-[var(--text-muted)]">
                          Live agent transitions and simulation alerts will stream here via HTTP polling.
                        </p>
                      </div>
                    ) : (
                      <ul className="space-y-1.5">
                        {notifications.map((n) => (
                          <li
                            key={n.id}
                            className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-2.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <ProvenanceBadge source={n.source} size="xs" />
                              <span className="font-mono-tech text-[10.5px] text-[var(--text-muted)]">
                                {formatRelativeTime(n.timestamp)}
                              </span>
                            </div>
                            <p className="mt-1 text-[12.5px] font-medium text-[var(--text-primary)]">
                              {n.title}
                            </p>
                            <p className="text-[11.5px] text-[var(--text-secondary)]">{n.detail}</p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </DropdownMenuContent>
              </DropdownMenu>

              {/* User / Demo Account Menu */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="Account menu"
                    className="inline-flex h-8 max-sm:h-9 items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
                  >
                    {isDemo ? (
                      <ShieldCheck className="h-3.5 w-3.5 text-[#fcd34d]" aria-hidden="true" />
                    ) : (
                      <UserIcon className="h-3.5 w-3.5 text-[#60a5fa]" aria-hidden="true" />
                    )}
                    <span className="hidden sm:inline max-w-[140px] truncate">
                      {isDemo ? "Demo Sandbox" : session.display_name}
                    </span>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-[230px]">
                  <DropdownMenuLabel>
                    <div className="truncate text-[12.5px] normal-case tracking-normal text-[var(--text-primary)]">
                      {session.display_name}
                    </div>
                    <div className="mt-0.5 truncate font-mono-tech text-[11px] font-normal normal-case text-[var(--text-muted)]">
                      {session.email ?? "Isolated Demo Reviewer"} · {session.role}
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => navigate("/settings")}>
                    <Settings className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
                    Settings &amp; System Health
                  </DropdownMenuItem>
                  {isDemo && (
                    <DropdownMenuItem onSelect={() => void handleSignOutToLogin()}>
                      <ShieldAlert className="h-4 w-4 text-[#fcd34d]" aria-hidden="true" />
                      Switch to Operator Login
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    destructive
                    onSelect={() => void handleSignOutToLogin()}
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    {isDemo ? "Exit Demo Sandbox" : "Sign Out"}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </header>

          {/* Main Scrollable Workspace */}
          <main
            id="main-content"
            className="flex-1 px-4 py-5 pb-20 sm:px-6 md:pb-8"
          >
            <div className="mx-auto w-full max-w-[1440px]">
              <Outlet />
            </div>
          </main>
        </div>
      </div>

      {/* Mobile Full 10-Module Slide-Over Navigation Drawer (< 1024px) */}
      <Dialog open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
        <DrawerContent side="left" aria-describedby={undefined}>
          <DialogHeader className="flex h-[56px] items-center border-b border-[var(--border-subtle)] px-4 py-0">
            <DialogTitle className="flex items-center">
              <NetPhantomLogo />
            </DialogTitle>
          </DialogHeader>

          {!currentNav.lockedProvenance && (
            <div className="border-b border-[var(--border-subtle)] px-3.5 py-3">
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                Environment Scope
              </div>
              <div className="grid grid-cols-3 gap-1 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-0.5">
                {scopeOptions.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setEnvironmentScope(opt.value, true)}
                    className={cn(
                      "min-h-[36px] rounded-[4px] text-[12px] font-medium cursor-pointer",
                      environmentScope === opt.value
                        ? "bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                        : "text-[var(--text-secondary)]",
                    )}
                  >
                    {opt.value === "split" ? "Split" : opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {renderNavLinks(false, () => setMobileMenuOpen(false))}

          <div className="border-t border-[var(--border-subtle)] p-3 text-[11.5px] text-[var(--text-muted)]">
            <div className="flex items-center justify-between">
              <span>Transport</span>
              <span className="font-mono-tech text-[var(--text-secondary)]">{transportLabel}</span>
            </div>
            <div className="mt-1 flex items-center justify-between">
              <span>AI Mode</span>
              <span className="font-mono-tech text-[var(--text-secondary)]">{aiModeLabel}</span>
            </div>
          </div>
        </DrawerContent>
      </Dialog>

      {/* Mobile Bottom Quick Navigation Bar (< 768px, 56px height, >=48px touch targets) */}
      <nav
        aria-label="Mobile quick navigation"
        className="no-print fixed inset-x-0 bottom-0 z-30 flex h-[56px] items-stretch border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/95 backdrop-blur-sm md:hidden"
      >
        {MOBILE_QUICK_NAV_IDS.map((id) => {
          const item = NAV_ITEMS.find((n) => n.id === id)!;
          const Icon = item.icon;
          return (
            <NavLink
              key={item.id}
              to={item.path}
              end={item.path === "/"}
              className={({ isActive }) =>
                cn(
                  "flex flex-1 flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium transition-colors",
                  isActive ? "text-[#60a5fa]" : "text-[var(--text-secondary)]",
                )
              }
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span>{item.shortLabel}</span>
            </NavLink>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-1 flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium text-[var(--text-secondary)] cursor-pointer"
        >
          <Menu className="h-4 w-4" aria-hidden="true" />
          <span>Menu</span>
        </button>
      </nav>

      <Toaster />
    </div>
  );
}
