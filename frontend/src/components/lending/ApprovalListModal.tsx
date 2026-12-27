"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { StatusBadge } from "@/components/lending/StatusBadge";
import { formatDateTimeDDMMYYYY } from "@/lib/format";
import type { ApprovalLog } from "@/types";

interface ApprovalListModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  approvals: ApprovalLog[];
}

export function ApprovalListModal({
  open,
  onOpenChange,
  approvals,
}: ApprovalListModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={true}
        className="w-full max-w-[820px] gap-4 p-6 sm:max-w-[820px]"
      >
        <DialogHeader>
          <DialogTitle className="text-[16px] font-bold text-[#1E293B]">
            Approval List
          </DialogTitle>
          <DialogDescription className="sr-only">
            Approval history log for this lending request.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[380px] overflow-auto rounded-md border border-[#E2E8F0]">
          <Table>
            <TableHeader className="bg-[#F8FAFC]">
              <TableRow className="border-b border-[#E2E8F0] hover:bg-[#F8FAFC]">
                <TableHead className="w-12 px-3 text-xs font-semibold text-[#334155]">
                  #
                </TableHead>
                <TableHead className="px-3 text-xs font-semibold text-[#334155]">
                  Name
                </TableHead>
                <TableHead className="px-3 text-xs font-semibold text-[#334155]">
                  Email
                </TableHead>
                <TableHead className="px-3 text-xs font-semibold text-[#334155]">
                  Status
                </TableHead>
                <TableHead className="px-3 text-xs font-semibold text-[#334155]">
                  Approval Date
                </TableHead>
                <TableHead className="px-3 text-xs font-semibold text-[#334155]">
                  Description
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {approvals.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={6}
                    className="h-28 text-center text-sm text-[#64748B]"
                  >
                    No approval history yet.
                  </TableCell>
                </TableRow>
              ) : (
                approvals.map((item, idx) => (
                  <TableRow
                    key={item.id}
                    className="border-b border-[#E2E8F0] text-[13px] hover:bg-[#F8FAFC]"
                  >
                    <TableCell className="px-3 text-[#64748B]">
                      {idx + 1}
                    </TableCell>
                    <TableCell className="px-3 font-medium text-[#1E293B]">
                      {item.approver_name}
                    </TableCell>
                    <TableCell className="px-3 text-[#334155]">
                      {item.approver_email}
                    </TableCell>
                    <TableCell className="px-3">
                      <StatusBadge status={item.action} />
                    </TableCell>
                    <TableCell className="px-3 text-[#334155]">
                      {formatDateTimeDDMMYYYY(item.approval_date)}
                    </TableCell>
                    <TableCell className="max-w-[240px] px-3 whitespace-normal text-[#334155]">
                      {item.description?.trim() ? item.description : "-"}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </DialogContent>
    </Dialog>
  );
}
