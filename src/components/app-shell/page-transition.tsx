"use client";

import { usePathname } from "next/navigation";

/**
 * Anima solo al cambiar de ruta: el key reinicia la entrada en navegación,
 * mientras que los refrescos por server actions (mismo key) no animan.
 */
export function PageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <div key={pathname} className="page-arrival">{children}</div>
  );
}
