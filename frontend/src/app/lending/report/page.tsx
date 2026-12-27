"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Check,
  Download,
  FileSearch,
  RotateCcw,
  Rows3,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import * as XLSX from "xlsx";
import { AppShell } from "@/components/layout/AppShell";
import { StatusBadge } from "@/components/lending/StatusBadge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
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
import { formatDateDDMMYYYY, formatPurposeDisplay } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { LendingReportRow } from "@/types";

type DensityMode = "compact" | "standard" | "comfortable";

const DENSITY_OPTIONS: {
  value: DensityMode;
  label: string;
  cellClass: string;
}[] = [
  { value: "compact", label: "Compact", cellClass: "py-1.5 px-3" },
  { value: "standard", label: "Standard", cellClass: "py-2.5 px-3" },
  { value: "comfortable", label: "Comfortable", cellClass: "py-4 px-3" },
];

export default function LendingReportPage() {
  const [density, setDensity] = useState<DensityMode>("standard");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  const [rows, setRows] = useState<LendingReportRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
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

  const fetchReport = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const params = new URLSearchParams();
      if (debouncedSearch) {
        params.set("search", debouncedSearch);
      }
      const query = params.toString();
      const response = await api.get<{ data: LendingReportRow[] }>(
        `/reports/lending${query ? `?${query}` : ""}`
      );
      setRows(response.data ?? []);
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : "Failed to load document lending report.";
      setErrorMessage(message);
      toast.error(message);
    } finally {
      setIsLoading(false);
    }
  }, [debouncedSearch]);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (debouncedSearch) {
      params.set("search", debouncedSearch);
    }
    const query = params.toString();

    api
      .get<{ data: LendingReportRow[] }>(
        `/reports/lending${query ? `?${query}` : ""}`
      )
      .then((response) => {
        if (!active) return;
        setRows(response.data ?? []);
        setErrorMessage(null);
      })
      .catch((error) => {
        if (!active) return;
        const message =
          error instanceof ApiError
            ? error.message
            : "Failed to load document lending report.";
        setErrorMessage(message);
        toast.error(message);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [debouncedSearch]);

  function handleSearchSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = searchInput.trim();
    if (trimmed !== debouncedSearch) {
      setIsLoading(true);
      setDebouncedSearch(trimmed);
    }
  }

  function handleResetSearch() {
    setSearchInput("");
    if (debouncedSearch !== "") {
      setIsLoading(true);
      setDebouncedSearch("");
    }
  }

  function handleExportExcel() {
    if (rows.length === 0) {
      toast.info("No data available to export.");
      return;
    }

    const exportData = rows.map((row) => ({
      "Certificate No": row.certificate_no,
      Desa: row.desa,
      "Document Name": row.document_name,
      "Company Name": row.company_name,
      "Nama Pemohon": row.requestor_name,
      "Request Purpose": formatPurposeDisplay(
        row.request_purpose,
        row.other_purpose
      ),
      "Received Date": formatDateDDMMYYYY(row.received_date),
      "Estimate Return Date": formatDateDDMMYYYY(row.return_date),
      Status: row.item_status,
    }));

    const worksheet = XLSX.utils.json_to_sheet(exportData);
    worksheet["!cols"] = [
      { wch: 18 },
      { wch: 18 },
      { wch: 30 },
      { wch: 24 },
      { wch: 22 },
      { wch: 26 },
      { wch: 16 },
      { wch: 20 },
      { wch: 16 },
    ];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Document Lending Report");

    const now = new Date();
    const dateStamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
    XLSX.writeFile(
      workbook,
      `LendCore-Document-Lending-Report-${dateStamp}.xlsx`
    );
    toast.success("Report exported to Excel.");
  }

  const activeCellClass =
    DENSITY_OPTIONS.find((opt) => opt.value === density)?.cellClass ??
    "py-2.5 px-3";

  return (
    <AppShell>
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-sm">
        {/* Card Header */}
        <div className="border-b border-[#E2E8F0] pb-4">
          <h1 className="text-[18px] font-bold text-[#7A322E]">
            Document Lending Report
          </h1>
        </div>

        {/* Toolbar: Density + Export (left), Search (right) */}
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className="h-9 cursor-pointer gap-2 rounded-md border-[#8E8563] bg-white px-3.5 text-sm font-medium text-[#6F674C] shadow-xs hover:bg-[#F4F3EE] hover:text-[#6F674C]"
                >
                  <Rows3 className="h-4 w-4" />
                  <span>Density</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                className="w-40 border-[#E2E8F0] bg-white p-1 shadow-md"
              >
                {DENSITY_OPTIONS.map((option) => (
                  <DropdownMenuItem
                    key={option.value}
                    onClick={() => setDensity(option.value)}
                    className={cn(
                      "flex cursor-pointer items-center justify-between rounded-md px-2.5 py-2 text-[13px]",
                      density === option.value
                        ? "bg-[#F4F3EE] font-semibold text-[#7A322E]"
                        : "text-[#334155]"
                    )}
                  >
                    <span>{option.label}</span>
                    {density === option.value && (
                      <Check className="h-3.5 w-3.5 text-[#7A322E]" />
                    )}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            <Button
              type="button"
              onClick={handleExportExcel}
              disabled={isLoading || rows.length === 0}
              className="h-9 cursor-pointer gap-2 rounded-md bg-[#8E8563] px-4 text-sm font-medium text-white shadow-xs hover:bg-[#7A7253] disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              <span>Export</span>
            </Button>
          </div>

          <form
            onSubmit={handleSearchSubmit}
            className="relative w-full sm:w-[300px]"
          >
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
            <Input
              type="text"
              placeholder="Search certificate, document, pemohon..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="h-9 rounded-md border-[#CBD5E1] bg-white pl-9 pr-3 text-sm text-[#1E293B] shadow-sm placeholder:text-[#94A3B8] focus-visible:border-[#8E8563] focus-visible:ring-[#8E8563]/20"
            />
          </form>
        </div>

        {/* Report Table */}
        <div className="mt-5 overflow-x-auto rounded-md border border-[#E2E8F0]">
          <Table>
            <TableHeader className="bg-[#F8FAFC]">
              <TableRow className="border-b border-[#E2E8F0] hover:bg-[#F8FAFC]">
                <TableHead className="px-3 text-xs font-semibold text-[#334155]">
                  Certificate No
                </TableHead>
                <TableHead className="px-3 text-xs font-semibold text-[#334155]">
                  Desa
                </TableHead>
                <TableHead className="px-3 text-xs font-semibold text-[#334155]">
                  Document Name
                </TableHead>
                <TableHead className="px-3 text-xs font-semibold text-[#334155]">
                  Company Name
                </TableHead>
                <TableHead className="px-3 text-xs font-semibold text-[#334155]">
                  Nama Pemohon
                </TableHead>
                <TableHead className="px-3 text-xs font-semibold text-[#334155]">
                  Request Purpose
                </TableHead>
                <TableHead className="px-3 text-xs font-semibold text-[#334155]">
                  Received Date
                </TableHead>
                <TableHead className="px-3 text-xs font-semibold text-[#334155]">
                  Estimate Return Date
                </TableHead>
                <TableHead className="px-3 text-xs font-semibold text-[#334155]">
                  Status
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                [0, 1, 2, 3, 4, 5].map((rowIdx) => (
                  <TableRow
                    key={rowIdx}
                    className="border-b border-[#E2E8F0]"
                  >
                    <TableCell className={activeCellClass}>
                      <Skeleton className="h-4 w-28" />
                    </TableCell>
                    <TableCell className={activeCellClass}>
                      <Skeleton className="h-4 w-24" />
                    </TableCell>
                    <TableCell className={activeCellClass}>
                      <Skeleton className="h-4 w-44" />
                    </TableCell>
                    <TableCell className={activeCellClass}>
                      <Skeleton className="h-4 w-32" />
                    </TableCell>
                    <TableCell className={activeCellClass}>
                      <Skeleton className="h-4 w-28" />
                    </TableCell>
                    <TableCell className={activeCellClass}>
                      <Skeleton className="h-4 w-28" />
                    </TableCell>
                    <TableCell className={activeCellClass}>
                      <Skeleton className="h-4 w-24" />
                    </TableCell>
                    <TableCell className={activeCellClass}>
                      <Skeleton className="h-4 w-24" />
                    </TableCell>
                    <TableCell className={activeCellClass}>
                      <Skeleton className="h-5 w-24 rounded-full" />
                    </TableCell>
                  </TableRow>
                ))
              ) : errorMessage ? (
                <TableRow>
                  <TableCell colSpan={9} className="h-44 text-center">
                    <div className="flex flex-col items-center justify-center gap-2.5">
                      <p className="text-sm font-medium text-[#DC2626]">
                        {errorMessage}
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void fetchReport()}
                        className="cursor-pointer border-[#8E8563] text-[#6F674C] hover:bg-[#F4F3EE]"
                      >
                        Retry
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ) : rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="h-52 text-center">
                    <div className="flex flex-col items-center justify-center gap-2 px-4">
                      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#EDF1F5] text-[#64748B]">
                        <FileSearch className="h-5 w-5" />
                      </div>
                      <p className="text-sm font-semibold text-[#1E293B]">
                        No lending report records found
                      </p>
                      <p className="max-w-sm text-xs text-[#64748B]">
                        {debouncedSearch
                          ? "No document records match your search query."
                          : "Document lending report rows will appear here."}
                      </p>
                      {debouncedSearch && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={handleResetSearch}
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
                rows.map((row) => (
                  <TableRow
                    key={row.id}
                    className="border-b border-[#E2E8F0] text-[13px] hover:bg-[#F8FAFC]"
                  >
                    <TableCell
                      className={cn(
                        activeCellClass,
                        "font-medium text-[#1E293B]"
                      )}
                    >
                      {row.certificate_no}
                    </TableCell>
                    <TableCell className={cn(activeCellClass, "text-[#334155]")}>
                      {row.desa}
                    </TableCell>
                    <TableCell
                      className={cn(
                        activeCellClass,
                        "max-w-[240px] whitespace-normal text-[#1E293B]"
                      )}
                    >
                      {row.document_name}
                    </TableCell>
                    <TableCell
                      className={cn(
                        activeCellClass,
                        "max-w-[180px] whitespace-normal text-[#334155]"
                      )}
                    >
                      {row.company_name}
                    </TableCell>
                    <TableCell className={cn(activeCellClass, "text-[#1E293B]")}>
                      {row.requestor_name}
                    </TableCell>
                    <TableCell
                      className={cn(
                        activeCellClass,
                        "max-w-[200px] whitespace-normal text-[#334155]"
                      )}
                    >
                      {formatPurposeDisplay(
                        row.request_purpose,
                        row.other_purpose
                      )}
                    </TableCell>
                    <TableCell
                      className={cn(
                        activeCellClass,
                        "tabular-nums text-[#334155]"
                      )}
                    >
                      {formatDateDDMMYYYY(row.received_date)}
                    </TableCell>
                    <TableCell
                      className={cn(
                        activeCellClass,
                        "tabular-nums text-[#334155]"
                      )}
                    >
                      {formatDateDDMMYYYY(row.return_date)}
                    </TableCell>
                    <TableCell className={activeCellClass}>
                      <StatusBadge status={row.item_status} />
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </section>
    </AppShell>
  );
}
