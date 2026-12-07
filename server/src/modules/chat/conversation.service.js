// Lưu hội thoại LBX Bot (API.md §2.13). Lỗi lưu không được làm hỏng câu trả lời.
import { Conversation } from "./conversation.model.js";

const MAX_MESSAGES = 100;

export async function record(id, { question, reply, skus, usage, ms, flagged = false }) {
  const now = new Date();
  try {
    await Conversation.updateOne(
      { id },
      {
        $inc: { turns: 1, tokensIn: usage.in, tokensOut: usage.out, flagged: flagged ? 1 : 0 },
        $push: {
          messages: {
            $each: [
              { role: "user", content: question, at: now },
              { role: "assistant", content: reply, at: new Date(), skus, tokensIn: usage.in, tokensOut: usage.out, ms, ...(flagged ? { flagged } : {}) },
            ],
            $slice: -MAX_MESSAGES,
          },
        },
      },
      { upsert: true },
    );
  } catch (err) {
    console.error("Chat: không lưu được hội thoại:", err.message);
  }
}
