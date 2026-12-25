# MQTT SmartHouse HMI — Hệ thống Nhà Thông Minh Ảo Xử Lý Lỗi Thực Tế

Dự án phục vụ demo bảo vệ môn **Nhập môn Kỹ thuật Điện tử – Viễn thông** (hướng **HMI & tương tác thời gian thực**), mô phỏng đầy đủ kiến trúc MQTT trên `localhost` cùng các cơ chế chịu lỗi mạng thực tế: **LWT, Exponential Backoff + Jitter, Resubscribe, Idempotency (LRU + TTL), Bounded Command Queue, Anti-flicker ACK/Timeout, Stale Retained Protection, và Automation Rule Engine có Cooldown**.

---

## 1. Kiến trúc & Cấu trúc thư mục

```text
NhapmonDTVT/
├── docker-compose.yml               # Chạy 1 lệnh với Eclipse Mosquitto + Simulator + HMI
├── start.ps1                        # Script khởi chạy nhanh 1 lệnh trên Windows PowerShell
├── package.json                     # Dependencies (mqtt, aedes, ws) & npm scripts
├── mosquitto/
│   ├── config/
│   │   ├── mosquitto.conf           # TCP 1883, WS 9001, persistence retained, keepalive
│   │   ├── acl.example              # Mẫu phân quyền ACL theo nguyên tắc đặc quyền tối thiểu
│   │   └── mosquitto-tls.conf.example
│   └── TLS_ACL_GUIDE.md             # Hướng dẫn từng bước bật TLS (MQTTS/WSS) & ACL
├── shared/
│   ├── backoff.js                   # Exponential Backoff + Jitter (chống thundering herd)
│   ├── lru-cache.js                 # LRU Cache kèm TTL (chống lặp lệnh / Idempotency)
│   └── topics.js                    # Quy ước Topic, QoS/Retain policy & danh mục thiết bị
├── broker/
│   └── local-broker.js              # Local fallback MQTT Broker (Aedes TCP 1883 + WS 9001 +
│                                    # lưu retained ra đĩa JSON + Control API giả lập Broker Down)
├── simulator/
│   ├── Dockerfile
│   ├── device-node.js               # Node MQTT độc lập (TCP riêng, LWT thật, LRU dedup, fault hooks)
│   ├── rule-engine.js               # Automation Rule Engine kèm Cooldown chống spam (>= 10s)
│   └── index.js                     # Vòng lặp cảm biến + Fault Injection REST API (:3001)
├── hmi/
│   ├── Dockerfile
│   ├── server.js                    # Web server (:3000), phục vụ offline mqtt.min.js & proxy API
│   └── public/
│       ├── index.html               # HMI Dashboard: Sơ đồ SVG, Fault Panel, Queue, Rules, Inspector
│       ├── styles.css
│       └── app.js                   # MQTT over WebSockets, tách bạch 3 lớp lỗi, RTT/Rate metrics
├── scripts/
│   ├── launcher.js                  # 1-command local runner (tự dùng Mosquitto nếu :1883 mở, hoặc bật Aedes)
│   └── verify-system.js             # Script kiểm thử tự động toàn bộ 5 tình huống lỗi & Rule Engine
└── docs/
    ├── DEMO_SCRIPT_3MIN.md          # Kịch bản test & demo bảo vệ 3 phút chi tiết
    └── SLIDE_NOTES.md               # Tóm tắt kỹ thuật cho slide bảo vệ
```

---

## 2. Khởi chạy nhanh (1-Command Run)

### Cách A — Chạy trực tiếp trên máy Local (không cần Docker, có sẵn nút Broker Down/Restart trên web)
Yêu cầu: **Node.js 18+**.

```powershell
# PowerShell (Windows) — tự cài gói nếu chưa có và chạy toàn bộ hệ thống:
.\start.ps1
```
Hoặc:
```bash
npm install
npm start
```
Mở trình duyệt tại: **http://localhost:3000**

> *Lưu ý:* Nếu máy đã có Mosquitto chạy sẵn trên cổng `1883`, `npm start` tự động kết nối vào Mosquitto. Nếu cổng `1883` trống, hệ thống tự khởi động **Local Mosquitto-compatible Broker (Aedes)** với đầy đủ TCP `1883`, WebSockets `9001`, lưu persistent retained messages vào `data/retained-store.json`, và hỗ trợ nút **Restart/Stop/Start Broker** ngay trên giao diện HMI!

### Cách B — Chạy bằng Docker Compose (Eclipse Mosquitto 2)
```bash
docker compose up --build
```
Mở trình duyệt tại: **http://localhost:3000**  
*(Khi muốn demo Broker Down/Restart ở chế độ Docker, chạy `docker compose restart mosquitto` hoặc `docker compose stop mosquitto && sleep 6 && docker compose start mosquitto`).*

