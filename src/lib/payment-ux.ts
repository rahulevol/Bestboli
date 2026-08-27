type JsonRecord = Record<string, unknown>;

const SETUP_TIMEOUT_MS = 20_000;
const PRIVATE_ERROR_TERMS = /razorpay|provider|signature|secret|supabase|redis|database|internal/i;

export async function postPaymentJson(url: string, body: JsonRecord): Promise<{ response: Response; payload: JsonRecord }> {
  const controller = new AbortController();
  let timedOut = false;
  const timeout = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, SETUP_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const payload = await response.json().catch(() => ({})) as JsonRecord;
    return { response, payload };
  } catch (error) {
    if (timedOut) throw new Error("Secure checkout took too long to respond. No payment was started. Please try again.");
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}

export function getPaymentSetupErrorMessage(response: Response, payload: JsonRecord, subject: string): string {
  if (response.status === 429) return "We’re receiving several checkout requests right now. Please wait a moment and try again; no payment was started.";
  if (response.status === 503) return "Secure checkout is temporarily busy. Please wait a moment and try again; no payment was started.";
  if (response.status >= 500) return `We could not prepare ${subject} right now. Please try again; no payment was started.`;

  const serverMessage = typeof payload.error === "string" ? payload.error.trim() : "";
  if (!serverMessage || PRIVATE_ERROR_TERMS.test(serverMessage)) {
    return `We could not prepare ${subject}. Please try again or contact support; no payment was started.`;
  }
  return serverMessage;
}
