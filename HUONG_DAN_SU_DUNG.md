# Hướng Dẫn Sử Dụng Hệ Thống MQTT SmartHouse HMI

Tài liệu này hướng dẫn chi tiết cách khởi chạy, thao tác trên giao diện **HMI Dashboard**, mô phỏng 5 kịch bản lỗi mạng thực tế và kiểm thử hệ thống **MQTT SmartHouse ảo** trên `localhost`.

---

## 1. Yêu cầu hệ thống

Chọn **1 trong 2** cách chạy tùy môi trường máy tính:

- **Cách 1 — Chạy trực tiếp trên máy Local (Khuyên dùng, không cần Docker):**
  - Cài đặt **Node.js 18 trở lên** (đã cài sẵn trên máy).
  - Trình duyệt web hiện đại (Chrome, Edge, Firefox).
- **Cách 2 — Chạy bằng Docker Compose (dùng Eclipse Mosquitto thật):**
  - Cài đặt **Docker Desktop**.

---

## 2. Khởi chạy & Dừng hệ thống

### Cách 1: Chạy nhanh trên Windows (1 lệnh — không cần Docker)
Mở **PowerShell** tại thư mục dự án `NhapmonDTVT` và chạy:

```powershell
.\start.ps1
```

Hoặc dùng npm trực tiếp:
```powershell
npm install
npm start
```

> **Cơ chế tự động:** Nếu máy chưa chạy Mosquitto ở cổng `1883`, lệnh trên sẽ tự động khởi động **Local MQTT Broker (Aedes)** hỗ trợ TCP `1883`, WebSockets `9001`, lưu `retained messages` ra file `data/retained-store.json` và cho phép bấm nút **Stop / Restart Broker** trực tiếp trên giao diện web.

### Cách 2: Chạy bằng Docker Compose (Eclipse Mosquitto 2)
```bash
docker compose up --build
```

### Truy cập giao diện HMI
Sau khi terminal báo dịch vụ đã sẵn sàng, mở trình duyệt tại:
- **HMI Dashboard:** `http://localhost:3000`

### Dừng hệ thống
- Ở chế độ local: nhấn `Ctrl + C` tại cửa sổ terminal đang chạy.
- Ở chế độ Docker: chạy `docker compose down`.

---

## 3. Đăng nhập & Phân quyền Tài khoản (6 User / 2 Nhà + 1 Kỹ sư)

Khi mở `http://localhost:3000`, hệ thống sẽ hiển thị **màn hình Đăng nhập** (có sẵn nút chọn nhanh tài khoản demo):

| Nhóm | Tài khoản | Mật khẩu | Phạm vi & Quyền hạn |
| :--- | :--- | :--- | :--- |
| **Nhà 1** (Villa Thảo Điền) | `nha1_bo`, `nha1_me`, `nha1_con` | `123456` | Chỉ điều khiển & xem mô hình **Nhà 1** (giao diện khách hàng thân thiện, không xem được Nhà 2, bị chặn `403` nếu gọi API kỹ thuật) |
| **Nhà 2** (Villa Phú Mỹ Hưng) | `nha2_bo`, `nha2_me`, `nha2_con` | `123456` | Chỉ điều khiển & xem mô hình **Nhà 2** (tách biệt hoàn toàn dữ liệu MQTT với Nhà 1) |
| **Kỹ sư bảo trì** | `kysu` | `admin123` | Giám sát & chuyển đổi qua lại **cả 2 nhà**, đọc toàn bộ thông số (RTT, msg/s, 10 nodes), **thay đổi cấu hình QoS / Retain / Keepalive / Chu kỳ cảm biến thời gian thực**, thao tác **Fault Injection**, **Queue**, **Automation Rules** và **MQTT Inspector** |

---

## 4. Làm quen với giao diện HMI Dashboard

### 4.1. Chuyển đổi 2 chế độ & Thanh chọn 2 Nhà (riêng Kỹ sư)
- **Tài khoản Khách hàng (`nha1_*`, `nha2_*`):** Tự động vào giao diện sản phẩm trực quan cho đúng ngôi nhà của mình (mô hình ngôi nhà 2 tầng tương tác, 4 ngữ cảnh 1 chạm, nút trải nghiệm Ngày/Đêm/Trời nóng/Cửa/Chuyển động và thẻ thiết bị thân thiện).
- **Tài khoản Kỹ sư (`kysu`):**
  - Thanh **Quản lý & Bảo trì 2 Nhà** cho phép chuyển tức thì giữa **Nhà 1** và **Nhà 2**, đồng thời thấy tổng số node online, nhiệt độ, lux, điện năng và số lỗi của cả 2 nhà.
  - Tab **⚙️ Bảo trì & QoS**: cho phép thay đổi trực tiếp mức **QoS (0/1)** và cờ **Retain** của từng luồng (`cmd`, `state`, `sensors`, `status`), chu kỳ cảm biến (`1s/2s/5s`) và `keepalive` (`5s–30s`) rồi áp dụng ngay lập tức cho cả 2 nhà.
  - Có nút chuyển **🏠 Xem như Khách** / **🛠️ Kỹ sư / Bảo trì** để kiểm tra trải nghiệm thực tế của khách hàng.

