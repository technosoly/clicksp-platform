/**
 * The last line of a sign-in SMS for the WebOTP API: "@host #code".
 * Chrome on Android reads the code from an SMS whose last line names the
 * page's host (https://web.dev/articles/web-otp, format from the WICG
 * "Origin-bound one-time codes delivered via SMS" spec). The host must be
 * exactly the site's (clicksp.ir is not www.clicksp.ir). Returns null when
 * APP_URL is not a usable URL, so the SMS is sent without the line.
 */
export function webOtpLine(appUrl: string, code: string): string | null {
  let host: string;
  try {
    host = new URL(appUrl).hostname;
  } catch {
    return null;
  }
  if (!host || !/^[a-z0-9.-]+$/i.test(host) || !/^\d{4,10}$/.test(code)) return null;
  return `@${host.toLowerCase()} #${code}`;
}

/** Adds the WebOTP line to an SMS text after a blank line (the spec wants it last). */
export function withWebOtpLine(text: string, appUrl: string, code: string): string {
  const line = webOtpLine(appUrl, code);
  return line ? `${text.trimEnd()}\n\n${line}` : text;
}
