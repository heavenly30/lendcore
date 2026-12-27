"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Loader2, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Navbar } from "@/components/layout/Navbar";
import { getDefaultRouteForRole, useAuth } from "@/context/AuthContext";
import type { UserRole } from "@/types";

interface AppShellProps {
  children: React.ReactNode;
  allowedRoles?: UserRole[];
}

export function AppShell({ children, allowedRoles }: AppShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, isAuthenticated, isLoading } = useAuth();

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      const target =
        pathname && pathname !== "/" && !pathname.startsWith("/login")
          ? `/login?redirect=${encodeURIComponent(pathname)}`
          : "/login";
      router.replace(target);
    }
  }, [isLoading, isAuthenticated, pathname, router]);

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#EBF0F5]">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-7 w-7 animate-spin text-[#7A322E]" />
          <p className="text-sm font-medium text-[#64748B]">
            Loading your workspace...
          </p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#EBF0F5]">
        <Loader2 className="h-6 w-6 animate-spin text-[#8E8563]" />
      </div>
    );
  }

  const isRoleForbidden =
    allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(user.role);

  return (
    <div className="min-h-screen bg-[#EBF0F5]">
      <Navbar />
      <main className="mx-auto w-full max-w-[1400px] px-4 pb-10 pt-5 sm:px-6">
        {isRoleForbidden ? (
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-8 text-center shadow-sm">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#FEE2E2] text-[#DC2626]">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <h1 className="mt-4 text-lg font-bold text-[#7A322E]">
              Access Restricted
            </h1>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-[#64748B]">
              Your current role does not have permission to access this page.
            </p>
            <Button
              type="button"
              onClick={() => router.replace(getDefaultRouteForRole(user.role))}
              className="mt-5 cursor-pointer rounded-md bg-[#8E8563] text-white hover:bg-[#7A7253]"
            >
              Go to Allowed Page
            </Button>
          </div>
        ) : (
          children
        )}
      </main>
    </div>
  );
}
