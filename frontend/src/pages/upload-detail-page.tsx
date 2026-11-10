import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'wouter';
import { api, messageOf } from '../api/client';
import { Breadcrumbs, ConfirmButton, ErrorAlert, ITEM_TYPES, SKILL_NAMES, StatusBadge } from '../components/layout';

interface SourceRef { page?: string; line?: string; excerpt?: string }
interface Choice { key: string; text: string }
interface PreviewQuestion { number: string; prompt: string; options: Choice[]; answer_text: string; source_ref: SourceRef; answer_source_ref: SourceRef }
interface PreviewGroup { instructions: string; skill: string; task_type: string; source_ref: SourceRef; questions: PreviewQuestion[] }
interface PreviewStimulus { kind: string; title: string; content: string; source_ref: SourceRef; groups: PreviewGroup[] }
interface Preview { provider: string; model: string; extraction: { document_title: string; warnings: string[]; stimuli: PreviewStimulus[] } }
interface UploadRecord {
  id: string; original_name: string; display_title: string; size_bytes: number; status: string;
  analysis_method?: string | null; analysis_version?: string; preview_pending: number; error_code?: string | null;
  created_at: string; item_count?: number;
}
interface ItemRecord {
  id: string; number: string; position: number; prompt: string; options_json: string; answer_text: string | null;
  skill: string; task_type: string; review_status: string; source_ref_json: string;
}
interface StimulusRecord { id: string; title: string; content: string; kind: string; source_ref_json: string }
interface Detail {
  upload: UploadRecord; mode: 'preview' | 'preview_recovery' | 'review'; preview?: Preview;
  recoveryReason?: string; stimuli?: StimulusRecord[]; items?: ItemRecord[];
}

function parsedJson<T>(value: string, fallback: T): T {
  try { return JSON.parse(value) as T; } catch { return fallback; }
}
function locationNote(source: SourceRef | undefined, label = '') {
  if (!source) return null;
  const where = [source.page ? `trang ${source.page}` : '', source.line ? `dòng ${source.line}` : ''].filter(Boolean).join(' · ');
  if (!where && !source.excerpt) return null;
  return <small className="source-location">{label ? `${label}: ` : ''}{where}{source.excerpt ? <> <span className="source-excerpt">“{source.excerpt}”</span></> : null}</small>;
}

function providerName(provider: string): string {
  const names: Record<string, string> = { openai: 'OpenAI', gemini: 'Gemini' };
  return names[provider] ?? provider;
}

