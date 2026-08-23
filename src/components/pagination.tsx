import Link from "next/link";

export function Pagination({ page, pageSize, total, basePath = "/", period = "all-time" }: { page: number; pageSize: number; total: number; basePath?: string; period?: string }) {
  if (total <= pageSize) return <div className="result-count">Showing {total} {total === 1 ? "listing" : "listings"}</div>;
  const first = (page - 1) * pageSize + 1;
  const last = Math.min(total, page * pageSize);
  const href = (next: number) => `${basePath}?period=${period}&page=${next}`;
  return <nav className="pagination" aria-label="Leaderboard pages"><span>{first}–{last} of {total}</span><div>{page > 1 && <Link href={href(page - 1)}>Previous</Link>}{last < total && <Link href={href(page + 1)}>Next</Link>}</div></nav>;
}
