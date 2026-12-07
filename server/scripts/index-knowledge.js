// npm run rag:index: dựng / cập nhật kho vector của LBX Bot (bình thường server tự làm khi có người chat).
import { connectDB, disconnectDB } from "../src/config/db.js";
import { sync } from "../src/modules/chat/rag.service.js";

await connectDB();
try {
  console.log(await sync());
} finally {
  await disconnectDB();
}
