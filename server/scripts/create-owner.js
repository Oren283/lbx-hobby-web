// Tạo tài khoản Chủ shop đầu tiên trên database trong MONGODB_URI (không xóa dữ liệu nào).
// Chạy: npm run create-owner
import readline from "node:readline";
import { Writable } from "node:stream";
import { connectDB, disconnectDB } from "../src/config/db.js";
import { Staff } from "../src/modules/staff/staff.model.js";
import { password as passwordRule } from "../src/modules/auth/auth.validation.js";

let hidden = false; // true khi đang gõ mật khẩu: không hiện ký tự ra màn hình
const output = new Writable({
  write(chunk, encoding, done) {
    if (!hidden) process.stdout.write(chunk, encoding);
    done();
  },
});
const rl = readline.createInterface({ input: process.stdin, output, terminal: Boolean(process.stdin.isTTY) });
rl.on("SIGINT", () => process.exit(130));
const lines = rl[Symbol.asyncIterator]();

async function ask(label, secret = false) {
  process.stdout.write(label);
  hidden = secret;
  const { value, done } = await lines.next();
  hidden = false;
  if (secret) process.stdout.write("\n");
  if (done) throw new Error("Đã hủy.");
  return secret ? value : value.trim();
}

try {
  await connectDB();

  const owner = await Staff.findOne({ role: "owner", active: true });
  if (owner) throw new Error(`Đã có chủ shop (${owner.email}). Tạo thêm nhân viên trong trang admin.`);

  const name = await ask("Họ tên: ");
  if (!name || name.length > 100) throw new Error("Họ tên phải từ 1 đến 100 ký tự.");

  const email = (await ask("Email đăng nhập: ")).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Email không hợp lệ.");
  if (await Staff.exists({ email })) throw new Error("Email này đã được dùng.");

  const pw = await ask("Mật khẩu (tối thiểu 8 ký tự, không hiện khi gõ): ", true);
  const check = passwordRule.safeParse(pw);
  if (!check.success) throw new Error(check.error.issues[0].message);
  if ((await ask("Nhập lại mật khẩu: ", true)) !== pw) throw new Error("Hai mật khẩu không khớp.");

  const doc = new Staff({ name, email, role: "owner" });
  await doc.setPassword(pw);
  await doc.save();
  console.log(`✅ Đã tạo chủ shop: ${email}`);
} catch (err) {
  console.error(`❌ ${err.message}`);
  process.exitCode = 1;
} finally {
  rl.close();
  await disconnectDB();
}
