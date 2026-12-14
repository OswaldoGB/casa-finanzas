"use client";

import { useSelectedLayoutSegments } from "next/navigation";

export function PageTransition({ children }: { children: React.ReactNode }) {
  // Las modales interceptadas cambian la URL sin cambiar la página del slot children.
  const pageKey = JSON.stringify(useSelectedLayoutSegments("children"));
  return (
    <div key={pageKey} className="page-arrival">{children}</div>
  );
}
