import Link from "next/link";
export default function NotFound() { return <div className="shell empty-page"><span className="empty-rank">#404</span><h1>This position is open.</h1><p>The page or listing you requested could not be found.</p><Link className="secondary-button" href="/">Return to the leaderboard</Link></div>; }
