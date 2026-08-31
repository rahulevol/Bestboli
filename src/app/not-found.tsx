import { EditorialLink, SectionLabel, SplitHeadline } from "@/components/editorial-ui";

export default function NotFound() {
  return (
    <div className="shell empty-page empty-page--editorial">
      <SectionLabel>Position unavailable</SectionLabel>
      <span className="empty-page__404" aria-hidden="true">#404</span>
      <SplitHeadline as="h1" lines={["This position", "doesn't exist."]} />
      <p>It may have moved, expired or left the board.</p>
      <EditorialLink href="/">Back to the board</EditorialLink>
    </div>
  );
}
