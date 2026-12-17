# LBX HOBBY Server

Backend REST API cho `client/` và `admin/`, viết theo đặc tả [../API.md](../API.md).
Stack: Node.js + Express 5, MongoDB + Mongoose, JWT + bcryptjs, Multer + Cloudinary, Helmet + CORS, zod, express-rate-limit, compression, nodemailer, Swagger, supertest.

## Chạy

```bash
cp .env.example .env     # rồi sửa giá trị (secret JWT, Cloudinary, SMTP)
npm install
npm run seed             # XÓA rồi nạp dữ liệu mẫu: danh mục, sản phẩm, nhân viên, khách demo
npm run create-owner     # DB sạch (không seed): tạo tài khoản Chủ shop, hỏi email + mật khẩu trong terminal
npm run dev              # nodemon, http://localhost:4000/api/v1
npm test                 # node:test + supertest
```

- Tài liệu API (Swagger UI): http://localhost:4000/api-docs
- Tài khoản demo sau khi seed: khách `khach@lbxhobby.vn` / `12345678`; nhân viên `owner@`, `quanly@`, `banhang@`, `kho@`, `bientap@lbxhobby.vn` / `admin123`.

## Cấu trúc (MVC + chia theo chức năng)

```
server/
├─ src/
│  ├─ server.js              điểm khởi động: kết nối DB rồi listen
│  ├─ app.js                 tạo Express app (helmet, cors, compression, cookie, morgan, swagger, routes, lỗi)
│  ├─ config/                env (zod), db, cloudinary, mailer, swagger
│  ├─ constants/             enums (§1.5), roles + ma trận quyền (§4)
│  ├─ middlewares/           auth (customer/staff, requirePage, requireRole), validate (zod),
│  │                         rateLimit, upload (multer), requestId, errorHandler
│  ├─ utils/                 ApiError (mã lỗi §5), response (envelope §1.3), tokens (JWT, cookie), query, slugify
│  ├─ routes/index.js        gom route, mount tại /api/v1
│  └─ modules/               mỗi chức năng một thư mục
│     ├─ auth/               đăng ký/đăng nhập khách, session (refresh token xoay vòng)
│     ├─ customers/          model Customer, /me (+ wishlist), /admin/customers (gom theo SĐT + hạng)
│     ├─ dashboard/          /admin/dashboard (doanh thu 14 ngày giờ VN, bán chạy, sắp hết), /admin/notifications
│     ├─ staff/              /admin/auth/*, /admin/me, /admin/roles, /admin/staff (luôn còn ≥ 1 owner hoạt động)
│     ├─ categories/         /categories, /admin/categories
│     ├─ products/           /products, /admin/products
│     ├─ uploads/            /admin/uploads (Cloudinary)
│     ├─ orders/             /checkout/quote, /orders, /me/orders, /admin/orders (+ /invoice HTML in), /webhooks/vietqr, VNPay (/orders/:code/vnpay, /orders/vnpay-return, /webhooks/vnpay/ipn)
│     │                      (pricing.service: phí ship + mã giảm giá + tồn; order.service: máy trạng thái, thanh toán)
│     ├─ inventory/          StockMove, hàng đang giữ (held), trừ/hoàn kho theo đơn (§8.2–8.3),
│     │                      /admin/inventory, /admin/stock-moves, nhập mua (PN), kiểm kho (KK)
│     ├─ suppliers/          /admin/suppliers (mã NCC tự sinh, xóa → ngừng hợp tác khi đã có phiếu nhập)
│     ├─ promos/             mã giảm giá: kiểm tra + trừ lượt (§8.5), /admin/promos (owner/manager sửa, sales xem)
│     ├─ stores/             /stores, /admin/stores (xóa bị chặn khi còn đơn nhận tại cửa hàng)
│     ├─ counters/           số thứ tự nguyên tử: mã đơn WEB…, phiếu XK…/TH…
│     ├─ reviews/            /products/:slug/reviews, /admin/reviews (tính lại ratingAvg/ratingCount)
│     ├─ posts/              /posts, /admin/posts (bài lên lịch tự hiện khi tới giờ, không cần cron)
│     └─ audit/              model AuditLog + audit() (§8.8), /admin/audit-logs, /admin/me/activity
├─ scripts/seed.js
└─ tests/                    *.test.js (supertest)
```

