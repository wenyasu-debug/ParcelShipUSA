import { cn } from "@/lib/cn";

const WORDMARK = "/brand/parcelshipusa.png?v=3";
const MARK = "/brand/parcelshipusa-mark.png?v=3";

/** Box, stars, and arrow from the ParcelShipUSA.com logo. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <img
      src={MARK}
      alt=""
      className={cn("size-8 shrink-0 object-contain object-left", className)}
    />
  );
}

export function Logo({
  className,
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  return (
    <img
      src={WORDMARK}
      alt="ParcelShipUSA.com"
      className={cn(
        "w-auto max-w-full object-contain object-left",
        compact ? "h-8" : "h-11",
        className,
      )}
    />
  );
}
