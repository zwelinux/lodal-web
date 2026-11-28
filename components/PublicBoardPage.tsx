"use client";
import { useParams } from "next/navigation";
import BoardCanvas from "./BoardCanvas";

/** A board shared with a link: look, move around and zoom, nothing else. */
export default function PublicBoardPage() {
  const { token } = useParams<{ token: string }>();
  return <BoardCanvas key={token} publicToken={token} />;
}