Các chỉ số trên thanh trạng thái:
- **HMI ↔ Broker (WS):** Đèn xanh `CONNECTED (WS)` khi trình duyệt kết nối WebSocket thành công tới Broker (`ws://localhost:9001`). Đèn đỏ nhấp nháy khi mất kết nối.
- **Nodes Online:** Số thiết bị đang trực tuyến (mặc định `5 / 5`).
- **RTT Ước lượng (cmd → state):** Thời gian phản hồi vòng khép kín từ lúc gửi `cmd` đến khi nhận `state` có `ack_id` khớp (kèm giá trị trung bình, lớn nhất và biểu đồ sparkline).
- **Tần suất gói (msg/s):** Số bản tin MQTT đi qua HMI mỗi giây cùng tổng bộ đếm `TX` (gửi) và `RX` (nhận).
- **ACK Timeout / Epoch:** Chọn thời gian chờ ACK tối đa (`3s`, `5s`, `8s`) trước khi HMI báo `TIMEOUT`, và mã `Epoch` hiện tại của phiên mô phỏng để phát hiện `Stale Retained`.

### 3.2. Sơ đồ nhà thông minh tương tác (SVG Floor Plan)
Sơ đồ gồm 3 khu vực: **Phòng khách (`livingroom`)**, **Cửa chính (`entrance`)** và **Phòng ngủ (`bedroom`)**.
- **Click trực tiếp** lên biểu tượng **Đèn, Quạt, Rèm cửa, Khóa cửa, Điều hòa** để gửi lệnh `TOGGLE`.
- **Thanh giả lập cảm biến ngay dưới sơ đồ:**
  - Kéo thanh **Nhiệt độ PK (`20–36°C`)** hoặc **Ánh sáng (`10–600 lux`)** để tạo tín hiệu kích hoạt **Automation Rules**.
  - Bấm **🚪 Mở/Đóng cửa** hoặc **🏃 Kích hoạt Motion** để đổi trạng thái cảm biến an ninh.
  - Bấm **↺ Auto** để trả các cảm biến về chế độ dao động tự nhiên.

### 3.3. Bảng điều khiển thiết bị (Actuator Controls)
Mỗi thiết bị có 1 thẻ riêng hiển thị **trạng thái xác nhận** (chỉ thay đổi khi nhận bản tin `state` thật — chống nháy UI), thanh trượt tinh chỉnh (độ sáng đèn, tốc độ quạt, độ mở rèm, nhiệt độ đặt điều hòa) và phản hồi trực quan cho **3 lớp lỗi**:

| Lớp lỗi | Dấu hiệu hiển thị trên HMI | Hành vi bảo vệ |
| :--- | :--- | :--- |
| **Lớp 1: Mất HMI ↔ Broker (WS Down)** | Banner đỏ trên cùng + đếm ngược Reconnect (Backoff + Jitter) | Khóa nút gửi trực tiếp; hiện nút **📥 Queue (Offline)** để đưa lệnh vào hàng đợi (`QUEUED`) thay vì nuốt lệnh |
| **Lớp 2: Mất Node ↔ Broker (LWT `offline`)** | Riêng thiết bị mất mạng bị làm mờ + nhãn `OFFLINE (LWT)` | Khóa điều khiển riêng thiết bị đó; các thiết bị/phòng khác vẫn hoạt động bình thường |
| **Lớp 3: Mất / Trễ ACK (`PENDING` → `TIMEOUT`)** | Viền vàng `PENDING ACK` → sau N giây chuyển viền đỏ `TIMEOUT` | Không kẹt pending vô hạn; hiện nút **↻ Thử lại** (giữ nguyên `msg_id`, tối đa 3 lần trước khi chuyển `FAILED`) |
| **Stale Retained** | Nhãn tím `STALE` trên thẻ thiết bị | Cảnh báo dữ liệu retained cũ từ `epoch` trước hoặc quá hạn |

