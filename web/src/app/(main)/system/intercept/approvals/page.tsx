import * as React from "react";

import { ApprovalRecords } from "@/components/approval-records";
import { ApprovalsSkeleton } from "@/components/approvals/approval-primitives";

export default function ApprovalsPage() {
  return (
    <div className="flex min-w-0 flex-1 flex-col p-4 sm:p-6">
      <React.Suspense fallback={<ApprovalsSkeleton />}>
        <ApprovalRecords />
      </React.Suspense>
    </div>
  );
}
