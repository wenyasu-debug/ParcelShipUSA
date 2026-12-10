import type { InputHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export function Input({ className, type, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      type={type}
      autoCapitalize={type === "email" || type === "password" ? "none" : undefined}
      autoCorrect={type === "email" || type === "password" ? "off" : undefined}
      spellCheck={type === "email" || type === "password" ? false : undefined}
      className={cn(
        "flex h-11 w-full rounded-md border border-input bg-card px-3 text-base text-foreground shadow-[var(--shadow-border)] transition-[box-shadow] duration-150 placeholder:text-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}
