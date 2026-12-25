# Trang CLB Pickleball EVNICT: nhiều giải, đăng ký online, điểm CLB

Ngày: 25/12/2026. Nhánh: `clb-2512`. Nền: web giải EVNICT 2026 (commit `6b310f1`).

## 1. Mục tiêu

`evnict-pickleball.web.app` từ trang của một giải thành trang của CLB:

1. Nhiều giải đấu. Giải EVNICT 2026 (tháng 9–10) thành giải lưu trữ, vẫn xem được như cũ.
2. VĐV đăng ký giải online. Giải đầu tiên dùng: **Giải Pickleball TTPM - EVNICT 2026**, thứ Ba 29/12/2026, 16h00–19h00,
   sân Pickleball Đông Đô, sân 7, 8, 9, 10.
3. BTC (tài khoản admin) duyệt đăng ký, **tự xếp trình A/B/C/D**, bốc thăm số, hệ thống tự ghép cặp, chia bảng, sinh lịch,
   rồi nhập tỷ số trực tiếp như giải cũ.
4. **Điểm CLB** cho từng VĐV, cộng dồn qua mọi giải, làm bảng xếp hạng và căn cứ để BTC chấm trình.

Không làm: đăng nhập cho VĐV, thanh toán, thông báo, giải đơn. Không thu số điện thoại/email của VĐV.

## 2. Luật điểm CLB (người dùng chốt 25/12/2026)

- Mọi VĐV bắt đầu **0 điểm**; điểm được âm.
- Chỉ tính **trận đôi** (mỗi bên đúng 2 VĐV), trận đã kết thúc (`status === 'done'`).
- `hieuSo = |s1 - s2|`. **Mỗi** VĐV đội thắng `+hieuSo`, **mỗi** VĐV đội thua `-hieuSo` (không chia đôi).
  Ví dụ 11–0: hai người thắng mỗi người +11, hai người thua mỗi người −11. 11–9: ±2.
- **Trận xử thua (vắng mặt, bỏ cuộc) VẪN TÍNH** theo tỷ số đã ghi (0–11 → ±11) — thể hiện trách nhiệm của VĐV.
- Không có điểm thưởng theo thành tích (vô địch, vào vòng trong).
- Trình A/B/C/D là của **từng giải**, BTC xếp; điểm CLB không tự đổi trình.

## 3. Thể thức giải TTPM (điều lệ v2.2) — format `ttpm16`

- 32 VĐV: nhóm A 3, B 13, C 13, D 3. 16 cặp: 3 cặp A–D, 13 cặp B–C. Nội dung: Đôi tự do (event `DT`).
- 4 bảng đặt tên theo số sân: `7`, `8`, `9`, `10`, mỗi bảng 4 cặp. Mỗi VĐV bốc thăm **số thứ tự trong nhóm trình**
  (A1–A3, B1–B13, C1–C13, D1–D3); ô quyết định cặp và bảng:

  | Số | Bảng 7 | Bảng 8 | Bảng 9 | Bảng 10 |
  |---|---|---|---|---|
  | 1 | A1–D1 | A2–D2 | A3–D3 | B10–C10 |
  | 2 | B1–C1 | B4–C4 | B7–C7 | B11–C11 |
  | 3 | B2–C2 | B5–C5 | B8–C8 | B12–C12 |
  | 4 | B3–C3 | B6–C6 | B9–C9 | B13–C13 |

  Mã đội: `<bảng>-<số>`, ví dụ `7-1`, `10-4`.
- Vòng bảng: vòng tròn, 6 lượt, mỗi bảng đánh trên sân trùng số bảng:

  | Lượt | Giờ | Trận |
  |---|---|---|
  | 1 | 16:05 | 1–2 |
  | 2 | 16:20 | 3–4 |
  | 3 | 16:35 | 1–3 |
  | 4 | 16:50 | 2–4 |
  | 5 | 17:05 | 1–4 |
  | 6 | 17:20 | 2–3 |

  1 set chạm 11, **không cần cách biệt 2** (11–10 hợp lệ).
- Nhất bảng vào bán kết (chỉ nhất bảng đi tiếp). Lượt 7 (17:40): BK1 = Nhất bảng 7 – Nhất bảng 10 (sân 7),
  BK2 = Nhất bảng 8 – Nhất bảng 9 (sân 8). Lượt 8 (18:05): Chung kết = Thắng BK1 – Thắng BK2 (sân 7).
  BK, CK: chạm 11, **cách biệt 2**. Hai đội thua BK đồng hạng Ba.
