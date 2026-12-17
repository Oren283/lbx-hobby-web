// Luồng phụ chạy model ảnh (SigLIP / CLIP qua Transformers.js, ONNX trên CPU) để Express không bị chặn khi suy luận.
// Nhận { id, views: [{ data, width, height }] } (RGB thô) → trả { id, vectors } đã chuẩn hóa L2, hoặc { id, error }.
import { parentPort, workerData } from "node:worker_threads";
import { env as hf, AutoProcessor, SiglipVisionModel, CLIPVisionModelWithProjection, RawImage } from "@huggingface/transformers";

const { model: id, cacheDir } = workerData;
hf.cacheDir = cacheDir;

const ready = (async () => {
  const processor = await AutoProcessor.from_pretrained(id);
  const Model = /clip/i.test(id) ? CLIPVisionModelWithProjection : SiglipVisionModel;
  const model = await Model.from_pretrained(id, { dtype: "q8" });
  return { processor, model };
})();

const unit = (arr) => {
  let n = 0;
  for (const x of arr) n += x * x;
  n = Math.sqrt(n) || 1;
  return Array.from(arr, (x) => x / n);
};

ready.then(
  () => parentPort.postMessage({ ready: true }),
  (err) => parentPort.postMessage({ ready: false, error: err.message }),
);

parentPort.on("message", async ({ id: reqId, views }) => {
  try {
    const { processor, model } = await ready;
    const vectors = [];
    for (const v of views) {
      const out = await model(await processor(new RawImage(new Uint8ClampedArray(v.data), v.width, v.height, 3)));
      vectors.push(unit((out.image_embeds ?? out.pooler_output).data));
    }
    parentPort.postMessage({ id: reqId, vectors });
  } catch (err) {
    parentPort.postMessage({ id: reqId, error: err.message });
  }
});