### Chạy kiểm thử tự động (Automated End-to-End Verification)
Khi hệ thống đang chạy ở terminal 1, mở terminal 2 và chạy:
```bash
npm run verify
```
Script sẽ tự động kiểm tra toàn bộ: WebSockets, `cmd → state` ACK, Kill Node → LWT & cô lập phòng khác, Duplicate Idempotency (LRU), Flapping Backoff + Resubscribe, Stale Retained Clear, Automation Rule Cooldown, và Broker Restart.

---

## 3. Quy ước Topic & Chính sách QoS / Retain

| Loại bản tin | Topic | QoS | Retain | Payload chuẩn |
| :--- | :--- | :---: | :---: | :--- |
| Lệnh điều khiển | `smarthouse/{room}/{device}/cmd` | **1** | `false` | `{ "msg_id", "ts", "action", "value?" }` |
| Trạng thái & ACK | `smarthouse/{room}/{device}/state` | **1** | `true` | `{ "value", "ack_id", "ts", "epoch" }` |
| Dữ liệu cảm biến | `smarthouse/{room}/sensors/{metric}` | **0** | `true` | `{ "value", "unit", "ts", "seq", "epoch" }` |
| Trạng thái sống/chết | `smarthouse/{room}/{device}/status` | **1** | `true` | LWT: `{"status":"offline",...}` / Online: `{"status":"online",...}` |
| Sự kiện chẩn đoán | `smarthouse/_sys/events` | **0** | `false` | `DUPLICATE_IGNORED`, `RULE_TRIGGERED`, `NODE_RESUBSCRIBED`, ... |

### Danh mục thiết bị & cảm biến mô phỏng
- **Phòng khách (`livingroom`):**
  - Cảm biến: `temp` (°C), `humidity` (%), `lux` (ánh sáng), `power` (công suất tiêu thụ W tính động theo tải đang bật).
  - Cơ cấu chấp hành: `light` (đèn + độ sáng %), `fan` (quạt + tốc độ 1–3), `curtain` (rèm + vị trí 0–100%).
- **Cửa chính (`entrance`):**
  - Cảm biến: `door` (`OPEN`/`CLOSED`), `motion` (`DETECTED`/`CLEAR`).
  - Cơ cấu chấp hành: `doorlock` (`LOCKED`/`UNLOCKED`).
- **Phòng ngủ (`bedroom`):**
  - Cảm biến: `temp` (°C).
  - Cơ cấu chấp hành: `ac` (điều hòa + nhiệt độ đặt 16–30°C).

---

## 4. Tách bạch 3 lớp trạng thái lỗi trên HMI

1. **Lớp 1 — Mất kết nối HMI ↔ Broker (WebSocket Down):**
   - Hiện banner cảnh báo đỏ trên cùng, **khóa nút gửi trực tiếp**, hiển thị đồng hồ **đếm ngược Reconnect (Exponential Backoff + Jitter)**.
   - Lệnh bấm khi mất mạng không bị nuốt mà đưa vào **Bounded Command Queue (`QUEUED`)** (tối đa 10 lệnh, vượt quá báo `FAILED`) để người dùng bấm **Gửi lại hàng đợi** hoặc **Thử lại** từng lệnh khi nối lại.
2. **Lớp 2 — Mất kết nối Node ↔ Broker (LWT `offline`):**
   - Mỗi thiết bị có 1 kết nối TCP MQTT độc lập. Khi bị Kill không `DISCONNECT`, Broker tự phát LWT `offline`.
   - HMI chỉ làm mờ và khóa **riêng thiết bị đó** trên sơ đồ SVG & thẻ điều khiển; các phòng/thiết bị khác hoạt động bình thường.
3. **Lớp 3 — Timeout / Chưa có ACK (`PENDING` → `TIMEOUT`):**
   - Chống nháy HMI: UI **không tự lật trạng thái xác nhận** khi vừa bấm, mà hiển thị `PENDING ACK` chờ gói `state` có `ack_id` khớp.
   - Quá `N` giây (mặc định 5s, chỉnh được 3s/5s/8s) không có ACK → chuyển sang `TIMEOUT` kèm nút **Thử lại** (giới hạn tối đa 3 lần trước khi báo `FAILED`, giữ nguyên `msg_id` để đảm bảo Idempotency).

---

## 5. Kịch bản Demo 3 phút & Tài liệu Slide Bảo vệ
- Xem kịch bản demo từng bước (0:00 – 3:00) phủ đủ 5 tình huống lỗi: **[docs/DEMO_SCRIPT_3MIN.md](docs/DEMO_SCRIPT_3MIN.md)**
- Xem ghi chú ngắn gọn cho slide bảo vệ (giới hạn độ trễ/jitter MQTT/TCP, lý do chọn QoS, hạn chế tầng vật lý & bảo mật): **[docs/SLIDE_NOTES.md](docs/SLIDE_NOTES.md)**
- Xem hướng dẫn bật TLS & ACL cho Mosquitto: **[mosquitto/TLS_ACL_GUIDE.md](mosquitto/TLS_ACL_GUIDE.md)**
#   S M _ h o u s e  
 