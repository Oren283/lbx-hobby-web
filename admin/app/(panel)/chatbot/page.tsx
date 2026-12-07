"use client";
import { useCallback, useEffect, useState } from "react";
import { Plus, RefreshCw, Trash2 } from "lucide-react";
import { useAdmin } from "@/lib/store";
import type { ChatConversation, ChatMessage, ChatSettings, ChatStats, KnowledgeChunk, KnowledgeDoc } from "@/lib/remote";
import { Badge, Btn, Card, Field, Modal, PageHead, Search, Stat, Table, Tabs, inputCls } from "@/components/ui";
import { cx } from "@/lib/format";

type Tab = "overview" | "conversations" | "knowledge" | "settings";
const num = (n: number) => n.toLocaleString("vi-VN");
const SOURCE_LABEL: Record<string, string> = { file: "Tệp chính sách", product: "Sản phẩm", post: "Tin tức", store: "Cửa hàng", custom: "Tài liệu admin" };

export default function ChatbotPage() {
  const [tab, setTab] = useState<Tab>("overview");
  return (
    <>
      <PageHead title="Chatbot AI" sub="LBX Bot: kho kiến thức, hội thoại, lượt dùng và cấu hình" />
      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        items={[["overview", "Tổng quan"], ["conversations", "Hội thoại"], ["knowledge", "Kho kiến thức"], ["settings", "Cấu hình"]]}
      />
      {tab === "overview" && <Overview />}
      {tab === "conversations" && <Conversations />}
      {tab === "knowledge" && <Knowledge />}
      {tab === "settings" && <Settings />}
    </>
  );
}

/* ───────────── Tổng quan ───────────── */
function Overview() {
  const { chatbotCall } = useAdmin();
  const [days, setDays] = useState(14);
  const [s, setS] = useState<ChatStats | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    chatbotCall((c) => c.stats(days)).then((r) => (r.error ? setErr(r.error) : (setErr(""), setS(r.data ?? null))));
  }, [chatbotCall, days]);
  if (!s) return <Card>{err ? <span role="alert" className="text-sm text-t-bad">{err}</span> : <span className="text-sm text-a-muted">Đang tải…</span>}</Card>;
  const max = Math.max(1, ...s.days.map((d) => d.requests));
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <Stat label="Lượt hỏi hôm nay" value={num(s.today.requests)} sub={`${num(s.today.tokensIn + s.today.tokensOut)} token`} />
        <Stat label={`Lượt hỏi ${days} ngày`} value={num(s.total.requests)} sub={`${num(s.total.tokensIn + s.total.tokensOut)} token`} />
        <Stat label="Bị chặn (injection)" value={num(s.total.flagged)} sub={`${num(s.total.blocked)} bị chặn do hạn mức / tắt bot`} />
        <Stat label="Lỗi Gemini" value={num(s.total.failures)} sub={`${num(s.conversations)} hội thoại đang lưu`} />
      </div>
      <Card
        title="Lượt hỏi theo ngày"
        right={
          <select value={days} onChange={(e) => setDays(+e.target.value)} className={`${inputCls} w-auto`} aria-label="Số ngày">
            {[7, 14, 30, 90].map((d) => <option key={d} value={d}>{d} ngày</option>)}
          </select>
        }
      >
        <div className="flex h-40 items-end gap-1" role="img" aria-label="Biểu đồ lượt hỏi theo ngày">
          {s.days.map((d) => (
            <div key={d.day} className="group relative flex h-full min-w-0 flex-1 items-end" title={`${d.day}: ${d.requests} lượt, ${num(d.tokensIn + d.tokensOut)} token`}>
              <div className={cx("w-full rounded-t-sm", d.requests ? "bg-brand" : "bg-a-line")} style={{ height: `${Math.max(d.requests ? 4 : 1, (d.requests / max) * 100)}%` }} />
            </div>
          ))}
        </div>
        <div className="flex justify-between text-xs text-a-muted"><span>{s.days[0].day}</span><span>{s.days.at(-1)?.day}</span></div>
      </Card>
      <Card title={`Kho kiến thức: ${num(s.knowledge.chunks)} đoạn`}>
        <div className="flex flex-wrap gap-2">
          {Object.entries(s.knowledge.bySource).map(([k, n]) => <Badge key={k} tone="info">{SOURCE_LABEL[k]}: {num(n)}</Badge>)}
        </div>
      </Card>
    </div>
  );
}

