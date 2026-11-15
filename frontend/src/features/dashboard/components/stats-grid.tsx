export function StatsGrid({
  uploadCount,
  totalItems,
  readyCount,
}: {
  uploadCount: number;
  totalItems: number;
  readyCount: number;
}) {
  return (
    <section className="stats-grid">
      <article className="stat-card">
        <span className="stat-label">ĐỀ CỦA BẠN</span>
        <strong>{String(uploadCount).padStart(2, '0')}</strong>
        <span className="stat-foot">tài liệu đã tải lên</span>
      </article>
      <article className="stat-card">
        <span className="stat-label">CÂU HỎI ĐÃ TRÍCH XUẤT</span>
        <strong>{String(totalItems).padStart(2, '0')}</strong>
        <span className="stat-foot">chờ bạn rà soát hoặc đã duyệt</span>
      </article>
      <article className="stat-card">
        <span className="stat-label">SẴN SÀNG LUYỆN</span>
        <strong>{String(readyCount).padStart(2, '0')}</strong>
        <span className="stat-foot">đề đã được bạn duyệt</span>
      </article>
    </section>
  );
}
