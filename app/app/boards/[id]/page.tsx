import { Suspense } from "react";
import BoardCanvas from "@/components/BoardCanvas";

export const metadata = { title: "Board · Lodal" };

export default function Page() {
  return (
    <Suspense>
      <BoardCanvas />
    </Suspense>
  );
}
