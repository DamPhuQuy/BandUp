import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'wouter';
import { api, messageOf } from '../api/client';
import { useAuth } from '../app/auth-context';
import { ErrorAlert, StatusBadge } from '../components/layout';

interface UploadSummary {
  id: string; original_name: string; display_title: string; created_at: string;
  status: string; item_count: number; approved_count: number;
}

export function DashboardPage() {
  const { user } = useAuth();
  const [, navigate] = useLocation();
  const [uploads, setUploads] = useState<UploadSummary[]>([]);
  const [maxMb, setMaxMb] = useState(20);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [selectedFileName, setSelectedFileName] = useState('');

  async function load() {
    try {
      const [result, config] = await Promise.all([
        api<{ uploads: UploadSummary[] }>('/api/uploads'),
        api<{ maxUploadBytes: number }>('/api/config'),
      ]);
      setUploads(result.uploads);
      setMaxMb(Math.floor(config.maxUploadBytes / (1024 * 1024)));
    } catch (reason) { setError(messageOf(reason)); }
    finally { setLoaded(true); }
  }
  useEffect(() => { void load(); }, []);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setBusy(true);
    const form = new FormData(event.currentTarget);
    try {
      const result = await api<{ id: string }>('/api/uploads', { method: 'POST', body: form });
      navigate(`/uploads/${result.id}`);
    } catch (reason) { setError(messageOf(reason)); }
    finally { setBusy(false); }
  }

  const ready = uploads.filter((item) => item.status === 'complete').length;
  const totalItems = uploads.reduce((sum, item) => sum + Number(item.item_count), 0);
  const visible = uploads.slice(0, 8);

  return (
    <>
      <section className="welcome"><div><div className="eyebrow">GÓC HỌC TẬP CỦA BẠN</div><h1>Chào {user?.display_name ?? 'bạn'} <span className="wave">✳</span></h1><p>Tổ chức đề thành những phiên luyện nhỏ, vừa với mục tiêu hôm nay.</p></div><Link className="button button-ghost" href="/practice">Vào luyện tập <span>→</span></Link></section>
      {error ? <ErrorAlert>{error}</ErrorAlert> : null}
      <section className="stats-grid">
        <article className="stat-card"><span className="stat-label">ĐỀ CỦA BẠN</span><strong>{String(uploads.length).padStart(2, '0')}</strong><span className="stat-foot">tài liệu đã tải lên</span><span className="stat-glyph glyph-lilac">▤</span></article>
        <article className="stat-card"><span className="stat-label">CÂU HỎI ĐÃ TRÍCH XUẤT</span><strong>{String(totalItems).padStart(2, '0')}</strong><span className="stat-foot">chờ bạn rà soát hoặc đã duyệt</span><span className="stat-glyph glyph-mint">◈</span></article>
        <article className="stat-card"><span className="stat-label">SẴN SÀNG LUYỆN</span><strong>{String(ready).padStart(2, '0')}</strong><span className="stat-foot">đề đã được bạn duyệt</span><span className="stat-glyph glyph-peach">↗</span></article>
      </section>
      <section className="dashboard-grid">
        <section className="panel upload-panel"><div className="panel-heading"><div><div className="eyebrow">BẮT ĐẦU TỪ TÀI LIỆU CỦA BẠN</div><h2>Tải đề lên</h2></div><span className="panel-icon">↥</span></div>
          <form className="upload-form" onSubmit={(event) => void upload(event)}>
            <label className="dropzone" htmlFor="exam-file"><span className="upload-symbol">＋</span><strong>{selectedFileName || 'Chọn một file để tải lên'}</strong><span>PDF, DOCX, PNG hoặc JPEG · tối đa {maxMb} MB</span><input id="exam-file" type="file" name="file" accept=".pdf,.docx,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" onChange={(event) => setSelectedFileName(event.currentTarget.files?.[0]?.name ?? '')} required /></label>
            <label className="title-field">Tên đề <span className="optional">không bắt buộc</span><input type="text" name="title" maxLength={120} placeholder="Ví dụ: Reading practice · tuần 1" /></label>
            <label className="privacy-consent"><input type="checkbox" name="allow_ai_processing" value="yes" required /><span>Tôi đồng ý gửi nội dung tài liệu đến OpenAI để phân tích; nếu OpenAI lỗi, Gemini có thể nhận cùng tài liệu làm dự phòng.</span></label>
            <button className="button button-primary" type="submit" disabled={busy}>{busy ? 'Đang tải file…' : 'Tải lên và phân tích'} <span aria-hidden="true">→</span></button>
          </form>
          <p className="fine-print">File gốc được giữ trong vùng lưu trữ riêng; chỉ bản phân tích được gửi đến API đã cấu hình. Xem lại preview trước khi lưu cấu trúc vào thư viện.</p>
        </section>
        <section className="panel library-panel"><div className="panel-heading"><div><div className="eyebrow">THƯ VIỆN RIÊNG</div><h2>Đề đã tải lên</h2></div><Link className="small-link" href="/history">Lịch sử luyện tập →</Link></div>
          <div className="upload-list">{visible.length ? visible.map((item) => <Link className="upload-row" href={`/uploads/${item.id}`} key={item.id}>
            <span className="file-icon">{item.original_name.split('.').pop()?.slice(0, 3).toUpperCase() || 'DOC'}</span>
            <span className="upload-main"><strong>{item.display_title || item.original_name}</strong><small>{item.item_count} câu · {item.created_at.slice(0, 10)}</small></span>
            <StatusBadge status={item.status} /><span className="row-arrow">→</span>
          </Link>) : <div className="empty-state"><span className="empty-icon">▱</span><strong>{loaded ? 'Chưa có đề nào' : 'Đang tải thư viện…'}</strong><p>Tải tài liệu đầu tiên lên để tạo bộ câu hỏi của riêng bạn.</p></div>}</div>
          {ready ? <Link className="button button-secondary button-wide" href="/practice">Chọn kỹ năng để luyện <span>→</span></Link> : null}
        </section>
      </section>
      <section className="notice-strip"><span className="notice-mark">i</span><p>Skill và dạng câu hỏi do LLM đề xuất, cần bạn kiểm tra trước khi duyệt. Bản này không đánh giá độ khó hoặc dự đoán band IELTS.</p></section>
    </>
  );
}
