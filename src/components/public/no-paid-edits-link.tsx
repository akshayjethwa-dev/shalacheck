import Link from "next/link";
import { ShieldCheck } from "lucide-react";

interface NoPaidEditsLinkProps {
  className?: string;
}

export function NoPaidEditsLink({ className = "" }: NoPaidEditsLinkProps) {
  return (
    <Link
      href="/how-we-verify"
      className={`inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground hover:underline underline-offset-4 ${className}`.trim()}
    >
      <ShieldCheck className="size-3 shrink-0" aria-hidden="true" />
      <span>Verified data · No paid edits.</span>
    </Link>
  );
}
