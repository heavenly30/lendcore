"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertCircle,
  BookOpenCheck,
  Clock,
  Eye,
  FileCheck2,
  FileSearch,
  RotateCcw,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/AppShell";
import { StatusBadge } from "@/components/lending/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api, ApiError } from "@/lib/api";
import { formatDateDDMMYYYY, formatDateTimeDDMMYYYY } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { LendingListSummary, LendingRequestListItem } from "@/types";

const STATUS_OPTIONS = [
  "ALL",
  "Pending Approval",
  "Ready / Approved",
  "Submitted",
  "Pending Custody",
  "Approved",
  "Borrowed",
  "Not Returned",
  "Finished",
  "Rejected",
  "Cancelled",
] as const;

interface KpiCardConfig {
  filterKey: string;
  summaryKey: keyof LendingListSummary;
  title: string;
  sublabel: string;
  icon: React.ComponentType<{ className?: string }>;
  iconWrapperClass: string;
  activeBorderClass: string;
  valueClass: string;
}

const KPI_CARDS: KpiCardConfig[] = [
  {
    filterKey: "Pending Approval",
    summaryKey: "pending_approval",
    title: "Pending Approval",
    sublabel: "Submitted & Pending Custody",
    icon: Clock,
    iconWrapperClass: "bg-[#FEF3C7] text-[#B45309]",
    activeBorderClass: "border-[#B45309] ring-2 ring-[#B45309]/20",
    valueClass: "text-[#1E293B]",
  },
  {
    filterKey: "Ready / Approved",
    summaryKey: "ready_for_pickup",
    title: "Ready / Approved",
    sublabel: "Approved & Ready for Pickup",
    icon: FileCheck2,
    iconWrapperClass: "bg-[#ECFDF5] text-[#0F766E]",
    activeBorderClass: "border-[#0F766E] ring-2 ring-[#0F766E]/20",
    valueClass: "text-[#1E293B]",
  },
  {
    filterKey: "Borrowed",
    summaryKey: "borrowed",
    title: "Borrowed",
    sublabel: "Currently on Loan",
    icon: BookOpenCheck,
    iconWrapperClass: "bg-[#F4F3EE] text-[#8E8563]",
    activeBorderClass: "border-[#8E8563] ring-2 ring-[#8E8563]/25",
    valueClass: "text-[#1E293B]",
  },
  {
    filterKey: "Not Returned",
    summaryKey: "not_returned",
    title: "Not Returned",
    sublabel: "Pending Return to Custody",
    icon: AlertCircle,
    iconWrapperClass: "bg-[#FEE2E2] text-[#DC2626]",
    activeBorderClass: "border-[#DC2626] ring-2 ring-[#DC2626]/20",
    valueClass: "text-[#DC2626]",
  },
];

const DEFAULT_SUMMARY: LendingListSummary = {
  pending_approval: 0,
  ready_for_pickup: 0,
  borrowed: 0,
  not_returned: 0,
};

