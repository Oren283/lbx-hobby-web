// Gọi Gemini (generateContent) kèm function calling. Key chỉ nằm ở server (GEMINI_API_KEY).
import { env } from "../../config/env.js";
import { ApiError } from "../../utils/ApiError.js";

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const MAX_TURNS = 4; // số lượt gọi model tối đa cho một câu hỏi

const RETRY = [500, 502, 503, 504]; // lỗi tạm của Gemini (quá tải…): thử lại; 429 hết hạn mức thì không
const RETRIES = 2;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(model, method, body, attempt = 0) {
  let res;
  try {
    res = await fetch(`${BASE}/${model}:${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (err) {
    console.error("Gemini: không gọi được", err.message);
    throw new ApiError("AI_UNAVAILABLE");
  }
  if (!res.ok) {
    if (RETRY.includes(res.status) && attempt < RETRIES) {
      await sleep(env.isTest ? 0 : 800 * 2 ** attempt);
      return call(model, method, body, attempt + 1);
    }
    console.error(`Gemini ${res.status}:`, (await res.text()).slice(0, 500));
    throw new ApiError("AI_UNAVAILABLE");
  }
  return res.json();
}

/** Vector cho từng đoạn chữ. taskType: RETRIEVAL_DOCUMENT (nội dung) hoặc RETRIEVAL_QUERY (câu hỏi). */
export async function embed(texts, taskType) {
  if (!env.GEMINI_API_KEY) throw new ApiError("AI_UNAVAILABLE");
  const model = env.GEMINI_EMBED_MODEL;
  const data = await call(model, "batchEmbedContents", {
    requests: texts.map((text) => ({ model: `models/${model}`, content: { parts: [{ text }] }, taskType, outputDimensionality: 768 })),
  });
  return data.embeddings.map((e) => e.values);
}

/**
 * Một lần gọi Gemini trả JSON theo `schema` (responseSchema), không có công cụ. Dùng cho bước xác minh ảnh (§6.8).
 * @param {{ system: string, parts: object[], schema: object, usage?: {in: number, out: number}, maxOutputTokens?: number, mediaResolution?: string }} input
 * @returns {Promise<object>} JSON đã parse; lỗi / JSON hỏng → ApiError AI_UNAVAILABLE
 */
export async function generateJson({ system, parts, schema, usage, maxOutputTokens = 1024, mediaResolution }) {
  if (!env.GEMINI_API_KEY) throw new ApiError("AI_UNAVAILABLE");
  const data = await call(env.GEMINI_MODEL, "generateContent", {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts }],
    generationConfig: { responseMimeType: "application/json", responseSchema: schema, maxOutputTokens, ...(mediaResolution ? { mediaResolution } : {}) },
  });
  if (usage) {
    usage.in += data.usageMetadata?.promptTokenCount ?? 0;
    usage.out += data.usageMetadata?.candidatesTokenCount ?? 0;
  }
  const text = (data.candidates?.[0]?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? "").join("");
  try {
    return JSON.parse(text);
  } catch {
    console.error("Gemini: JSON hỏng:", text.slice(0, 200));
    throw new ApiError("AI_UNAVAILABLE");
  }
}

/**
 * `usage` (tùy chọn, { in, out }) được cộng dồn số token Gemini đã dùng.
 * @param {{ system: string, messages: {role: "user"|"assistant", content: string, image?: {mimeType: string, data: string}}[], tools: {name, description, parameters?, run}[], usage?: {in: number, out: number}, maxOutputTokens?: number, dispatch?: (name: string, args: object) => Promise<object> }} input
 * @returns {Promise<string>} câu trả lời cuối cùng
 */
export async function converse({ system, messages, tools, usage, maxOutputTokens, dispatch }) {
  if (!env.GEMINI_API_KEY) throw new ApiError("AI_UNAVAILABLE");
  const contents = messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [...(m.image ? [{ inlineData: m.image }] : []), { text: m.content }] }));
  const declarations = tools.map(({ run: _run, ...d }) => d);

  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const data = await call(env.GEMINI_MODEL, "generateContent", {
      systemInstruction: { parts: [{ text: system }] },
      contents,
      ...(maxOutputTokens ? { generationConfig: { maxOutputTokens } } : {}),
      ...(declarations.length ? { tools: [{ functionDeclarations: declarations }] } : {}),
    });
    if (usage) {
      usage.in += data.usageMetadata?.promptTokenCount ?? 0;
      usage.out += data.usageMetadata?.candidatesTokenCount ?? 0;
    }
    const content = data.candidates?.[0]?.content;
    const parts = content?.parts ?? [];
    const calls = parts.filter((p) => p.functionCall).map((p) => p.functionCall);
    if (!calls.length) {
      const text = parts.filter((p) => !p.thought).map((p) => p.text ?? "").join("").trim();
      if (text) return text;
      break;
    }

    // Gửi lại nguyên content của model (giữ thoughtSignature) rồi trả kết quả từng hàm
    contents.push(content);
    const responses = [];
    for (const { id, name, args } of calls) {
      const tool = tools.find((t) => t.name === name);
      let result;
      try {
        // dispatch (Trợ lý admin): MỌI tên hàm model gọi, kể cả không khai báo, đi qua runtime để bị từ chối + ghi nhật ký bảo mật
        result = tool ? await tool.run(args ?? {}) : dispatch ? await dispatch(name, args ?? {}) : { error: "Không có công cụ này." };
      } catch (err) {
        if (err.fatal) throw err; // vd. phiên nhân viên bị thu hồi giữa chừng: dừng cả câu trả lời
        console.error(`Công cụ chat ${name}:`, err.message);
        result = { error: "Không tra cứu được dữ liệu." };
      }
      responses.push({ functionResponse: { ...(id ? { id } : {}), name, response: { result } } });
    }
    contents.push({ role: "user", parts: responses });
  }
  console.error("Gemini: không có câu trả lời dạng chữ");
  throw new ApiError("AI_UNAVAILABLE");
}
