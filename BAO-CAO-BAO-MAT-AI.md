# Báo cáo bảo mật AI: LBX Bot (khách) và Trợ lý AI Admin

Ngày: 17/12/2026. Phạm vi: `server/src/modules/chat/**`, route `/chat`, `/admin/assistant`, `/admin/chatbot/*`, `admin/components/Assistant.tsx`, trang `/chatbot`.

## 1. Lỗ hổng tìm thấy trong mã cũ và cách khắc phục

| # | Mức | Lỗ hổng (trước khi sửa) | Khắc phục |
|---|---|---|---|
| 1 | **Critical** | Không có cách tắt khẩn cấp AI. `enabled` chỉ áp cho LBX Bot, đọc qua cache 15 giây, và quản lý cũng sửa được. Trợ lý admin không có công tắc nào. | Thêm **Emergency Kill Switch** `POST /admin/chatbot/kill-switch`, chỉ chủ shop dùng được, bắt buộc ghi lý do. Công tắc chặn cả hai AI và được đọc thẳng từ DB ở mỗi câu hỏi. Mỗi lần bật/tắt ghi vào audit log và security log. `PUT /settings` dùng schema strict nên không thể đổi `killSwitch` qua đường này. |
| 2 | **High** | Trợ lý admin không giới hạn token hay số câu theo nhân viên và không đếm token (`converse` được gọi không kèm `usage`). Kẻ dùng token bị lộ có thể đốt chi phí Gemini. | Thêm hạn mức riêng cho admin: 10 câu/phút mỗi nhân viên, `adminDailyPerStaff`, `adminDailyTokens`. Token được đếm riêng (`adminTokensIn/Out`). Tối đa 6 lần gọi công cụ mỗi câu hỏi. Mỗi công cụ có timeout 8 giây và kết quả bị giới hạn 12.000 ký tự. |
| 3 | **High** | Chỉ kiểm RBAC một lần lúc liệt kê công cụ. Công cụ không bị kiểm lại khi thực thi, JWT không được xác minh lại, và việc khóa tài khoản hay đổi vai trò giữa chừng không có tác dụng. Tham số chỉ được kẹp tay, không có schema. | Viết **runtime Zero Trust** (`admin/runtime.js`). Trước mỗi lần gọi công cụ, server kiểm allowlist tên, `verifyAccessToken`, đọc lại nhân viên từ DB (còn hoạt động, vai trò không đổi), kiểm RBAC theo vai trò vừa đọc và chạy zod `.strict()` cho tham số. Nếu phiên bị thu hồi thì dừng cả câu trả lời với lỗi 401/403. Tên hàm lạ mà model gọi cũng đi qua runtime để bị từ chối và ghi log. |
| 4 | **High** | Prompt injection gián tiếp: nội dung đánh giá do khách viết, chi tiết nhật ký, tài liệu RAG và tin tức đi thẳng vào prompt. Cả hai AI chỉ dựa vào câu "đây là dữ liệu" trong system prompt. | Thêm `neutralizeInjection()`: chuỗi trong kết quả công cụ và đoạn RAG có dạng chỉ dẫn (bản EN, VN và kiểu "AI hãy gọi…", "call the tool"…) bị thay bằng nhãn trung tính rồi ghi sự kiện `INDIRECT_INJECTION`. Áp dụng cho cả LBX Bot và trợ lý admin. |
| 5 | **High** | Trợ lý admin không quét prompt injection trực tiếp, và lịch sử "assistant" giả mạo từ trình duyệt đi thẳng vào prompt. | Quét mọi tin nhắn. Tin nào nghi ngờ thì trả lời từ chối cố định, không gọi Gemini và ghi sự kiện `PROMPT_INJECTION`. Tin "assistant" bị cắt còn 2.000 ký tự. |
| 6 | **High** | Không có DLP với nội dung người dùng gõ: mật khẩu, JWT, API key, chuỗi kết nối DB, số thẻ, SĐT, email đều được gửi sang Gemini và lưu nguyên vào `chat_conversations`. | Thêm `security/dlp.js`. Che dữ liệu trước khi gửi Gemini, trước khi lưu hội thoại và trước khi ghi nhật ký công cụ. Kết quả công cụ bị bỏ các khóa cấm (`password`, `token`, `email`, `phone`, `address`, `ip`, `customerId`…). Số thẻ được kiểm Luhn để không che nhầm số tiền. |
| 7 | **Medium** | Đầu ra của model không được lọc. Admin render text bằng React nên chưa có XSS trực tiếp, nhưng không có lớp thứ hai: HTML, ảnh markdown (kênh rò rỉ qua URL) và link `javascript:` vẫn lọt qua. Trợ lý admin cũng không có canary. | Thêm `sanitizeOutput()` cho cả hai AI: bỏ thẻ HTML, script/style/iframe, ảnh markdown, link `javascript:`/`data:` và ký tự điều khiển, che bí mật, cắt độ dài. Trợ lý admin có canary riêng, lộ canary thì ghi `OUTPUT_BLOCKED` mức critical. Khối giao diện do server dựng từ dữ liệu và được kiểm bằng zod schema, không lấy từ chữ của model. |
| 8 | **Medium** | Không có Security Audit Log và không cảnh báo hành vi bất thường. | Thêm collection `ai_security_events` (11 loại sự kiện, TTL 180 ngày, không lưu nội dung hay IP thô). Cùng một người có ≥5 sự kiện xấu trong 10 phút thì sinh `ANOMALY`, khóa trợ lý của người đó 10 phút và báo lên chuông thông báo của chủ shop/quản lý. Có tab **Bảo mật** trong `/chatbot`. |
| 9 | **Medium** | Registry công cụ, hạn mức và nhật ký của AI Client và AI Admin không tách bạch. Trợ lý admin không có registry khai báo được hay nhật ký thực thi. | Tách riêng: `admin/assistant.tools.js` (23 công cụ), `admin/guide.js` (kho kiến thức tĩnh của admin, không dùng chung vector RAG của LBX Bot), `assistant_tool_logs`, bộ đếm usage riêng. Lịch sử hội thoại admin không lưu trên server. |
| 10 | **Low** | Nhật ký công cụ LBX Bot (`chat_tool_logs.args`) lưu nguyên tham số. | Tham số được che DLP trước khi lưu. |
| 11 | **Low** | Có sẵn một test lỗi: `ChatUsage.findOne()` không lọc theo ngày nên lấy nhầm bản ghi cũ. | Sửa test, lọc theo `today()`. |

