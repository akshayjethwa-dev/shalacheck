import { sendPhoneOtp, verifyPhoneOtp } from "@/lib/firebase/client";
import type { ConfirmationResult } from "firebase/auth";
import { useRef, useState } from "react";

export function OtpForm({ onVerified }: { onVerified: (idToken: string) => void }) {
  const [phone, setPhone] = useState("+91");
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const confirmationRef = useRef<ConfirmationResult | null>(null);

  async function handleSend() {
    setError(null);
    setBusy(true);
    try {
      if (!/^\+91[6-9]\d{9}$/.test(phone)) {
        throw new Error("Enter a valid Indian mobile number");
      }
      confirmationRef.current = await sendPhoneOtp(phone, "recaptcha-container");
      setStep("otp");
    } catch (e: any) {
      setError(e?.message ?? "Could not send OTP. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleVerify() {
    setError(null);
    setBusy(true);
    try {
      const idToken = await verifyPhoneOtp(confirmationRef.current!, otp);
      onVerified(idToken);
    } catch {
      setError("Incorrect OTP. Check the code and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {/* Hidden anchor for invisible reCAPTCHA — must be in the DOM before sendPhoneOtp runs. */}
      <div id="recaptcha-container" />

      {step === "phone" && (
        <>
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+91XXXXXXXXXX"
            inputMode="tel"
            autoComplete="tel"
          />
          <button onClick={handleSend} disabled={busy}>
            {busy ? "Sending..." : "Send OTP"}
          </button>
        </>
      )}

      {step === "otp" && (
        <>
          <input
            value={otp}
            onChange={(e) => setOtp(e.target.value)}
            placeholder="6-digit code"
            maxLength={6}
            inputMode="numeric"
            autoComplete="one-time-code"
          />
          <button onClick={handleVerify} disabled={busy}>
            {busy ? "Verifying..." : "Verify"}
          </button>
        </>
      )}

      {error && <p role="alert">{error}</p>}
    </div>
  );
}