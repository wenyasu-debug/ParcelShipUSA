/** Send the Better Auth reset link. Requires RESEND_API_KEY on the server. */
export async function sendPasswordResetEmail(args: { to: string; url: string }): Promise<void> {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) {
    throw new Error("We could not email a reset link yet. Write to info@parcelshipusa.com and we will reset it.");
  }
  const from = process.env.RESET_EMAIL_FROM?.trim() || "Parcelship USA <info@parcelshipusa.com>";
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [args.to],
      subject: "Reset your Parcelship USA password",
      text: [
        "Choose a new password for your Parcelship USA account.",
        "This link expires in one hour.",
        "",
        args.url,
        "",
        "If you did not ask for this, you can ignore this email.",
      ].join("\n"),
    }),
  });
  if (!res.ok) {
    throw new Error(`Could not send the reset email (${res.status}).`);
  }
}