/* ───────────── Hội thoại ───────────── */
function Conversations() {
  const { chatbotCall } = useAdmin();
  const [q, setQ] = useState("");
  const [flagged, setFlagged] = useState(false);
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<ChatConversation[]>([]);
  const [pages, setPages] = useState(1);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState<(ChatConversation & { messages: ChatMessage[] }) | null>(null);
  const [del, setDel] = useState<ChatConversation | null>(null);

  const load = useCallback(async () => {
    const r = await chatbotCall((c) => c.conversations({ q: q || undefined, flagged: flagged || undefined, page }));
    if (r.error || !r.data) return setErr(r.error ?? "");
    setErr("");
    setRows(r.data.data);
    setPages(r.data.meta.totalPages);
  }, [chatbotCall, q, flagged, page]);
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  const view = async (id: string) => {
    const r = await chatbotCall((c) => c.conversation(id));
    if (r.error || !r.data) return setErr(r.error ?? "");
    setOpen(r.data);
  };
  const remove = async () => {
    if (!del) return;
    const r = await chatbotCall((c) => c.deleteConversation(del.id));
    if (r.error) return setErr(r.error);
    setDel(null);
    load();
  };

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2">
        <Search value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Tìm trong nội dung hội thoại" />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={flagged} onChange={(e) => { setFlagged(e.target.checked); setPage(1); }} /> Chỉ hội thoại bị chặn
        </label>
        <Btn icon={RefreshCw} title="Tải lại" onClick={load} />
      </div>
      {err && <span role="alert" className="text-sm text-t-bad">{err}</span>}
      <Table
        minWidth={760}
        rows={rows}
        onRow={(c) => view(c.id)}
        empty="Chưa có hội thoại nào."
        cols={[
          { h: "Câu hỏi đầu", r: (c) => <span className="line-clamp-2 text-[13px]">{c.preview}</span> },
          { h: "Lượt", w: "60px", align: "right", r: (c) => c.turns },
          { h: "Token", w: "90px", align: "right", r: (c) => num(c.tokensIn + c.tokensOut) },
          { h: "Cập nhật", w: "130px", r: (c) => <span className="text-[13px] text-a-muted">{c.updatedAt}</span> },
          { h: "", w: "90px", r: (c) => (c.flagged ? <Badge tone="bad">Bị chặn</Badge> : null) },
          { h: "", w: "50px", r: (c) => <Btn kind="quiet" icon={Trash2} title="Xóa hội thoại" onClick={() => setDel(c)} /> },
        ]}
      />
      {pages > 1 && (
        <div className="flex items-center justify-end gap-2 text-sm">
          <Btn disabled={page <= 1} onClick={() => setPage(page - 1)}>Trước</Btn>
          <span>{page}/{pages}</span>
          <Btn disabled={page >= pages} onClick={() => setPage(page + 1)}>Sau</Btn>
        </div>
      )}

      <Modal open={!!open} title="Hội thoại" onClose={() => setOpen(null)} width={640}>
        <div className="flex max-h-[60vh] flex-col gap-2.5 overflow-y-auto">
          {open?.messages.map((m, i) => (
            <div key={i} className={cx("max-w-[85%] rounded-lg px-3 py-2 text-sm", m.role === "user" ? "self-end bg-a-sunk" : "self-start border border-a-line")}>
              <div className="whitespace-pre-wrap">{m.content}</div>
              <div className="mt-1 flex flex-wrap gap-2 text-xs text-a-muted">
                <span>{m.at}</span>
                {m.tokensIn !== undefined && <span>{num((m.tokensIn ?? 0) + (m.tokensOut ?? 0))} token</span>}
                {m.ms !== undefined && <span>{(m.ms / 1000).toFixed(1)}s</span>}
                {m.flagged && <Badge tone="bad">Bị chặn</Badge>}
              </div>
            </div>
          ))}
        </div>
      </Modal>

      <Modal
        open={!!del}
        title="Xóa hội thoại?"
        onClose={() => setDel(null)}
        footer={<><Btn onClick={() => setDel(null)}>Hủy</Btn><Btn kind="danger" onClick={remove}>Xóa</Btn></>}
      >
        <p className="text-sm">Hội thoại này sẽ bị xóa vĩnh viễn. Thống kê lượt dùng không đổi.</p>
      </Modal>
    </Card>
  );
}

