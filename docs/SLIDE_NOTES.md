# Ghi chú ngắn gọn cho Slide Bảo vệ (Nhập môn KT Điện tử – Viễn thông)

## 1. Giới hạn độ trễ & Jitter của MQTT trên nền TCP/WebSockets
- **Kiến trúc lưu chuyển (Broker hop):** Mọi bản tin đi qua trung gian `HMI --(WS/TCP)--> Broker --(TCP)--> Node` rồi quay ngược lại `state` ACK (ít nhất 4 chặng mạng + xử lý tầng ứng dụng tại Broker).
- **TCP Head-of-Line (HoL) Blocking:** MQTT chạy trên TCP nên khi 1 gói tin bị mất ở tầng mạng (Wi-Fi nhiễu), TCP phải truyền lại và **chặn toàn bộ các gói phía sau trên cùng kết nối**, gây tăng đột biến độ trễ và **jitter** (biến thiên độ trễ).
- **WebSockets overhead (phía HMI):** Thêm bước bắt tay HTTP Upgrade và đóng khung (framing) WebSocket trên TCP.
- **Keepalive vs tốc độ phát hiện lỗi:** LWT phụ thuộc vào `keepalive` (`1.5 × keepalive` khi đứt mạng im lặng / half-open TCP). Đặt `keepalive` quá nhỏ tốn băng thông/pin cảm biến; đặt quá lớn làm HMI phát hiện node chết chậm.
- **Kết luận kỹ thuật:** MQTT phù hợp cho **Soft Real-Time** (HMI giám sát & điều khiển nhà thông minh, độ trễ chấp nhận `20 ms – 500 ms`), **không phù hợp cho Hard Real-Time** (vòng điều khiển động cơ/robot/an toàn công nghiệp yêu cầu độ trễ tất định `< 1 ms`, cần EtherCAT/CAN/TSN).

---

## 2. Lý do chọn QoS & Retain theo từng luồng dữ liệu

| Luồng Topic | QoS | Retain | Lý do kỹ thuật |
| :--- | :---: | :---: | :--- |
| `.../sensors/{metric}` | **QoS 0** | **true** | Dữ liệu cảm biến phát định kỳ liên tục (2s/lần); mất 1 mẫu không nghiêm trọng bằng nghẽn mạng. Bật `retain=true` để HMI mới mở lên thấy ngay thông số mới nhất thay vì chờ chu kỳ tiếp theo. |
| `.../{device}/cmd` | **QoS 1** | **false** | Lệnh điều khiển không được thất lạc (`at-least-once`). **Bắt buộc `retain=false`** để tránh thảm họa: node khởi động lại không tự động thực thi lại lệnh mở khóa/bật thiết bị cũ! |
| `.../{device}/state` | **QoS 1** | **true** | Là bản tin xác nhận (`ack_id`) chống nháy HMI và đồng bộ trạng thái thật của phần cứng. Bật `retain=true` để mọi HMI mở sau đều đồng bộ đúng trạng thái hiện tại. |
| `.../{device}/status` (LWT) | **QoS 1** | **true** | Báo sống/chết (`online`/`offline`) cần tin cậy và lưu giữ để HMI kết nối sau biết ngay node nào đã chết. |

> **Tại sao dùng `QoS 1 + Idempotency (msg_id + LRU Cache)` thay vì `QoS 2`?**
> - QoS 2 yêu cầu bắt tay 4 bước (`PUBLISH → PUBREC → PUBREL → PUBCOMP`), gấp đôi độ trễ và tiêu tốn RAM lưu trạng thái phiên trên vi điều khiển (ESP32/STM32).
> - QoS 1 chỉ cần 2 bước (`PUBLISH → PUBACK`), kết hợp `msg_id` + bộ đệm LRU có TTL ở tầng ứng dụng vừa nhanh, vừa đảm bảo **chống thực thi lặp (exactly-once effect)** ngay cả khi HMI chủ động bấm Retry!

---

## 3. Các điểm còn chưa giải quyết ở tầng Vật lý & Bảo mật (Hướng phát triển)
1. **Tầng bảo mật (Security):**
   - Bản demo localhost tắt xác thực (`allow_anonymous true`) và chưa mã hóa đường truyền để tiện khởi chạy.
   - Thực tế cần bật **TLS 1.2/1.3 (MQTTS 8883 / WSS 9443)**, **Mutual TLS (mTLS)**, phân quyền **ACL theo từng thiết bị** (file mẫu đã có tại `mosquitto/TLS_ACL_GUIDE.md`), và chống **Replay Attack** bằng cửa sổ thời gian `ts` + chữ ký HMAC.
2. **Tầng vật lý & phần cứng (Physical Layer):**
   - Nhiễu sóng Wi-Fi 2.4 GHz, suy hao xuyên tường và mất điện lưới (cần nguồn dự phòng UPS cho Router/Broker và mạch Watchdog Timer trên MCU).
   - **Độ tin cậy cảm biến/cơ cấu chấp hành:** Thực tế cần lọc nhiễu (Moving Average / Kalman), chống dội phím (debounce) cho công tắc từ cửa, và **cơ chế liên động an toàn phần cứng (Hardware Interlock)** — ví dụ: khóa cửa thông minh phải có chìa cơ/nút thoát hiểm khi mất mạng hoàn toàn, thiết bị công suất lớn cần relay có cảm biến dòng phản hồi trạng thái thật.
3. **Tính sẵn sàng cao (High Availability):**
   - Một Broker đơn lẻ là **Single Point of Failure (SPOF)**; hệ thống lớn cần cụm Broker (EMQX / HiveMQ cluster) hoặc chế độ hoạt động cục bộ (Edge/Local-first) không phụ thuộc Cloud.
