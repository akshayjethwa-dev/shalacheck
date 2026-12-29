"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signOut } from "firebase/auth";
import { LogOut, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getClientAuth } from "@/lib/firebase/client";

interface SignOutButtonProps {
  label?: string;
  variant?: "default" | "outline" | "secondary" | "ghost" | "destructive";
  size?: "default" | "sm" | "lg";
  className?: string;
}

export function SignOutButton({
  label = "Sign out",
  variant = "outline",
  size = "sm",
  className,
}: SignOutButtonProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function handleSignOut() {
    setLoading(true);
    try {
      await fetch("/api/auth/session", {
        method: "DELETE",
        headers: {
          "X-Requested-With": "shalacheck",
        },
        credentials: "include",
      });

      const auth = getClientAuth();
      if (auth) {
        await signOut(auth).catch(() => {});
      }
    } finally {
      router.replace("/admin/login");
      router.refresh();
    }
  }

  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      onClick={handleSignOut}
      disabled={loading}
      className={`whitespace-nowrap shrink-0 cursor-pointer ${className ?? ""}`}
    >
      {loading ? (
        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
      ) : (
        <LogOut className="size-3.5" aria-hidden="true" />
      )}
      <span>{loading ? "Signing out..." : label}</span>
    </Button>
  );
}
