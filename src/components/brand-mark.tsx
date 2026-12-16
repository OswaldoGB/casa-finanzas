import Image from "next/image";
import { brand } from "@/lib/brand";
import { cn } from "@/lib/utils";

type BrandMarkProps = {
  className?: string;
  title?: string;
};

export function BrandMark({ className, title }: BrandMarkProps) {
  return (
    <Image
      src="/icons/app.svg"
      alt={title ?? ""}
      className={cn("block rounded-xl", className)}
      width={48}
      height={48}
      unoptimized
    />
  );
}

export function BrandLockup({ className, showTagline = false }: { className?: string; showTagline?: boolean }) {
  return (
    <div className={cn("flex min-w-0 items-center gap-2.5", className)}>
      <BrandMark className="size-9 shrink-0" />
      <span className="min-w-0">
        <span className="block truncate text-lg leading-none font-bold tracking-tight">{brand.name}</span>
        {showTagline && <span className="text-muted-foreground mt-1 block text-sm">{brand.tagline}</span>}
      </span>
    </div>
  );
}
