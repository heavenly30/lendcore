"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardList,
  Loader2,
  UserCheck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ApprovalListModal } from "@/components/lending/ApprovalListModal";
import {
  LendingDetailSkeleton,
  LendingReadOnlyHeader,
} from "@/components/lending/LendingReadOnlyHeader";
import { StatusBadge } from "@/components/lending/StatusBadge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError } from "@/lib/api";
import { formatDateDDMMYYYY, formatPurposeDisplay } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ApprovalAction, SuperiorReviewDetailResponse } from "@/types";

interface SuperiorMagicReviewProps {
  requestId: string;
  token: string;
}

export function SuperiorMagicReview({
  requestId,
  token,
}: SuperiorMagicReviewProps) {
  const [data, setData] = useState<SuperiorReviewDetailResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [description, setDescription] = useState("");
  const [descriptionError, setDescriptionError] = useState<string | null>(null);
  const [submittingAction, setSubmittingAction] =
    useState<ApprovalAction | null>(null);
  const isSubmittingAction = submittingAction !== null;

  const [isApprovalListOpen, setIsApprovalListOpen] = useState(false);
  const [recordedAction, setRecordedAction] = useState<ApprovalAction | null>(
    null
  );
  const [isSuccessModalOpen, setIsSuccessModalOpen] = useState(false);

  const fetchSuperiorReview = useCallback(async () => {
    if (!requestId || !token) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const response = await api.get<{ data: SuperiorReviewDetailResponse }>(
        `/superior-review/${requestId}`,
        {
          authToken: null,
          skipAuthRedirect: true,
          headers: {
            "X-Approval-Token": token,
          },
        }
      );
      setData(response.data);
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage("Failed to load superior approval review.");
      }
    } finally {
      setIsLoading(false);
    }
  }, [requestId, token]);

  useEffect(() => {
    if (!requestId || !token) return;
    let active = true;

    api
      .get<{ data: SuperiorReviewDetailResponse }>(
        `/superior-review/${requestId}`,
        {
          authToken: null,
          skipAuthRedirect: true,
          headers: {
            "X-Approval-Token": token,
          },
        }
      )
      .then((response) => {
        if (!active) return;
        setData(response.data);
        setErrorMessage(null);
      })
      .catch((error) => {
        if (!active) return;
        if (error instanceof ApiError) {
          setErrorMessage(error.message);
        } else {
          setErrorMessage("Failed to load superior approval review.");
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [requestId, token]);

  async function handleSubmitAction(action: ApprovalAction) {
    if (!requestId || !token || isSubmittingAction) return;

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
      await api.post(
        `/superior-review/${requestId}/action`,
        {
          action,
          description: trimmedDesc,
        },
        {
          authToken: null,
          skipAuthRedirect: true,
          headers: {
            "X-Approval-Token": token,
          },
        }
      );

      setDescription("");
      setRecordedAction(action);
      toast.success(`Lending request ${action.toLowerCase()} successfully.`);
      setIsSuccessModalOpen(true);
      await fetchSuperiorReview();
    } catch (error) {
      if (error instanceof ApiError) {
        toast.error(error.message);
      } else {
        toast.error("Failed to record your decision.");
      }
    } finally {
      setSubmittingAction(null);
    }
  }

  return (
    <div className="min-h-screen bg-[#EBF0F5]">
      {/* Clean Guest Header for Magic-Link Review */}
      <header className="sticky top-0 z-30 h-14 w-full border-b border-[#DCE4EC] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="mx-auto flex h-full max-w-[1400px] items-center justify-between gap-3 px-4 sm:px-6">
          <span className="text-[20px] font-bold tracking-tight text-[#7A322E]">
            LendCore
          </span>

          {data ? (
            <div className="inline-flex items-center gap-2 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-xs text-[#334155]">
              <UserCheck className="h-4 w-4 shrink-0 text-[#8E8563]" />
              <span className="font-semibold text-[#1E293B]">
                {data.superior_name}
              </span>
              <span className="hidden text-[#64748B] sm:inline">
                ({data.superior_email})
              </span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-xs font-medium text-[#64748B]">
              <UserCheck className="h-3.5 w-3.5 text-[#8E8563]" />
              <span>Superior Review</span>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1400px] px-4 pb-10 pt-5 sm:px-6">
        {isLoading ? (
          <LendingDetailSkeleton />
        ) : errorMessage || !data ? (
          <section className="mx-auto mt-8 max-w-lg rounded-xl border border-[#E2E8F0] bg-white p-8 text-center shadow-sm">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#FEE2E2] text-[#DC2626]">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h1 className="mt-4 text-lg font-bold text-[#7A322E]">
              Invalid or Expired Approval Link
            </h1>
            <p className="mt-2 text-sm text-[#64748B]">
              {errorMessage ||
                "This approval link is no longer valid or has expired."}
            </p>
            <div className="mt-6 flex items-center justify-center gap-3">
              <Button
                asChild
                className="rounded-md bg-[#7A322E] px-5 text-white hover:bg-[#632825]"
              >
                <Link
                  href={`/login?redirect=${encodeURIComponent(`/lending/${requestId}`)}`}
                >
                  Sign In to LendCore
                </Link>
              </Button>
            </div>
          </section>
        ) : (
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-sm">
            {/* Card Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-4">
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-[18px] font-bold text-[#7A322E]">
                  Document Lending Form
                </h1>
                <span className="rounded-md bg-[#F1F5F9] px-2.5 py-1 text-xs font-semibold text-[#334155]">
                  {data.header.request_number}
                </span>
                <StatusBadge status={data.header.status} />
              </div>
            </div>

            {/* Post-decision or already-reviewed banner */}
            {(recordedAction || data.header.status !== "Submitted") && (
              <div className="mt-5 flex items-start gap-2.5 rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3 text-sm text-[#166534]">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#15803D]" />
                <div>
                  {recordedAction ? (
                    <span>
                      Your decision (<strong>{recordedAction}</strong>) has
                      been recorded. Current request status:{" "}
                      <strong>{data.header.status}</strong>.
                    </span>
                  ) : (
                    <span>
                      This request has already been processed (current status:{" "}
                      <strong>{data.header.status}</strong>) and is now
                      read-only.
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* 3-Row Read-Only Header */}
            <LendingReadOnlyHeader header={data.header} />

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
                      <TableHead className="px-3 text-xs font-semibold text-[#334155]">
                        Status
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.items.map((item, idx) => (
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
                          <StatusBadge status={item.item_status} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Approval Description / Reject Reason Textarea (Only while Submitted) */}
              {data.header.status === "Submitted" && (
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
                <button
                  type="button"
                  onClick={() => setIsApprovalListOpen(true)}
                  className="inline-flex cursor-pointer items-center gap-1.5 px-1 py-1 text-sm font-medium text-[#334155] underline-offset-4 transition-colors hover:text-[#7A322E] hover:underline"
                >
                  <ClipboardList className="h-4 w-4 text-[#8E8563]" />
                  <span>Approval List</span>
                </button>

                {data.header.status === "Submitted" && (
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isSubmittingAction}
                      onClick={() => void handleSubmitAction("Cancelled")}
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
                      onClick={() => void handleSubmitAction("Rejected")}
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
                      onClick={() => void handleSubmitAction("Approved")}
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
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Approval List Modal */}
      {data && (
        <ApprovalListModal
          open={isApprovalListOpen}
          onOpenChange={setIsApprovalListOpen}
          approvals={data.approvals}
        />
      )}

      {/* Decision Recorded Success Modal */}
      <Dialog open={isSuccessModalOpen} onOpenChange={setIsSuccessModalOpen}>
        <DialogContent
          showCloseButton={false}
          className="p-6 sm:max-w-[420px]"
        >
          <DialogHeader>
            <DialogTitle className="text-[16px] font-bold text-[#1E293B]">
              Decision Recorded
            </DialogTitle>
            <DialogDescription className="pt-1 text-sm text-[#475569]">
              Your decision ({recordedAction}) for this document lending request
              has been saved.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-2 flex items-center justify-end">
            <Button
              type="button"
              onClick={() => setIsSuccessModalOpen(false)}
              className="h-9 cursor-pointer rounded-md bg-[#8E8563] px-5 text-sm font-medium text-white hover:bg-[#7A7253]"
            >
              Ok
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