- Xếp hạng bảng: số trận thắng → **đối đầu (chỉ khi đúng 2 đội bằng nhau)** → hiệu số → tổng điểm ghi được → BTC chốt
  tay (bốc thăm) qua `overrides` như giải cũ.
- Xử thua vắng mặt: **0–11 ở mọi vòng** (giải cũ: 0–15 ở loại trực tiếp — giữ nguyên cho giải cũ).
- Match id: `DT-G7-1` … `DT-G7-6` (bảng 7 lượt 1…6), tương tự `DT-G8-*`, `DT-G9-*`, `DT-G10-*`; `DT-SF1`, `DT-SF2`, `DT-F`.
- `courtNames`: `{ 7: 'Sân 7', 8: 'Sân 8', 9: 'Sân 9', 10: 'Sân 10' }`.
- Ô chưa có VĐV (chưa bốc thăm) vẫn sinh đủ 27 trận; tên đội hiển thị theo ô, ví dụ `A1 – D1`.

## 4. Dữ liệu Firebase Realtime Database

Giữ **nguyên** các node gốc của giải cũ: `/scores`, `/overrides`, `/assign` và luật của chúng.
Thêm node `/clb`:

```
/clb/players/{playerId}            { name, unit, gender: 'M'|'F'|'', createdAt }
/clb/tournaments/{tournamentId}/
    meta                           { name, date: 'YYYY-MM-DD', dateText, venue, hours, status, capacity, format, order }
    registrations/{registrationId} { name, unit, gender, selfLevel, note, createdAt, playerId? }   ← công khai tạo mới
    review/{registrationId}        { status: 'accepted'|'rejected', playerId? }                     ← chỉ admin
    entries/{playerId}             { level: 'A'|'B'|'C'|'D', slot: number|null }                     ← chỉ admin
    scores/{matchId}               cùng cấu trúc /scores của giải cũ
    overrides/{eventId}/{group}    cùng cấu trúc /overrides của giải cũ
```

- `status` của giải: `draft` (ẩn với VĐV) | `registration` (mở đăng ký) | `closed` (đóng đăng ký) | `live` | `done`.
- `format`: hiện chỉ có `ttpm16`. `capacity`: 32.
- `playerId` = slug không dấu của họ tên (`Nguyễn Trung Hiếu` → `nguyen-trung-hieu`); trùng với người khác thì thêm
  `-2`, `-3`. Tên đổi về sau vẫn giữ id cũ.
- Giải cũ có id `evnict-2026`, **không lưu trong `/clb`**: định nghĩa ở `public/data/tournament.json`, tỷ số ở `/scores`.
  VĐV giải cũ ánh xạ sang `playerId` bằng slug của tên; BTC có nút ghi các VĐV này vào `/clb/players`.
- Luật bảo mật `/clb`:
  - Đọc: công khai (như toàn bộ DB hiện nay).
  - Ghi: chỉ `ADMIN_UID`.
  - Ngoại lệ: `registrations/{id}` ai cũng **tạo mới** được (không sửa, không xoá) khi `meta/status === 'registration'`;
    validate: `name` chuỗi 2–60 ký tự, `unit` 1–40, `gender` `M`/`F`, `selfLevel` `''`/`A`–`D`, `note` ≤ 200,
    `createdAt === now`, `playerId` (nếu có) phải tồn tại trong `/clb/players`, không có trường lạ.

## 5. Module JS (thuần, test được bằng `node --test`)

| File | Trách nhiệm |
|---|---|
| `js/engine.js` | Giữ API cũ. Thêm đọc `t.format` (mặc định = hành vi giải cũ): `forfeitTargetGroup`, `forfeitTargetKnockout`, `advancePerGroup`, `headToHead` (bật tiêu chí đối đầu 2 đội). |
| `js/player-id.js` | `taoPlayerId(name, dsIdDaCo)`, chuẩn hoá tên dùng chung. |
| `js/tournament-builder.js` | `buildTtpm16(meta, entries, players)` → đối tượng `t` cùng cấu trúc `tournament.json` (thêm `teamPlayers[code] = [playerId, playerId]` và `format`). |
| `js/club-points.js` | `collectMatchResults(...)` từ `view` của từng giải + `tinhDiemClb(dsKetQua)` → `{ playerId: { diem, soTran, thang, thua, lichSu[] } }`, `xepHangClb(...)`. |
| `js/legacy.js` | Nạp giải cũ: `tournament.json` + `/scores` + `/overrides` → `t` có `teamPlayers` theo slug. |
| `js/store.js` | Giữ API cũ. Thêm `onClub(cb)` (cb nhận `{ players, tournaments }`), `clubUpdate(updates)` (multi-path update, khoá tương đối với `/clb`), `clubPush(path, value)` (trả id). Bản demo (localStorage) có cùng API và nút sinh dữ liệu mẫu `?demo&seed=ttpm` (tên mẫu dạng `VĐV A01`, không dùng tên người thật). |