Mỗi module gồm:

| File | Vai trò |
|---|---|
| `x.model.js` | **Model**: schema Mongoose |
| `x.validation.js` | schema zod cho body/query/params |
| `x.service.js` | nghiệp vụ, truy vấn DB (không biết gì về req/res) |
| `x.controller.js` | **Controller**: đọc req, gọi service, ghi audit, trả response |
| `x.routes.js` | **Route**: middleware (auth, quyền, validate) + controller, kèm comment `@openapi` |

View của MVC chính là JSON trả về (`toApi()`, `toPublic()`, `toAdmin()`, `toUser()` trên model).

## Quy ước

- Lỗi: `throw new ApiError("CODE")` ở bất kỳ đâu. Express 5 tự chuyển lỗi của hàm async tới `errorHandler`, nên không cần `try/catch` hay `asyncHandler`.
- Response: dùng `ok`, `created`, `noContent`, `paged` trong `utils/response.js`.
- Mọi thao tác admin thành công gọi `audit(req, action, target, detail)` với chuỗi tiếng Việt giống admin UI.
- Thêm endpoint: cập nhật `API.md` trước, rồi tạo/sửa module, rồi mount trong `routes/index.js`.

## Transaction

Đơn hàng và kho chạy trong `withTransaction()` (`src/utils/transaction.js`). Transaction chỉ có trên **replica set** (Atlas, hoặc `mongod --replSet rs0` rồi `rs.initiate()`). Với `mongod` standalone, server vẫn chạy nhưng các bước diễn ra tuần tự và in cảnh báo; đơn hàng có khóa lạc quan (`__v`) nên sửa trùng lúc sẽ trả `409 VERSION_CONFLICT`. Khi deploy, luôn dùng replica set.

## Storefront cập nhật ngay

Mỗi lần `audit()` ghi nhật ký cho một thao tác admin, `utils/storefront.js` gửi nền `POST {STOREFRONT_REVALIDATE_URL} { tags }` (header `x-revalidate-secret`) để client xóa cache đúng loại dữ liệu (`Sản phẩm` → products, `Danh mục` → categories + products, `Tin tức` → posts, `Cửa hàng` → stores…). `REVALIDATE_SECRET` trống thì tính năng tắt, client vẫn tự làm mới sau tối đa 60 giây. Gọi thất bại chỉ ghi cảnh báo, không làm hỏng thao tác của admin.

## Ảnh tải lên

`POST /admin/uploads` kiểm tra file theo **nội dung** (magic bytes JPG/PNG/WEBP), không tin đuôi hay mimetype.
- Có `CLOUDINARY_*` trong `.env`: ảnh lên Cloudinary (bắt buộc ở production).
- Chưa có (dev): ảnh lưu vào `UPLOAD_DIR` (mặc định `server/uploads/`, đã gitignore) và phục vụ tại `{PUBLIC_URL}/uploads/…` (mặc định `http://localhost:4000`). Xóa ảnh khỏi sản phẩm **không** xóa file trên đĩa hay trên Cloudinary.

## Tìm sản phẩm bằng ảnh (LBX Bot)

Model ảnh mã nguồn mở chạy local (`VISUAL_MODEL`, mặc định SigLIP base 224 qua Transformers.js/ONNX, ~95 MB, tự tải lần đầu vào `models/`, đã gitignore). Khởi động server sẽ tải model và index ảnh sản phẩm trong nền; sửa sản phẩm / ảnh thì tự index lại SKU đó. Luồng chi tiết ở API.md §6.8, collection ở §2.25.

```bash
npm run sync:images                       # index lại toàn bộ ảnh sản phẩm (cũng có nút "Đồng bộ ảnh" ở admin Chatbot)
npm run eval:visual                       # đánh giá phần vector: Top-1, Top-5, độ trễ (không tốn token)
npm run eval:visual -- --verify --every 2 # có Gemini xác minh: độ chính xác, tỷ lệ nhận sai, token, bảng ngưỡng
```

