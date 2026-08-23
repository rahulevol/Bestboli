"use client";
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) { return <html lang="en"><body><main className="shell empty-page"><h1>Best Boli is temporarily unavailable.</h1><p>No payment state was changed.</p><button onClick={reset}>Try again</button></main></body></html>; }