---

## 4. Hướng dẫn thao tác 3 Tab kỹ thuật (Cột bên phải)

### Tab 1: 🔥 Fault Injection (Mô phỏng 5 sự cố thực tế)
Trước tiên chọn **Đối tượng áp dụng sự cố** ở hộp thả xuống trên cùng (1 thiết bị riêng lẻ hoặc cả `livingroom/*`).

1. **Kill Node (Mất Wi-Fi đột ngột → LWT):**
   - **⚡ Kill Node (TCP Drop → LWT):** Ngắt đột ngột socket TCP mà không gửi gói `DISCONNECT` → Broker lập tức phát LWT `offline`.
   - **⏳ Silent Hang (Keepalive ~7.5s):** Giả lập treo mạng im lặng (ngừng gửi `PINGREQ`, không đóng TCP) → Broker phát hiện quá `1.5 × keepalive` (~7.5 giây) rồi tự bắn LWT `offline`.
   - **🟢 Revive Node / Revive Tất cả:** Hồi sinh node, tự kết nối lại và cập nhật `online`.
2. **Flapping / Rớt mạng chập chờn:**
   - **📶 Bật Node Flapping:** Liên tục cắt kết nối của node theo chu kỳ để quan sát **Exponential Backoff + Jitter** và sự kiện **Resubscribe** trong ô trạng thái & MQTT Inspector.
   - **⏹ Dừng Flapping:** Cho node ổn định trở lại.
   - **🔌 Ngắt HMI WS (6s):** Chủ động ngắt WebSocket phía HMI trong 6 giây để test Banner Lớp 1 và Command Queue.
3. **Duplicate / Delay Packet:**
   - **🔁 Gửi 3 gói trùng `msg_id`:** Bắn 3 bản tin `cmd` giống hệt `msg_id` → Simulator chỉ thực thi gói đầu, 2 gói sau bị chặn bởi **LRU Cache + TTL** và ghi `DUPLICATE_IGNORED`.
   - **Độ trễ giả lập Node (`0ms / 1200ms / 3000ms / 6500ms`) + Áp dụng:** Tăng độ trễ xử lý để quan sát đồng hồ RTT tăng vọt hoặc vượt ngưỡng Timeout `5s`.
   - **🕳️ Toggle Drop ACK:** Bật/tắt chế độ nuốt bản tin phản hồi `state` để kích hoạt lỗi `PENDING` → `TIMEOUT`.
4. **Broker Down / Restart:**
   - **🔄 Restart Broker (Down 6s):** Tắt Broker trong 6 giây rồi tự bật lại (chế độ Local Aedes) để kiểm tra phục hồi đồng thời của cả HMI & Simulator cùng dữ liệu retained đã lưu đĩa.
   - **⏹ Stop Broker / ▶ Start Broker:** Chủ động tắt hoặc bật Broker thủ công.
   - *(Nếu chạy Docker Mosquitto, dùng lệnh `docker compose restart mosquitto` trên terminal.)*
5. **Stale Retained Protection & Clear Retained:**
   - **🧪 Tiêm Retained cũ (Epoch cũ):** Đẩy 1 bản tin `state` retained mang `epoch` cũ để thấy HMI gắn nhãn `⚠ STALE`.
   - **🧹 Clear Stale Retained:** Publish payload rỗng `""` với `retain = true` để xóa sạch bản tin retained cũ của node.
   - **✨ Clear + Bump Epoch:** Xóa retained của các node đã chết và tăng `epoch` cho toàn bộ các node đang sống.

### Tab 2: 📦 Queue & Retry (Hàng đợi lệnh phía HMI)
- Hiển thị tối đa 10 lệnh đang `QUEUED` (lệnh thứ 11 khi hàng đợi đầy sẽ chuyển thành `FAILED` để chống tràn bộ nhớ) và lịch sử các lệnh `PENDING` / `ACKED` / `TIMEOUT` / `FAILED`.
- Khi WebSocket kết nối lại, bấm **🚀 Gửi lại hàng đợi** để đẩy toàn bộ lệnh `QUEUED`, hoặc bấm **↻ Thử lại** trên từng lệnh cụ thể.

### Tab 3: 🤖 Automation Rules (Luật tự động & Chống spam Cooldown)
- Gồm 3 luật mặc định:
  1. `livingroom/lux < 150` → tự bật Đèn phòng khách.
  2. `livingroom/temp > 30°C` → tự bật Quạt phòng khách.
  3. `entrance/motion == DETECTED` khi `lux < 220` → tự bật Đèn phòng khách.