Bộ ảnh đánh giá khai báo ở `eval/visual/manifest.json`; báo cáo ghi vào `eval/visual/reports/` (gitignore). Ngưỡng `VISUAL_MATCH` / `VISUAL_SIMILAR` chỉnh theo bảng ngưỡng của lần chạy `--verify`. `VISUAL_ENABLED=false` tắt model local (bot chuyển sang so tối đa 10 ứng viên và chỉ được nói "tương tự").

## Thử webhook VietQR

Đặt `VIETQR_WEBHOOK_SECRET` trong `.env`, rồi ký raw body bằng HMAC-SHA256 (hex) ở header `X-Signature`:

```js
const body = JSON.stringify({ transactionId: "FT1", amount: 890000, addInfo: "WEB13532" });
const sig = crypto.createHmac("sha256", process.env.VIETQR_WEBHOOK_SECRET).update(body).digest("hex");
```

## Test

`npm test` chạy `tests/*.test.js`. Các file test tích hợp dùng DB riêng (`lbx-hobby-test`, `lbx-hobby-test-inventory`; đổi gốc bằng `TEST_MONGODB_URI`), xóa sạch mỗi lần chạy và tự bỏ qua khi không có MongoDB. `node --test` chạy các file **song song**, nên mỗi file test mới cần một DB riêng.

## Mở rộng

Khách hàng (`/admin/customers`) được tính khi đọc bằng aggregation trên `orders`. Khi số đơn lên hàng trăm nghìn, nên chuyển sang collection `customer_stats` cập nhật mỗi khi đơn đổi trạng thái (API.md §7.9).

## Đăng nhập Google (Firebase Auth)

Storefront mở cửa sổ Google qua Firebase (`client/lib/firebase.ts`), lấy ID token rồi gửi `POST /api/v1/auth/google`. Server (`src/config/firebase.js`) tự xác minh token bằng khóa công khai của Google (thư viện `jose`), không cần service account; chỉ cần `FIREBASE_PROJECT_ID` trong `.env` (trống = tắt). Email đã có tài khoản thì liên kết vào tài khoản đó, chưa có thì tạo tài khoản mới không mật khẩu (khách đặt mật khẩu sau qua `PATCH /me/password`, không cần mật khẩu cũ).

Firebase console cần: Authentication → Sign-in method → bật **Google**; Settings → Authorized domains có `localhost` và tên miền thật của website.

## Quên mật khẩu

Ba bước: `POST /auth/forgot-password` gửi mã 6 số qua email (nodemailer, cấu hình `SMTP_*` trong `.env`) → `POST /auth/verify-reset-code` xác thực mã, trả `resetToken` → `POST /auth/reset-password` đổi mật khẩu bằng `resetToken` rồi đăng nhập luôn. Mã hiệu lực 10 phút, sai 5 lần thì hủy, gửi lại sau 60 giây (API.md §8.11). Chưa cấu hình SMTP thì ở dev mã được in ra console của server (`🔑 [dev] Mã đặt lại mật khẩu…`).

## Thanh toán VNPay (sandbox)

Điền `VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET`, `VNPAY_URL`, `VNPAY_RETURN_URL` trong `.env` (xem `.env.example`), khởi động lại server.
Đặt hàng ở storefront, chọn **VNPay**: trình duyệt chuyển sang trang thanh toán sandbox, trả xong VNPay đưa về `/dat-hang-thanh-cong/{mã đơn}` và đơn tự thành "Đã thanh toán".

Thẻ test của VNPay sandbox (ngân hàng NCB): số thẻ `9704198526191432198`, tên `NGUYEN VAN A`, ngày phát hành `07/15`, OTP `123456`.

IPN (`GET /api/v1/webhooks/vnpay/ipn`) chỉ chạy khi VNPay gọi tới được server (domain public hoặc tunnel), khai báo URL đó trong trang quản trị merchant VNPay. Chạy local thì trang return tự ghi nhận thanh toán, không cần IPN. Chi tiết: API.md §6.5, §6.7, §8.15.
