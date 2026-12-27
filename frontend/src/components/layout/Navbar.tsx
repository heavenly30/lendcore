"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  Check,
  CheckCheck,
  ChevronDown,
  FileBarChart2,
  FilePlus2,
  List,
  Loader2,
  LogOut,
  User as UserIcon,
  UserCircle,
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  getDefaultRouteForRole,
  getRoleDisplayLabel,
  getRoleSubLabel,
  useAuth,
} from "@/context/AuthContext";
import { api } from "@/lib/api";
import { NOTIFICATIONS_REFRESH_EVENT } from "@/lib/notifications";
import type { Notification, NotificationsResponse } from "@/types";
import { cn } from "@/lib/utils";

interface NavItem {
  label: string;
  menuLabel: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ALL_NAV_ITEMS: NavItem[] = [
  {
    label: "Document Lending List",
    menuLabel: "List",
    href: "/lending/list",
    icon: List,
  },
  {
    label: "Document Lending Form",
    menuLabel: "Input",
    href: "/lending/form",
    icon: FilePlus2,
  },
  {
    label: "Document Lending Report",
    menuLabel: "Report",
    href: "/lending/report",
    icon: FileBarChart2,
  },
];

function formatNotificationTime(dateString: string): string {
  try {
    return formatDistanceToNow(new Date(dateString), { addSuffix: true });
  } catch {
    return "";
  }
}

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();

  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [isLoadingNotifications, setIsLoadingNotifications] = useState(false);
  const [notificationsError, setNotificationsError] = useState<string | null>(
    null
  );
  const [isMarkingAll, setIsMarkingAll] = useState(false);

  const navItems = useMemo<NavItem[]>(() => {
    if (!user) return [];
    if (user.role === "requestor") {
      return ALL_NAV_ITEMS;
    }
    return ALL_NAV_ITEMS.filter((item) => item.href !== "/lending/form");
  }, [user]);

