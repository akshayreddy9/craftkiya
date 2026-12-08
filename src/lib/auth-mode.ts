import "server-only";

/**
 * Email codes switch. Set EMAIL_CODES=off in Vercel while no email service is available: accounts are then
 * created already verified (email + password, no code), and code, resend and reset-by-email screens are hidden.
 * Remove the variable (or set it to "on") and redeploy to bring email codes back.
 */
export const emailCodesEnabled = () => (process.env.EMAIL_CODES || "on").toLowerCase() !== "off";
