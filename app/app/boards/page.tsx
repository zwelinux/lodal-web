import { Suspense } from "react";
import BoardsHome from "@/components/BoardsHome";

export const metadata = { title: "Boards · Lodal" };

export default function Page() {
  return (
    <Suspense>
      <BoardsHome />
    </Suspense>
  );
}
