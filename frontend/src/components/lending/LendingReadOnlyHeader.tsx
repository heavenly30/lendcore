"use client";

import { Calendar as CalendarIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateDDMMYYYY } from "@/lib/format";
import type { LendingRequest } from "@/types";

interface LendingReadOnlyHeaderProps {
  header: LendingRequest;
}

export function LendingReadOnlyHeader({ header }: LendingReadOnlyHeaderProps) {
  return (
    <div className="mt-6 space-y-5">
      {/* Row 1 */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-6">
        <div className="space-y-1.5">
          <Label className="text-[13px] font-medium text-[#64748B]">
            Entity*
          </Label>
          <Input
            readOnly
            value={header.entity_name ?? ""}
            className="lendcore-readonly h-10 rounded-md text-sm"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-[13px] font-medium text-[#64748B]">
              Tanggal Permohonan*
            </Label>
            <div className="relative">
              <Input
                readOnly
                value={formatDateDDMMYYYY(header.request_date)}
                className="lendcore-readonly h-10 rounded-md pr-9 text-sm"
              />
              <CalendarIcon className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-[13px] font-medium text-[#64748B]">
              Divisi Pemohon*
            </Label>
            <Input
              readOnly
              value={header.division_name ?? ""}
              className="lendcore-readonly h-10 rounded-md text-sm"
            />
          </div>
        </div>
      </div>

      {/* Row 2 */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-6">
        <div className="space-y-1.5">
          <Label className="text-[13px] font-medium text-[#64748B]">
            Nama Pemohon*
          </Label>
          <Input
            readOnly
            value={header.requestor_name}
            className="lendcore-readonly h-10 rounded-md text-sm"
          />
        </div>

        <div className="space-y-1.5">
          <Label className="text-[13px] font-medium text-[#64748B]">
            Email Pemohon*
          </Label>
          <Input
            readOnly
            value={header.requestor_email}
            className="lendcore-readonly h-10 rounded-md text-sm"
          />
        </div>
      </div>

      {/* Row 3 */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-6">
        <div className="space-y-1.5">
          <Label className="text-[13px] font-medium text-[#64748B]">
            Username*
          </Label>
          <Input
            readOnly
            value={header.requestor_username}
            className="lendcore-readonly h-10 rounded-md text-sm"
          />
        </div>

        <div className="space-y-1.5">
          <Label className="text-[13px] font-medium text-[#64748B]">
            Email Superior*
          </Label>
          <Input
            readOnly
            value={header.superior_email}
            className="lendcore-readonly h-10 rounded-md text-sm"
          />
        </div>
      </div>
    </div>
  );
}

export function LendingDetailSkeleton() {
  return (
    <section className="rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center gap-3 border-b border-[#E2E8F0] pb-4">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-6 w-28" />
        <Skeleton className="h-6 w-24 rounded-full" />
      </div>

      <div className="mt-6 space-y-5">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-6">
          <div className="space-y-2">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-10 w-full" />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-10 w-full" />
            </div>
            <div className="space-y-2">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-10 w-full" />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-6">
          <div className="space-y-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-10 w-full" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-10 w-full" />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-6">
          <div className="space-y-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-10 w-full" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-10 w-full" />
          </div>
        </div>
      </div>

      <div className="mt-7 space-y-3">
        <Skeleton className="h-4 w-32" />
        <div className="overflow-hidden rounded-md border border-[#E2E8F0]">
          <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
            <Skeleton className="h-4 w-full" />
          </div>
          <div className="divide-y divide-[#E2E8F0] p-4">
            {[0, 1, 2].map((row) => (
              <div key={row} className="grid grid-cols-6 gap-4 py-3">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-5 w-20 rounded-full" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
