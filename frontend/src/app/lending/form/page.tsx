"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Calendar as CalendarIcon,
  FileText,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/AppShell";
import { SearchDocumentModal } from "@/components/lending/SearchDocumentModal";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAuth } from "@/context/AuthContext";
import { api, ApiError } from "@/lib/api";
import {
  formatDateDDMMYYYY,
  formatDateISO,
  parseISODate,
} from "@/lib/format";
import { triggerNotificationsRefresh } from "@/lib/notifications";
import { cn } from "@/lib/utils";
import type {
  Division,
  Document,
  DocumentCategory,
  Entity,
  RequestPurpose,
  RequestType,
  SuperiorOption,
} from "@/types";

interface SelectedDocumentRow {
  document: Document;
  request_type: RequestType | "";
  document_category: DocumentCategory | "";
  request_purpose: RequestPurpose | "";
  other_purpose: string;
  return_date: string; // YYYY-MM-DD
}

interface ValidationErrors {
  entityId?: string;
  divisionId?: string;
  superiorId?: string;
  itemsCount?: string;
  rows: Record<
    number,
    {
      request_type?: boolean;
      document_category?: boolean;
      original_in_use?: boolean;
      request_purpose?: boolean;
      other_purpose?: boolean;
      return_date?: string;
    }
  >;
}

const REQUEST_TYPES: RequestType[] = ["Peminjaman", "Pengeluaran"];
const DOCUMENT_CATEGORIES: DocumentCategory[] = [
  "Sertifikat Asli",
  "Fotocopy",
];
const REQUEST_PURPOSES: RequestPurpose[] = [
  "AJB",
  "Pemecahan Sertipikat",
  "Penggabungan Sertipikat",
  "Pemecahan PBB",
  "Jaminan",
  "Other",
];