- Có thể **bật/tắt từng luật**, chỉnh **ngưỡng kích hoạt** và **thời gian Cooldown (tối thiểu 5–120s, mặc định 10s)** rồi bấm **Lưu**.
- Thanh tiến trình hiển thị thời gian Cooldown còn lại cùng bộ đếm **Anti-spam chặn** khi cảm biến dao động liên tục quanh ngưỡng.

---

## 5. Sử dụng MQTT Inspector (Khung dưới cùng)

- **Ô lọc Topic:** Gõ từ khóa bất kỳ (ví dụ: `livingroom`, `cmd`, `status`, `sensors`).
- **Bộ lọc QoS:** Lọc riêng `QoS 0` (cảm biến) hoặc `QoS 1` (lệnh, trạng thái, LWT).
- **Nhóm chip lọc nhanh:**
  - `Retain`: chỉ hiện bản tin có cờ `retain=true`.
  - `LWT`: chỉ hiện bản tin báo mất kết nối `offline` từ Broker.
  - `Duplicate/Ignored`: chỉ hiện các gói lệnh trùng `msg_id` bị Simulator loại bỏ.
  - `Cmd/ACK`: chỉ hiện luồng điều khiển và xác nhận.
- Dùng **⏸ Tạm dừng** để đóng băng bảng khi cần đọc kỹ JSON payload hoặc giải thích trước hội đồng.

---

## 6. Kiểm thử tự động (Automated Verification)

Khi hệ thống đang chạy ở terminal thứ nhất (`npm start`), mở terminal thứ hai tại thư mục dự án và chạy:

```powershell
npm run verify
```

Script [scripts/verify-system.js](file:///c:/Users/Admin/Desktop/NhapmonDTVT/scripts/verify-system.js) sẽ tự động chạy và xác nhận đạt 7/7 hạng mục:
1. Kết nối HMI HTTP, offline `mqtt.min.js` và MQTT WebSockets `:9001`.
2. Lệnh `cmd → state` ACK (QoS 1).
3. Kill Node → LWT `offline` & cô lập phòng khác.
4. Gửi 3 lệnh trùng `msg_id` → thực thi đúng 1 lần (`DUPLICATE_IGNORED` = 2).
5. Flapping → Exponential Backoff + Jitter + Resubscribe.
6. Stale Retained Injection & Clear Retained.
7. Automation Rule Engine + Cooldown chống spam & Broker Restart Recovery.

---

## 7. Danh sách cổng dịch vụ & Xử lý sự cố thường gặp

| Dịch vụ | Cổng mặc định | Ghi chú |
| :--- | :---: | :--- |
| HMI Dashboard (Web UI) | `3000` | `http://localhost:3000` |
| MQTT Broker (TCP) | `1883` | Dùng cho Simulator / thiết bị IoT |
| MQTT Broker (WebSockets) | `9001` | Dùng cho trình duyệt HMI |
| Simulator Fault API | `3001` | Được proxy qua `/api/sim/*` |
| Local Broker Control API | `3002` | Chỉ chạy ở chế độ Local Aedes |

**Một số lỗi hay gặp & cách xử lý:**
- **Báo lỗi `EADDRINUSE` (trùng cổng 3000 / 1883 / 9001):** Đang có phiên cũ chạy nền. Hãy đóng cửa sổ terminal cũ hoặc kết thúc tiến trình `node` đang chiếm cổng rồi chạy lại `npm start`.
- **Nút Stop/Restart Broker bị mờ trên giao diện:** Hệ thống đang kết nối vào Mosquitto chạy ngoài (hoặc Docker). Khi đó hãy dùng lệnh `docker compose restart mosquitto` để demo Broker Restart.
- **Muốn bật bảo mật TLS & phân quyền ACL cho Mosquitto:** Xem hướng dẫn từng bước tại [mosquitto/TLS_ACL_GUIDE.md](file:///c:/Users/Admin/Desktop/NhapmonDTVT/mosquitto/TLS_ACL_GUIDE.md).
- **Muốn xem kịch bản trình bày đúng 3 phút & nội dung cho slide bảo vệ:** Xem [docs/DEMO_SCRIPT_3MIN.md](file:///c:/Users/Admin/Desktop/NhapmonDTVT/docs/DEMO_SCRIPT_3MIN.md) và [docs/SLIDE_NOTES.md](file:///c:/Users/Admin/Desktop/NhapmonDTVT/docs/SLIDE_NOTES.md).