/* ───────────── Kho kiến thức ───────────── */
function Knowledge() {
  const { chatbotCall } = useAdmin();
  const [docs, setDocs] = useState<KnowledgeDoc[]>([]);
  const [edit, setEdit] = useState<{ id?: string; title: string; body: string; enabled: boolean } | null>(null);
  const [del, setDel] = useState<KnowledgeDoc | null>(null);
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  const [source, setSource] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [chunks, setChunks] = useState<KnowledgeChunk[]>([]);
  const [pages, setPages] = useState(1);

  const loadDocs = useCallback(async () => {
    const r = await chatbotCall((c) => c.documents());
    if (r.error) return setErr(r.error);
    setDocs(r.data ?? []);
  }, [chatbotCall]);
  const loadChunks = useCallback(async () => {
    const r = await chatbotCall((c) => c.chunks({ source: source || undefined, q: q || undefined, page }));
    if (r.error || !r.data) return setErr(r.error ?? "");
    setChunks(r.data.data);
    setPages(r.data.meta.totalPages);
  }, [chatbotCall, source, q, page]);
  useEffect(() => { loadDocs(); }, [loadDocs]);
  useEffect(() => {
    const t = setTimeout(loadChunks, 250);
    return () => clearTimeout(t);
  }, [loadChunks]);

  const save = async () => {
    if (!edit) return;
    setBusy(true);
    const body = { title: edit.title, body: edit.body, enabled: edit.enabled };
    const r = await chatbotCall((c) => (edit.id ? c.updateDocument(edit.id, body) : c.createDocument(body)));
    setBusy(false);
    if (r.error) return setErr(r.error);
    setErr("");
    setInfo(r.data?.indexed === false ? "Đã lưu nhưng chưa embed được (Gemini bận). Bấm \"Đồng bộ\" để thử lại." : "Đã lưu và cập nhật kho vector.");
    setEdit(null);
    loadDocs();
    loadChunks();
  };
  const remove = async () => {
    if (!del) return;
    const r = await chatbotCall((c) => c.deleteDocument(del.id));
    if (r.error) return setErr(r.error);
    setDel(null);
    setInfo("Đã xóa tài liệu.");
    loadDocs();
    loadChunks();
  };
  const sync = async () => {
    setBusy(true);
    setInfo("");
    const r = await chatbotCall((c) => c.sync());
    setBusy(false);
    if (r.error) return setErr(r.error);
    setErr("");
    setInfo(`Đã đồng bộ: ${r.data?.embedded} đoạn mới, ${r.data?.removed} đoạn bị xóa, tổng ${r.data?.total} đoạn.`);
    loadChunks();
  };

  return (
    <div className="flex flex-col gap-4">
      {err && <span role="alert" className="text-sm text-t-bad">{err}</span>}
      {info && <span role="status" className="text-sm text-t-ok">{info}</span>}
      <Card
        title="Tài liệu do admin viết"
        right={
          <div className="flex gap-2">
            <Btn icon={RefreshCw} disabled={busy} onClick={sync}>Đồng bộ dữ liệu</Btn>
            <Btn kind="primary" icon={Plus} onClick={() => setEdit({ title: "", body: "", enabled: true })}>Thêm tài liệu</Btn>
          </div>
        }
      >
        <p className="text-[13px] text-a-muted">Sản phẩm, tin tức, cửa hàng và tệp chính sách tự đồng bộ (mỗi phút khi có người chat). Giá và tồn kho không nằm trong kho này: bot luôn lấy trực tiếp từ database.</p>
        <Table
          minWidth={640}
          rows={docs}
          empty="Chưa có tài liệu nào. Thêm câu hỏi thường gặp, hướng dẫn đặt hàng, chính sách…"
          onRow={(d) => setEdit({ id: d.id, title: d.title, body: d.body, enabled: d.enabled })}
          cols={[
            { h: "Tiêu đề", r: (d) => <span className="font-medium">{d.title}</span> },
            { h: "Trạng thái", w: "110px", r: (d) => <Badge tone={d.enabled ? "ok" : "muted"}>{d.enabled ? "Đang dùng" : "Tắt"}</Badge> },
            { h: "Cập nhật", w: "130px", r: (d) => <span className="text-[13px] text-a-muted">{d.updatedAt}</span> },
            { h: "", w: "50px", r: (d) => <Btn kind="quiet" icon={Trash2} title="Xóa tài liệu" onClick={() => setDel(d)} /> },
          ]}
        />
      </Card>

      <Card title="Các đoạn trong kho vector">
        <div className="flex flex-wrap gap-2">
          <Search value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Tìm trong nội dung đoạn" />
          <select value={source} onChange={(e) => { setSource(e.target.value); setPage(1); }} className={`${inputCls} w-auto`} aria-label="Nguồn">
            <option value="">Mọi nguồn</option>
            {Object.entries(SOURCE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
        <Table
          minWidth={720}
          rows={chunks}
          empty="Kho trống. Bấm “Đồng bộ dữ liệu”."
          cols={[
            { h: "Nguồn", w: "130px", r: (k) => <Badge tone="info">{SOURCE_LABEL[k.source] ?? k.source}</Badge> },
            { h: "Nội dung", r: (k) => <span className="line-clamp-2 text-[13px]">{k.text}</span> },
            { h: "Cập nhật", w: "130px", r: (k) => <span className="text-[13px] text-a-muted">{k.updatedAt}</span> },
          ]}
        />
        {pages > 1 && (
          <div className="flex items-center justify-end gap-2 text-sm">
            <Btn disabled={page <= 1} onClick={() => setPage(page - 1)}>Trước</Btn>
            <span>{page}/{pages}</span>
            <Btn disabled={page >= pages} onClick={() => setPage(page + 1)}>Sau</Btn>
          </div>
        )}
      </Card>

      <Modal
        open={!!edit}
        title={edit?.id ? "Sửa tài liệu" : "Thêm tài liệu"}
        onClose={() => setEdit(null)}
        width={640}
        footer={<><Btn onClick={() => setEdit(null)}>Hủy</Btn><Btn kind="primary" disabled={busy || !edit?.title.trim() || !edit?.body.trim()} onClick={save}>{busy ? "Đang lưu…" : "Lưu"}</Btn></>}
      >
        {edit && (
          <div className="flex flex-col gap-3">
            <Field label="Tiêu đề"><input className={inputCls} maxLength={200} value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></Field>
            <Field label="Nội dung (tối đa 20.000 ký tự)"><textarea className={`${inputCls} min-h-[200px] py-2`} maxLength={20000} value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.enabled} onChange={(e) => setEdit({ ...edit, enabled: e.target.checked })} /> Cho bot sử dụng tài liệu này</label>
          </div>
        )}
      </Modal>
      <Modal open={!!del} title="Xóa tài liệu?" onClose={() => setDel(null)} footer={<><Btn onClick={() => setDel(null)}>Hủy</Btn><Btn kind="danger" onClick={remove}>Xóa</Btn></>}>
        <p className="text-sm">Tài liệu “{del?.title}” và các đoạn vector của nó sẽ bị xóa. Bot không còn dùng nội dung này để trả lời.</p>
      </Modal>
    </div>
  );
}

/* ───────────── Cấu hình ───────────── */
function Settings() {
  const { chatbotCall } = useAdmin();
  const [s, setS] = useState<Record<keyof ChatSettings, string> | null>(null);
  const [on, setOn] = useState(true);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  useEffect(() => {
    chatbotCall((c) => c.settings()).then((r) => {
      if (r.error || !r.data) return setErr(r.error ?? "");
      const { enabled, ...rest } = r.data;
      setOn(enabled);
      setS(Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, String(v)])) as Record<keyof ChatSettings, string>);
    });
  }, [chatbotCall]);
  if (!s) return <Card>{err ? <span role="alert" className="text-sm text-t-bad">{err}</span> : <span className="text-sm text-a-muted">Đang tải…</span>}</Card>;

  const field = (k: Exclude<keyof ChatSettings, "enabled">, label: string, hint: string, step = "1") => (
    <Field label={label}>
      <input className={inputCls} type="number" step={step} value={s[k]} onChange={(e) => setS({ ...s, [k]: e.target.value })} />
      <span className="text-xs text-a-muted">{hint}</span>
    </Field>
  );
  const save = async () => {
    setOk("");
    const r = await chatbotCall((c) =>
      c.saveSettings({ enabled: on, dailyPerIp: +s.dailyPerIp, dailyTokens: +s.dailyTokens, minScore: +s.minScore, topK: +s.topK, maxOutputTokens: +s.maxOutputTokens }),
    );
    if (r.error) return setErr(r.error);
    setErr("");
    setOk("Đã lưu cấu hình (áp dụng trong vài giây).");
  };
  return (
    <Card title="Cấu hình LBX Bot">
      <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} /> Bật chatbot cho khách</label>
      <div className="grid gap-3.5 md:grid-cols-2">
        {field("dailyPerIp", "Số câu hỏi / IP / ngày", "0 = không giới hạn. Đếm trong bộ nhớ server.")}
        {field("dailyTokens", "Ngân sách token / ngày (cả shop)", "0 = không giới hạn. Hết ngân sách, bot báo hết lượt hôm nay.")}
        {field("minScore", "Ngưỡng tương đồng tối thiểu (0–1)", "Cao hơn: ít ngữ cảnh nhưng đúng hơn, tốn ít token hơn.", "0.05")}
        {field("topK", "Số đoạn tài liệu đưa vào prompt (1–10)", "Mỗi đoạn thêm khoảng 400 token mỗi câu hỏi.")}
        {field("maxOutputTokens", "Giới hạn độ dài câu trả lời (token)", "Từ 256 đến 8192.")}
      </div>
      {err && <span role="alert" className="text-sm text-t-bad">{err}</span>}
      {ok && <span role="status" className="text-sm text-t-ok">{ok}</span>}
      <div><Btn kind="primary" onClick={save}>Lưu cấu hình</Btn></div>
    </Card>
  );
}
