const target = (process.argv[2] || process.env.VERCEL_ENV || "").trim().toLowerCase();

if (target !== "preview" && target !== "production") {
  console.error("Usage: pnpm deployment:check <preview|production>");
  process.exitCode = 1;
} else {
  const required = [
    "SUPABASE_URL",
    "PUBLIC_APP_URL",
    "NEXT_PUBLIC_APP_URL",
    "NEXT_PUBLIC_APP_DOMAIN",
    "UPSTASH_REDIS_REST_URL",
    "UPSTASH_REDIS_REST_TOKEN",
    "CRON_SECRET",
    "PAYMENT_PROVIDER",
    "RAZORPAY_MODE",
    "NEXT_PUBLIC_RAZORPAY_KEY_ID",
    "RAZORPAY_KEY_ID",
    "RAZORPAY_KEY_SECRET",
    "RAZORPAY_WEBHOOK_SECRET",
    "WEBHOOK_PAYLOAD_HASH_KEY",
    "BID_CURRENCY",
    "BID_LOCALE",
    "MIN_OPENING_BID_INR",
    "NEXT_PUBLIC_MIN_OPENING_BID_INR",
    "RANK_INCREMENT_INR",
    "TOP_SPOT_INCREMENT_INR",
    "NEXT_PUBLIC_TOP_SPOT_INCREMENT_INR",
    "MAX_BID_INR",
    "REQUIRE_LISTING_APPROVAL",
    "PRODUCT_IMAGE_MAX_MB",
    "PRODUCT_IMAGE_MIN_DIMENSION",
    "HEALTH_PRODUCT_DISCLAIMER",
    "ADMIN_BASIC_USERNAME",
    "ADMIN_BASIC_PASSWORD",
    "GOOGLE_SHEETS_SYNC_TOKEN",
    "DEMO_MODE",
  ];
  const value = (name) => process.env[name]?.trim() || "";
  const errors = [];
  const missing = required.filter((name) => !value(name));
  if (!value("SUPABASE_SECRET_KEY") && !value("SUPABASE_SERVICE_ROLE_KEY")) {
    missing.push("SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY");
  }
  if (missing.length) errors.push(`Missing variables: ${missing.join(", ")}`);

  const url = (name) => {
    try {
      const parsed = new URL(value(name));
      if (parsed.protocol !== "https:") throw new Error();
      return parsed;
    } catch {
      if (value(name)) errors.push(`${name} must be a valid HTTPS URL.`);
      return null;
    }
  };
  const publicAppUrl = url("PUBLIC_APP_URL");
  const nextPublicAppUrl = url("NEXT_PUBLIC_APP_URL");
  url("SUPABASE_URL");
  url("UPSTASH_REDIS_REST_URL");

  if (publicAppUrl && nextPublicAppUrl && publicAppUrl.origin !== nextPublicAppUrl.origin) {
    errors.push("PUBLIC_APP_URL and NEXT_PUBLIC_APP_URL must use the same origin.");
  }
  for (const [name, parsed] of [["PUBLIC_APP_URL", publicAppUrl], ["NEXT_PUBLIC_APP_URL", nextPublicAppUrl]]) {
    if (parsed && (parsed.pathname !== "/" || parsed.search || parsed.hash || parsed.username || parsed.password)) {
      errors.push(`${name} must be an origin without a path, query, credentials, or fragment.`);
    }
  }
  if (publicAppUrl && value("NEXT_PUBLIC_APP_DOMAIN") !== publicAppUrl.host) {
    errors.push("NEXT_PUBLIC_APP_DOMAIN must equal the host in PUBLIC_APP_URL.");
  }
  if (value("PAYMENT_PROVIDER") && value("PAYMENT_PROVIDER") !== "razorpay") {
    errors.push("PAYMENT_PROVIDER must be razorpay for Preview and Production deployments.");
  }

  const expectedMode = target === "production" ? "live" : "test";
  const expectedKeyPrefix = `rzp_${expectedMode}_`;
  if (value("RAZORPAY_MODE") && value("RAZORPAY_MODE") !== expectedMode) {
    errors.push(`RAZORPAY_MODE must be ${expectedMode} for ${target}.`);
  }
  for (const keyName of ["NEXT_PUBLIC_RAZORPAY_KEY_ID", "RAZORPAY_KEY_ID"]) {
    if (value(keyName) && !value(keyName).startsWith(expectedKeyPrefix)) {
      errors.push(`${keyName} must start with ${expectedKeyPrefix} for ${target}.`);
    }
  }
  if (value("NEXT_PUBLIC_RAZORPAY_KEY_ID") !== value("RAZORPAY_KEY_ID")) {
    errors.push("NEXT_PUBLIC_RAZORPAY_KEY_ID and RAZORPAY_KEY_ID must match.");
  }
  if (value("RAZORPAY_KEY_SECRET") && value("RAZORPAY_KEY_SECRET") === value("RAZORPAY_WEBHOOK_SECRET")) {
    errors.push("RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET must be different values.");
  }

  const positiveInteger = (name) => {
    const parsed = Number(value(name));
    if (value(name) && (!Number.isSafeInteger(parsed) || parsed <= 0)) errors.push(`${name} must be a positive integer.`);
    return parsed;
  };
  const minimumBid = positiveInteger("MIN_OPENING_BID_INR");
  const publicMinimumBid = positiveInteger("NEXT_PUBLIC_MIN_OPENING_BID_INR");
  positiveInteger("RANK_INCREMENT_INR");
  const topIncrement = positiveInteger("TOP_SPOT_INCREMENT_INR");
  const publicTopIncrement = positiveInteger("NEXT_PUBLIC_TOP_SPOT_INCREMENT_INR");
  const maximumBid = positiveInteger("MAX_BID_INR");
  const imageMaxMb = positiveInteger("PRODUCT_IMAGE_MAX_MB");
  const imageMinDimension = positiveInteger("PRODUCT_IMAGE_MIN_DIMENSION");

  if (minimumBid && publicMinimumBid && minimumBid !== publicMinimumBid) {
    errors.push("NEXT_PUBLIC_MIN_OPENING_BID_INR must match MIN_OPENING_BID_INR.");
  }
  if (topIncrement && publicTopIncrement && topIncrement !== publicTopIncrement) {
    errors.push("NEXT_PUBLIC_TOP_SPOT_INCREMENT_INR must match TOP_SPOT_INCREMENT_INR.");
  }
  if (minimumBid && maximumBid && maximumBid < minimumBid) errors.push("MAX_BID_INR must not be below MIN_OPENING_BID_INR.");
  if (imageMaxMb > 4) errors.push("PRODUCT_IMAGE_MAX_MB must be 4 or lower for deployed request limits.");
  if (imageMinDimension > 4_000) errors.push("PRODUCT_IMAGE_MIN_DIMENSION must be 4000 or lower.");
  if (value("BID_CURRENCY") && value("BID_CURRENCY") !== "INR") errors.push("BID_CURRENCY must be INR.");
  if (value("BID_LOCALE") && value("BID_LOCALE") !== "en-IN") errors.push("BID_LOCALE must be en-IN.");
  if (value("DEMO_MODE") && value("DEMO_MODE") !== "false") errors.push("DEMO_MODE must be false in deployed environments.");
  if (value("REQUIRE_LISTING_APPROVAL") && !["true", "false"].includes(value("REQUIRE_LISTING_APPROVAL"))) {
    errors.push("REQUIRE_LISTING_APPROVAL must be true or false.");
  }
  if (value("GOOGLE_SHEETS_SYNC_TOKEN") && value("GOOGLE_SHEETS_SYNC_TOKEN").length < 32) {
    errors.push("GOOGLE_SHEETS_SYNC_TOKEN must be at least 32 characters.");
  }

  if (errors.length) {
    console.error(`Deployment environment preflight failed for ${target}:`);
    for (const error of errors) console.error(`- ${error}`);
    process.exitCode = 1;
  } else {
    console.log(`Deployment environment preflight passed for ${target}.`);
  }
}
