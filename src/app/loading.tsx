export default function Loading() {
  return (
    <div className="shell loading-board" aria-label="Loading the board" aria-busy="true">
      <div className="loading-board__eyebrow" />
      <div className="loading-board__title" />
      <div className="loading-board__copy" />
      <div className="loading-board__grid">
        {Array.from({ length: 6 }, (_, index) => <div key={index} className="loading-board__card"><span /><strong /><small /></div>)}
      </div>
    </div>
  );
}
