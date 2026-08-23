"use client";
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) { return <div className="shell empty-page"><span className="empty-rank">#—</span><h1>The board hit a snag.</h1><p>No ranking or payment state was changed. Try loading this view again.</p><button className="secondary-button" onClick={reset}>Try again</button></div>; }
