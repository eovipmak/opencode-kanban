[English](architecture.md) · **Tiếng Việt**

# Kiến trúc

Tài liệu này mô tả kiến trúc runtime, hợp đồng host, luồng dữ liệu và ranh giới module của plugin OpenCode Kanban. Xem [README.vi.md](../README.vi.md) cho hướng dẫn tính năng và [development.vi.md](development.vi.md) cho tooling và quy tắc release.

## Bố cục runtime

`plugin/init.ts` là entry window CommonJS được OpenCode Desktop nạp. File giữ state, event handler, host contribution và wiring; các module CommonJS thuần có vai trò rõ ràng dưới `plugin/lib/` chứa logic tái sử dụng và UI builder. Host nạp module cục bộ tương đối theo entry, nên mọi file trong `plugin/lib/` phải giữ dạng CommonJS thuần (không có cú pháp TypeScript) và phải được `install.ps1` sao chép.

| Module | Trách nhiệm |
| :--- | :--- |
| `plugin/init.ts` | Entry window (`plugin.defineWindow`): state, vòng đời task, điều phối catalog, tín hiệu host, contribution và ghép UI |
| `lib/core.js` | Facade tương thích re-export bề mặt helper thuần ban đầu |
| `lib/paths.js` | Chuẩn hóa đường dẫn, so sánh same/overlap và parse response `/api/location` |
| `lib/text.js` | `fold`, chữ cái đầu, tạo title task và rút gọn preview |
| `lib/models.js` | Key model/variant, nhãn variant, chuẩn hóa model, snapshot và helper chọn selection đã lưu |
| `lib/tasks.js` | Khóa project bận, thứ tự queue, chuyển trạng thái queue và lên kế hoạch task queued khởi chạy |
| `lib/schema.js` | Hằng số runtime, giới hạn, độ trễ và timing dùng chung |
| `lib/settings.js` | Mô tả setting (tùy chọn, icon, key i18n) và helper nhãn/kiểm tra giá trị |
| `lib/prefs.js` | Mặc định prefs, chuẩn hóa, patch và helper lưu selection |
| `lib/format.js` | Trích xuất thông điệp lỗi HTTP và nhãn trạng thái server |
| `lib/http.js` | Wrapper transport `Server` của host, encode URL và builder URL endpoint |
| `lib/session-api.js` | Endpoint tạo, prompt, interrupt và đọc session |
| `lib/catalog-api.js` | Endpoint REST project, location và model |
| `lib/catalog.js` | State catalog server/project/model, gộp load, cache và generation guard |
| `lib/native-pick.js` | Controller luồng `Layout.OpenProject` remote (phát hiện/absorb draft tab và retry pending pick) |
| `lib/ui-kit.js` | Token typography, primitive hairline/dot/tile và format hiển thị task |
| `lib/ui-home.js` | Builder thẻ Kanban trên trang Home |
| `lib/ui-board.js` | Builder header, toolbar, cột, card và màn hình board toàn màn hình |
| `lib/ui-compose.js` | Builder màn hình compose/sửa task |
| `lib/ui-modals.js` | Builder overlay modal project/server/model/settings và khung modal |

## Host contract

| Thuộc tính | Giá trị |
| :--- | :---: |
| Plugin id | `opencode-kanban` |
| Entry | `init.ts` |
| GUI contract | `1.22` (OpenCode Desktop 2.7.x) |
| Capability | chỉ `server-write` |
| Stores | `tasks`, `prefs` |
| Runtime deps | không có (`@opencode/plugin@2.7.0` và `@opencode/ui` do OpenCode Desktop cung cấp) |

Entry dùng kiểu CommonJS của các GUI plugin dựng sẵn trong OpenCode (`require("@opencode/plugin")`, `require("@opencode/ui")`, `module.exports = plugin.defineWindow(...)`). Module cục bộ được nạp bằng `require("./lib/<file>.js")`; `plugin/lib/core.js` giữ bề mặt export công khai ổn định cho test và consumer trong khi helper được tách sang các module anh em.

## Host contribution

