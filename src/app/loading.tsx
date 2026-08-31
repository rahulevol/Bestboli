export default function Loading() {
  return (
    <div className="shell loading-board loading-board--editorial" aria-label="The board is loading" aria-busy="true">
      <strong>BEST BOLI</strong>
      <p>The board is loading...</p>
      <div className="loading-board__rank-shuffle" aria-hidden="true"><span>05</span><span>03</span><span>02</span><span>01</span></div>
    </div>
  );
}
