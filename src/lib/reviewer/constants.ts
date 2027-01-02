export const REVIEWER_SESSION_COOKIE = "reviewer_session";

// 30 days in seconds & milliseconds
export const REVIEWER_SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;
export const REVIEWER_SESSION_MAX_AGE_MS =
  REVIEWER_SESSION_MAX_AGE_SECONDS * 1000;

// OTP lifecycle
export const OTP_EXPIRES_SECONDS = 60 * 5; // 5 minutes
export const OTP_EXPIRES_MS = OTP_EXPIRES_SECONDS * 1000;
export const OTP_RESEND_COOLDOWN_SECONDS = 60; // 60 seconds
export const OTP_RESEND_COOLDOWN_MS = OTP_RESEND_COOLDOWN_SECONDS * 1000;
export const OTP_MAX_VERIFY_ATTEMPTS = 5;

// Rate limits
export const OTP_PHONE_RATE_LIMIT_MAX = 3; // 3 OTP requests per phone per hour
export const OTP_IP_RATE_LIMIT_MAX = 10; // 10 OTP requests per IP per hour
export const OTP_RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000; // 1 hour

// User-facing copy
export const OTP_DELIVERY_FAILURE_MESSAGE =
  "Could not send OTP — try again or contact support";
