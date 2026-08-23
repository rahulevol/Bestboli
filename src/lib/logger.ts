import * as Sentry from "@sentry/nextjs";

type LogLevel = "info" | "warn" | "error";

const blockedKeys = /secret|token|authorization|card|cookie|raw_payload|service_role/i;

function sanitize(fields: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(fields).filter(([key]) => !blockedKeys.test(key)));
}

export function log(level: LogLevel, event: string, fields: Record<string, unknown> = {}) {
  const safeFields = sanitize(fields);
  const entry = JSON.stringify({ level, event, at: new Date().toISOString(), ...safeFields });
  if (level === "error") console.error(entry);
  else if (level === "warn") console.warn(entry);
  else console.info(entry);
}

export function reportError(event: string, error: unknown, fields: Record<string, unknown> = {}) {
  const safeFields = sanitize(fields);
  log("error", event, { ...safeFields, reason: error instanceof Error ? error.message : "unknown" });
  if (process.env.SENTRY_DSN) {
    Sentry.withScope((scope) => {
      scope.setTag("best_boli.event", event);
      scope.setExtras(safeFields);
      Sentry.captureException(error);
    });
  }
}