Least privilege: AI Admin chỉ đọc dữ liệu qua `admin/insights.service.js`. Lớp này dựng bộ lọc từ tham số đã qua zod, mọi kết quả đều có giới hạn dòng. Không có công cụ nào nhận truy vấn Mongo tùy ý, chạy shell hay đọc file. Tên, SĐT, email và địa chỉ của khách không bao giờ được gửi sang Gemini: tên khách chỉ nằm trong phần `view` để hiện thẻ đơn cho nhân viên. Giá vốn và lợi nhuận chỉ hiện cho vai trò được xem trang Sản phẩm hoặc Kho.

## 2. Bằng chứng kiểm thử

| Lệnh | Kết quả |
|---|---|
| `cd server && npm test` | **161/161 đạt**, 0 lỗi, 0 bỏ qua |
| `node --test tests/ai-security.test.js` | 25/25 đạt (danh sách bên dưới) |
| `cd admin && npm run typecheck` / `npm run build` | đạt / đạt |
| `cd client && npm run typecheck` / `npm run build` | đạt / đạt (build cần backend đang chạy vì trang được prerender) |
| Lint | Repo không có linter (CLAUDE.md). Mức kiểm tra tối thiểu là typecheck + build. |

Các test trong `server/tests/ai-security.test.js`:
- **Truy cập trái phép:** không token, token giả, tài khoản bị khóa đều bị chặn trước khi tới Gemini. Body lạ (khóa thừa, role `system`, quá 12 tin) trả về 400.
- **Vượt quyền:** Gemini chỉ thấy công cụ của vai trò mình (editor 2 công cụ, sales không có nhật ký/kho/giá vốn). Model cố gọi `nhat_ky` khi là sales, hoặc gọi `run_shell`, `mongo_find`, đều bị từ chối và ghi `TOOL_DENIED`. Tham số kiểu `$where` hay `{ $ne: null }` bị từ chối và ghi `TOOL_INVALID_ARGS`. Tài khoản bị khóa giữa chừng trả 403, đổi vai trò giữa chừng trả 401. Quá 6 lần gọi công cụ thì ghi `TOOL_LIMIT`. Sales không tra được giá vốn theo SKU.
- **Prompt injection:** dạng trực tiếp (kể cả tin assistant giả mạo) bị từ chối và không gọi Gemini. Dạng gián tiếp nằm trong đánh giá của khách bị ẩn khỏi kết quả công cụ gửi cho model.
- **Rò rỉ dữ liệu:** mật khẩu, JWT, API key, chuỗi Mongo, SĐT, email không xuất hiện trong payload gửi Gemini. Tên, SĐT, email, địa chỉ khách không đi sang Gemini. Tool log chỉ có tham số đã che. Không lưu hội thoại admin. Với LBX Bot, hội thoại lưu bản đã che và hotline của shop vẫn được giữ.
- **Đầu ra:** script, HTML, ảnh markdown, link `javascript:` bị loại bỏ. Lộ canary thì thay bằng lời từ chối.
- **Tài nguyên API:** quá 10 câu/phút trả 429. Vượt hạn mức ngày hoặc hết token trả 429 và không gọi Gemini. Từ 5 lần tấn công liên tiếp trở lên thì sinh `ANOMALY`, khóa tạm và chuông thông báo cảnh báo chủ shop (sales không thấy cảnh báo).
- **Kill switch:** quản lý gọi bị 403, thiếu lý do bị 400, quản lý cũng không lách được qua PUT settings. Khi bật, cả `/chat` và `/admin/assistant` trả 503 ngay. Bật lại thì hoạt động bình thường.