- `ctx.AddDialog({ id: "board", size: "fullscreen", radius: 12, render, onDismiss })` đăng ký dialog Kanban cố định. Host vẽ overlay, frame và xử lý `Esc`/click ra ngoài; plugin tự vẽ nút đóng (`hideClose: true`) để `boardOpen` và pill trên titlebar luôn đồng bộ. Vì `Dialog.Close()` không gọi `onDismiss`, plugin tự reset state trong `closeBoard()`.
- `ctx.AddSlot({ id: "home-kanban", at: "home.main", order: 30 })` gắn thẻ Kanban gọn trên Home. Callback render của slot ghi lại thư mục/server Home mới nhất (`homeDirectory`/`homeServer`) cho nút "+ New task" trong dialog và lệnh tạo task mới.
- `ctx.AddTitlebarItem({ id: "toggle", alwaysInTitlebar: true, show, run })` thêm pill Kanban, với `pressed` phản ánh `boardOpen && Dialog.IsOpen("board")`.
- `ctx.AddCommand` đăng ký `open` (kèm slash `/kanban`) và `new-task`, cùng trong nhóm lệnh `Kanban`.
- Không dùng `AddWindow`/`Windows`.

## Dialog, màn hình và overlay

Dialog Kanban có hai màn hình gốc: board (header, toolbar, bốn cột) và compose/edit (prompt, title, section execution, footer). Picker và settings là **overlay bên trong cùng dialog** (`modal-layer` ghim 4 cạnh dialog với backdrop tối và shadow `overlay`) vì host chỉ cho phép mở một plugin dialog tại một thời điểm. State modal là `"" | "project" | "server" | "model" | "settings"`. Chọn project sẽ đóng overlay (`chooseProject` xóa `modal`), và mở compose cũng đóng mọi modal đang mở. Màn hình bên dưới vẫn render phía sau modal layer.

Render được memo hóa bằng `view.Memo`; chuỗi version gồm version của store/signal, state màn hình, query/filter, version của editor, locale id và tóm tắt session trực tiếp để host chỉ rebuild khi có thay đổi hiển thị.

## Thêm project

Project picker → server picker. Server local và remote dùng luồng host khác nhau:

- **Máy này (`isLocal`)**: đóng modal, gọi `Workspace.PickDirectoryAsync` (hộp thoại chọn thư mục gốc của OS), sau đó `GET /api/location?location[directory]=…`, đọc lại `GET /api/project`, chọn project trả về và nạp model. Dialog Kanban vẫn mở. Các key i18n `folder.*` dành cho luồng local này.
- **Server remote (SSH, WSL, loopback khác)**: đóng dialog Kanban và gọi `Layout.OpenProject(serverKey, "Open project")` để OpenCode mở dialog "Open project" gốc (ô đường dẫn, breadcrumb, cây thư mục, project gần đây, Cancel / Select folder). Plugin không tự vẽ folder picker và không bao giờ gọi `/api/fs/list`.

### Giao thức native pick remote

`Layout.OpenProject` không trả callback và có tác dụng phụ cố định: sau khi người dùng chọn thư mục, host đăng ký project, chuyển server và mở draft tab "new session". `lib/native-pick.js` xử lý:

1. Trước khi mở dialog, chụp snapshot tab (`id`, `kind`, `server`, `directory`, `active`), tab active trước đó và baseline `updatedAt` của project (nạp trong lúc người dùng chọn nếu danh sách chưa load).
2. Khi có `Tabs.Changed`, `App.RouteChanged` hoặc `Servers.Changed`, tìm draft tab mới hoặc draft tab hiện có vừa đổi server/directory. Nếu là tab mới, đóng bằng `Tabs.Close` và khôi phục tab trước bằng `Tabs.Focus`, sau đó so khớp thư mục draft với `/api/project` và mở lại Kanban ngay ở màn hình compose hoặc board đã lọc.
3. Nếu chưa thấy draft tab, retry nhanh (`0.1s + 0.06s × attempt`, tối đa 12 lần) vì tín hiệu có thể đến không đúng thứ tự. Pending pick hết hạn sau 120 giây. Fallback so khớp chọn project mới hoặc project có `updatedAt` tăng.
4. Nếu người dùng hủy dialog gốc, Kanban vẫn đóng; mở lại Kanban hoặc chọn luồng khác sẽ xóa trạng thái pending.

