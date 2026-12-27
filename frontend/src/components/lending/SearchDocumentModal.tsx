"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ChevronLeft,
  ChevronRight,
  FileSearch,
  RotateCcw,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { cn } from "@/lib/utils";
import type { Document, PaginatedDocumentsResponse, Pagination } from "@/types";

interface SearchDocumentModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  alreadySelectedIds: number[];
  onSelectDocuments: (docs: Document[]) => void;
}

function SearchDocumentModalBody({
  onOpenChange,
  alreadySelectedIds,
  onSelectDocuments,
}: Omit<SearchDocumentModalProps, "open">) {
  const [searchInput, setSearchInput] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [pagination, setPagination] = useState<Pagination>({
    page: 1,
    limit: 10,
    total: 0,
    total_pages: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedMap, setSelectedMap] = useState<Record<number, Document>>({});

  const alreadySelectedSet = useMemo(
    () => new Set(alreadySelectedIds),
    [alreadySelectedIds]
  );

  const loadDocuments = useCallback(
    async (queryText: string, pageNum: number, pageLimit: number) => {
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const params = new URLSearchParams({
          search: queryText,
          page: String(pageNum),
          limit: String(pageLimit),
        });
        const response = await api.get<PaginatedDocumentsResponse>(
          `/documents?${params.toString()}`
        );
        setDocuments(response.data ?? []);
        setPagination(
          response.pagination ?? {
            page: pageNum,
            limit: pageLimit,
            total: 0,
            total_pages: 0,
          }
        );
      } catch (error) {
        if (error instanceof ApiError) {
          setErrorMessage(error.message);
        } else {
          setErrorMessage("Failed to load documents.");
        }
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({
      search: "",
      page: "1",
      limit: "10",
    });

    api
      .get<PaginatedDocumentsResponse>(`/documents?${params.toString()}`)
      .then((response) => {
        if (!active) return;
        setDocuments(response.data ?? []);
        setPagination(
          response.pagination ?? {
            page: 1,
            limit: 10,
            total: 0,
            total_pages: 0,
          }
        );
        setErrorMessage(null);
      })
      .catch((error) => {
        if (!active) return;
        if (error instanceof ApiError) {
          setErrorMessage(error.message);
        } else {
          setErrorMessage("Failed to load documents.");
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  function handleSearchSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = searchInput.trim();
    setActiveQuery(trimmed);
    setPage(1);
    void loadDocuments(trimmed, 1, limit);
  }

  function handleResetSearch() {
    setSearchInput("");
    setActiveQuery("");
    setPage(1);
    void loadDocuments("", 1, limit);
  }

  function handlePageChange(nextPage: number) {
    if (
      nextPage < 1 ||
      (pagination.total_pages > 0 && nextPage > pagination.total_pages)
    ) {
      return;
    }
    setPage(nextPage);
    void loadDocuments(activeQuery, nextPage, limit);
  }

  function handleLimitChange(value: string) {
    const nextLimit = Number(value) || 10;
    setLimit(nextLimit);
    setPage(1);
    void loadDocuments(activeQuery, 1, nextLimit);
  }

  function toggleDocument(doc: Document) {
    if (alreadySelectedSet.has(doc.id)) return;
    setSelectedMap((prev) => {
      const next = { ...prev };
      if (next[doc.id]) {
        delete next[doc.id];
      } else {
        next[doc.id] = doc;
      }
      return next;
    });
  }

  function handleConfirmSelect() {
    const selectedDocs = Object.values(selectedMap);
    if (selectedDocs.length === 0) {
      onOpenChange(false);
      return;
    }
    onSelectDocuments(selectedDocs);
    onOpenChange(false);
  }

  const selectedCount = Object.keys(selectedMap).length;
  const total = pagination.total ?? 0;
  const startRange = total === 0 ? 0 : (page - 1) * limit + 1;
  const endRange = Math.min(page * limit, total);

  return (
    <>
      <DialogHeader>
        <DialogTitle className="text-[16px] font-bold text-[#1E293B]">
          Search Document
        </DialogTitle>
        <DialogDescription className="sr-only">
          Search and select one or more documents to add to your lending request.
        </DialogDescription>
      </DialogHeader>

      {/* Search Bar */}
      <form
        onSubmit={handleSearchSubmit}
        className="flex items-center gap-2.5"
      >
        <div className="relative flex-1">
          <Input
            type="text"
            placeholder="Search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="h-10 rounded-md border-[#CBD5E1] bg-white px-3.5 text-sm text-[#1E293B] shadow-xs placeholder:text-[#94A3B8] focus-visible:border-[#8E8563] focus-visible:ring-[#8E8563]/20"
          />
        </div>
        <Button
          type="submit"
          variant="outline"
          className="h-10 cursor-pointer gap-2 rounded-md border-[#8E8563] bg-white px-4 text-sm font-medium text-[#6F674C] shadow-xs hover:bg-[#F4F3EE] hover:text-[#6F674C]"
        >
          <Search className="h-4 w-4" />
          <span>Search</span>
        </Button>
      </form>

      {/* Document Table */}
      <div className="max-h-[380px] overflow-auto rounded-md border border-[#E2E8F0]">
        <Table>
          <TableHeader className="sticky top-0 z-10 bg-[#F8FAFC]">
            <TableRow className="border-b border-[#E2E8F0] hover:bg-[#F8FAFC]">
              <TableHead className="w-12 px-3 text-center">
                <span className="sr-only">Select</span>
              </TableHead>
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
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              [0, 1, 2, 3, 4, 5].map((rowIdx) => (
                <TableRow key={rowIdx} className="border-b border-[#E2E8F0]">
                  <TableCell className="px-3 py-3 text-center">
                    <Skeleton className="mx-auto h-4 w-4 rounded-[4px]" />
                  </TableCell>
                  <TableCell className="px-3 py-3">
                    <Skeleton className="h-4 w-28" />
                  </TableCell>
                  <TableCell className="px-3 py-3">
                    <Skeleton className="h-4 w-24" />
                  </TableCell>
                  <TableCell className="px-3 py-3">
                    <Skeleton className="h-4 w-48" />
                  </TableCell>
                  <TableCell className="px-3 py-3">
                    <Skeleton className="h-4 w-32" />
                  </TableCell>
                </TableRow>
              ))
            ) : errorMessage ? (
              <TableRow>
                <TableCell colSpan={5} className="h-36 text-center">
                  <div className="flex flex-col items-center gap-2">
                    <p className="text-sm font-medium text-[#DC2626]">
                      {errorMessage}
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        void loadDocuments(activeQuery, page, limit)
                      }
                      className="cursor-pointer border-[#8E8563] text-[#6F674C] hover:bg-[#F4F3EE]"
                    >
                      Retry
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ) : documents.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="h-44 text-center">
                  <div className="flex flex-col items-center justify-center gap-2 px-4">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#EDF1F5] text-[#64748B]">
                      <FileSearch className="h-5 w-5" />
                    </div>
                    <p className="text-sm font-semibold text-[#1E293B]">
                      No documents found
                    </p>
                    <p className="text-xs text-[#64748B]">
                      {activeQuery
                        ? "No master documents match your search keyword."
                        : "No master documents available."}
                    </p>
                    {activeQuery && (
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
              documents.map((doc) => {
                const isAlreadyInForm = alreadySelectedSet.has(doc.id);
                const isOriginalInUse =
                  doc.is_available === false || doc.original_in_use === true;
                const isChecked =
                  isAlreadyInForm || Boolean(selectedMap[doc.id]);

                return (
                  <TableRow
                    key={doc.id}
                    onClick={() => toggleDocument(doc)}
                    className={cn(
                      "border-b border-[#E2E8F0] text-[13px] transition-colors",
                      isAlreadyInForm
                        ? "cursor-not-allowed bg-[#F8FAFC] opacity-60"
                        : "cursor-pointer hover:bg-[#F4F6F9]",
                      !isAlreadyInForm &&
                        isChecked &&
                        "bg-[#EBF0F5] hover:bg-[#EBF0F5]"
                    )}
                  >
                    <TableCell
                      className="px-3 text-center"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Checkbox
                        checked={isChecked}
                        disabled={isAlreadyInForm}
                        onCheckedChange={() => toggleDocument(doc)}
                        aria-label={`Select ${doc.certificate_no}`}
                        className="mx-auto border-[#CBD5E1] data-checked:border-[#8E8563] data-checked:bg-[#8E8563] data-checked:text-white"
                      />
                    </TableCell>
                    <TableCell className="px-3 font-medium text-[#1E293B]">
                      {doc.certificate_no}
                    </TableCell>
                    <TableCell className="px-3 text-[#334155]">
                      {doc.desa}
                    </TableCell>
                    <TableCell className="px-3 text-[#1E293B]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span>{doc.document_name}</span>
                        {isOriginalInUse && (
                          <span className="inline-flex items-center rounded-full border border-[#FDE68A] bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-semibold text-[#B45309]">
                            Original In Use
                          </span>
                        )}
                        {isAlreadyInForm && (
                          <span className="rounded bg-[#E5ECF2] px-1.5 py-0.5 text-[10px] font-medium text-[#64748B]">
                            Added
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="px-3 text-[#334155]">
                      {doc.company_name}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* Footer Controls */}
      <div className="flex flex-col-reverse items-center justify-between gap-4 pt-1 sm:flex-row">
        <div className="flex w-full items-center gap-2.5 sm:w-auto">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="h-9 cursor-pointer rounded-md border-[#8E8563] bg-white px-5 text-sm font-medium text-[#6F674C] hover:bg-[#F4F3EE] hover:text-[#6F674C]"
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleConfirmSelect}
            disabled={selectedCount === 0}
            className="h-9 cursor-pointer rounded-md bg-[#8E8563] px-5 text-sm font-medium text-white hover:bg-[#7A7253] disabled:opacity-50"
          >
            Select{selectedCount > 0 ? ` (${selectedCount})` : ""}
          </Button>
        </div>

        <div className="flex w-full flex-wrap items-center justify-end gap-4 text-xs text-[#475569] sm:w-auto">
          <div className="flex items-center gap-2">
            <span>Rows per page:</span>
            <Select value={String(limit)} onValueChange={handleLimitChange}>
              <SelectTrigger className="h-8 w-[68px] border-[#CBD5E1] bg-white text-xs text-[#1E293B]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="10">10</SelectItem>
                <SelectItem value="25">25</SelectItem>
                <SelectItem value="50">50</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <span className="tabular-nums">
            {startRange}-{endRange} of {total}
          </span>

          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => handlePageChange(page - 1)}
              disabled={page <= 1 || isLoading}
              aria-label="Previous page"
              className="cursor-pointer text-[#475569] hover:bg-[#F1F5F9]"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => handlePageChange(page + 1)}
              disabled={
                page >= (pagination.total_pages || 1) ||
                pagination.total_pages === 0 ||
                isLoading
              }
              aria-label="Next page"
              className="cursor-pointer text-[#475569] hover:bg-[#F1F5F9]"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}

export function SearchDocumentModal({
  open,
  onOpenChange,
  alreadySelectedIds,
  onSelectDocuments,
}: SearchDocumentModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={true}
        className="w-full max-w-[920px] gap-5 p-6 sm:max-w-[920px]"
      >
        {open && (
          <SearchDocumentModalBody
            onOpenChange={onOpenChange}
            alreadySelectedIds={alreadySelectedIds}
            onSelectDocuments={onSelectDocuments}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
