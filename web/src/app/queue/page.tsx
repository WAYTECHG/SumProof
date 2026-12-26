import { Suspense } from "react";
import { QueueTable } from "@/components/QueueTable";
import { loadReceipts } from "@/lib/data";

export default function QueuePage() {
  return (
    <Suspense>
      <QueueTable receipts={loadReceipts()} />
    </Suspense>
  );
}
