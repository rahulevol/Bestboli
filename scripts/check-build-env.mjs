const target = (process.env.VERCEL_ENV || "").trim().toLowerCase();

if (target === "preview" || target === "production") {
  process.argv[2] = target;
  await import("./check-deployment-env.mjs");
} else {
  console.log("Skipping deployment environment preflight outside Vercel Preview/Production.");
}