export default function LendingFormPage() {
  const router = useRouter();
  const { user } = useAuth();

  const [entities, setEntities] = useState<Entity[]>([]);
  const [divisions, setDivisions] = useState<Division[]>([]);
  const [superiors, setSuperiors] = useState<SuperiorOption[]>([]);
  const [isLoadingMaster, setIsLoadingMaster] = useState(true);
  const [masterError, setMasterError] = useState<string | null>(null);

  const [entityId, setEntityId] = useState<string>("");
  const [divisionId, setDivisionId] = useState<string>("");
  const [superiorId, setSuperiorId] = useState<string>("");
  const [selectedItems, setSelectedItems] = useState<SelectedDocumentRow[]>([]);
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);

  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isSuccessOpen, setIsSuccessOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [todayFormatted, setTodayFormatted] = useState<string>("");
  const [todayISO, setTodayISO] = useState<string>("");
  const todayDate = useMemo(() => parseISODate(todayISO), [todayISO]);

  const loadMasterData = useCallback(async () => {
    setIsLoadingMaster(true);
    setMasterError(null);
    try {
      const [entRes, divRes, supRes] = await Promise.all([
        api.get<{ data: Entity[] }>("/master/entities"),
        api.get<{ data: Division[] }>("/master/divisions"),
        api.get<{ data: SuperiorOption[] }>("/master/superiors"),
      ]);
      setEntities(entRes.data ?? []);
      setDivisions(divRes.data ?? []);
      setSuperiors(supRes.data ?? []);
    } catch (error) {
      if (error instanceof ApiError) {
        setMasterError(error.message);
      } else {
        setMasterError("Failed to load master dropdown options.");
      }
    } finally {
      setIsLoadingMaster(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    Promise.resolve().then(() => {
      if (active) {
        const now = new Date();
        setTodayFormatted(formatDateDDMMYYYY(now));
        setTodayISO(formatDateISO(now));
      }
    });

    Promise.all([
      api.get<{ data: Entity[] }>("/master/entities"),
      api.get<{ data: Division[] }>("/master/divisions"),
      api.get<{ data: SuperiorOption[] }>("/master/superiors"),
    ])
      .then(([entRes, divRes, supRes]) => {
        if (!active) return;
        setEntities(entRes.data ?? []);
        setDivisions(divRes.data ?? []);
        setSuperiors(supRes.data ?? []);
        setMasterError(null);
      })
      .catch((error) => {
        if (!active) return;
        if (error instanceof ApiError) {
          setMasterError(error.message);
        } else {
          setMasterError("Failed to load master dropdown options.");
        }
      })
      .finally(() => {
        if (active) setIsLoadingMaster(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const alreadySelectedIds = useMemo(
    () => selectedItems.map((item) => item.document.id),
    [selectedItems]
  );

  function handleSelectDocuments(docs: Document[]) {
    setSelectedItems((prev) => {
      const existingIds = new Set(prev.map((row) => row.document.id));
      const additions: SelectedDocumentRow[] = docs
        .filter((doc) => !existingIds.has(doc.id))
        .map((doc) => {
          const isOriginalInUse =
            doc.is_available === false || doc.original_in_use === true;
          return {
            document: doc,
            request_type: "Peminjaman",
            document_category: isOriginalInUse ? "Fotocopy" : "Sertifikat Asli",
            request_purpose: "AJB",
            other_purpose: "",
            return_date: "",
          };
        });
      return [...prev, ...additions];
    });
  }

  function updateRow(index: number, patch: Partial<SelectedDocumentRow>) {
    setSelectedItems((prev) =>
      prev.map((row, idx) => {
        if (idx !== index) return row;
        const next: SelectedDocumentRow = { ...row, ...patch };
        // Business rule: Fotocopy has no return_date
        if (patch.document_category === "Fotocopy") {
          next.return_date = "";
        }
        // Clear other_purpose when switching away from Other
        if (patch.request_purpose && patch.request_purpose !== "Other") {
          next.other_purpose = "";
        }
        return next;
      })
    );
  }

  function removeRow(index: number) {
    setSelectedItems((prev) => prev.filter((_, idx) => idx !== index));
  }

  const validationErrors = useMemo<ValidationErrors>(() => {
    const errors: ValidationErrors = { rows: {} };
    if (!entityId) errors.entityId = "Required";
    if (!divisionId) errors.divisionId = "Required";
    if (!superiorId) errors.superiorId = "Required";
    if (selectedItems.length === 0) {
      errors.itemsCount = "There must be at least one document in the request";
    }

    selectedItems.forEach((row, index) => {
      const rowErr: ValidationErrors["rows"][number] = {};
      if (!row.request_type) rowErr.request_type = true;
      if (!row.document_category) rowErr.document_category = true;
      const isOriginalInUse =
        row.document.is_available === false ||
        row.document.original_in_use === true;
      if (row.document_category === "Sertifikat Asli" && isOriginalInUse) {
        rowErr.original_in_use = true;
      }
      if (!row.request_purpose) rowErr.request_purpose = true;
      if (row.request_purpose === "Other" && !row.other_purpose.trim()) {
        rowErr.other_purpose = true;
      }
      if (row.document_category === "Sertifikat Asli") {
        if (!row.return_date.trim()) {
          rowErr.return_date = "Required";
        } else if (todayISO && row.return_date < todayISO) {
          rowErr.return_date = "Return date cannot be in the past";
        }
      }
      if (Object.keys(rowErr).length > 0) {
        errors.rows[index] = rowErr;
      }
    });

    return errors;
  }, [entityId, divisionId, superiorId, selectedItems, todayISO]);

  const isFormValid = useMemo(() => {
    return (
      !validationErrors.entityId &&
      !validationErrors.divisionId &&
      !validationErrors.superiorId &&
      !validationErrors.itemsCount &&
      Object.keys(validationErrors.rows).length === 0
    );
  }, [validationErrors]);

  function handleOpenSubmitConfirm() {
    setHasAttemptedSubmit(true);
    if (!isFormValid) {
      toast.error("Please complete all required fields before submitting.");
      return;
    }
    setIsConfirmOpen(true);
  }

  async function handleConfirmSubmit() {
    if (!isFormValid || isSubmitting) return;

    setIsSubmitting(true);
    try {
      const payload = {
        entity_id: Number(entityId),
        division_id: Number(divisionId),
        superior_id: Number(superiorId),
        items: selectedItems.map((row) => ({
          document_id: row.document.id,
          request_type: row.request_type,
          document_category: row.document_category,
          request_purpose: row.request_purpose,
          other_purpose:
            row.request_purpose === "Other" ? row.other_purpose.trim() : null,
          return_date:
            row.document_category === "Fotocopy" ? null : row.return_date,
        })),
      };

      await api.post("/lending-requests", payload);
      triggerNotificationsRefresh();
      setIsConfirmOpen(false);
      setIsSuccessOpen(true);
    } catch (error) {
      setIsConfirmOpen(false);
      if (error instanceof ApiError) {
        toast.error(error.message);
      } else {
        toast.error("Failed to submit document lending request.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleSuccessOk() {
    setIsSuccessOpen(false);
    router.push("/lending/list");
  }

  return (
    <AppShell allowedRoles={["requestor"]}>
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-sm">
        {/* Card Header */}
        <div className="border-b border-[#E2E8F0] pb-4">
          <h1 className="text-[18px] font-bold text-[#7A322E]">
            Document Lending Form
          </h1>
        </div>

        {/* Master Data Error Banner */}
        {masterError && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-sm text-[#DC2626]">
            <span>{masterError}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void loadMasterData()}
              className="border-[#8E8563] text-[#6F674C] hover:bg-[#F4F3EE]"
            >
              Retry
            </Button>
          </div>
        )}

        {/* 3-Row Header Form Grid matching Figma */}
        <div className="mt-6 space-y-5">
          {/* Row 1: Entity* (50%) | Tanggal Permohonan* + Divisi Pemohon* (50%) */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-6">
            <div className="space-y-1.5">
              <Label className="text-[13px] font-medium text-[#64748B]">
                Entity*
              </Label>
              <Select
                value={entityId || undefined}
                onValueChange={setEntityId}
                disabled={isLoadingMaster}
              >
                <SelectTrigger
                  aria-invalid={
                    hasAttemptedSubmit && Boolean(validationErrors.entityId)
                  }
                  className={cn(
                    "h-10 w-full rounded-md border-[#CBD5E1] bg-white text-sm text-[#1E293B] shadow-sm focus-visible:border-[#8E8563] focus-visible:ring-[#8E8563]/20",
                    hasAttemptedSubmit &&
                      validationErrors.entityId &&
                      "border-[#EF0000]"
                  )}
                >
                  <SelectValue
                    placeholder={
                      isLoadingMaster ? "Loading entities..." : "Select Entity"
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {entities.map((ent) => (
                    <SelectItem key={ent.id} value={String(ent.id)}>
                      {ent.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {hasAttemptedSubmit && validationErrors.entityId && (
                <p className="text-xs font-medium text-[#EF0000]">
                  {validationErrors.entityId}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-[13px] font-medium text-[#64748B]">
                  Tanggal Permohonan*
                </Label>
                <div className="relative">
                  <Input
                    readOnly
                    value={todayFormatted}
                    className="lendcore-readonly h-10 rounded-md pr-9 text-sm"
                  />
                  <CalendarIcon className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-[13px] font-medium text-[#64748B]">
                  Divisi Pemohon*
                </Label>
                <Select
                  value={divisionId || undefined}
                  onValueChange={setDivisionId}
                  disabled={isLoadingMaster}
                >
                  <SelectTrigger
                    aria-invalid={
                      hasAttemptedSubmit && Boolean(validationErrors.divisionId)
                    }
                    className={cn(
                      "h-10 w-full rounded-md border-[#CBD5E1] bg-white text-sm text-[#1E293B] shadow-sm focus-visible:border-[#8E8563] focus-visible:ring-[#8E8563]/20",
                      hasAttemptedSubmit &&
                        validationErrors.divisionId &&
                        "border-[#EF0000]"
                    )}
                  >
                    <SelectValue
                      placeholder={
                        isLoadingMaster ? "Loading..." : "Select Division"
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {divisions.map((div) => (
                      <SelectItem key={div.id} value={String(div.id)}>
                        {div.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {hasAttemptedSubmit && validationErrors.divisionId && (
                  <p className="text-xs font-medium text-[#EF0000]">
                    {validationErrors.divisionId}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Row 2: Nama Pemohon* (50%) | Email Pemohon* (50%) */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-6">
            <div className="space-y-1.5">
              <Label className="text-[13px] font-medium text-[#64748B]">
                Nama Pemohon*
              </Label>
              <Input
                readOnly
                value={user?.full_name ?? ""}
                className="lendcore-readonly h-10 rounded-md text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-[13px] font-medium text-[#64748B]">
                Email Pemohon*
              </Label>
              <Input
                readOnly
                value={user?.email ?? ""}
                className="lendcore-readonly h-10 rounded-md text-sm"
              />
            </div>
          </div>

          {/* Row 3: Username* (50%) | Email Superior* (50%) */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-6">
            <div className="space-y-1.5">
              <Label className="text-[13px] font-medium text-[#64748B]">
                Username*
              </Label>
              <Input
                readOnly
                value={user?.username ?? ""}
                className="lendcore-readonly h-10 rounded-md text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-[13px] font-medium text-[#64748B]">
                Email Superior*
              </Label>
              <Select
                value={superiorId || undefined}
                onValueChange={setSuperiorId}
                disabled={isLoadingMaster}
              >
                <SelectTrigger
                  aria-invalid={
                    hasAttemptedSubmit && Boolean(validationErrors.superiorId)
                  }
                  className={cn(
                    "h-10 w-full rounded-md border-[#CBD5E1] bg-white text-sm text-[#1E293B] shadow-sm focus-visible:border-[#8E8563] focus-visible:ring-[#8E8563]/20",
                    hasAttemptedSubmit &&
                      validationErrors.superiorId &&
                      "border-[#EF0000]"
                  )}
                >
                  <SelectValue
                    placeholder={
                      isLoadingMaster
                        ? "Loading superiors..."
                        : "Select Superior Email"
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {superiors.map((sup) => (
                    <SelectItem key={sup.id} value={String(sup.id)}>
                      {sup.email} ({sup.full_name})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {hasAttemptedSubmit && validationErrors.superiorId && (
                <p className="text-xs font-medium text-[#EF0000]">
                  {validationErrors.superiorId}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Selected Document* Section */}
        <div className="mt-7">
          <Label className="text-[13px] font-medium text-[#64748B]">
            Selected Document*
          </Label>

          {selectedItems.length === 0 ? (
            <div className="mt-3">
              <div className="border-b border-[#E2E8F0] pb-3.5">
                <p className="text-sm font-bold text-[#EF0000]">
                  There must be at least one document in the request
                </p>
              </div>
              <div className="mt-4 flex justify-center">
                <button
                  type="button"
                  onClick={() => setIsSearchOpen(true)}
                  className="inline-flex cursor-pointer items-center gap-1 text-sm font-semibold text-[#6F674C] transition-colors hover:text-[#7A7253]"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add Document</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-3">
              <div className="overflow-x-auto rounded-md border border-[#E2E8F0]">
                <Table>
                  <TableHeader className="bg-[#F8FAFC]">
                    <TableRow className="border-b border-[#E2E8F0] hover:bg-[#F8FAFC]">
                      <TableHead className="w-10 px-3 text-xs font-semibold text-[#334155]">
                        #
                      </TableHead>
                      <TableHead className="px-3 text-xs font-semibold text-[#334155]">
                        Certificate No
                      </TableHead>
                      <TableHead className="px-3 text-xs font-semibold text-[#334155]">
                        Document Name
                      </TableHead>
                      <TableHead className="px-3 text-xs font-semibold text-[#334155]">
                        Company Name
                      </TableHead>
                      <TableHead className="min-w-[155px] px-3 text-xs font-semibold text-[#334155]">
                        Jenis Permohonan*
                      </TableHead>
                      <TableHead className="min-w-[165px] px-3 text-xs font-semibold text-[#334155]">
                        Document Category*
                      </TableHead>
                      <TableHead className="min-w-[195px] px-3 text-xs font-semibold text-[#334155]">
                        Request Purpose*
                      </TableHead>
                      <TableHead className="min-w-[165px] px-3 text-xs font-semibold text-[#334155]">
                        Return Date
                      </TableHead>
                      <TableHead className="w-12 px-3 text-center text-xs font-semibold text-[#334155]">
                        <span className="sr-only">Delete</span>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {selectedItems.map((row, idx) => {
                      const rowError = validationErrors.rows[idx] ?? {};
                      const isOriginalInUse =
                        row.document.is_available === false ||
                        row.document.original_in_use === true;
                      const isFotocopy = row.document_category === "Fotocopy";
                      const isOtherPurpose = row.request_purpose === "Other";
                      const selectedDate = parseISODate(row.return_date);

                      return (
                        <TableRow
                          key={row.document.id}
                          className="border-b border-[#E2E8F0] align-top text-[13px] hover:bg-[#F8FAFC]/60"
                        >
                          <TableCell className="px-3 py-3 text-[#64748B]">
                            {idx + 1}
                          </TableCell>
                          <TableCell className="px-3 py-3 font-medium text-[#1E293B]">
                            {row.document.certificate_no}
                          </TableCell>
                          <TableCell className="max-w-[220px] px-3 py-3 whitespace-normal text-[#1E293B]">
                            {row.document.document_name}
                          </TableCell>
                          <TableCell className="max-w-[180px] px-3 py-3 whitespace-normal text-[#334155]">
                            {row.document.company_name}
                          </TableCell>

                          {/* Jenis Permohonan* */}
                          <TableCell className="px-3 py-2.5">
                            <Select
                              value={row.request_type || undefined}
                              onValueChange={(val) =>
                                updateRow(idx, {
                                  request_type: val as RequestType,
                                })
                              }
                            >
                              <SelectTrigger
                                className={cn(
                                  "h-9 w-full rounded-md border-[#CBD5E1] bg-white text-[13px] shadow-xs",
                                  hasAttemptedSubmit &&
                                    rowError.request_type &&
                                    "border-[#EF0000]"
                                )}
                              >
                                <SelectValue placeholder="Select type" />
                              </SelectTrigger>
                              <SelectContent>
                                {REQUEST_TYPES.map((t) => (
                                  <SelectItem key={t} value={t}>
                                    {t}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </TableCell>

                          {/* Document Category* */}
                          <TableCell className="px-3 py-2.5">
                            <div className="space-y-1.5">
                              <Select
                                value={row.document_category || undefined}
                                onValueChange={(val) =>
                                  updateRow(idx, {
                                    document_category: val as DocumentCategory,
                                  })
                                }
                              >
                                <SelectTrigger
                                  className={cn(
                                    "h-9 w-full rounded-md border-[#CBD5E1] bg-white text-[13px] shadow-xs",
                                    ((hasAttemptedSubmit &&
                                      rowError.document_category) ||
                                      rowError.original_in_use) &&
                                      "border-[#EF0000]"
                                  )}
                                >
                                  <SelectValue placeholder="Select category" />
                                </SelectTrigger>
                                <SelectContent>
                                  {DOCUMENT_CATEGORIES.map((c) => (
                                    <SelectItem
                                      key={c}
                                      value={c}
                                      disabled={
                                        c === "Sertifikat Asli" &&
                                        isOriginalInUse
                                      }
                                    >
                                      {c}
                                      {c === "Sertifikat Asli" &&
                                      isOriginalInUse
                                        ? " (In Use)"
                                        : ""}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              {isOriginalInUse && (
                                <p className="text-[11px] font-medium text-[#B45309]">
                                  Original In Use — only Fotocopy available
                                </p>
                              )}
                            </div>
                          </TableCell>

                          {/* Request Purpose* + Conditional Other Purpose */}
                          <TableCell className="px-3 py-2.5">
                            <div className="space-y-1.5">
                              <Select
                                value={row.request_purpose || undefined}
                                onValueChange={(val) =>
                                  updateRow(idx, {
                                    request_purpose: val as RequestPurpose,
                                  })
                                }
                              >
                                <SelectTrigger
                                  className={cn(
                                    "h-9 w-full rounded-md border-[#CBD5E1] bg-white text-[13px] shadow-xs",
                                    hasAttemptedSubmit &&
                                      rowError.request_purpose &&
                                      "border-[#EF0000]"
                                  )}
                                >
                                  <SelectValue placeholder="Select purpose" />
                                </SelectTrigger>
                                <SelectContent>
                                  {REQUEST_PURPOSES.map((p) => (
                                    <SelectItem key={p} value={p}>
                                      {p}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>

                              {isOtherPurpose && (
                                <div>
                                  <Input
                                    type="text"
                                    placeholder="Other Purpose"
                                    value={row.other_purpose}
                                    onChange={(e) =>
                                      updateRow(idx, {
                                        other_purpose: e.target.value,
                                      })
                                    }
                                    className="h-9 rounded-md border-[#EF0000] bg-white px-2.5 text-[13px] text-[#1E293B] shadow-xs focus-visible:border-[#EF0000] focus-visible:ring-[#EF0000]/20"
                                  />
                                  <p className="mt-1 text-[11px] font-medium text-[#EF0000]">
                                    Required
                                  </p>
                                </div>
                              )}
                            </div>
                          </TableCell>

                          {/* Return Date (Hidden when Fotocopy) */}
                          <TableCell className="px-3 py-2.5">
                            {isFotocopy ? (
                              <span className="inline-block py-2 text-xs text-[#94A3B8]">
                                -
                              </span>
                            ) : (
                              <div>
                                <Popover>
                                  <PopoverTrigger asChild>
                                    <button
                                      type="button"
                                      className={cn(
                                        "flex h-9 w-full cursor-pointer items-center justify-between rounded-md border border-[#CBD5E1] bg-white px-2.5 text-left text-[13px] shadow-xs transition-colors hover:border-[#8E8563]",
                                        !row.return_date && "text-[#94A3B8]",
                                        hasAttemptedSubmit &&
                                          rowError.return_date &&
                                          "border-[#EF0000]"
                                      )}
                                    >
                                      <span>
                                        {row.return_date
                                          ? formatDateDDMMYYYY(row.return_date)
                                          : "DD/MM/YYYY"}
                                      </span>
                                      <CalendarIcon className="h-4 w-4 text-[#64748B]" />
                                    </button>
                                  </PopoverTrigger>
                                  <PopoverContent
                                    align="start"
                                    className="w-auto p-2"
                                  >
                                    <Calendar
                                      mode="single"
                                      selected={selectedDate}
                                      disabled={
                                        todayDate
                                          ? { before: todayDate }
                                          : undefined
                                      }
                                      onSelect={(date) => {
                                        if (date) {
                                          updateRow(idx, {
                                            return_date: formatDateISO(date),
                                          });
                                        }
                                      }}
                                    />
                                  </PopoverContent>
                                </Popover>
                                {hasAttemptedSubmit && rowError.return_date && (
                                  <p className="mt-1 text-[11px] font-medium text-[#EF0000]">
                                    {rowError.return_date}
                                  </p>
                                )}
                              </div>
                            )}
                          </TableCell>

                          {/* Delete Row */}
                          <TableCell className="px-3 py-2.5 text-center">
                            <button
                              type="button"
                              onClick={() => removeRow(idx)}
                              aria-label={`Remove ${row.document.certificate_no}`}
                              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-[#EF0000] transition-colors hover:bg-[#FEE2E2]"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Centered +Add Document link below table */}
              <div className="mt-4 flex justify-center">
                <button
                  type="button"
                  onClick={() => setIsSearchOpen(true)}
                  className="inline-flex cursor-pointer items-center gap-1 text-sm font-semibold text-[#6F674C] transition-colors hover:text-[#7A7253]"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add Document</span>
                </button>
              </div>
            </div>
          )}

          {/* Bottom-Right Submit Button */}
          <div className="mt-6 flex justify-end">
            <Button
              type="button"
              disabled={isSubmitting || isLoadingMaster}
              onClick={handleOpenSubmitConfirm}
              className="h-10 cursor-pointer gap-2 rounded-md bg-[#8E8563] px-5 text-sm font-medium text-white shadow-xs hover:bg-[#7A7253] disabled:opacity-60"
            >
              <FileText className="h-4 w-4" />
              <span>Submit</span>
            </Button>
          </div>
        </div>
      </section>

      {/* Search Document Modal */}
      <SearchDocumentModal
        open={isSearchOpen}
        onOpenChange={setIsSearchOpen}
        alreadySelectedIds={alreadySelectedIds}
        onSelectDocuments={handleSelectDocuments}
      />

      {/* Submit Confirmation Modal */}
      <Dialog
        open={isConfirmOpen}
        onOpenChange={(open) => {
          if (!isSubmitting) {
            setIsConfirmOpen(open);
          }
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="sm:max-w-[420px] p-6"
        >
          <DialogHeader>
            <DialogTitle className="text-[16px] font-bold text-[#1E293B]">
              Submit
            </DialogTitle>
            <DialogDescription className="pt-1 text-sm text-[#475569]">
              Are you sure the data entered is correct?
            </DialogDescription>
          </DialogHeader>
          <div className="mt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setIsConfirmOpen(false)}
              className="cursor-pointer px-4 py-2 text-sm font-bold text-[#EF0000] transition-opacity hover:opacity-80 disabled:opacity-50"
            >
              No
            </button>
            <Button
              type="button"
              disabled={isSubmitting}
              onClick={() => void handleConfirmSubmit()}
              className="h-9 cursor-pointer rounded-md bg-[#8E8563] px-5 text-sm font-medium text-white hover:bg-[#7A7253] disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                  Submitting...
                </>
              ) : (
                "Yes"
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Success Modal */}
      <Dialog
        open={isSuccessOpen}
        onOpenChange={(open) => {
          if (!open) handleSuccessOk();
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="sm:max-w-[420px] p-6"
        >
          <DialogHeader>
            <DialogTitle className="text-[16px] font-bold text-[#1E293B]">
              Success
            </DialogTitle>
            <DialogDescription className="pt-1 text-sm text-[#475569]">
              Document lending submitted successfully.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-2 flex items-center justify-end">
            <Button
              type="button"
              onClick={handleSuccessOk}
              className="h-9 cursor-pointer rounded-md bg-[#8E8563] px-5 text-sm font-medium text-white hover:bg-[#7A7253]"
            >
              Ok
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
