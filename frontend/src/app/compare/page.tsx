import { Suspense } from "react";

import ComparePapers from "@/components/ComparePapers";

export const metadata = { title: "Compare · paper2interactive" };

export default function ComparePage() {
  return (
    <Suspense fallback={null}>
      <ComparePapers />
    </Suspense>
  );
}
