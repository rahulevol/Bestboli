import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "How the board works",
  description: "List, make your move, rise and get discovered on Best Boli's open sponsored leaderboard.",
  alternates: { canonical: "/rules" },
};

const steps = [
  ["01", "List", "Bring something worth discovering.", "Add your product, startup, website, app, service or brand."],
  ["02", "Make your move", "Choose how much attention you're competing for.", "Sponsor your listing and enter the rankings."],
  ["03", "Rise", "The stronger the sponsored position, the higher you move.", "Rankings update as new activity happens."],
  ["04", "Get discovered", "Visitors continue directly to your destination.", "Best Boli sends attention outward instead of trapping visitors in another checkout journey."],
] as const;

export default function RulesPage() {
  return (
    <article className="shell prose-page how-it-works-page">
      <span className="eyebrow">How it works</span>
      <h1>One board. One visible ranking signal.</h1>
      <p>Every completed move counts. Every sponsored position is visible.</p>
      <ol className="journey-steps">{steps.map(([number, title, headline, copy]) => <li key={number}><span>{number}</span><div><small>{title}</small><h2>{headline}</h2><p>{copy}</p></div></li>)}</ol>
      <aside className="transparency-note"><span className="eyebrow">One rule everyone can see.</span><h2>Sponsored placement determines the paid leaderboard.</h2><p>It does not represent a quality rating or editorial endorsement. Trending is a separate activity signal and never secretly changes sponsored rank.</p></aside>
      <Link className="primary-link" href="/submit">Make Your Move →</Link>
    </article>
  );
}
