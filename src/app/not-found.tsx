import Link from "next/link";
export default function NotFound() { return <div className="shell empty-page"><span className="empty-rank">#404</span><h1>That listing couldn&apos;t be found.</h1><p>It may have moved, expired or been removed.</p><Link className="secondary-button" href="/">Back to the Board</Link></div>; }
