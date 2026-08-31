import { ActivityFeed } from "@/components/activity-feed";
import { BoardEmptyState } from "@/components/editorial-ui";
import { RankRow } from "@/components/rank-row";
import { SponsoredDisclosure } from "@/components/sponsored-disclosure";
import { targetToTakeRank } from "@/lib/ranking";
import type { ActivityItem, LeaderboardPage } from "@/types/domain";

export function Leaderboard({ board, activity = [] }: { board: LeaderboardPage; activity?: ActivityItem[] }) {
  if (!board.entries.length) return <BoardEmptyState copy="Nothing has made a move here yet." />;
  return (
    <div className="leaderboard-list">
      <SponsoredDisclosure compact />
      {board.entries.map((entry, index) => (
        <div className="rank-row-shell" key={entry.id}>
          <RankRow entry={entry} target={targetToTakeRank(board.entries, index + 1)} period={board.period} />
          {index === 4 && activity.length ? <ActivityFeed items={activity} /> : null}
        </div>
      ))}
    </div>
  );
}
