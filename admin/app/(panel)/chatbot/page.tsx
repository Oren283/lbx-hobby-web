"use client";
import { useCallback, useEffect, useState } from "react";
import { ImageIcon, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useAdmin } from "@/lib/store";
import type { ChatConversation, ChatMessage, ChatSettings, ChatStats, ChatTool, ChatToolLog, KnowledgeChunk, KnowledgeDoc, SecurityEvent } from "@/lib/remote";
import { Badge, Btn, Card, Field, Modal, PageHead, Search, Stat, Table, Tabs, inputCls } from "@/components/ui";
import { cx } from "@/lib/format";

type Tab = "overview" | "conversations" | "knowledge" | "tools" | "settings" | "security";
const num = (n: number) => n.toLocaleString("vi-VN");
const SOURCE_LABEL: Record<string, string> = { file: "Tệp chính sách", product: "Sản phẩm", post: "Tin tức", store: "Cửa hàng", custom: "Tài liệu admin" };

export default function ChatbotPage() {
  const [tab, setTab] = useState<Tab>("overview");
  // Chuông thông báo cảnh báo AI mở thẳng tab Bảo mật (/chatbot?tab=security)
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("tab") === "security") setTab("security");
  }, []);
  return (
    <>
      <PageHead title="Chatbot AI" sub="LBX Bot: kho kiến thức, hội thoại, lượt dùng và cấu hình" />
      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        items={[["overview", "Tổng quan"], ["conversations", "Hội thoại"], ["knowledge", "Kho kiến thức"], ["tools", "Công cụ AI"], ["settings", "Cấu hình"], ["security", "Bảo mật"]]}
      />
      {tab === "overview" && <Overview />}
      {tab === "conversations" && <Conversations />}
      {tab === "knowledge" && <Knowledge />}
      {tab === "tools" && <Tools />}
      {tab === "settings" && <Settings />}
      {tab === "security" && <Security />}
    </>
  );
}

