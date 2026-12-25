# Kịch bản Test & Demo Bảo vệ 3 Phút (Phủ đủ 5 tình huống lỗi)

> **Chuẩn bị trước khi lên trình bày (15 giây):**
> 1. Chạy `npm start` (hoặc `docker compose up --build`).
> 2. Mở trình duyệt tại `http://localhost:3000`.
> 3. Kiểm tra thanh trên cùng: `HMI ↔ Broker (WS): CONNECTED`, `Nodes Online: 5 / 5`, MQTT Inspector đang chạy gói cảm biến.

---

## 0:00 – 0:30 | Tổng quan HMI, Sơ đồ tương tác & Automation Cooldown
1. **Tương tác trực tiếp trên sơ đồ SVG:** Click vào **Đèn phòng khách** và **Quạt phòng khách** → chỉ cho hội đồng thấy:
   - HMI gửi `smarthouse/livingroom/light/cmd` (**QoS 1, Retain = false**).
   - Nút chuyển sang `PENDING ACK` trước, **chỉ đổi trạng thái xác nhận khi nhận `state` có `ack_id` khớp** (chống nháy HMI), đồng thời đồng hồ **RTT** và **tần suất gói (msg/s)** cập nhật.
2. **Demo Automation Rule + Anti-spam Cooldown:**
   - Kéo thanh **Giả lập Ánh sáng** xuống `90 lux` (`< 150 lux`) → mở tab **🤖 Automation Rules**: Đèn tự bật, thanh **Cooldown 10s** bắt đầu chạy.
   - Tắt nhanh đèn phòng khách trong lúc đang cooldown → kéo nhẹ lux sang `80 lux` → chỉ vào bộ đếm **Anti-spam chặn: 1+** (chứng minh không spam lệnh khi cảm biến dao động quanh ngưỡng).

---

## 0:30 – 1:05 | Lỗi 1: Kill Node đột ngột (Không DISCONNECT → Broker bắn LWT)
1. Ở tab **🔥 Fault Injection**, chọn đối tượng `livingroom/light (Đèn phòng khách)`.
2. Bấm **⚡ Kill Node (TCP Drop → LWT)** *(hoặc bấm **⏳ Silent Hang** nếu muốn hội đồng thấy Broker chờ `1.5 × keepalive ≈ 7.5s`)*.
3. **Chỉ vào 3 điểm ăn tiền:**
   - **Tách bạch Lớp 2:** Riêng Đèn phòng khách bị **làm mờ + khóa nút + nhãn `OFFLINE (LWT)`** trên cả sơ đồ SVG lẫn bảng điều khiển.
   - **Phòng khác vẫn hoạt động bình thường:** Click bật **Điều hòa phòng ngủ (`bedroom/ac`)** hoặc **Khóa cửa (`entrance/doorlock`)** → vẫn nhận ACK tức thì!
   - **MQTT Inspector:** Bấm chip lọc **`LWT`** → thấy rõ gói `smarthouse/livingroom/light/status` (`QoS 1, Retain=true`, `reason: "lwt_ungraceful_disconnect"`).
4. Bấm **🟢 Revive Node** → node tự kết nối lại và về `ONLINE`.

---

## 1:05 – 1:40 | Lỗi 2: Flapping / Rớt mạng chập chờn (Backoff + Jitter + Resubscribe)
1. Chọn `livingroom/curtain` → bấm **📶 Bật Node Flapping**.
2. Chỉ vào ô trạng thái Backoff & MQTT Inspector:
   - Node rớt mạng liên tục nhưng **không spam reconnect dồn dập** nhờ **Exponential Backoff + Jitter** (trễ tăng dần kèm nhiễu ngẫu nhiên chống thundering herd).
   - Mỗi lần nối lại đều phát sự kiện **`NODE_RESUBSCRIBED`** (đăng ký lại `cmd` QoS 1).
3. Bấm **⏹ Dừng Flapping** để ổn định lại node.

---

## 1:40 – 2:15 | Lỗi 3: Duplicate Packet (Idempotency LRU) & Delay/Drop ACK (Timeout Lớp 3)
1. **Chống lặp lệnh (Idempotency):**
   - Chọn `livingroom/light`, bấm **🔁 Gửi 3 gói trùng `msg_id`**.
   - Bấm chip lọc **`Duplicate/Ignored`** trong MQTT Inspector:
     - Gói 1 được thực thi (đèn đổi trạng thái **đúng 1 lần**).
     - Gói 2 & 3 bị chặn bởi **LRU Cache + TTL** và ghi nhãn **`DUPLICATE/IGNORED`** (đồng thời bộ đếm `DupIgn` tăng lên).
2. **Timeout Lớp 3 (`PENDING` → `TIMEOUT`):**
   - Bấm **🕳️ Toggle Drop ACK** (hoặc đặt độ trễ `6500ms > Timeout 5s`) cho `livingroom/fan`.
   - Click bật Quạt phòng khách → HMI hiện **`PENDING ACK`**, không bị kẹt mãi mà sau 5 giây chuyển sang **`TIMEOUT: Không nhận ACK`** kèm nút **↻ Thử lại** (giữ nguyên `msg_id` khi retry để đảm bảo idempotent!).
   - Tắt lại **Drop ACK**, bấm **↻ Thử lại** → lệnh thành công ngay!

---

## 2:15 – 2:45 | Lỗi 4: Broker Down / Restart & Command Queue (Lớp 1)
1. Bấm **🔄 Restart Broker (Down 6s)** *(hoặc nếu chạy Docker Mosquitto: gõ `docker compose restart mosquitto`)*.
2. **Trong 6 giây Broker sập, chỉ ngay Lớp 1:**
   - Banner đỏ **LỚP 1 — MẤT KẾT NỐI HMI ↔ BROKER (WebSocket Down)** hiện lên cùng **đồng hồ đếm ngược Reconnect (Backoff + Jitter)**.
   - Các nút gửi trực tiếp bị khóa; bấm nút **📥 Queue (Offline)** trên 1 thiết bị → mở tab **📦 Queue & Retry** thấy lệnh mang trạng thái **`QUEUED`** (không bị nuốt im lặng).
3. Sau 6 giây Broker lên lại:
   - HMI và cả 5 Simulator node **tự nối lại & resubscribe**; retained messages được phục hồi từ persistence.
   - Bấm **🚀 Gửi lại hàng đợi** trong tab Queue → lệnh `QUEUED` được gửi đi và nhận `ACKED`!

---

## 2:45 – 3:00 | Lỗi 5: Stale Retained & Clear Retained (Kết thúc gọn gàng)
1. Bấm **🧪 Tiêm Retained cũ (Epoch cũ)** vào `livingroom/curtain` → card hiện nhãn tím **`⚠ STALE RETAINED`** (nhờ so sánh `epoch` & `ts`).
2. Bấm **🧹 Clear Stale Retained** → hệ thống publish payload rỗng `""` với `retain = true` (đúng chuẩn MQTT) để xóa sạch trạng thái tồn đọng trên Broker.
3. Chốt kết luận ngắn gọn về QoS, độ trễ TCP và bảo mật (xem `docs/SLIDE_NOTES.md`).
