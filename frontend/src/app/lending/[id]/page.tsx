"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ClipboardList,
  FileSearch,
  Loader2,
  Save,
  ShieldAlert,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/AppShell";
import { ApprovalListModal } from "@/components/lending/ApprovalListModal";
import {
  LendingDetailSkeleton,
  LendingReadOnlyHeader,
} from "@/components/lending/LendingReadOnlyHeader";
import { StatusBadge } from "@/components/lending/StatusBadge";
import { SuperiorMagicReview } from "@/components/lending/SuperiorMagicReview";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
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
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/context/AuthContext";
import { api, ApiError } from "@/lib/api";
import { formatDateDDMMYYYY, formatPurposeDisplay } from "@/lib/format";
import { triggerNotificationsRefresh } from "@/lib/notifications";
import { cn } from "@/lib/utils";
import type {
  ApprovalAction,
  ItemStatus,
  LendingRequestDetailResponse,
} from "@/types";

const CUSTODY_ITEM_STATUS_OPTIONS: { value: ItemStatus; label: string }[] = [
  { value: "Document Ready", label: "Document Ready" },
  { value: "Borrowed", label: "Borrowed" },
  { value: "Returned", label: "Returned" },
  { value: "Not Returned", label: "Not Returned" },
];

function buildItemStatusMap(
  detailData: LendingRequestDetailResponse
): Record<number, ItemStatus> {
  const map: Record<number, ItemStatus> = {};
  for (const item of detailData.items) {
    map[item.id] = item.item_status;
  }
  return map;
}