export default function LendingListPage() {
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [searchInput, setSearchInput] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");

  const [requests, setRequests] = useState<LendingRequestListItem[]>([]);
  const [summary, setSummary] = useState<LendingListSummary>(DEFAULT_SUMMARY);
  const [hasLoadedOnce, setHasLoadedOnce] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch((prev) => {
        const trimmed = searchInput.trim();
        if (prev !== trimmed) {
          setIsLoading(true);
        }
        return trimmed;
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchRequests = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== "ALL") {
        params.set("status", statusFilter);
      }
      if (debouncedSearch) {
        params.set("search", debouncedSearch);
      }
      const query = params.toString();
      const response = await api.get<{
        data: LendingRequestListItem[];
        summary?: LendingListSummary;
      }>(`/lending-requests${query ? `?${query}` : ""}`);
      setRequests(response.data ?? []);
      if (response.summary) {
        setSummary(response.summary);
      }
      setHasLoadedOnce(true);
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : "Failed to load document lending requests.";
      setErrorMessage(message);
      toast.error(message);
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter, debouncedSearch]);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (statusFilter !== "ALL") {
      params.set("status", statusFilter);
    }
    if (debouncedSearch) {
      params.set("search", debouncedSearch);
    }
    const query = params.toString();

    api
      .get<{
        data: LendingRequestListItem[];
        summary?: LendingListSummary;
      }>(`/lending-requests${query ? `?${query}` : ""}`)
      .then((response) => {
        if (!active) return;
        setRequests(response.data ?? []);
        if (response.summary) {
          setSummary(response.summary);
        }
        setHasLoadedOnce(true);
        setErrorMessage(null);
      })
      .catch((error) => {
        if (!active) return;
        const message =
          error instanceof ApiError
            ? error.message
            : "Failed to load document lending requests.";
        setErrorMessage(message);
        toast.error(message);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [statusFilter, debouncedSearch]);

  function handleSearchSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = searchInput.trim();
    if (trimmed !== debouncedSearch) {
      setIsLoading(true);
      setDebouncedSearch(trimmed);
    }
  }

  function handleKpiCardClick(filterKey: string) {
    const nextFilter = statusFilter === filterKey ? "ALL" : filterKey;
    setStatusFilter(nextFilter);
    setIsLoading(true);
  }

  function handleResetFilters() {
    const hadFilter = statusFilter !== "ALL" || debouncedSearch !== "";
    setStatusFilter("ALL");
    setSearchInput("");
    setDebouncedSearch("");
    if (hadFilter) {
      setIsLoading(true);
    }
  }

  const hasActiveFilter = statusFilter !== "ALL" || debouncedSearch !== "";

  return (
    <AppShell>
      <div className="space-y-4">
        {/* 4 KPI Summary Stat Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {!hasLoadedOnce && isLoading
            ? [0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-2">
                      <Skeleton className="h-3.5 w-28" />
                      <Skeleton className="h-8 w-14" />
                      <Skeleton className="h-3 w-36" />
                    </div>
                    <Skeleton className="h-10 w-10 rounded-lg" />
                  </div>
                </div>
              ))
            : KPI_CARDS.map((card) => {
                const Icon = card.icon;
                const isSelected = statusFilter === card.filterKey;
                const count = summary[card.summaryKey] ?? 0;

                return (
                  <button
                    key={card.filterKey}
                    type="button"
                    onClick={() => handleKpiCardClick(card.filterKey)}
                    aria-pressed={isSelected}
                    className={cn(
                      "group cursor-pointer rounded-xl border border-[#E2E8F0] bg-white p-4 text-left shadow-sm transition-all hover:border-[#CBD5E1] hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8E8563]/40",
                      isSelected && card.activeBorderClass
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                          {card.title}
                        </p>
                        <p
                          className={cn(
                            "mt-1.5 text-2xl font-bold tabular-nums",
                            card.valueClass
                          )}
                        >
                          {count}
                        </p>
                        <p className="mt-1 truncate text-xs text-[#64748B]">
                          {card.sublabel}
                        </p>
                      </div>
                      <div
                        className={cn(
                          "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg transition-transform group-hover:scale-105",
                          card.iconWrapperClass
                        )}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                    </div>
                  </button>
                );
              })}
        </div>

        {/* Main List Card */}
        <section className="rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-sm">
          {/* Card Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-4">
            <h1 className="text-[18px] font-bold text-[#7A322E]">
              Document Lending List
            </h1>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[#6F674C] transition-colors hover:text-[#7A322E]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset Filter</span>
              </button>
            )}
          </div>

          {/* Filter & Search Toolbar */}
          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="w-full sm:w-[220px]">
              <Select
                value={statusFilter}
                onValueChange={(val) => {
                  setStatusFilter(val);
                  setIsLoading(true);
                }}
              >
                <SelectTrigger className="h-10 w-full rounded-md border-[#CBD5E1] bg-white text-sm text-[#1E293B] shadow-sm focus-visible:border-[#8E8563] focus-visible:ring-[#8E8563]/20">
                  <SelectValue placeholder="All Status" />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_OPTIONS.map((status) => (
                    <SelectItem key={status} value={status}>
                      {status === "ALL" ? "All Status" : status}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <form
              onSubmit={handleSearchSubmit}
              className="relative w-full sm:w-[300px]"
            >
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
              <Input
                type="text"
                placeholder="Search request, name, entity..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="h-10 rounded-md border-[#CBD5E1] bg-white pl-9 pr-3 text-sm text-[#1E293B] shadow-sm placeholder:text-[#94A3B8] focus-visible:border-[#8E8563] focus-visible:ring-[#8E8563]/20"
              />
            </form>
          </div>

          {/* Requests Table */}
          <div className="mt-5 overflow-x-auto rounded-md border border-[#E2E8F0]">
            <Table>
              <TableHeader className="bg-[#F8FAFC]">
                <TableRow className="border-b border-[#E2E8F0] hover:bg-[#F8FAFC]">
                  <TableHead className="px-3 text-xs font-semibold text-[#334155]">
                    Entity
                  </TableHead>
                  <TableHead className="px-3 text-xs font-semibold text-[#334155]">
                    Nama Pemohon
                  </TableHead>
                  <TableHead className="px-3 text-xs font-semibold text-[#334155]">
                    Email Pemohon
                  </TableHead>
                  <TableHead className="px-3 text-xs font-semibold text-[#334155]">
                    Divisi Pemohon
                  </TableHead>
                  <TableHead className="px-3 text-xs font-semibold text-[#334155]">
                    Tanggal Permohonan
                  </TableHead>
                  <TableHead className="px-3 text-xs font-semibold text-[#334155]">
                    Email Superior
                  </TableHead>
                  <TableHead className="px-3 text-center text-xs font-semibold text-[#334155]">
                    Total Doc
                  </TableHead>
                  <TableHead className="px-3 text-xs font-semibold text-[#334155]">
                    Status
                  </TableHead>
                  <TableHead className="px-3 text-xs font-semibold text-[#334155]">
                    Last Modified On
                  </TableHead>
                  <TableHead className="px-3 text-center text-xs font-semibold text-[#334155]">
                    Actions
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  [0, 1, 2, 3, 4].map((rowIdx) => (
                    <TableRow
                      key={rowIdx}
                      className="border-b border-[#E2E8F0]"
                    >
                      <TableCell className="px-3 py-3.5">
                        <Skeleton className="h-4 w-28" />
                      </TableCell>
                      <TableCell className="px-3 py-3.5">
                        <Skeleton className="h-4 w-28" />
                      </TableCell>
                      <TableCell className="px-3 py-3.5">
                        <Skeleton className="h-4 w-36" />
                      </TableCell>
                      <TableCell className="px-3 py-3.5">
                        <Skeleton className="h-4 w-20" />
                      </TableCell>
                      <TableCell className="px-3 py-3.5">
                        <Skeleton className="h-4 w-24" />
                      </TableCell>
                      <TableCell className="px-3 py-3.5">
                        <Skeleton className="h-4 w-36" />
                      </TableCell>
                      <TableCell className="px-3 py-3.5">
                        <Skeleton className="mx-auto h-4 w-8" />
                      </TableCell>
                      <TableCell className="px-3 py-3.5">
                        <Skeleton className="h-5 w-24 rounded-full" />
                      </TableCell>
                      <TableCell className="px-3 py-3.5">
                        <Skeleton className="h-4 w-28" />
                      </TableCell>
                      <TableCell className="px-3 py-3.5">
                        <Skeleton className="mx-auto h-7 w-7 rounded-md" />
                      </TableCell>
                    </TableRow>
                  ))
                ) : errorMessage ? (
                  <TableRow>
                    <TableCell colSpan={10} className="h-48 text-center">
                      <div className="flex flex-col items-center justify-center gap-2.5">
                        <p className="text-sm font-medium text-[#DC2626]">
                          {errorMessage}
                        </p>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => void fetchRequests()}
                          className="cursor-pointer border-[#8E8563] text-[#6F674C] hover:bg-[#F4F3EE]"
                        >
                          Retry
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : requests.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={10} className="h-56 text-center">
                      <div className="flex flex-col items-center justify-center gap-2 px-4">
                        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#EDF1F5] text-[#64748B]">
                          <FileSearch className="h-5 w-5" />
                        </div>
                        <p className="text-sm font-semibold text-[#1E293B]">
                          No document lending requests found
                        </p>
                        <p className="max-w-sm text-xs text-[#64748B]">
                          {hasActiveFilter
                            ? "No requests match your active status filter or search query."
                            : "Submitted document lending requests will appear here."}
                        </p>
                        {hasActiveFilter && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={handleResetFilters}
                            className="mt-1 cursor-pointer gap-1.5 border-[#8E8563] text-[#6F674C] hover:bg-[#F4F3EE]"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>Reset Filter</span>
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  requests.map((row) => (
                    <TableRow
                      key={row.id}
                      className="border-b border-[#E2E8F0] text-[13px] hover:bg-[#F8FAFC]"
                    >
                      <TableCell className="px-3 font-medium text-[#1E293B]">
                        {row.entity_name}
                      </TableCell>
                      <TableCell className="px-3 text-[#1E293B]">
                        {row.requestor_name}
                      </TableCell>
                      <TableCell className="px-3 text-[#475569]">
                        {row.requestor_email}
                      </TableCell>
                      <TableCell className="px-3 text-[#334155]">
                        {row.division_name}
                      </TableCell>
                      <TableCell className="px-3 tabular-nums text-[#334155]">
                        {formatDateDDMMYYYY(row.request_date)}
                      </TableCell>
                      <TableCell className="px-3 text-[#475569]">
                        {row.superior_email}
                      </TableCell>
                      <TableCell className="px-3 text-center font-medium tabular-nums text-[#1E293B]">
                        {row.total_doc}
                      </TableCell>
                      <TableCell className="px-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge status={row.status} />
                          {row.has_not_returned && (
                            <StatusBadge status="Not Returned" />
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="px-3 tabular-nums text-[#475569]">
                        {formatDateTimeDDMMYYYY(row.updated_at)}
                      </TableCell>
                      <TableCell className="px-3 text-center">
                        <Link
                          href={`/lending/${row.id}`}
                          aria-label={`View detail for ${row.request_number}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#6F674C] transition-colors hover:bg-[#F4F3EE] hover:text-[#7A322E]"
                        >
                          <Eye className="h-4 w-4" />
                        </Link>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
