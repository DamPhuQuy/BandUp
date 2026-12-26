export function StatsGrid({
  loaded,
  uploadCount,
  totalItems,
  readyCount,
}: {
  loaded: boolean;
  uploadCount: number;
  totalItems: number;
  readyCount: number;
}) {
  const count = (value: number) => loaded ? value : '—';
  return (
    <section className="stats-grid">
      <article className="stat-card">
        <span className="stat-label">Documents</span>
        <strong>{count(uploadCount)}</strong>
        <span className="stat-foot">Uploaded to your library</span>
      </article>
      <article className="stat-card">
        <span className="stat-label">Extracted questions</span>
        <strong>{count(totalItems)}</strong>
        <span className="stat-foot">Pending review or approved</span>
      </article>
      <article className="stat-card">
        <span className="stat-label">Ready for practice</span>
        <strong>{count(readyCount)}</strong>
        <span className="stat-foot">Fully approved documents</span>
      </article>
    </section>
  );
}