## Server API

Mọi request truyền `options.server` vào `Server.RequestAsync` và dùng `Server.EncodeUri` để encode path/query.

| Method | Endpoint | Khi nào dùng |
| :---: | :--- | :--- |
| `GET` | `/api/project` | Nạp project cho mọi server `ready` (project picker, refresh, sau khi thêm project) |
| `GET` | `/api/location?location[directory]=…` | Đăng ký thư mục chọn qua luồng "Add project" local |
| `GET` | `/api/model?location[directory]=…` | Nạp model của project đang compose |
| `GET` | `/api/model/default?location[directory]=…` | Nạp model mặc định của project |
| `GET` | `/api/model`, `/api/model/default` | Fallback khi project thêm từ thư mục chưa có trong registry của server |
| `POST` | `/api/session` | Tạo session với `{ title, model: { id, providerID, variant? }, location: { directory } }` |
| `POST` | `/api/session/{id}/prompt` | Gửi prompt của task với `delivery: "queue"` |
| `POST` | `/api/session/{id}/interrupt` | Dừng task, xóa task đang chạy hoặc thực thi timeout |
| `GET` | `/api/session/{id}` | Đọc `outcome` cuối cùng một lần sau khi session dừng |

Không gọi `/api/provider`, `/api/session/active` hay `/api/fs/list`.

## Host service và component

| Nhóm | Cách dùng |
| :--- | :--- |
| Dialog & UI | `Dialog.Open/Close/IsOpen`, `ui.dialogHeader`, `ui.listbox`, `ui.virtualList`, `ui.badge`, `ui.divider`, `ui.option`, `ui.serverIndicator`, `ui.field` (ô full-width truyền `w: "full"`) |
| Project & remote | `Servers.List/Changed/Health`, `Layout.OpenProject`, `Workspace.PickDirectoryAsync`, `Server.EncodeUri`, `Server.CanWrite`, `Servers.Current` |
| Session & tab | `Sessions.Get/Changed/Routed/SetOwner` (owner badge `Kanban`), `Tabs.List/Open/Close/Focus/Changed`, `App.RouteChanged` |
| Model | `Models.Get/Changed` cho tên model/provider và refresh catalog |
| Thông báo | `Toast.Show` cho phản hồi ngắn, `Notifications.Notify` + `App.Announce` khi hoàn tất/thất bại, `App.SetBadge` cho số task đang chạy + đang chờ |
| State & i18n | `Store.Value` cho `tasks`/`prefs`, `ctx.CreateSignal`, `ctx.CreateEditor`, `I18n.T/Date/Changed` |
| Hệ thống & vòng đời | `System.Now/RandomId`, `ctx.Disposing` |
| Xử lý lỗi host | Các lời gọi có thể lỗi (`Dialog.*`, `Tabs.Open`, `Sessions.SetOwner`, thông báo, ...) được bọc `try`/`catch` và log bằng `console.warn` |

`Layout.OpenProject` chạy ở nửa window và không cần capability thêm; `server-write` dùng cho tạo session, gửi prompt và interrupt session.

## Catalog, cache và loading

- Project key theo `server + id` (`projectKeyOf`); model key theo `server + directory` (`modelCacheKey`).
- `Servers.List()`, `Servers.Changed` và `Servers.Health(key)` nạp danh sách server; `/api/project` chỉ được gọi cho server có `state === "ready"`. Server chưa ready vẫn hiện trong server picker kèm trạng thái.
- Khi `force` là false, các load đang chạy được gộp theo cache key qua `projectsPromises`/`modelsPromises` và cache đã load trả về ngay. `force = true` luôn tạo request mới.
- Generation counter (`projectLoadGeneration`/`modelLoadGeneration`) đảm bảo response muộn từ request cũ không ghi đè state mới.
- `Models.Changed` làm mới model của project đang compose.
- Task cũ không có `server` được suy ra từ project cùng id và đường dẫn, mặc định `local`.

## Queue và khóa project