export function UploadDetailPage({ id }: { id: string }) {
  const [, navigate] = useLocation();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const load = useCallback(async () => {
    try {
      const result = await api<Detail>(`/api/uploads/${encodeURIComponent(id)}`);
      setDetail(result);
      setError('');
      if (['queued', 'processing'].includes(result.upload.status)) {
        window.setTimeout(() => setRefreshKey((value) => value + 1), 2200);
      }
    } catch (reason) { setError(messageOf(reason)); }
    finally { setLoading(false); }
  }, [id]);
  useEffect(() => { void load(); }, [load, refreshKey]);

  async function action(path: string, method = 'POST', body?: unknown) {
    setError('');
    setNotice('');
    try {
      const result = await api<{ notice?: string }>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
      if (method === 'DELETE') {
        navigate('/');
        return;
      }
      if (result?.notice) setNotice(result.notice);
      await load();
    } catch (reason) { setError(messageOf(reason)); }
  }

  if (loading && !detail) return <section className="panel empty-panel"><h1>Đang mở tài liệu…</h1></section>;
  if (!detail) return <section className="panel empty-panel"><div className="empty-icon">!</div><h1>Không tìm thấy tài liệu</h1><p>{error || 'Tài liệu không tồn tại hoặc không thuộc tài khoản của bạn.'}</p><Link className="button button-secondary" href="/">Quay về thư viện</Link></section>;
  const { upload } = detail;
  const title = upload.display_title || upload.original_name;
  const pending = (detail.items ?? []).filter((item) => item.review_status === 'needs_review').length;

  return (
    <>
      <Breadcrumbs><span>{title}</span></Breadcrumbs>
      {notice ? <ErrorAlert kind="success">{notice}</ErrorAlert> : null}
      {error ? <ErrorAlert>{error}</ErrorAlert> : null}
      {detail.mode === 'preview' && detail.preview ? <PreviewView detail={detail} preview={detail.preview} onAction={action} /> : null}
      {detail.mode === 'preview_recovery' ? <PreviewRecovery upload={upload} reason={detail.recoveryReason ?? 'Preview chưa sẵn sàng.'} onAction={action} /> : null}
      {detail.mode === 'review' ? <>
        <section className="detail-hero"><div><div className="eyebrow">TÀI LIỆU CỦA BẠN</div><h1>{title}</h1><p>{upload.original_name} · {Math.floor(upload.size_bytes / 1024)} KB · {upload.analysis_method || 'Đang chờ phân tích'}{upload.analysis_version ? ` · cấu trúc ${upload.analysis_version}` : ''} · tải lên {upload.created_at.slice(0, 10)}</p></div><StatusBadge status={upload.status} /></section>
        <div className="detail-actions">
          {upload.status === 'failed' ? <ConfirmButton message="Phân tích lại sẽ thay thế nội dung đã trích xuất và các câu hỏi thủ công của đề này. Tiếp tục?" onConfirm={() => action(`/api/uploads/${id}/retry`)}>Thử phân tích lại</ConfirmButton> : null}
          <a className="button button-secondary" href={`/api/uploads/${id}/source`}>Tải file gốc</a>
          <ConfirmButton className="button button-danger" message="Xoá đề này và toàn bộ nội dung đã phân tích?" onConfirm={async () => { await action(`/api/uploads/${id}`, 'DELETE'); navigate('/'); }}>Xoá đề</ConfirmButton>
        </div>
        {upload.status === 'failed' ? <ErrorAlert>Phân tích chưa thành công ({upload.error_code || 'unknown'}). File gốc vẫn được lưu.</ErrorAlert> : null}
        {['queued', 'processing'].includes(upload.status) ? <ErrorAlert kind="info">Tài liệu đang được phân tích. Trang sẽ tự cập nhật khi preview sẵn sàng.</ErrorAlert> : null}
        <section className="panel source-panel"><div className="panel-heading"><div><div className="eyebrow">NGỮ CẢNH ĐƯỢC TRÍCH XUẤT</div><h2>Passage và hướng dẫn</h2></div><span className="count-pill">{detail.stimuli?.length ?? 0} phần</span></div>
          {(detail.stimuli ?? []).length ? detail.stimuli?.map((stimulus) => <details className="source-block" key={stimulus.id}><summary>{stimulus.title}<span>{stimulus.content.length} ký tự</span></summary><pre>{stimulus.content}</pre></details>) : <p className="muted">Chưa trích xuất được nội dung.</p>}
        </section>
        <section className="review-section"><div className="section-heading"><div><div className="eyebrow">RÀ SOÁT TRƯỚC KHI LUYỆN</div><h2>Câu hỏi <span className="muted">({detail.items?.length ?? 0})</span></h2><p>Có thể duyệt hàng loạt các câu đủ điều kiện. Câu thiếu nội dung, metadata, lựa chọn hợp lệ hoặc có đáp án không khớp vẫn cần xử lý riêng. Chỉ câu đã duyệt mới xuất hiện trong phiên luyện.</p></div>
          <div className="review-toolbar">
            {pending && !['queued', 'processing'].includes(upload.status) ? <ConfirmButton className="button button-primary" message="Duyệt các câu đủ điều kiện trong đề này? Câu thiếu dữ liệu hoặc có lựa chọn, đáp án không hợp lệ vẫn cần rà soát." onConfirm={() => action(`/api/uploads/${id}/approve-bulk`)}>Duyệt hàng loạt ({pending})</ConfirmButton> : null}
            {!['queued', 'processing'].includes(upload.status) ? <button className="button button-secondary" type="button" onClick={() => void action(`/api/uploads/${id}/items`)}>＋ Thêm câu hỏi</button> : null}
          </div>
        </div>
          {(detail.items ?? []).length ? detail.items?.map((item, index) => <QuestionReviewCard key={item.id} item={item} index={index} onSaved={async (itemNotice) => { setNotice(itemNotice); await load(); }} />) : <div className="empty-state compact"><strong>Chưa phát hiện câu hỏi</strong><p>Bạn vẫn có thể thêm câu hỏi thủ công từ tài liệu này.</p></div>}
        </section>
      </> : null}
    </>
  );
}

