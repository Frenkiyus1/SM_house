# Hướng dẫn bật TLS (MQTTS / WSS) & ACL cơ bản cho Mosquitto

Mặc định bản demo trên `localhost` sử dụng `allow_anonymous true` và plain TCP/WS (cổng `1883` / `9001`) để chạy ngay không cần chứng chỉ. Khi triển khai thực tế (hoặc bảo vệ câu hỏi về bảo mật IoT), áp dụng 3 bước sau:

## Bước 1: Tạo tài khoản & file mật khẩu (`passwd`)

Chạy trong container Mosquitto (hoặc cài `mosquitto_passwd` trên máy):

```bash
# Tạo file passwd và thêm user HMI
mosquitto_passwd -c mosquitto/config/passwd hmi_operator

# Thêm các user thiết bị (nguyên tắc đặc quyền tối thiểu)
mosquitto_passwd -b mosquitto/config/passwd node_livingroom_light "StrongPass_Light#1"
mosquitto_passwd -b mosquitto/config/passwd node_livingroom_fan "StrongPass_Fan#2"
mosquitto_passwd -b mosquitto/config/passwd node_entrance_doorlock "StrongPass_Lock#3"
mosquitto_passwd -b mosquitto/config/passwd admin "StrongPass_Admin#9"
```

## Bước 2: Kích hoạt phân quyền Topic (ACL)

1. Sao chép `mosquitto/config/acl.example` thành `mosquitto/config/acl`.
2. Đảm bảo mỗi node chỉ có quyền:
   - `read` đúng topic `smarthouse/{room}/{device}/cmd` của riêng nó.
   - `write` đúng topic `state`, `status`, và `sensors/*` của riêng nó.
   - Ví dụ: node đèn phòng khách **không thể** publish lệnh mở khóa `smarthouse/entrance/doorlock/cmd`.

## Bước 3: Tạo chứng chỉ Self-Signed TLS (OpenSSL) cho thử nghiệm

```bash
mkdir -p mosquitto/certs
cd mosquitto/certs

# 1. Tạo CA nội bộ
openssl genrsa -out ca.key 2048
openssl req -x509 -new -nodes -key ca.key -sha256 -days 365 \
  -subj "/CN=SmartHouse-Local-CA" -out ca.crt

# 2. Tạo chứng chỉ Broker (CN = localhost)
openssl genrsa -out server.key 2048
openssl req -new -key server.key -subj "/CN=localhost" -out server.csr
openssl x509 -req -in server.csr -CA ca.crt -CAkey ca.key -CAcreateserial \
  -out server.crt -days 365 -sha256
```

Sau đó đổi cấu hình sang `mosquitto-tls.conf.example`:
- Simulator kết nối tới `mqtts://localhost:8883` kèm `ca: fs.readFileSync('ca.crt')`, `username`, `password`.
- HMI trình duyệt kết nối tới `wss://localhost:9443` (cần import `ca.crt` vào Trust Store của trình duyệt hoặc dùng chứng chỉ Let's Encrypt khi lên domain thật).

## Lưu ý bảo mật bổ sung cho SmartHouse thực tế
- **Mutual TLS (mTLS):** Bật `require_certificate true` để chống thiết bị giả mạo ngay cả khi lộ mật khẩu.
- **Anti-replay trên payload:** Kết hợp `ts` + cửa sổ thời gian (ví dụ reject lệnh quá cũ > 30s) cùng `msg_id` LRU cache.
- **Tách VLAN IoT:** Đặt Broker và các ESP32/sensor vào VLAN riêng, chặn truy cập trực tiếp từ mạng khách.