- `core.hasBusyConflict` + `pathsOverlap` khóa task theo `server + path`, gồm cả thư mục cha/con lồng nhau. Đường dẫn chỉ không phân biệt hoa thường với đường dẫn kiểu Windows (ổ đĩa, UNC hoặc backslash). Được đánh giá lại khi task store đổi, server đổi và sau khi task kết thúc.
- `queueTask` là chuyển tiếp duy nhất vào `Queued` (tự xếp hàng khi project bận và kéo vào Queued); nối vào cuối bằng `core.appendToQueue`.
- Thứ tự queue dùng `queueOrder` (bắt đầu từ 1) với `core.moveQueuedTask` cho nút lên/xuống trên card; task queued cũ không có `queueOrder` sắp theo `queuedAt`.
- `core.planQueuedStarts` tính các task queued có thể chạy ngay: server ready, không xung đột project bận và không xung đột với các task đã lên kế hoạch trong cùng lượt.
- Xóa task đang chạy gửi `interrupt` trước khi xóa; task bị xóa trong lúc session đang được tạo sẽ interrupt session vừa tạo.
- Task có server chưa ready vẫn nằm trong queue và tự chạy khi `Servers.Changed` báo server ready trở lại.
- Auto-retry xếp hàng lại task failed tối đa đến `prefs.autoRetryLimit` với session mới và `retryCount`; timeout chụp `prefs.timeoutMinutes` mỗi lần chạy, gửi interrupt, fail với `Timed out after N min.` và cho queue tiến tiếp.

## State và vòng đời

- Một tín hiệu `bump()` duy nhất (`changed.Fire()` / `changed.Version()`) điều khiển invalidation UI và refresh titlebar.
- `ctx.Disposing` đặt `disposed = true`, xóa pending native pick, hủy timer reconcile và xóa badge; công việc async, toast, cập nhật badge, reconcile và xử lý queue đều kiểm tra cờ để không chạm host sau teardown.
- Reconcile đọc trạng thái sống từ `Sessions.Get()` + `Sessions.Changed` (không poll `/api/session/active`). Khi session dừng, đọc `GET /api/session/{id}` một lần, với vòng fallback thưa 5 giây và fallback sang state `Session` của host nếu lời gọi REST lỗi. Grace 15 giây khi khởi động tránh đánh dấu session failed trước khi nó chạy.
- Ngữ cảnh Home được chụp trong callback render của slot Home thay vì bị thay đổi trong `renderKanban`.
- Timing và giới hạn tập trung ở `lib/schema.js` (ví dụ độ trễ retry pick, độ trễ reconcile, grace 15s, hằng số phút 60s).
- `quickTaskAction` dùng chung cho hàng Home và card board; `uiState` cung cấp getter/setter cho UI module mà không lộ biến top-level mutable.

## Lưu trữ

Host `Store` giữ hai store dùng chung:

- `tasks`: bản ghi task gồm `server`, `queueOrder`, `retryCount`, `timeoutMinutes`, `seenRunning` và timestamp.
- `prefs`: `lastProjectID`, `lastProjectServer`, `lastModelByProject` (key theo `projectKeyOf(server, id)` với fallback key local cũ), `lastVariantByModel`, `autoRetryLimit`, `timeoutMinutes`.

Task/prefs cũ không có server được coi là `local`; setting thiếu hoặc không hợp lệ mặc định `0` (tắt). `lib/prefs.js` chuẩn hóa prefs đã lưu theo mô tả setting trong `lib/settings.js`.

## i18n

- Mọi chuỗi hiển thị đi qua `tr(key, args)` → `I18n.T`, trừ tên thương hiệu "Kanban" và nhóm lệnh "Kanban".
- Catalog `plugin/locales/en.json` và `plugin/locales/vi.json` có 212 key mỗi file với parity, gồm các biến thể số nhiều `.one`/`.other` và nhãn compose.
- `I18n.Changed` kích hoạt redraw và refresh titlebar; `I18n.Date(ts, "time")` format "Done at …".
- Text UI nằm trong `lib/ui-*.js`; test i18n quét toàn bộ runtime plugin để tìm key literal `tr()`/`t()` và key trong descriptor (`helpKey`, `labelKey`, `hintKey`, `offKey`, `unitKey`) nhằm đảm bảo mọi key catalog đều được dùng và mọi key được dùng đều tồn tại trong cả hai locale.
