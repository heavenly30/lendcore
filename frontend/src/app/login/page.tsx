"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff, Loader2, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getDefaultRouteForRole, useAuth } from "@/context/AuthContext";
import { ApiError } from "@/lib/api";
import type { UserRole } from "@/types";

function getSafePostLoginRoute(
  redirectParam: string | null,
  role: UserRole
): string {
  if (
    redirectParam &&
    redirectParam.startsWith("/") &&
    !redirectParam.startsWith("//") &&
    !redirectParam.startsWith("/login")
  ) {
    return redirectParam;
  }
  return getDefaultRouteForRole(role);
}

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectParam = searchParams.get("redirect");

  const { login, user, isAuthenticated, isLoading } = useAuth();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoading && isAuthenticated && user) {
      router.replace(getSafePostLoginRoute(redirectParam, user.role));
    }
  }, [isLoading, isAuthenticated, user, redirectParam, router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    const trimmedUsername = username.trim();
    if (!trimmedUsername || !password) {
      setErrorMessage("Please enter both username and password.");
      return;
    }

    setIsSubmitting(true);
    try {
      const loggedInUser = await login(trimmedUsername, password);
      toast.success(`Welcome back, ${loggedInUser.full_name}!`);
      router.replace(getSafePostLoginRoute(redirectParam, loggedInUser.role));
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message || "Invalid username or password.");
      } else {
        setErrorMessage("An unexpected error occurred. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  if (isLoading || (isAuthenticated && user)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F6F9]">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-7 w-7 animate-spin text-[#7A322E]" />
          <p className="text-sm font-medium text-[#64748B]">
            Loading LendCore...
          </p>
        </div>
      </div>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F4F6F9] px-4 py-12">
      <div className="w-full max-w-[440px] rounded-xl border border-[#E2E8F0] bg-white px-8 py-10 shadow-[0_8px_30px_rgba(15,23,42,0.06)] sm:px-10">
        {/* Brand & Greeting */}
        <div className="mb-8 text-center">
          <h1 className="text-[28px] font-bold tracking-tight text-[#7A322E]">
            LendCore
          </h1>
          <h2 className="mt-5 text-[20px] font-semibold text-[#7A322E]">
            Hi, Welcome Back
          </h2>
          <p className="mt-1.5 text-sm text-[#64748B]">
            Enter your credential to continue
          </p>
        </div>

        {/* Error Message */}
        {errorMessage && (
          <div
            role="alert"
            className="mb-5 flex items-start gap-2.5 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-sm text-[#DC2626]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Login Form */}
        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          <div className="space-y-1.5">
            <Label
              htmlFor="username"
              className="text-[13px] font-medium text-[#475569]"
            >
              Username
            </Label>
            <Input
              id="username"
              name="username"
              type="text"
              autoComplete="username"
              placeholder="Enter your username"
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              disabled={isSubmitting}
              className="h-11 rounded-md border-[#CBD5E1] bg-[#F8FAFC] px-3.5 text-sm text-[#1E293B] placeholder:text-[#94A3B8] focus-visible:border-[#8E8563] focus-visible:bg-white focus-visible:ring-2 focus-visible:ring-[#8E8563]/20"
            />
          </div>

          <div className="space-y-1.5">
            <Label
              htmlFor="password"
              className="text-[13px] font-medium text-[#475569]"
            >
              Password
            </Label>
            <div className="relative">
              <Input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                disabled={isSubmitting}
                className="h-11 rounded-md border-[#CBD5E1] bg-[#F8FAFC] pl-3.5 pr-11 text-sm text-[#1E293B] placeholder:text-[#94A3B8] focus-visible:border-[#8E8563] focus-visible:bg-white focus-visible:ring-2 focus-visible:ring-[#8E8563]/20"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                disabled={isSubmitting}
                className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-md text-[#64748B] transition-colors hover:text-[#1E293B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8E8563]/30"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <Button
            type="submit"
            disabled={isSubmitting}
            className="mt-2 h-11 w-full cursor-pointer rounded-md bg-[#7A322E] text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#632825] focus-visible:ring-[#7A322E]/30 disabled:opacity-70"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Signing In...
              </>
            ) : (
              "Sign In"
            )}
          </Button>
        </form>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F4F6F9]">
          <Loader2 className="h-7 w-7 animate-spin text-[#7A322E]" />
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
