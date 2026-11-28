import { Suspense } from "react";
import PublicBoardPage from "@/components/PublicBoardPage";

export const metadata = { title: "Shared board · Lodal", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <Suspense>
      <PublicBoardPage />
    </Suspense>
  );
}