function PreviewView({ detail, preview, onAction }: { detail: Detail; preview: Preview; onAction: (path: string, method?: string, body?: unknown) => Promise<void> }) {
  const [confirmed, setConfirmed] = useState(false);
  const upload = detail.upload;
  const extraction = preview.extraction;
  const questionCount = extraction.stimuli.reduce((sum, stimulus) => sum + stimulus.groups.reduce((subtotal, group) => subtotal + group.questions.length, 0), 0);
  return <>
    {extraction.warnings.length ? <div className="alert alert-error"><strong>Cần chú ý</strong><ul>{extraction.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul></div> : null}
    <section className="detail-hero"><div><div className="eyebrow">PREVIEW AI · CHƯA LƯU VÀO CÂU HỎI</div><h1>{upload.display_title || upload.original_name}</h1><p>{upload.original_name} · {providerName(preview.provider)} / {preview.model} · {questionCount} câu dự kiến</p>{extraction.document_title ? <p className="muted">Tiêu đề nhận diện: {extraction.document_title}</p> : null}</div><StatusBadge status={upload.status} /></section>
    <div className="detail-actions"><a className="button button-secondary" href={`/api/uploads/${upload.id}/source`}>Tải file gốc</a><ConfirmButton className="button button-danger" message="Xoá đề này và preview hiện tại?" onConfirm={() => onAction(`/api/uploads/${upload.id}`, 'DELETE')}>Xoá đề</ConfirmButton></div>
    <div className="alert alert-info">Hãy rà soát passage, nhóm câu, lựa chọn, đáp án và vị trí nguồn. Chỉ khi bạn xác nhận, cấu trúc này mới được ghi vào các bảng câu hỏi; sau đó từng câu vẫn cần được duyệt để luyện tập.</div>
    {extraction.stimuli.length ? extraction.stimuli.map((stimulus, stimulusIndex) => <details className="source-block preview-stimulus" open key={`${stimulus.title}-${stimulusIndex}`}>
      <summary>{stimulus.title || 'Ngữ cảnh chưa có tiêu đề'} <span>{stimulus.kind}</span></summary>{locationNote(stimulus.source_ref)}<pre>{stimulus.content || 'Không trích xuất được nội dung stimulus.'}</pre>
      {stimulus.groups.map((group, groupIndex) => <section className="preview-group" key={`${group.skill}-${groupIndex}`}>
        <div className="eyebrow">{SKILL_NAMES[group.skill] ?? 'Chưa xác định'} · {ITEM_TYPES[group.task_type] ?? 'Chưa phân loại'}</div>
        {group.instructions ? <p className="preview-instructions">{group.instructions}</p> : null}{locationNote(group.source_ref, 'Nguồn nhóm câu hỏi')}
        {group.questions.length ? group.questions.map((question, questionIndex) => <article className="preview-question" key={`${question.number}-${questionIndex}`}>
          <header><strong>Câu {question.number}</strong>{locationNote(question.source_ref)}</header>
          <p>{question.prompt || 'Chưa trích xuất được nội dung câu hỏi.'}</p>
          {question.options.length ? <ul className="preview-options">{question.options.map((option, optionIndex) => <li key={`${option.key}-${optionIndex}`}><strong>{option.key}</strong><span>{option.text}</span></li>)}</ul> : null}
          <p className="preview-answer"><span>Đáp án nguồn:</span> {question.answer_text || 'Không thấy answer key trong nguồn'} {locationNote(question.answer_source_ref)}</p>
        </article>) : <p className="muted">Nhóm này chưa có câu hỏi.</p>}
      </section>)}
    </details>) : <section className="empty-state compact"><strong>Không trích xuất được stimulus hoặc câu hỏi.</strong><p>Bạn có thể phân tích lại hoặc xác nhận preview rỗng, rồi thêm câu thủ công.</p></section>}
    <details className="source-block raw-preview"><summary>Xem JSON đầy đủ</summary><pre>{JSON.stringify(extraction, null, 2)}</pre></details>
    <div className="preview-actions"><form onSubmit={(event) => { event.preventDefault(); void onAction(`/api/uploads/${upload.id}/confirm`, 'POST', { confirmed }); }}>
      <label className="privacy-consent"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.currentTarget.checked)} required /><span>Tôi đã xem preview và muốn lưu cấu trúc này vào thư viện.</span></label>
      <button className="button button-primary" type="submit">Xác nhận preview và lưu <span aria-hidden="true">→</span></button>
    </form>
    <ConfirmButton message="Bỏ preview này và gửi lại tài liệu đến OpenAI; Gemini sẽ được thử nếu OpenAI lỗi?" onConfirm={() => onAction(`/api/uploads/${upload.id}/retry-preview`)}>Phân tích lại</ConfirmButton></div>
  </>;
}

