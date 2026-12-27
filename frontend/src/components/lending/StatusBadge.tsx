import { cn } from "@/lib/utils";

interface StatusBadgeProps {
  status: string;
  className?: string;
}

const STATUS_STYLE_MAP: Record<string, { label?: string; classes: string }> = {
  Submitted: {
    classes: "border-[#CBD5E1] bg-[#F1F5F9] text-[#475569]",
  },
  Booked: {
    classes: "border-[#CBD5E1] bg-[#F1F5F9] text-[#475569]",
  },
  "Pending Custody": {
    classes: "border-[#FDE68A] bg-[#FEF3C7] text-[#B45309]",
  },
  Approved: {
    classes: "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]",
  },
  "Document Ready": {
    classes: "border-[#D6D0B8] bg-[#F4F3EE] text-[#6F674C]",
  },
  Borrowed: {
    classes: "border-[#FDE047] bg-[#FEF9C3] text-[#854D0E]",
  },
  Finished: {
    classes: "border-[#BBF7D0] bg-[#DCFCE7] text-[#15803D]",
  },
  Returned: {
    classes: "border-[#BBF7D0] bg-[#DCFCE7] text-[#15803D]",
  },
  Rejected: {
    classes: "border-[#FECACA] bg-[#FEE2E2] text-[#EF0000]",
  },
  Cancelled: {
    classes: "border-[#FECACA] bg-[#FEE2E2] text-[#DC2626]",
  },
  "Not Returned": {
    classes: "border-[#FECACA] bg-[#FEE2E2] text-[#DC2626]",
  },
};

export function StatusBadge({ status, className }: StatusBadgeProps) {
  const entry = STATUS_STYLE_MAP[status];
  const displayLabel = entry?.label ?? status;
  const badgeClasses =
    entry?.classes ?? "border-[#CBD5E1] bg-[#F8FAFC] text-[#475569]";

  return (
    <span
      className={cn(
        "inline-flex items-center justify-center rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        badgeClasses,
        className
      )}
    >
      {displayLabel}
    </span>
  );
}
