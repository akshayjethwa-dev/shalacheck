import "server-only";

export interface EmailSendResult {
  sent: boolean;
  reason?: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function sendEmail({
  to,
  subject,
  text,
  html,
}: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<EmailSendResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();

  if (!apiKey || !from) {
    return { sent: false, reason: "email_not_configured" };
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject,
        text,
        html,
      }),
      cache: "no-store",
    });

    if (!res.ok) {
      console.warn("[ShalaCheck] Outbound claim email failed with status:", res.status);
      return { sent: false, reason: `http_${res.status}` };
    }
    return { sent: true };
  } catch (err) {
    console.warn("[ShalaCheck] Outbound claim email error:", err);
    return { sent: false, reason: "network_error" };
  }
}

export async function sendClaimConfirmationEmail({
  to,
  claimantName,
  schoolName,
  referenceId,
  requiresManualReview,
}: {
  to: string;
  claimantName: string;
  schoolName: string;
  referenceId: string;
  requiresManualReview: boolean;
}): Promise<EmailSendResult> {
  const subject = `Claim received for ${schoolName} (${referenceId})`;
  const reviewNote = requiresManualReview
    ? "Because your email domain did not match the school's known domain, your claim has been flagged for manual document review."
    : "Our review team will verify your submission and notify you by email.";

  const text = [
    `Hello ${claimantName},`,
    "",
    `We received your school profile claim for ${schoolName}.`,
    `Reference ID: ${referenceId}`,
    "",
    reviewNote,
    "",
    "Note: Claiming allows your school to reply with official documentation. Published FRC orders remain visible under ShalaCheck's no-pay-to-delete rule.",
    "",
    "— ShalaCheck",
  ].join("\n");

  const html = `
    <div style="font-family:sans-serif;line-height:1.5;color:#111;">
      <p>Hello ${escapeHtml(claimantName)},</p>
      <p>We received your school profile claim for <strong>${escapeHtml(schoolName)}</strong>.</p>
      <p><strong>Reference ID:</strong> <code>${escapeHtml(referenceId)}</code></p>
      <p>${escapeHtml(reviewNote)}</p>
      <p style="font-size:13px;color:#555;">Claiming allows your school to reply with official documentation. Published FRC orders remain visible under ShalaCheck's no-pay-to-delete rule.</p>
      <p>— ShalaCheck</p>
    </div>
  `;

  return sendEmail({ to, subject, text, html });
}

export async function sendClaimApprovedEmail({
  to,
  claimantName,
  schoolName,
  referenceId,
}: {
  to: string;
  claimantName: string;
  schoolName: string;
  referenceId: string;
}): Promise<EmailSendResult> {
  const subject = `Claim approved for ${schoolName} (${referenceId})`;
  const text = [
    `Hello ${claimantName},`,
    "",
    `Your claim for ${schoolName} (Reference ID: ${referenceId}) has been approved.`,
    "The school profile is now marked as Claimed — school can reply with documentation.",
    "",
    "You may now submit an official fee circular to be published as a separate School Submitted schedule alongside any FRC order.",
    "",
    "— ShalaCheck",
  ].join("\n");

  const html = `
    <div style="font-family:sans-serif;line-height:1.5;color:#111;">
      <p>Hello ${escapeHtml(claimantName)},</p>
      <p>Your claim for <strong>${escapeHtml(schoolName)}</strong> (Reference ID: <code>${escapeHtml(referenceId)}</code>) has been approved.</p>
      <p>The school profile is now marked as <em>Claimed — school can reply with documentation</em>. Official fee circulars you provide will be published as a separate <strong>School Submitted</strong> schedule alongside any FRC order.</p>
      <p>— ShalaCheck</p>
    </div>
  `;

  return sendEmail({ to, subject, text, html });
}

export async function sendClaimRejectedEmail({
  to,
  claimantName,
  schoolName,
  referenceId,
  reason,
}: {
  to: string;
  claimantName: string;
  schoolName: string;
  referenceId: string;
  reason: string;
}): Promise<EmailSendResult> {
  const subject = `Claim decision for ${schoolName} (${referenceId})`;
  const text = [
    `Hello ${claimantName},`,
    "",
    `Your claim for ${schoolName} (Reference ID: ${referenceId}) could not be approved at this time.`,
    `Reason: ${reason}`,
    "",
    "You may submit a new claim with updated official documentation if needed.",
    "",
    "— ShalaCheck",
  ].join("\n");

  const html = `
    <div style="font-family:sans-serif;line-height:1.5;color:#111;">
      <p>Hello ${escapeHtml(claimantName)},</p>
      <p>Your claim for <strong>${escapeHtml(schoolName)}</strong> (Reference ID: <code>${escapeHtml(referenceId)}</code>) could not be approved at this time.</p>
      <p><strong>Reason:</strong> ${escapeHtml(reason)}</p>
      <p>You may submit a new claim with updated official documentation if needed.</p>
      <p>— ShalaCheck</p>
    </div>
  `;

  return sendEmail({ to, subject, text, html });
}