function AuthenticatedLendingDetail({ requestId }: { requestId: string }) {
  const { user } = useAuth();

  const [detail, setDetail] = useState<LendingRequestDetailResponse | null>(
    null
  );
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);

  const [description, setDescription] = useState("");
  const [descriptionError, setDescriptionError] = useState<string | null>(null);
  const [submittingAction, setSubmittingAction] =
    useState<ApprovalAction | null>(null);
  const isSubmittingAction = submittingAction !== null;

  const [itemStatusMap, setItemStatusMap] = useState<Record<number, ItemStatus>>(
    {}
  );
  const [isSavingStatuses, setIsSavingStatuses] = useState(false);
  const [receivingItemId, setReceivingItemId] = useState<number | null>(null);
  const [isApprovalListOpen, setIsApprovalListOpen] = useState(false);

  const fetchDetail = useCallback(async () => {
    if (!requestId) return;
    setIsLoading(true);
    setErrorMessage(null);
    setErrorStatus(null);
    try {
      const response = await api.get<{ data: LendingRequestDetailResponse }>(
        `/lending-requests/${requestId}`
      );
      setDetail(response.data);
      setItemStatusMap(buildItemStatusMap(response.data));
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorStatus(error.status);
        setErrorMessage(error.message);
      } else {
        setErrorStatus(null);
        setErrorMessage("Failed to load lending request detail.");
      }
    } finally {
      setIsLoading(false);
    }
  }, [requestId]);

  useEffect(() => {
    if (!requestId) return;
    let active = true;

    api
      .get<{ data: LendingRequestDetailResponse }>(
        `/lending-requests/${requestId}`
      )
      .then((response) => {
        if (!active) return;
        setDetail(response.data);
        setItemStatusMap(buildItemStatusMap(response.data));
        setErrorMessage(null);
        setErrorStatus(null);
      })
      .catch((error) => {
        if (!active) return;
        if (error instanceof ApiError) {
          setErrorStatus(error.status);
          setErrorMessage(error.message);
        } else {
          setErrorStatus(null);
          setErrorMessage("Failed to load lending request detail.");
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [requestId]);

  async function handleSuperiorAction(action: ApprovalAction) {
    if (!requestId || isSubmittingAction) return;

    const trimmedDesc = description.trim();
    if ((action === "Rejected" || action === "Cancelled") && !trimmedDesc) {
      const msg =
        action === "Rejected"
          ? "Reject reason is required."
          : "Cancel description is required.";
      setDescriptionError(msg);
      toast.error(msg);
      return;
    }

    setDescriptionError(null);
    setSubmittingAction(action);
    try {
      await api.post(`/lending-requests/${requestId}/superior-action`, {
        action,
        description: trimmedDesc,
      });
      toast.success(`Lending request ${action.toLowerCase()} successfully.`);
      setDescription("");
      triggerNotificationsRefresh();
      await fetchDetail();
    } catch (error) {
      if (error instanceof ApiError) {
        toast.error(error.message);
      } else {
        toast.error("Failed to submit approval decision.");
      }
    } finally {
      setSubmittingAction(null);
    }
  }

  async function handleCustodyApproval(action: "Approved" | "Rejected") {
    if (!requestId || isSubmittingAction) return;

    const trimmedDesc = description.trim();
    if (action === "Rejected" && !trimmedDesc) {
      const msg = "Reject reason is required.";
      setDescriptionError(msg);
      toast.error(msg);
      return;
    }

    setDescriptionError(null);
    setSubmittingAction(action);
    try {
      await api.post(`/lending-requests/${requestId}/custody-approval`, {
        action,
        description: trimmedDesc,
      });
      toast.success(
        `Lending request ${action.toLowerCase()} by custody successfully.`
      );
      setDescription("");
      triggerNotificationsRefresh();
      await fetchDetail();
    } catch (error) {
      if (error instanceof ApiError) {
        toast.error(error.message);
      } else {
        toast.error("Failed to submit custody approval.");
      }
    } finally {
      setSubmittingAction(null);
    }
  }

  async function handleSaveItemStatuses() {
    if (!detail || !requestId || isSavingStatuses) return;

    const changedItems = detail.items
      .map((item) => ({
        item_id: item.id,
        original_status: item.item_status,
        item_status: itemStatusMap[item.id] ?? item.item_status,
      }))
      .filter(
        (entry) =>
          entry.item_status !== entry.original_status &&
          entry.item_status !== "Booked"
      );

    if (changedItems.length === 0) {
      toast.info("Please change at least one document status before saving.");
      return;
    }

    setIsSavingStatuses(true);
    try {
      await api.put(`/lending-requests/${requestId}/items-status`, {
        items: changedItems.map(({ item_id, item_status }) => ({
          item_id,
          item_status,
        })),
      });
      toast.success("Document statuses updated successfully.");
      triggerNotificationsRefresh();
      await fetchDetail();
    } catch (error) {
      if (error instanceof ApiError) {
        toast.error(error.message);
      } else {
        toast.error("Failed to save document statuses.");
      }
    } finally {
      setIsSavingStatuses(false);
    }
  }

  async function handleReceiveItem(itemId: number) {
    if (!requestId || receivingItemId !== null) return;
    setReceivingItemId(itemId);
    try {
      await api.post(`/lending-requests/${requestId}/items/${itemId}/receive`);
      toast.success("Document received successfully.");
      triggerNotificationsRefresh();
      await fetchDetail();
    } catch (error) {
      if (error instanceof ApiError) {
        toast.error(error.message);
      } else {
        toast.error("Failed to confirm document receipt.");
      }
    } finally {
      setReceivingItemId(null);
    }
  }

  if (isLoading) {
    return <LendingDetailSkeleton />;
  }

  if (errorMessage || !detail) {
    const isForbidden = errorStatus === 403;
    const isNotFound = errorStatus === 404;

    return (
      <section className="mx-auto mt-4 max-w-lg rounded-xl border border-[#E2E8F0] bg-white p-8 text-center shadow-sm">
        <div
          className={cn(
            "mx-auto flex h-12 w-12 items-center justify-center rounded-full",
            isForbidden
              ? "bg-[#FEE2E2] text-[#DC2626]"
              : "bg-[#EDF1F5] text-[#64748B]"
          )}
        >
          {isForbidden ? (
            <ShieldAlert className="h-6 w-6" />
          ) : (
            <FileSearch className="h-6 w-6" />
          )}
        </div>
        <h1 className="mt-4 text-lg font-bold text-[#7A322E]">
          {isForbidden
            ? "Access Denied (403)"
            : isNotFound
              ? "Request Not Found"
              : "Unable to Load Request"}
        </h1>
        <p className="mt-1.5 text-sm text-[#64748B]">
          {errorMessage || "Lending request not found."}
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <Button
            asChild
            variant="outline"
            className="border-[#8E8563] text-[#6F674C] hover:bg-[#F4F3EE]"
          >
            <Link href="/lending/list">
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Back to List
            </Link>
          </Button>
          {!isForbidden && !isNotFound && (
            <Button
              type="button"
              onClick={() => void fetchDetail()}
              className="cursor-pointer bg-[#8E8563] text-white hover:bg-[#7A7253]"
            >
              Retry
            </Button>
          )}
        </div>
      </section>
    );
  }

  const { header, items, approvals } = detail;
  const role = user?.role;

  const isSuperiorReview =
    role === "superior" && header.status === "Submitted";
  const isCustodyApproval =
    role === "custody" && header.status === "Pending Custody";
  const isCustodyLifecycle =
    role === "custody" &&
    (header.status === "Approved" || header.status === "Borrowed");
  const isRequestorReceiveEligible =
    role === "requestor" &&
    (header.status === "Approved" || header.status === "Borrowed");

  const showReceiveColumn =
    isRequestorReceiveEligible &&
    items.some((item) => item.item_status === "Document Ready");

  return (
    <>
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-sm">
        {/* Card Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-4">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[18px] font-bold text-[#7A322E]">
              Document Lending Form
            </h1>
            <span className="rounded-md bg-[#F1F5F9] px-2.5 py-1 text-xs font-semibold text-[#334155]">
              {header.request_number}
            </span>
            <StatusBadge status={header.status} />
          </div>
        </div>

        {/* Read-Only Header Fields */}
        <LendingReadOnlyHeader header={header} />

        {/* Selected Document* Table */}
        <div className="mt-7">
          <Label className="text-[13px] font-medium text-[#64748B]">
            Selected Document*
          </Label>

          <div className="mt-3 overflow-x-auto rounded-md border border-[#E2E8F0]">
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
                  <TableHead className="px-3 text-xs font-semibold text-[#334155]">
                    Jenis Permohonan*
                  </TableHead>
                  <TableHead className="px-3 text-xs font-semibold text-[#334155]">
                    Document Category*
                  </TableHead>
                  <TableHead className="px-3 text-xs font-semibold text-[#334155]">
                    Request Purpose*
                  </TableHead>
                  <TableHead className="px-3 text-xs font-semibold text-[#334155]">
                    Return Date
                  </TableHead>
                  <TableHead className="min-w-[165px] px-3 text-xs font-semibold text-[#334155]">
                    Status
                  </TableHead>
                  {showReceiveColumn && (
                    <TableHead className="px-3 text-center text-xs font-semibold text-[#334155]">
                      Action
                    </TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item, idx) => {
                  const currentStatus =
                    itemStatusMap[item.id] ?? item.item_status;
                  const canReceiveItem =
                    isRequestorReceiveEligible &&
                    item.item_status === "Document Ready";
                  const isReceiving = receivingItemId === item.id;

                  return (
                    <TableRow
                      key={item.id}
                      className="border-b border-[#E2E8F0] text-[13px] hover:bg-[#F8FAFC]"
                    >
                      <TableCell className="px-3 text-[#64748B]">
                        {idx + 1}
                      </TableCell>
                      <TableCell className="px-3 font-medium text-[#1E293B]">
                        {item.certificate_no ?? "-"}
                      </TableCell>
                      <TableCell className="max-w-[220px] px-3 whitespace-normal text-[#1E293B]">
                        {item.document_name ?? "-"}
                      </TableCell>
                      <TableCell className="max-w-[180px] px-3 whitespace-normal text-[#334155]">
                        {item.company_name ?? "-"}
                      </TableCell>
                      <TableCell className="px-3 text-[#334155]">
                        {item.request_type}
                      </TableCell>
                      <TableCell className="px-3 text-[#334155]">
                        {item.document_category}
                      </TableCell>
                      <TableCell className="max-w-[200px] px-3 whitespace-normal text-[#334155]">
                        {formatPurposeDisplay(
                          item.request_purpose,
                          item.other_purpose
                        )}
                      </TableCell>
                      <TableCell className="px-3 tabular-nums text-[#334155]">
                        {item.document_category === "Fotocopy"
                          ? "-"
                          : formatDateDDMMYYYY(item.return_date)}
                      </TableCell>
                      <TableCell className="px-3">
                        {isCustodyLifecycle ? (
                          <Select
                            value={currentStatus}
                            onValueChange={(val) =>
                              setItemStatusMap((prev) => ({
                                ...prev,
                                [item.id]: val as ItemStatus,
                              }))
                            }
                          >
                            <SelectTrigger
                              className={cn(
                                "h-9 w-[160px] rounded-md text-xs font-semibold shadow-xs",
                                currentStatus === "Not Returned"
                                  ? "border-[#FECACA] bg-[#FEE2E2] text-[#DC2626]"
                                  : "border-[#CBD5E1] bg-white text-[#1E293B]"
                              )}
                            >
                              <SelectValue>{currentStatus}</SelectValue>
                            </SelectTrigger>
                            <SelectContent
                              side="top"
                              sideOffset={6}
                              align="end"
                              avoidCollisions={true}
                              collisionPadding={16}
                            >
                              {CUSTODY_ITEM_STATUS_OPTIONS.map((opt) => (
                                <SelectItem key={opt.value} value={opt.value}>
                                  {opt.value === "Not Returned" ? (
                                    <span className="inline-flex items-center rounded-full bg-[#FEE2E2] px-2 py-0.5 text-xs font-semibold text-[#DC2626]">
                                      {opt.label}
                                    </span>
                                  ) : (
                                    opt.label
                                  )}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <StatusBadge status={item.item_status} />
                        )}
                      </TableCell>
                      {showReceiveColumn && (
                        <TableCell className="px-3 text-center">
                          {canReceiveItem ? (
                            <Button
                              type="button"
                              size="sm"
                              disabled={receivingItemId !== null}
                              onClick={() => void handleReceiveItem(item.id)}
                              className="h-8 cursor-pointer gap-1.5 rounded-md bg-[#8E8563] px-3 text-xs font-medium text-white hover:bg-[#7A7253] disabled:opacity-60"
                            >
                              {isReceiving ? (
                                <>
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  <span>Receiving...</span>
                                </>
                              ) : (
                                <>
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  <span>Receive</span>
                                </>
                              )}
                            </Button>
                          ) : (
                            <span className="text-xs text-[#94A3B8]">-</span>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          {/* Right-aligned Approval Description / Reject Reason Textarea */}
          {(isSuperiorReview || isCustodyApproval) && (
            <div className="mt-6 flex justify-end">
              <div className="w-full max-w-[440px]">
                <Textarea
                  rows={3}
                  placeholder="Approval description / Reject Reason"
                  value={description}
                  onChange={(e) => {
                    setDescription(e.target.value);
                    if (descriptionError) setDescriptionError(null);
                  }}
                  disabled={isSubmittingAction}
                  className={cn(
                    "min-h-[88px] rounded-md border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#1E293B] shadow-sm placeholder:text-[#94A3B8] focus-visible:border-[#8E8563] focus-visible:ring-[#8E8563]/20",
                    descriptionError && "border-[#EF0000]"
                  )}
                />
                {descriptionError && (
                  <p className="mt-1.5 text-xs font-medium text-[#EF0000]">
                    {descriptionError}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Bottom Action Bar */}
          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-[#E2E8F0] pt-5">
            <div className="flex flex-wrap items-center gap-3">
              <Button
                asChild
                variant="outline"
                className="h-9 border-[#CBD5E1] bg-white px-4 text-sm font-medium text-[#334155] hover:bg-[#F8FAFC]"
              >
                <Link href="/lending/list">
                  <ArrowLeft className="mr-1.5 h-4 w-4" />
                  <span>Back</span>
                </Link>
              </Button>

              {isCustodyLifecycle ? (
                <Button
                  type="button"
                  onClick={() => setIsApprovalListOpen(true)}
                  className="h-9 cursor-pointer gap-1.5 rounded-md bg-[#8E8563] px-4 text-sm font-medium text-white shadow-xs hover:bg-[#7A7253]"
                >
                  <ClipboardList className="h-4 w-4" />
                  <span>Approval List</span>
                </Button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsApprovalListOpen(true)}
                  className="inline-flex cursor-pointer items-center gap-1.5 px-1 py-1 text-sm font-medium text-[#334155] underline-offset-4 transition-colors hover:text-[#7A322E] hover:underline"
                >
                  <ClipboardList className="h-4 w-4 text-[#8E8563]" />
                  <span>Approval List</span>
                </button>
              )}
            </div>

            {isSuperiorReview && (
              <div className="flex flex-wrap items-center gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  disabled={isSubmittingAction}
                  onClick={() => void handleSuperiorAction("Cancelled")}
                  className="h-9 cursor-pointer gap-1.5 rounded-md border-[#FECACA] bg-[#FEF2F2] px-4 text-sm font-medium text-[#DC2626] hover:bg-[#FEE2E2] hover:text-[#DC2626] disabled:opacity-60"
                >
                  {submittingAction === "Cancelled" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <X className="h-4 w-4" />
                  )}
                  <span>Cancel</span>
                </Button>
                <Button
                  type="button"
                  disabled={isSubmittingAction}
                  onClick={() => void handleSuperiorAction("Rejected")}
                  className="h-9 cursor-pointer gap-1.5 rounded-md bg-[#EF0000] px-4 text-sm font-medium text-white shadow-xs hover:bg-[#CC0000] disabled:opacity-60"
                >
                  {submittingAction === "Rejected" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <X className="h-4 w-4" />
                  )}
                  <span>Reject</span>
                </Button>
                <Button
                  type="button"
                  disabled={isSubmittingAction}
                  onClick={() => void handleSuperiorAction("Approved")}
                  className="h-9 cursor-pointer gap-1.5 rounded-md bg-[#8E8563] px-4 text-sm font-medium text-white shadow-xs hover:bg-[#7A7253] disabled:opacity-60"
                >
                  {submittingAction === "Approved" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                  <span>Approve</span>
                </Button>
              </div>
            )}

            {isCustodyApproval && (
              <div className="flex flex-wrap items-center gap-2.5">
                <Button
                  type="button"
                  disabled={isSubmittingAction}
                  onClick={() => void handleCustodyApproval("Rejected")}
                  className="h-9 cursor-pointer gap-1.5 rounded-md bg-[#EF0000] px-4 text-sm font-medium text-white shadow-xs hover:bg-[#CC0000] disabled:opacity-60"
                >
                  {submittingAction === "Rejected" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <X className="h-4 w-4" />
                  )}
                  <span>Reject</span>
                </Button>
                <Button
                  type="button"
                  disabled={isSubmittingAction}
                  onClick={() => void handleCustodyApproval("Approved")}
                  className="h-9 cursor-pointer gap-1.5 rounded-md bg-[#8E8563] px-4 text-sm font-medium text-white shadow-xs hover:bg-[#7A7253] disabled:opacity-60"
                >
                  {submittingAction === "Approved" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                  <span>Approve</span>
                </Button>
              </div>
            )}

            {isCustodyLifecycle && (
              <Button
                type="button"
                disabled={isSavingStatuses}
                onClick={() => void handleSaveItemStatuses()}
                className="h-9 cursor-pointer gap-1.5 rounded-md bg-[#8E8563] px-5 text-sm font-medium text-white shadow-xs hover:bg-[#7A7253] disabled:opacity-60"
              >
                {isSavingStatuses ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" />
                    <span>Save</span>
                  </>
                )}
              </Button>
            )}
          </div>
        </div>
      </section>

      <ApprovalListModal
        open={isApprovalListOpen}
        onOpenChange={setIsApprovalListOpen}
        approvals={approvals}
      />
    </>
  );
}

function LendingDetailRouter() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();

  const requestId = params?.id ?? "";
  const magicToken = searchParams.get("token")?.trim() ?? "";

  if (magicToken) {
    return <SuperiorMagicReview requestId={requestId} token={magicToken} />;
  }

  return (
    <AppShell>
      <AuthenticatedLendingDetail requestId={requestId} />
    </AppShell>
  );
}

export default function LendingDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#EBF0F5]">
          <Loader2 className="h-7 w-7 animate-spin text-[#7A322E]" />
        </div>
      }
    >
      <LendingDetailRouter />
    </Suspense>
  );
}