## 6. Trang

Công khai (giữ phong cách, màu, font, bố cục mobile-first của giải cũ — VĐV mở từ Zalo trên điện thoại):

- `/` — Trang CLB: danh sách giải (thẻ theo trạng thái; giải `registration` có nút **Đăng ký**), top 10 điểm CLB, link BXH.
- `/giai?id=<id>` — Trang giải: tab Tổng quan / Bảng đấu / Nhánh đấu (dùng lại render của `app.js`), thêm tab
  **Danh sách** (người đã đăng ký, trình BTC xếp nếu có) cho giải trong `/clb`. `id=evnict-2026` hiện giải cũ.
- `/dang-ky?id=<id>` — Form: họ tên (gợi ý từ `/clb/players`, chọn đúng tên có sẵn thì gắn `playerId`), phòng/đơn vị,
  giới tính, trình tự đánh giá (A/B/C/D/Chưa rõ, có mô tả ngắn), ghi chú. Hiện số đã đăng ký / 32. Đóng đăng ký thì khoá
  form. Gửi xong hiện xác nhận; cảnh báo nếu tên đã có trong danh sách đăng ký giải này.
- `/bxh` — Bảng điểm CLB: hạng, tên, phòng, điểm, số trận, thắng–thua; ô tìm tên không dấu.
- `/vdv?id=<playerId>` — Hồ sơ: điểm, thắng–thua, lịch sử từng trận (giải, đồng đội, đối thủ, tỷ số, ±điểm).

Quản trị:

- `/admin` — Trang BTC mới (đăng nhập email/mật khẩu Firebase như cũ, chỉ `ADMIN_UID` ghi được). Chọn giải, các tab:
  - **Giải đấu**: sửa `meta`, đổi trạng thái, tạo giải mới (format `ttpm16`).
  - **Đăng ký**: duyệt từng người: nhận (gắn VĐV có sẵn hoặc tạo VĐV mới) + chọn trình (mặc định = trình tự đánh giá),
    hoặc loại; thêm VĐV BTC mời bổ sung. Ghi `review` + `players` + `entries` trong **một** `clubUpdate`.
  - **Trình & bốc thăm**: đếm theo nhóm so với cơ cấu A3/B13/C13/D3; nhập số bốc thăm cho từng người (không trùng trong
    nhóm); nút **Bốc thăm ngẫu nhiên các ô còn trống**; xem trước 4 bảng với cặp đã ghép.
  - **Tỷ số**: nhập tỷ số theo bảng / nhánh / xử lý bằng điểm, dùng lại cách làm của `admin.js` cũ, ghi vào
    `/clb/tournaments/<id>/scores`.
  - **VĐV**: danh sách `/clb/players`, sửa tên/phòng/giới tính; nút **Ghi VĐV giải EVNICT 2026 vào CLB**.
- `/admin-2026` — Trang admin cũ của giải EVNICT 2026 (trọng tài, phân công…), giữ nguyên hành vi, chỉ đổi đường dẫn.

## 7. Tiêu chí xong

- `npm test` xanh: test cũ không đổi kết quả + test mới cho engine (format, đối đầu), builder `ttpm16` (16 cặp, 27 trận,
  đúng ô/bảng/giờ/sân), điểm CLB (ví dụ 11–0, 11–9, xử thua, bỏ trận đơn/chưa xong, cộng dồn nhiều giải), player id.
- Chạy `npm run serve`, chế độ `?demo&seed=ttpm`: đăng ký → duyệt → xếp trình → bốc thăm → nhập tỷ số → BK/CK tự điền →
  BXH và hồ sơ VĐV cập nhật.
- Giải cũ `/giai?id=evnict-2026` hiện đúng như trang cũ.
- Không đổi luật của `/scores`, `/overrides`, `/assign`.
