"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { getDefaultRouteForRole, useAuth } from "@/context/AuthContext";

export default function HomePage() {
  const router = useRouter();
  const { user, isAuthenticated, isLoading } = useAuth();

  useEffect(() => {
    if (isLoading) return;

    if (isAuthenticated && user) {
      router.replace(getDefaultRouteForRole(user.role));
    } else {
      router.replace("/login");
    }
  }, [isLoading, isAuthenticated, user, router]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#EDF1F5]">
      <div className="flex flex-col items-center gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-[#7A322E]">
          LendCore
        </h1>
        <Loader2 className="h-5 w-5 animate-spin text-[#8E8563]" />
      </div>
    </div>
  );
}
