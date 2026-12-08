# Thanh toán VietQR qua SePay: cấu hình và kiểm thử

Tài liệu cho đồ án LBX HOBBY. Hợp đồng API: [API.md](../API.md) §6.7, §7.4b, §8.12. Mã nguồn: `server/src/modules/payments/`.

## 1. Phương án và lý do

| Câu hỏi | Trả lời |
|---|---|
| VietQR đang dùng là loại nào? | **QR động**: ảnh `https://vietqr.app/img?acc&bank&amount&des…` sinh ở server cho **từng đơn**, đã mang sẵn số tiền (`amount`) và nội dung (`des` = mã đơn `WEB…`). |
| QR tĩnh khác gì? | QR tĩnh chỉ chứa số tài khoản, khách tự nhập số tiền và nội dung, nên dễ sai, khó đối chiếu. Không dùng để thanh toán đơn. |
| Ai xác nhận tiền đã về? | **SePay** đọc biến động số dư của tài khoản ngân hàng đã liên kết, rồi gọi **webhook** về server. SePay không giữ tiền: tiền vào thẳng tài khoản của shop. |
| Có API / webhook không? | Có: webhook ([tích hợp webhook](https://developer.sepay.vn/vi/sepay-webhooks/tich-hop-webhook), xác thực [HMAC-SHA256](https://developer.sepay.vn/vi/sepay-webhooks/xac-thuc#hmac-sha256)) và API v2 `GET /v2/transactions` ([danh sách giao dịch](https://developer.sepay.vn/vi/sepay-api/v2/giao-dich/danh-sach)) để đối soát. |
| Vì sao hợp với đồ án cá nhân? | Gói miễn phí, có **Test mode** (tài khoản ngân hàng giả lập, **Mô phỏng giao dịch**), không cần giấy phép cổng thanh toán, không cần thẻ. Cổng thanh toán thẻ / NAPAS của SePay là phương án khác, không dùng ở đây. |

## 2. Luồng

```
Khách đặt đơn VIETQR ─► POST /orders: đơn UNPAID/PENDING + QR (amount = total, des = mã đơn, hết hạn sau 30 phút)
Khách quét QR, chuyển khoản ─► ngân hàng ─► SePay
SePay ─► POST /webhooks/sepay  (HMAC-SHA256)
          1. verify chữ ký trên raw body + timestamp ≤ 5 phút (secret trống = từ chối hết)
          2. lưu payment_events (transactionId UNIQUE): gửi lại cùng id = cùng kết quả
          3. đối chiếu: code = mã đơn, đúng số tiền, đúng tài khoản, đơn VIETQR còn UNPAID, chưa hủy, chưa có giao dịch
          4. khớp → MỘT lệnh update có điều kiện: paid = PAID + order.transfer + log
             không khớp → IGNORED + lý do (cần hoàn tiền / xem tay)
          5. trả {"success": true|false} (SePay hiện Thành công / Thất bại ở Xác thực tự động)
Trình duyệt ─► GET /orders/:code mỗi 3 giây (chỉ ĐỌC trạng thái đã có trên server)
Job nền ─► hủy đơn quá hạn (5 phút/lần) · đối soát với SePay API (15 phút/lần)
```

Quy tắc bảo mật đã áp dụng:

- Quét QR hay bấm "Tôi đã chuyển khoản" **không** đổi trạng thái. Chỉ webhook đúng chữ ký hoặc đối soát qua API (token server) mới làm đơn thành `PAID`. Trình duyệt không bao giờ gọi SePay.
- Chống trùng: `transactionId` UNIQUE, và điều kiện `paid: UNPAID, transfer: {$exists:false}` trong lệnh update, nên webhook gửi lại, 2 giao dịch song song, webhook + đối soát chạy cùng lúc đều chỉ thanh toán đơn **một lần**.
- Chỉ đúng **tổng đơn** mới thanh toán. Thiếu/dư, đơn đã hủy/hết hạn/đã trả, không có mã, tài khoản lạ → ghi lại để hoàn tiền, không giao hàng.
- Mã đơn lấy từ trường `code` SePay đã trích, không tự đọc nội dung chuyển khoản. Không khớp theo số tiền.
- Secret nằm trong `server/.env` (không commit). Payload gốc lưu ở `payment_events.raw` (chỉ chủ shop / quản lý xem), log ứng dụng không ghi nội dung chuyển khoản hay số tài khoản.

## 3. Cấu hình

### 3.1 Biến môi trường (`server/.env`, mẫu ở `.env.example`)

| Biến | Ý nghĩa |
|---|---|
| `VIETQR_BIN`, `VIETQR_ACCOUNT`, `VIETQR_ACCOUNT_NAME`, `VIETQR_STORE` | Tài khoản nhận tiền đã liên kết SePay (BIN hoặc tên ngân hàng, số TK/VA, tên hiển thị) |
| `SEPAY_WEBHOOK_SECRET` | Secret HMAC của webhook. **Trống = từ chối mọi webhook.** Test mode và live khác nhau |
| `SEPAY_ACCOUNTS` | TK/VA nhận tiền khác (phân cách dấu phẩy) |
| `PAYMENT_EXPIRE_MIN` | Hết hạn thanh toán, mặc định 30 (0 = không hết hạn) |
| `SEPAY_API_TOKEN` | API key SePay cho đối soát. Trống = tắt đối soát |
| `SEPAY_API_BASE` | `https://userapi.sepay.vn/v2` (live) hoặc `https://userapi-sandbox.sepay.vn/v2` (Test mode) |
| `PAYMENT_JOB_MIN`, `SEPAY_RECONCILE_MIN` | Chu kỳ job hết hạn / đối soát (phút) |

### 3.2 Trên my.sepay.vn (làm ở **Test mode** trước, live làm lại từ đầu)

1. Liên kết tài khoản ngân hàng nhận tiền (Test mode: tạo tài khoản giả lập).
2. **Công ty → Cấu hình chung → Cấu trúc mã thanh toán**: thêm cấu trúc tiền tố `WEB`, **Số nguyên**, độ dài phủ số đơn (vd 1–10), đang bật.
3. **Webhooks → Thêm webhook**: URL `https://<server>/api/v1/webhooks/sepay`, **Tiền vào**, chọn tài khoản nhận tiền, bật **Dùng để xác thực thanh toán**, body JSON, chứng thực **HMAC-SHA256**. Để **tắt** "Chỉ gửi khi có mã thanh toán" và "Lọc theo mã thanh toán". Chép secret vào `SEPAY_WEBHOOK_SECRET`.
4. **Cài đặt công ty → API Keys**: tạo key, chép vào `SEPAY_API_TOKEN` (chỉ ở server).
5. Sau khi chạy ổn: bật **Tự động gửi lại khi server trả lỗi** và cảnh báo webhook lỗi.

## 4. Kiểm thử

### 4.1 Tự động
`cd server && npm test` (cần MongoDB). `tests/sepay-webhook.test.js` kiểm: chữ ký sai/quá hạn/secret trống bị từ chối, cùng `id` gửi lại chỉ tác dụng 1 lần, 2 giao dịch song song cho 1 đơn chỉ khớp 1, sai số tiền / đơn hủy / đã trả → `success:false`, hết hạn hủy đơn đúng điều kiện, đối soát (giao dịch lỡ webhook, trùng với webhook, chạy lại), tra cứu của admin và phân quyền.

### 4.2 Demo cục bộ (không cần tài khoản SePay)
1. Đặt `SEPAY_WEBHOOK_SECRET=bat-ky-chuoi` trong `server/.env`, chạy `npm run dev`.
2. Đặt một đơn VietQR trên storefront, ghi lại mã `WEBxxxxx`.
3. `npm run sepay:simulate -- WEBxxxxx` (đúng tổng đơn) → đơn thành **Đã thanh toán**, trang đơn của khách tự cập nhật trong vòng 3 giây.
4. Thử `npm run sepay:simulate -- WEBxxxxx 100000` (sai tiền → không khớp), thêm `--id 555` hai lần (chống trùng).
5. Admin → **Giao dịch**: xem kết quả, lý do, nguồn.

Script `sepay:simulate` ký payload bằng secret thật của `.env` và **từ chối chạy khi `NODE_ENV=production`**. Không có endpoint "giả lập thanh toán" nào trong server, nên môi trường production không thể bị giả lập thành công.

### 4.3 Với SePay Test mode
```bash
npm install -g sepay-cli
sepay login
sepay sandbox init                     # tài khoản ngân hàng Test mode
sepay webhook listen --forward localhost:4000/api/v1/webhooks/sepay
sepay sandbox simulate --help          # bắn giao dịch: nội dung = mã đơn, số tiền = tổng đơn
```
Hoặc dùng **Mô phỏng giao dịch** trên my.sepay.vn. Xem **Lịch sử gửi** của webhook để biết phản hồi `success`.

### 4.4 Kiểm thử hết hạn và đối soát
- Hết hạn: đặt `PAYMENT_EXPIRE_MIN=1`, đặt đơn VietQR, đợi ~6 phút (job 5 phút/lần) → đơn thành **Đã hủy** ("Hết hạn thanh toán"). Giả lập chuyển khoản sau đó → không khớp, ghi "Đơn đã hủy, cần hoàn tiền".
- Đối soát: tắt webhook (hoặc dừng server), mô phỏng một giao dịch trong Test mode, đặt `SEPAY_API_TOKEN` + `SEPAY_API_BASE` sandbox, bấm **Đối soát ngay** ở admin → đơn được thanh toán, nguồn "Đối soát".

## 5. Go-live

1. Liên kết tài khoản ngân hàng thật; tạo lại cấu trúc mã `WEB`, webhook (secret mới) và API key live.
2. Cập nhật `.env` production (`VIETQR_*`, `SEPAY_WEBHOOK_SECRET`, `SEPAY_API_TOKEN`, `SEPAY_API_BASE` live), `NODE_ENV=production`, MongoDB replica set.
3. Chuyển khoản thật một số tiền nhỏ vào một đơn thử, kiểm tra đơn `PAID` và dòng trong **Giao dịch**; hoàn tiền thủ công qua ngân hàng nếu cần.
4. Bật gửi lại khi lỗi và cảnh báo trên SePay. Theo dõi mục **Không khớp** hằng ngày để hoàn tiền.

## 6. Giới hạn đã biết

- Mã giảm giá đã dùng không được trả lại khi đơn hết hạn.
- Việc hoàn tiền cho khách là thao tác tay qua ngân hàng; hệ thống chỉ đánh dấu `REFUNDED`.
- Cổng thanh toán thẻ/NAPAS (`sepayGateway.service.js`) chưa được nối vào route nào.