  const fetchNotifications = useCallback(async () => {
    if (!user) return;
    setIsLoadingNotifications(true);
    setNotificationsError(null);
    try {
      const response = await api.get<NotificationsResponse>("/notifications");
      setNotifications(response.data ?? []);
      setUnreadCount(response.unread_count ?? 0);
    } catch {
      setNotificationsError("Failed to load notifications.");
    } finally {
      setIsLoadingNotifications(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let active = true;

    const loadLatestNotifications = () => {
      api
        .get<NotificationsResponse>("/notifications")
        .then((response) => {
          if (!active) return;
          setNotifications(response.data ?? []);
          setUnreadCount(response.unread_count ?? 0);
          setNotificationsError(null);
        })
        .catch(() => {
          if (!active) return;
          setNotificationsError("Failed to load notifications.");
        });
    };

    loadLatestNotifications();
    window.addEventListener(
      NOTIFICATIONS_REFRESH_EVENT,
      loadLatestNotifications
    );

    return () => {
      active = false;
      window.removeEventListener(
        NOTIFICATIONS_REFRESH_EVENT,
        loadLatestNotifications
      );
    };
  }, [user]);

  function handleNotificationsOpenChange(open: boolean) {
    setNotificationsOpen(open);
    if (open) {
      void fetchNotifications();
    }
  }

  async function handleNotificationClick(notification: Notification) {
    if (!notification.is_read) {
      try {
        await api.patch(`/notifications/${notification.id}/read`);
        setNotifications((prev) =>
          prev.map((item) =>
            item.id === notification.id ? { ...item, is_read: true } : item
          )
        );
        setUnreadCount((prev) => Math.max(0, prev - 1));
      } catch {
        toast.error("Failed to mark notification as read.");
      }
    }

    setNotificationsOpen(false);

    if (notification.lending_request_id) {
      router.push(`/lending/${notification.lending_request_id}`);
    }
  }

  async function handleMarkAllRead() {
    if (unreadCount === 0 || isMarkingAll) return;
    setIsMarkingAll(true);
    try {
      await api.patch("/notifications/read-all");
      setNotifications((prev) => prev.map((item) => ({ ...item, is_read: true })));
      setUnreadCount(0);
      toast.success("All notifications marked as read.");
    } catch {
      toast.error("Failed to mark all notifications as read.");
    } finally {
      setIsMarkingAll(false);
    }
  }

  if (!user) return null;

  const homeHref = getDefaultRouteForRole(user.role);

  return (
    <div className="w-full">
      {/* Top White Header Bar */}
      <header className="sticky top-0 z-30 h-14 w-full border-b border-[#DCE4EC] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="mx-auto flex h-full max-w-[1400px] items-center justify-between px-4 sm:px-6">
          {/* Brand Logo */}
          <Link
            href={homeHref}
            className="text-[20px] font-bold tracking-tight text-[#7A322E] transition-opacity hover:opacity-90"
          >
            LendCore
          </Link>

          {/* Right Controls: Notification Bell + Your Account */}
          <div className="flex items-center gap-2.5">
            {/* Notification Bell Popover */}
            <Popover
              open={notificationsOpen}
              onOpenChange={handleNotificationsOpenChange}
            >
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label="Notifications"
                  className="relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-md bg-[#8E8563] text-white shadow-xs transition-colors hover:bg-[#7A7253] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8E8563]/40"
                >
                  <Bell className="h-[18px] w-[18px]" strokeWidth={1.8} />
                  {unreadCount > 0 && (
                    <span className="absolute -right-1.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#EF0000] px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white">
                      {unreadCount > 99 ? "99+" : unreadCount}
                    </span>
                  )}
                </button>
              </PopoverTrigger>

              <PopoverContent
                align="end"
                sideOffset={8}
                className="w-[340px] gap-0 overflow-hidden rounded-lg border border-[#E2E8F0] bg-white p-0 shadow-lg ring-0 sm:w-[370px]"
              >
                <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-3">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-[#1E293B]">
                      Notifications
                    </h3>
                    {unreadCount > 0 && (
                      <span className="rounded-full bg-[#FEF2F2] px-2 py-0.5 text-[11px] font-semibold text-[#DC2626]">
                        {unreadCount} unread
                      </span>
                    )}
                  </div>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={handleMarkAllRead}
                      disabled={isMarkingAll}
                      className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-[#8E8563] transition-colors hover:text-[#7A7253] disabled:opacity-50"
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                      Mark all read
                    </button>
                  )}
                </div>

                <div className="max-h-[360px] overflow-y-auto">
                  {isLoadingNotifications ? (
                    <div className="flex items-center justify-center gap-2 py-10 text-sm text-[#64748B]">
                      <Loader2 className="h-4 w-4 animate-spin text-[#8E8563]" />
                      <span>Loading notifications...</span>
                    </div>
                  ) : notificationsError ? (
                    <div className="flex flex-col items-center justify-center gap-2 px-4 py-8 text-center">
                      <p className="text-sm text-[#DC2626]">
                        {notificationsError}
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void fetchNotifications()}
                        className="border-[#8E8563] text-[#8E8563] hover:bg-[#F4F3EE]"
                      >
                        Retry
                      </Button>
                    </div>
                  ) : notifications.length === 0 ? (
                    <div className="flex flex-col items-center justify-center gap-1.5 px-4 py-10 text-center">
                      <Bell className="h-6 w-6 text-[#CBD5E1]" />
                      <p className="text-sm font-medium text-[#475569]">
                        No notifications yet
                      </p>
                      <p className="text-xs text-[#94A3B8]">
                        Updates about your document requests will appear here.
                      </p>
                    </div>
                  ) : (
                    <ul className="divide-y divide-[#E2E8F0]">
                      {notifications.map((notification) => (
                        <li key={notification.id}>
                          <button
                            type="button"
                            onClick={() =>
                              void handleNotificationClick(notification)
                            }
                            className={cn(
                              "flex w-full cursor-pointer items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-[#F8FAFC]",
                              !notification.is_read && "bg-[#F4F3EE]/60"
                            )}
                          >
                            <span
                              className={cn(
                                "mt-1.5 h-2 w-2 shrink-0 rounded-full",
                                notification.is_read
                                  ? "bg-transparent"
                                  : "bg-[#7A322E]"
                              )}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-start justify-between gap-2">
                                <p
                                  className={cn(
                                    "text-[13px] leading-snug text-[#1E293B]",
                                    !notification.is_read
                                      ? "font-semibold"
                                      : "font-medium"
                                  )}
                                >
                                  {notification.title}
                                </p>
                              </div>
                              <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-[#64748B]">
                                {notification.message}
                              </p>
                              <p className="mt-1 text-[11px] text-[#94A3B8]">
                                {formatNotificationTime(notification.created_at)}
                              </p>
                            </div>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </PopoverContent>
            </Popover>

            {/* Profile Dropdown (Popover styled per Figma & PDF) */}
            <Popover open={accountOpen} onOpenChange={setAccountOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md bg-[#8E8563] px-3.5 text-[13px] font-medium text-white shadow-xs transition-colors hover:bg-[#7A7253] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8E8563]/40"
                >
                  <UserCircle className="h-4 w-4" strokeWidth={1.8} />
                  <span>Profile</span>
                  <ChevronDown className="h-3.5 w-3.5 opacity-90" />
                </button>
              </PopoverTrigger>

              <PopoverContent
                align="end"
                sideOffset={8}
                className="w-[272px] gap-0 rounded-lg border border-[#E2E8F0] bg-white p-5 shadow-lg ring-0"
              >
                {/* Centered Profile Avatar & Name */}
                <div className="flex flex-col items-center text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-[#E2E8F0] bg-[#F8FAFC] text-[#8E8563]">
                    <UserIcon className="h-7 w-7" strokeWidth={1.6} />
                  </div>
                  <p className="mt-3 text-[15px] font-semibold text-[#1E293B]">
                    {user.full_name}
                  </p>
                  <p className="mt-0.5 text-xs font-medium text-[#64748B]">
                    {getRoleSubLabel(user.role)}
                  </p>
                </div>

                {/* Info Rows */}
                <div className="my-4 space-y-2.5 border-y border-[#E2E8F0] py-3.5 text-[13px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#64748B]">Username</span>
                    <span className="truncate font-medium text-[#1E293B]">
                      {user.username}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#64748B]">Role:</span>
                    <span className="font-medium text-[#1E293B]">
                      {getRoleDisplayLabel(user.role)}
                    </span>
                  </div>
                </div>

                {/* Logout Button */}
                <button
                  type="button"
                  onClick={() => {
                    setAccountOpen(false);
                    logout();
                  }}
                  className="flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-[#FEE2E2] text-sm font-semibold text-[#DC2626] transition-colors hover:bg-[#FECACA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626]/30"
                >
                  <LogOut className="h-4 w-4" strokeWidth={2} />
                  <span>Logout</span>
                </button>
              </PopoverContent>
            </Popover>
          </div>
        </div>
      </header>

      {/* Sub-Navbar White Row */}
      <div className="w-full border-b border-[#DCE4EC] bg-white">
        <nav
          aria-label="Module Navigation"
          className="mx-auto max-w-[1400px] px-4 py-2.5 sm:px-6"
        >
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="inline-flex h-9 cursor-pointer items-center gap-2.5 rounded-md bg-[#8E8563] px-3.5 text-[13px] font-medium text-white shadow-xs transition-colors hover:bg-[#7A7253] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8E8563]/40"
              >
                <List className="h-4 w-4" strokeWidth={2} />
                <span>Document Lending</span>
                <ChevronDown className="h-3.5 w-3.5 opacity-90" />
              </button>
            </DropdownMenuTrigger>

          <DropdownMenuContent
            align="start"
            sideOffset={6}
            className="w-[200px] rounded-lg border border-[#E2E8F0] bg-white p-1.5 shadow-lg ring-0"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                pathname === item.href || pathname.startsWith(`${item.href}/`);

              return (
                <DropdownMenuItem
                  key={item.href}
                  asChild
                  className={cn(
                    "cursor-pointer rounded-md px-3 py-2.5 text-[13px] transition-colors focus:bg-[#F4F3EE] focus:text-[#1E293B]",
                    isActive
                      ? "bg-[#F4F3EE] font-semibold text-[#7A322E]"
                      : "font-medium text-[#334155]"
                  )}
                >
                  <Link href={item.href} className="flex items-center gap-2.5">
                    <Icon
                      className={cn(
                        "h-4 w-4 shrink-0",
                        isActive ? "text-[#7A322E]" : "text-[#8E8563]"
                      )}
                    />
                    <span className="flex-1">{item.menuLabel}</span>
                    {isActive && (
                      <Check className="h-4 w-4 shrink-0 text-[#7A322E]" />
                    )}
                  </Link>
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
        </nav>
      </div>
    </div>
  );
}