/* ───────────── Công cụ AI (Tool Registry + nhật ký thực thi, API.md §6.8) ───────────── */
function Tools() {
  const { chatbotCall } = useAdmin();
  const [days, setDays] = useState(7);
  const [tools, setTools] = useState<ChatTool[] | null>(null);
  const [filter, setFilter] = useState<{ tool: string; source: string; failed: boolean }>({ tool: "", source: "", failed: false });
  const [page, setPage] = useState(1);
  const [logs, setLogs] = useState<{ data: ChatToolLog[]; total: number; pages: number }>({ data: [], total: 0, pages: 1 });
  const [open, setOpen] = useState<ChatToolLog | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    chatbotCall((c) => c.tools(days)).then((r) => (r.error ? setErr(r.error) : (setErr(""), setTools(r.data ?? []))));
  }, [chatbotCall, days]);
  useEffect(() => {
    const q = { tool: filter.tool || undefined, source: filter.source || undefined, ok: filter.failed ? false : undefined, page };
    chatbotCall((c) => c.toolLogs(q)).then((r) => {
      if (r.error) return setErr(r.error);
      if (r.data) setLogs({ data: r.data.data, total: r.data.meta.total, pages: r.data.meta.totalPages || 1 });
    });
  }, [chatbotCall, filter, page]);

  const calls = (tools ?? []).reduce((s, t) => s + t.calls, 0);
  const errors = (tools ?? []).reduce((s, t) => s + t.errors, 0);
  const routed = (tools ?? []).reduce((s, t) => s + t.router, 0);
  return (
    <div className="flex flex-col gap-4">
      {err && <span role="alert" className="text-sm text-t-bad">{err}</span>}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <Stat label="Nhóm công cụ" value={tools?.length ?? "…"} sub={`${(tools ?? []).reduce((s, t) => s + t.functions.length, 0)} hàm Gemini gọi được`} />
        <Stat label={`Lượt chạy ${days} ngày`} value={num(calls)} sub={`${num(routed)} do router bắt buộc chạy`} />
        <Stat label="Do AI tự gọi" value={num(calls - routed)} sub="Gemini function calling" />
        <Stat label="Lỗi" value={num(errors)} sub={calls ? `${((errors / calls) * 100).toFixed(1)}% lượt chạy` : "—"} />
      </div>
      <Card
        title="Tool Registry"
        right={
          <select value={days} onChange={(e) => setDays(+e.target.value)} className={`${inputCls} w-auto`} aria-label="Số ngày">
            {[1, 7, 30, 90].map((d) => <option key={d} value={d}>{d} ngày</option>)}
          </select>
        }
      >
        <Table
          minWidth={900}
          rows={tools ?? []}
          onRow={(t) => { setFilter({ ...filter, tool: t.tool }); setPage(1); }}
          empty="Đang tải…"
          cols={[
            { h: "Công cụ", w: "220px", r: (t) => <div className="flex flex-col"><span className="font-semibold">{t.tool}</span><span className="text-[13px] text-a-muted">{t.description}</span></div> },
            { h: "Hàm Gemini", r: (t) => <div className="flex flex-wrap gap-1">{t.functions.map((f) => <span key={f.name} title={f.description} className="rounded bg-a-sunk px-1.5 py-0.5 font-mono text-[12px]">{f.name}{f.routed ? " ⚑" : ""}</span>)}</div> },
            { h: "Lượt", w: "70px", align: "right", r: (t) => num(t.calls) },
            { h: "Router / AI", w: "100px", align: "right", r: (t) => <span className="text-[13px]">{num(t.router)} / {num(t.model)}</span> },
            { h: "Lỗi", w: "60px", align: "right", r: (t) => <span className={t.errors ? "text-t-bad" : "text-a-muted"}>{num(t.errors)}</span> },
            { h: "TB (ms)", w: "80px", align: "right", r: (t) => num(t.avgMs) },
          ]}
        />
        <span className="text-[13px] text-a-muted">⚑ = router có thể bắt buộc chạy trước khi hỏi Gemini. Bấm một dòng để lọc nhật ký theo công cụ.</span>
      </Card>
      <Card
        title={`Nhật ký thực thi (${num(logs.total)})`}
        right={
          <div className="flex flex-wrap items-center gap-2">
            <select value={filter.tool} onChange={(e) => { setFilter({ ...filter, tool: e.target.value }); setPage(1); }} className={`${inputCls} w-auto`} aria-label="Công cụ">
              <option value="">Mọi công cụ</option>
              {(tools ?? []).map((t) => <option key={t.tool} value={t.tool}>{t.tool}</option>)}
            </select>
            <select value={filter.source} onChange={(e) => { setFilter({ ...filter, source: e.target.value }); setPage(1); }} className={`${inputCls} w-auto`} aria-label="Nguồn">
              <option value="">Router + AI</option>
              <option value="router">Router</option>
              <option value="model">AI tự gọi</option>
            </select>
            <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={filter.failed} onChange={(e) => { setFilter({ ...filter, failed: e.target.checked }); setPage(1); }} /> Chỉ lỗi</label>
          </div>
        }
      >
        <Table
          minWidth={900}
          rows={logs.data}
          onRow={setOpen}
          empty="Chưa có lượt chạy nào."
          cols={[
            { h: "Thời gian", w: "130px", r: (l) => <span className="text-[13px] text-a-muted">{l.createdAt}</span> },
            { h: "Công cụ", w: "200px", r: (l) => <div className="flex flex-col"><span className="font-mono text-[13px]">{l.name}</span><span className="text-[12px] text-a-muted">{l.tool}</span></div> },
            { h: "Nguồn", w: "90px", r: (l) => <Badge tone={l.source === "router" ? "info" : "muted"}>{l.source === "router" ? "Router" : "AI"}</Badge> },
            { h: "Tham số", r: (l) => <span className="line-clamp-2 break-all font-mono text-[12px]">{JSON.stringify(l.args)}</span> },
            { h: "Kết quả", w: "150px", r: (l) => (l.ok ? <span className="text-[13px] text-t-ok">OK{l.count !== undefined ? ` · ${l.count} dòng` : ""}</span> : <span className="line-clamp-2 text-[13px] text-t-bad">{l.error}</span>) },
            { h: "ms", w: "60px", align: "right", r: (l) => num(l.ms) },
          ]}
        />
        {logs.pages > 1 && (
          <div className="flex items-center justify-end gap-2 text-sm text-a-muted">
            <Btn kind="quiet" disabled={page <= 1} onClick={() => setPage(page - 1)}>Trước</Btn>
            <span>Trang {page}/{logs.pages}</span>
            <Btn kind="quiet" disabled={page >= logs.pages} onClick={() => setPage(page + 1)}>Sau</Btn>
          </div>
        )}
      </Card>
      <Modal open={!!open} title={open ? `${open.name} · ${open.createdAt}` : ""} onClose={() => setOpen(null)} width={640}>
        {open && (
          <div className="flex flex-col gap-2 text-sm">
            <span>{open.tool} · {open.source === "router" ? "router bắt buộc chạy" : "AI tự gọi"} · ý định <b>{open.intent}</b> · {num(open.ms)} ms</span>
            <span className="text-a-muted">Hội thoại: <span className="font-mono">{open.conversationId}</span></span>
            {!open.ok && <span className="text-t-bad">{open.error}</span>}
            <pre className={cx("max-h-[320px] overflow-auto rounded-md bg-a-sunk p-3 text-[12px] leading-5")}>{JSON.stringify(open.args, null, 2)}</pre>
          </div>
        )}
      </Modal>
    </div>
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
  const syncImages = async () => {
    setBusy(true);
    setInfo("");
    const r = await chatbotCall((c) => c.imageSync());
    setBusy(false);
    if (r.error) return setErr(r.error);
    setErr("");
    const d = r.data;
    setInfo(`Đã đồng bộ ảnh: ${d?.images} ảnh của ${d?.products} sản phẩm, ${d?.embedded} ảnh mới, ${d?.removed} ảnh bị xóa${d?.failed ? `, ${d.failed} ảnh không tải được` : ""}.`);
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
            <Btn icon={ImageIcon} disabled={busy} onClick={syncImages}>Đồng bộ ảnh</Btn>
            <Btn kind="primary" icon={Plus} onClick={() => setEdit({ title: "", body: "", enabled: true })}>Thêm tài liệu</Btn>
          </div>
        }
      >
        <p className="text-[13px] text-a-muted">Sản phẩm, tin tức, cửa hàng và tệp chính sách tự đồng bộ (mỗi phút khi có người chat). Giá và tồn kho không nằm trong kho này: bot luôn lấy trực tiếp từ database. Ảnh sản phẩm cho tìm bằng ảnh tự index lại khi sửa sản phẩm; “Đồng bộ ảnh” index lại toàn bộ.</p>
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
const NUM_KEYS = ["dailyPerIp", "dailyTokens", "minScore", "topK", "maxOutputTokens", "adminDailyPerStaff", "adminDailyTokens"] as const;
type NumKey = (typeof NUM_KEYS)[number];

function Settings() {
  const { chatbotCall } = useAdmin();
  const [s, setS] = useState<Record<NumKey, string> | null>(null);
  const [on, setOn] = useState(true);
  const [adminOn, setAdminOn] = useState(true);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  useEffect(() => {
    chatbotCall((c) => c.settings()).then((r) => {
      if (r.error || !r.data) return setErr(r.error ?? "");
      setOn(r.data.enabled);
      setAdminOn(r.data.adminEnabled);
      setS(Object.fromEntries(NUM_KEYS.map((k) => [k, String(r.data![k])])) as Record<NumKey, string>);
    });
  }, [chatbotCall]);
  if (!s) return <Card>{err ? <span role="alert" className="text-sm text-t-bad">{err}</span> : <span className="text-sm text-a-muted">Đang tải…</span>}</Card>;

  const field = (k: NumKey, label: string, hint: string, step = "1") => (
    <Field label={label}>
      <input className={inputCls} type="number" step={step} value={s[k]} onChange={(e) => setS({ ...s, [k]: e.target.value })} />
      <span className="text-xs text-a-muted">{hint}</span>
    </Field>
  );
  const save = async () => {
    setOk("");
    const r = await chatbotCall((c) =>
      c.saveSettings({
        enabled: on, dailyPerIp: +s.dailyPerIp, dailyTokens: +s.dailyTokens, minScore: +s.minScore, topK: +s.topK, maxOutputTokens: +s.maxOutputTokens,
        adminEnabled: adminOn, adminDailyPerStaff: +s.adminDailyPerStaff, adminDailyTokens: +s.adminDailyTokens,
      }),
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
      <div className="mt-2 border-t border-a-line pt-4 text-[15px] font-semibold">Trợ lý AI admin</div>
      <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={adminOn} onChange={(e) => setAdminOn(e.target.checked)} /> Bật Trợ lý AI cho nhân viên</label>
      <div className="grid gap-3.5 md:grid-cols-2">
        {field("adminDailyPerStaff", "Số câu hỏi / nhân viên / ngày", "0 = không giới hạn. Ngoài ra tối đa 10 câu / phút mỗi người.")}
        {field("adminDailyTokens", "Ngân sách token / ngày (cả admin)", "0 = không giới hạn. Tách riêng với ngân sách LBX Bot.")}
      </div>
      {err && <span role="alert" className="text-sm text-t-bad">{err}</span>}
      {ok && <span role="status" className="text-sm text-t-ok">{ok}</span>}
      <div><Btn kind="primary" onClick={save}>Lưu cấu hình</Btn></div>
    </Card>
  );
}

/* ───────────── Bảo mật AI: công tắc khẩn cấp + Security Audit Log (API.md §7.17, §8.14) ───────────── */
const EVENT_LABEL: Record<string, string> = {
  PROMPT_INJECTION: "Prompt injection", INDIRECT_INJECTION: "Injection gián tiếp", TOOL_DENIED: "Gọi công cụ vượt quyền", TOOL_INVALID_ARGS: "Tham số sai",
  TOOL_LIMIT: "Vượt số lần gọi", AUTH_REVOKED: "Phiên bị thu hồi", DLP_REDACTED: "Che dữ liệu nhạy cảm", OUTPUT_BLOCKED: "Chặn câu trả lời",
  RATE_LIMITED: "Vượt hạn mức", KILL_SWITCH: "Công tắc khẩn cấp", ANOMALY: "Hành vi bất thường",
};
const SEVERITY: Record<SecurityEvent["severity"], [string, "muted" | "info" | "warn" | "bad"]> = { low: ["Thấp", "muted"], medium: ["Trung bình", "info"], high: ["Cao", "warn"], critical: ["Nghiêm trọng", "bad"] };

function Security() {
  const { chatbotCall, user } = useAdmin();
  const owner = user?.role === "owner";
  const [settings, setSettings] = useState<ChatSettings | null>(null);
  const [reason, setReason] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [filter, setFilter] = useState<{ type: string; realm: string; severity: string }>({ type: "", realm: "", severity: "" });
  const [page, setPage] = useState(1);
  const [list, setList] = useState<{ data: SecurityEvent[]; total: number; pages: number }>({ data: [], total: 0, pages: 1 });
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");

  const load = useCallback(() => {
    const q = { type: filter.type || undefined, realm: filter.realm || undefined, severity: filter.severity || undefined, page };
    chatbotCall((c) => c.securityEvents(q)).then((r) => {
      if (r.error) return setErr(r.error);
      if (r.data) setList({ data: r.data.data, total: r.data.meta.total, pages: r.data.meta.totalPages || 1 });
    });
  }, [chatbotCall, filter, page]);
  useEffect(() => {
    chatbotCall((c) => c.settings()).then((r) => (r.error ? setErr(r.error) : setSettings(r.data ?? null)));
  }, [chatbotCall]);
  useEffect(load, [load]);

  const toggle = async (active: boolean) => {
    setOk("");
    const r = await chatbotCall((c) => c.killSwitch(active, reason.trim()));
    if (r.error) return setErr(r.error);
    setErr("");
    setConfirm(false);
    setReason("");
    setSettings(r.data ?? null);
    setOk(active ? "Đã tắt khẩn cấp toàn bộ chatbot AI." : "Đã bật lại chatbot AI.");
    load();
  };
  const killed = settings?.killSwitch;
  const sel = (k: keyof typeof filter, label: string, opts: [string, string][]) => (
    <select value={filter[k]} onChange={(e) => { setFilter({ ...filter, [k]: e.target.value }); setPage(1); }} className={`${inputCls} w-auto`} aria-label={label}>
      <option value="">{label}</option>
      {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
  return (
    <div className="flex flex-col gap-4">
      {err && <span role="alert" className="text-sm text-t-bad">{err}</span>}
      {ok && <span role="status" className="text-sm text-t-ok">{ok}</span>}
      <Card title="Công tắc khẩn cấp (Emergency Kill Switch)" right={settings && <Badge tone={killed ? "bad" : "ok"}>{killed ? "Đang tắt khẩn cấp" : "Đang hoạt động"}</Badge>}>
        <p className="text-sm text-a-muted">
          Tắt NGAY cả LBX Bot trên website lẫn Trợ lý AI admin: mọi câu hỏi trả lỗi 503, không gọi Gemini. Chỉ chủ shop bật / tắt được; mỗi lần đều ghi Nhật ký và Nhật ký bảo mật.
        </p>
        {killed && settings && (
          <p className="text-sm text-a-ink">Tắt bởi <b>{settings.killSwitchBy}</b>{settings.killSwitchReason ? <> · lý do: {settings.killSwitchReason}</> : null}</p>
        )}
        {owner ? (
          killed ? (
            <div><Btn kind="primary" onClick={() => toggle(false)}>Bật lại chatbot AI</Btn></div>
          ) : (
            <div><Btn kind="danger" onClick={() => setConfirm(true)}>Tắt khẩn cấp</Btn></div>
          )
        ) : (
          <span className="text-sm text-a-muted">Chỉ chủ shop dùng được công tắc này.</span>
        )}
      </Card>
      <Modal
        open={confirm}
        title="Tắt khẩn cấp chatbot AI?"
        onClose={() => setConfirm(false)}
        footer={<><Btn kind="ghost" onClick={() => setConfirm(false)}>Hủy</Btn><Btn kind="danger" onClick={() => toggle(true)} disabled={!reason.trim()}>Tắt ngay</Btn></>}
      >
        <p className="text-sm">Khách hàng và nhân viên sẽ không dùng được chatbot cho tới khi bạn bật lại.</p>
        <Field label="Lý do (bắt buộc)">
          <input className={inputCls} value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="Ví dụ: nghi rò rỉ dữ liệu, chi phí API tăng bất thường" />
        </Field>
      </Modal>
      <Card
        title={`Nhật ký bảo mật AI (${num(list.total)})`}
        right={
          <div className="flex flex-wrap gap-2">
            {sel("type", "Mọi loại", Object.entries(EVENT_LABEL))}
            {sel("realm", "Cả hai bot", [["client", "LBX Bot (khách)"], ["admin", "Trợ lý admin"]])}
            {sel("severity", "Mọi mức", Object.entries(SEVERITY).map(([k, [l]]) => [k, l]))}
          </div>
        }
      >
        <Table
          minWidth={820}
          rows={list.data}
          empty="Chưa có sự kiện."
          cols={[
            { h: "Thời gian", w: "150px", r: (e) => e.t },
            { h: "Loại", w: "190px", r: (e) => EVENT_LABEL[e.type] ?? e.type },
            { h: "Mức", w: "120px", r: (e) => <Badge tone={SEVERITY[e.severity][1]}>{SEVERITY[e.severity][0]}</Badge> },
            { h: "Ai", w: "170px", r: (e) => (e.actorName ? `${e.actorName}` : e.realm === "client" ? "Khách (ẩn danh)" : e.actor) },
            { h: "Chi tiết", r: (e) => <span className="text-[13px]">{e.tool ? <b>{e.tool} · </b> : null}{e.detail}</span> },
          ]}
        />
        {list.pages > 1 && (
          <div className="flex items-center justify-end gap-2 text-sm">
            <Btn kind="ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>Trước</Btn>
            <span>{page}/{list.pages}</span>
            <Btn kind="ghost" disabled={page >= list.pages} onClick={() => setPage(page + 1)}>Sau</Btn>
          </div>
        )}
      </Card>
    </div>
  );
}