function PreviewRecovery({ upload, reason, onAction }: { upload: UploadRecord; reason: string; onAction: (path: string, method?: string) => Promise<void> }) {
  return <section className="panel"><div className="eyebrow">PREVIEW CẦN TẠO LẠI</div><h1>Preview không khả dụng</h1><p>{reason}</p><div className="detail-actions">
    <ConfirmButton className="button button-primary" message="Bỏ preview hiện tại và gửi lại tài liệu đến OpenAI; Gemini sẽ được thử nếu OpenAI lỗi?" onConfirm={() => onAction(`/api/uploads/${upload.id}/retry-preview`)}>Phân tích lại</ConfirmButton>
    <ConfirmButton className="button button-danger" message="Xoá đề này và preview hiện tại?" onConfirm={() => onAction(`/api/uploads/${upload.id}`, 'DELETE')}>Xoá đề</ConfirmButton>
  </div></section>;
}

function QuestionReviewCard({ item, index, onSaved }: { item: ItemRecord; index: number; onSaved: (notice: string) => Promise<void> }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const source = parsedJson<SourceRef & { question?: SourceRef; answer?: SourceRef }>(item.source_ref_json, {});
  const questionSource = source.question ?? source;
  const answerSource = source.answer;
  const options = parsedJson<Choice[]>(item.options_json, []);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const action = submitter?.value === 'approve' ? 'approve' : 'draft';
    setBusy(true);
    setError('');
    const form = new FormData(event.currentTarget);
    try {
      const result = await api<{ notice: string }>(`/api/items/${item.id}/review`, {
        method: 'POST', body: JSON.stringify({
          number: form.get('number'), prompt: form.get('prompt'), options: form.get('options'),
          answer: form.get('answer'), skill: form.get('skill'), task_type: form.get('task_type'), action,
        }),
      });
      await onSaved(result.notice);
    } catch (reason) { setError(messageOf(reason)); }
    finally { setBusy(false); }
  }
  return <article className="question-card" id={`item-${item.id}`}>
    <div className="question-card-head"><div><span className="question-number">CÂU {item.number || index + 1}</span>{locationNote(questionSource)}{answerSource?.page || answerSource?.line ? <small>{locationNote(answerSource, 'Đáp án')}</small> : null}</div>
      {item.review_status === 'approved' ? <span className="status status-complete">Đã duyệt</span> : <span className="status status-needs_review">Cần rà soát</span>}</div>
    {error ? <ErrorAlert>{error}</ErrorAlert> : null}
    <form className="review-form" onSubmit={(event) => void save(event)}>
      <div className="field-grid"><input type="hidden" name="number" value={item.number} />
        <label>Nội dung câu hỏi<textarea name="prompt" rows={3} maxLength={4000} defaultValue={item.prompt} required /></label>
        <label>Lựa chọn <span className="optional">mỗi lựa chọn một dòng: A. ...</span><textarea name="options" rows={4} placeholder={'A. ...\nB. ...'} defaultValue={options.map((option) => `${option.key}. ${option.text}`).join('\n')} /></label></div>
      <div className="field-grid field-grid-small">
        <label>Đáp án có trong đề<input name="answer" defaultValue={item.answer_text ?? ''} maxLength={200} placeholder="Để trống nếu nguồn không có đáp án" /></label>
        <label>Skill<select name="skill" defaultValue={item.skill}>{Object.entries(SKILL_NAMES).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
        <label>Dạng câu hỏi<select name="task_type" defaultValue={item.task_type}>{Object.entries(ITEM_TYPES).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
      </div>
      <div className="form-actions"><button className="button button-secondary" type="submit" name="action" value="draft" disabled={busy}>Lưu chỉnh sửa</button><button className="button button-primary" type="submit" name="action" value="approve" disabled={busy}>Duyệt để luyện</button></div>
    </form>
  </article>;
}
