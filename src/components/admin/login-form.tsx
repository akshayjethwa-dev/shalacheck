"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  browserLocalPersistence,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import { AlertCircle, Eye, EyeOff, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  getClientAuth,
  isFirebaseClientConfigured,
} from "@/lib/firebase/client";
import { sanitizeAdminRedirect } from "@/lib/auth/constants";

interface LoginFormProps {
  nextPath?: string;
  initialNotice?: string | null;
  serverConfigured: boolean;
}

function mapFirebaseAuthError(code: string | undefined): string {
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Incorrect email address or password.";
    case "auth/invalid-email":
      return "Enter a valid email address.";
    case "auth/user-disabled":
      return "This account has been disabled. Contact a platform administrator.";
    case "auth/too-many-requests":
      return "Too many failed attempts. Please wait a few minutes and try again.";
    case "auth/network-request-failed":
      return "Network error while reaching Firebase Auth. Check your connection and try again.";
    default:
      return "Sign in failed. Verify your credentials and try again.";
  }
}

export function LoginForm({
  nextPath,
  initialNotice,
  serverConfigured,
}: LoginFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clientConfigured = isFirebaseClientConfigured();
  const isReady = clientConfigured && serverConfigured;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError("Enter both your email address and password.");
      return;
    }

    const auth = getClientAuth();
    if (!auth) {
      setError(
        "Firebase client configuration is missing. Set the NEXT_PUBLIC_FIREBASE_* environment variables and restart the server."
      );
      return;
    }

    setSubmitting(true);
    try {
      await setPersistence(auth, browserLocalPersistence);
      const credential = await signInWithEmailAndPassword(
        auth,
        trimmedEmail,
        password
      );
      const idToken = await credential.user.getIdToken(true);

      const response = await fetch("/api/auth/session", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "shalacheck",
        },
        credentials: "include",
        body: JSON.stringify({ idToken }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        code?: string;
        error?: string;
      };

      if (response.status === 403) {
        // User is authenticated with Firebase but lacks `role: "admin"` claim.
        // Navigate directly to the 403 Access Denied page rather than looping.
        router.replace("/admin/access-denied");
        router.refresh();
        return;
      }

      if (!response.ok || !payload.ok) {
        await signOut(auth).catch(() => {});
        setError(payload.error || "Could not create an admin session.");
        return;
      }

      const destination = sanitizeAdminRedirect(nextPath);
      router.replace(destination);
      router.refresh();
    } catch (err: unknown) {
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code?: unknown }).code)
          : undefined;
      setError(mapFirebaseAuthError(code));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="w-full max-w-[400px]">
      <div className="mb-8">
        <p className="text-xs font-medium text-muted-foreground">
          ShalaCheck · Administration
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
          Sign in to Admin Console
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Use your authorized administrator email and password to manage school
          records and fee disclosures.
        </p>
      </div>

      {!isReady && (
        <div
          role="status"
          className="mb-6 rounded-lg border border-border bg-muted/60 p-4 text-sm text-foreground"
        >
          <p className="font-medium">Firebase configuration required</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {!serverConfigured && !clientConfigured
              ? "Add your Firebase Admin and Web Client environment variables from .env.example to enable live sign-in."
              : !serverConfigured
                ? "Add FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY on the server to verify admin sessions."
                : "Add the NEXT_PUBLIC_FIREBASE_* Web Client variables to sign in with email and password."}
          </p>
        </div>
      )}

      {initialNotice && (
        <div
          role="status"
          className="mb-6 flex items-start gap-2.5 rounded-lg border border-border bg-muted/50 px-3.5 py-3 text-sm text-foreground"
        >
          <AlertCircle
            className="mt-0.5 size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <span>{initialNotice}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-6 flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/5 px-3.5 py-3 text-sm text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <label
            htmlFor="admin-email"
            className="block text-sm font-medium text-foreground"
          >
            Email address
          </label>
          <input
            id="admin-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            disabled={submitting}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="admin@shalacheck.org"
            className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-60"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="admin-password"
            className="block text-sm font-medium text-foreground"
          >
            Password
          </label>
          <div className="relative">
            <input
              id="admin-password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              disabled={submitting}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="h-10 w-full rounded-lg border border-input bg-background pl-3 pr-10 text-sm text-foreground placeholder:text-muted-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-60"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 rounded-r-lg cursor-pointer"
            >
              {showPassword ? (
                <EyeOff className="size-4" aria-hidden="true" />
              ) : (
                <Eye className="size-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        <Button
          type="submit"
          disabled={submitting || !isReady}
          className="h-10 w-full mt-2 cursor-pointer"
        >
          {submitting ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              <span>Signing in...</span>
            </>
          ) : (
            <span>Sign in</span>
          )}
        </Button>
      </form>

      <p className="mt-6 text-xs leading-relaxed text-muted-foreground">
        Access is restricted to accounts with the administrator role claim.
        Sessions are verified on every request.
      </p>
    </div>
  );
}
