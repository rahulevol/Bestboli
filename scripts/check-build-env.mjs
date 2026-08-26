const vercelTarget = (process.env.VERCEL_ENV || "").trim().toLowerCase();
const target = process.env.RENDER === "true" ? "production" : vercelTarget;

if (target === "preview" || target === "production") {
  process.argv[2] = target;
  await import("./check-deployment-env.mjs");
} else {
  console.log("Skipping deployment environment preflight outside a managed Preview/Production build.");
}