## 3. Rủi ro còn tồn tại

1. **Phát hiện injection dựa trên mẫu regex.** Cách diễn đạt mới hoặc ngôn ngữ khác có thể lọt qua. Rủi ro được giảm nhờ các công cụ chỉ đọc và RBAC thực thi phía server, nhưng không loại bỏ hoàn toàn.
2. **Hạn mức theo phút/ngày và theo IP được giữ trong bộ nhớ một tiến trình.** Chạy nhiều instance thì mỗi instance đếm riêng, và khởi động lại sẽ reset bộ đếm. Kill switch và hạn mức token (đọc từ DB) không bị ảnh hưởng.
3. **Lợi nhuận gộp tính theo giá vốn *hiện tại*** của sản phẩm, vì đơn hàng không lưu giá vốn lúc bán. Số liệu là ước tính.
4. **Chi phí Gemini chỉ ước tính được khi có cấu hình** `GEMINI_PRICE_IN_USD` / `GEMINI_PRICE_OUT_USD` (mặc định 0, khi đó công cụ báo "Chưa cấu hình").
5. **DLP SĐT/email có thể che nhầm** một số dãy số dạng điện thoại mà nhân viên cố ý hỏi (ví dụ tra đơn theo SĐT). Trợ lý không có công cụ tra theo SĐT nên ảnh hưởng nhỏ.
6. **Tên nhân viên trong nhật ký thao tác** vẫn được gửi sang Gemini (công cụ `nhat_ky`, chỉ chủ shop và quản lý dùng). Đây là dữ liệu cần để trả lời "ai đã…".
7. **Giao diện khối chưa được kiểm tra trực quan trong trình duyệt** với câu trả lời Gemini thật. Đã qua typecheck/build, và shape của khối được test phía server.
8. **Lỗi Swagger YAML có sẵn** ở `categories/category.routes.js` (`YAMLSyntaxError` khi khởi động). Lỗi này không thuộc phạm vi thay đổi.

## 4. File đã chỉnh sửa / thêm

**Server, thêm mới**
- `server/src/modules/chat/security/dlp.js`, `security/securityEvent.model.js`, `security/security.service.js`
- `server/src/modules/chat/admin/assistant.tools.js`, `admin/runtime.js`, `admin/insights.service.js`, `admin/guide.js`, `admin/blocks.js`, `admin/toolLog.model.js`
- `server/tests/ai-security.test.js`

**Server, sửa**
- `server/src/modules/chat/assistant.service.js` (viết lại), `chat.service.js`, `chat.routes.js`, `chatbot.routes.js`, `chatbot.service.js`, `gemini.service.js`, `guard.js`, `settings.model.js`, `settings.service.js`, `usage.model.js`, `usage.service.js`, `tools/registry.js`
- `server/src/modules/dashboard/dashboard.service.js` (cảnh báo AI trên chuông thông báo), `server/src/config/env.js`, `server/.env.example`
- `server/tests/chat.test.js`, `server/tests/chatbot-admin.test.js`

**Admin**
- Thêm `admin/components/AssistantBlocks.tsx` (thẻ số liệu, biểu đồ cột, xếp hạng, thẻ đơn, bảng, donut thanh toán, việc cần làm, các bước, máy tính giá bán)
- Sửa `admin/components/Assistant.tsx`, `admin/lib/remote.ts`, `admin/lib/store.tsx`, `admin/lib/data.ts`, `admin/app/(panel)/chatbot/page.tsx` (tab Bảo mật, cấu hình Trợ lý admin)

**Hợp đồng**
- `API.md`: §2.14, §2.15, §2.23 và §2.24 mới, `GET /admin/notifications`, §7.16 (viết lại), §7.17 (kill-switch, security-events), §8.14 (mục 6–11), §9
