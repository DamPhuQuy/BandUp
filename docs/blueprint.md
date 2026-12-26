# Blueprint kỹ thuật BandUp / Studywell

**Mốc triển khai** · [dedcd16](https://github.com/DamPhuQuy/BandUp/tree/dedcd16fa614c6114693f38a6c2776d3b0189fe2) · 18/12/2026 · [6 bản vẽ SVG](diagrams/) · [Cách tạo PDF A3](#cập-nhật-bản-vẽ)

BandUp là tên repository. Ứng dụng dùng tên Studywell trên giao diện và trong package Java. Tài liệu mô tả cấu hình Docker Compose đi kèm mã nguồn. Các cổng, giới hạn và thời gian bên dưới là giá trị mặc định.

**Quy tắc nghiệp vụ cốt lõi** — AI tạo bản xem trước. Chủ tài liệu xác nhận để tạo câu hỏi, sau đó duyệt từng câu hoặc duyệt hàng loạt. Người học chỉ có thể bắt đầu phiên mới khi đề đã hoàn tất và có câu phù hợp với bộ lọc. Hệ thống không suy ra điểm band hay độ khó.

| Cần tìm hiểu | Bản vẽ SVG | Điểm bắt đầu trong mã nguồn |
|---|---|---|
| Tiến trình, mạng, volume | [SW-01](diagrams/01-deployment.svg) | [Compose](../docker-compose.yml), [Nginx](../frontend/nginx.conf) |
| Bảng và khóa ngoại | [SW-02](diagrams/02-data-model.svg) | [DDL PostgreSQL](../backend/src/main/resources/db/changelog/migrations/0001-initial.sql) |
| Tải tài liệu và nhận job | [SW-03](diagrams/03-upload-sequence.svg) | [UploadAnalysisProcessor](../backend/src/main/java/studywell/uploads/application/service/UploadAnalysisProcessor.java) |
| Duyệt, thử lại và hoàn tất | [SW-04](diagrams/04-upload-states.svg) | [Upload](../backend/src/main/java/studywell/uploads/domain/model/Upload.java) |
| Đăng nhập và đổi token | [SW-05](diagrams/05-authentication.svg) | [IamService](../backend/src/main/java/studywell/iam/application/service/IamService.java) |
| Luyện tập và chấm điểm | [SW-06](diagrams/06-practice.svg) | [PracticeService](../backend/src/main/java/studywell/practice/application/service/PracticeService.java) |

## 1. Kiến trúc triển khai

![SW-01. Cổng công khai, mạng Compose, volume và hai nhà cung cấp AI](diagrams/01-deployment.svg)

Nginx phục vụ ứng dụng React và chuyển tiếp `/api/*` cùng `/health` đến `web`. Compose mặc định chỉ công bố `127.0.0.1:8000` của máy chủ qua Nginx. Khi phát triển, Vite chạy trên `127.0.0.1:5173` và giữ nguyên Host khi proxy. Xem [cách khởi chạy](../README.md#run-locally).

Backend là một ứng dụng Spring Boot 4.2 trên Java 25. HTTP API và worker Redis chạy trong cùng JVM. Tăng số bản sao `web` cũng tăng số worker. Mọi bản sao phải đọc được cùng bộ tệp gốc và preview, vì Redis chỉ chuyển định danh. Volume cục bộ mặc định phù hợp với Compose trên một máy.

| Thành phần | Trách nhiệm và giới hạn |
|---|---|
| [React](../frontend/src/main.tsx) | Wouter điều hướng. [API client](../frontend/src/api/client.ts) gắn token, đổi token và đọc lỗi. Client hỏi lại trạng thái tài liệu theo `pollIntervalMs`. |
| [bootstrap](../backend/src/main/java/studywell/bootstrap) | Tạo chuỗi bộ lọc Spring Security, phân biệt route công khai và riêng tư, ánh xạ lỗi thành JSON. |
| [iam](../backend/src/main/java/studywell/iam) | Tài khoản, mật khẩu scrypt, ký JWT, xoay và thu hồi refresh token. |
| [uploads](../backend/src/main/java/studywell/uploads) | Kiểm tra tệp, lưu riêng theo chủ sở hữu, gọi AI, quản lý bản xem trước và câu hỏi. |
| [practice](../backend/src/main/java/studywell/practice) | Chọn câu đã duyệt, giữ thứ tự, chấm đáp án và tổng hợp lịch sử. |
| [platform](../backend/src/main/java/studywell/platform) và [shared](../backend/src/main/java/studywell/shared) | Health, giới hạn tải tệp, lỗi chung, tiêu đề HTTP và danh mục skill, task type. |

**Ranh giới mã nguồn.** Controller trong `infrastructure/web` gọi use case. Service điều phối giao dịch và gọi các port. Entity trong `domain/model` giữ quy tắc thay đổi trạng thái. Adapter trong `infrastructure/persistence` dùng Spring Data JPA và Hibernate. [ArchUnit](../backend/src/test/java/studywell/architecture/ArchitectureTest.java) kiểm tra chiều phụ thuộc, vòng lặp giữa module và cấm JDBC trực tiếp trong uploads, practice.

**Điểm phụ thuộc cần nhớ.** [JpaPracticeRepository](../backend/src/main/java/studywell/practice/infrastructure/persistence/JpaPracticeRepository.java) truy vấn các entity `Upload`, `ExamItem`, `ItemSet` và `Stimulus` bằng tên trong HQL. Khi đổi tên entity hoặc thuộc tính của uploads, cần chạy cả test practice. Phân tích import Java không phát hiện được mọi tham chiếu trong chuỗi truy vấn.

## 2. Dữ liệu và quyền sở hữu

![SW-02. Mười bảng, các khóa chính và mười bốn khóa ngoại](diagrams/02-data-model.svg)

PostgreSQL giữ trạng thái tài khoản, tài liệu, câu hỏi và phiên luyện. Redis giữ thông điệp xử lý nền. Hệ thống tệp lưu nội dung tài liệu. Ba nơi lưu trữ có vòng đời riêng.

| Dữ liệu | Vị trí | Ràng buộc cần giữ |
|---|---|---|
| Tài khoản | `users`, `refresh_tokens` | Email có chỉ mục duy nhất theo chữ thường. Bảng `sessions` được giữ cho dữ liệu cũ. Phần xác thực hiện tại dùng refresh token. |
| Bản gốc | `/data/uploads/{userId}/{uploadId}.{ext}` | `uploads.stored_path` là đường dẫn tương đối duy nhất. Truy cập qua API kiểm tra chủ sở hữu. |
| Preview | `/data/previews/{userId}/{uploadId}.json` | Tệp riêng tối đa 8 MiB. Khi xác nhận thành công, ứng dụng xóa preview sau commit. |
| Nội dung | `stimuli → item_sets → items` | `position` duy nhất trong mỗi upload ở từng bảng. `number` là nhãn hiển thị, không phải khóa. |
| Phiên | `practice_sessions`, `practice_session_items` | Khóa chính ghép `(session_id, item_id)`. Vị trí cũng duy nhất trong phiên. |
| Lượt trả lời | `attempts` | Chỉ một hàng cho mỗi cặp phiên và câu. `is_correct` nhận 1, 0 hoặc NULL. |

**Tác động khi xóa.** Xóa upload kéo theo nội dung, phiên luyện và lượt trả lời liên quan qua khóa ngoại. Xóa tệp diễn ra riêng sau thao tác DB. Khi khôi phục, cần ghép bản sao PostgreSQL với đúng thời điểm sao lưu thư mục dữ liệu. Khôi phục riêng Redis không khôi phục được đề hoặc lịch sử.

**Chuyển phiên bản.** [Liquibase](../backend/src/main/resources/db/changelog/db.changelog-master.yaml) tạo bảng cho schema trống hoặc nhận diện schema PostgreSQL đã có đủ bảng và cột bắt buộc. Điều kiện kiểm tra không chứng minh mọi chỉ mục và ràng buộc đều tương đương. Hibernate chạy `ddl-auto: validate`. Dữ liệu SQLite hoặc D1 cũ cần quy trình nhập riêng trước khi chuyển lưu lượng.

## 3. Phân tích tài liệu và phục hồi job

![SW-03. Giao dịch nhận tài liệu, nhận quyền xử lý và lưu kết quả AI](diagrams/03-upload-sequence.svg)

1. **Nhận tệp.** [UploadService](../backend/src/main/java/studywell/uploads/application/service/UploadService.java) yêu cầu `allow_ai_processing=yes`, kiểm tra kích thước và [định dạng](../backend/src/main/java/studywell/uploads/domain/model/UploadValidator.java). API lưu tệp gốc, tính SHA-256 và tạo hàng `queued`. Nếu insert thất bại ngay lúc ghi, service cố xóa tệp đã lưu.
2. **Phát job.** Sau commit, [UploadAnalysisQueue](../backend/src/main/java/studywell/uploads/infrastructure/analysis/UploadAnalysisQueue.java) phát `uploadId`, `attemptId` và `retryCount`. HTTP 201 chỉ xác nhận đã tạo tài liệu. Nếu phát thất bại, hàng `queued` vẫn còn trong PostgreSQL để quét lại.
3. **Nhận quyền xử lý.** Worker khóa hàng theo ID và `analysis_attempt_id`. Nó chỉ nhận job đang chờ hoặc đang xử lý nhưng đã hết hạn. Worker đặt `analysis_lease_until` theo giây Unix rồi commit. Khóa DB được nhả trước khi gọi mạng.
4. **Gọi AI.** [ProviderDocumentAnalyzer](../backend/src/main/java/studywell/uploads/infrastructure/analysis/ProviderDocumentAnalyzer.java) ưu tiên OpenAI Responses. Nếu thiếu cấu hình hoặc gọi thất bại, nó thử Gemini Generate Content. PDF và ảnh được gửi trực tiếp. Với DOCX, Gemini nhận văn bản và bảng trích từ XML, bỏ qua ảnh nhúng. [Schema JSON](../backend/src/main/resources/uploads/exam-extraction-schema.json) và [kiểm tra miền](../backend/src/main/java/studywell/uploads/domain/model/ExamExtraction.java) giới hạn cấu trúc kết quả.
5. **Ghi preview.** Worker khóa lại hàng `processing` và so cả attempt lẫn lease. Khi một trong hai đã đổi, worker bỏ kết quả cũ. Nếu trùng khớp, worker ghi preview và đánh dấu `needs_review`, `preview_pending=1` trong lần xử lý này. Redis nhận ACK sau khi xử lý thông điệp.

### Hợp đồng phục hồi

| Tình huống | Hành vi mặc định | Điều cần kiểm tra |
|---|---|---|
| Mất thông điệp sau khi commit | Khi khởi động, worker quét cả hàng mới. Định kỳ 30 giây, worker tìm hàng chờ từ 60 giây và hàng xử lý đã hết lease. | `updated_at`, `status`, `analysis_lease_until` và kết nối Redis. |
| Lỗi tạm thời | Nhả lease, chuyển về `queued` rồi hẹn phát lại sau 5, 10, 20 giây. | Lịch hẹn trong JVM có thể mất khi khởi động lại. Quét DB có thể tạo thông điệp mới với bộ đếm từ 0. |
| Consumer ngừng ACK | Redis cho phép nhận lại thông điệp pending sau 180 giây, tối đa 50 thông điệp mỗi đợt quét. | Tuổi pending khác với lease 900 giây trong PostgreSQL. Nhận lại thông điệp chưa đủ để ghi đè job còn hiệu lực. |
| Lỗi vĩnh viễn hoặc hết lượt | Worker đánh dấu lỗi nếu còn quyền ghi và gửi bản ghi sang stream lỗi, gọi là DLQ. | Tra `error_code` và đối chiếu `uploadId`, `attemptId`. Không chạy lại hàng loạt khi chưa xác định nguyên nhân. |

Việc phát job, ghi tệp và commit PostgreSQL không có một giao dịch chung. Cơ chế này cho phép giao lại thông điệp. Nó không bảo đảm AI chỉ được gọi một lần. Một tiến trình dừng giữa lúc ghi tệp và commit có thể để lại tệp chưa khớp trạng thái DB.

## 4. Xác nhận và duyệt đề

![SW-04. Hai trạng thái nghiệp vụ dùng chung needs_review](diagrams/04-upload-states.svg)

| `status` | `preview_pending` | Người dùng thấy gì và được làm gì |
|---|---|---|
| `queued` hoặc `processing` | 0 | Trình duyệt hỏi lại chi tiết khi có `pollIntervalMs`, mặc định 2.200 ms. |
| `needs_review` | 1 | Xem kết quả AI trước khi ghi nội dung. Khi preview thiếu hoặc JSON không đọc được theo luồng xử lý, API có thể trả `mode=preview_recovery`. |
| `needs_review` | 0 | Sửa, thêm và duyệt câu. Đề chưa xuất hiện trong danh sách luyện. |
| `complete` | 0 | Có ít nhất một câu và toàn bộ đã được duyệt. Thêm câu hoặc lưu bản nháp đưa đề về trạng thái cần duyệt. |
| `failed` | 0 | Xem mã lỗi và cân nhắc phân tích lại. |

`POST confirm` yêu cầu boolean `true`. Service khóa upload của chủ sở hữu, kiểm tra lại metadata và cấu trúc preview rồi thay nội dung trong một giao dịch. Xác nhận lần nữa trả 409. Duyệt hàng loạt bỏ qua câu chưa hợp lệ và trả cả số câu duyệt được lẫn số câu bị bỏ qua.

**Hai thao tác thử lại có tác động khác nhau.** `retry-preview` chỉ áp dụng khi preview đang chờ xác nhận. `retry` chỉ áp dụng khi upload đã thất bại và sẽ xóa nội dung trích xuất trước đó, kể cả câu thủ công nằm trong cây dữ liệu ấy. Cả hai tạo attempt mới. Xem [JpaUploadRepository](../backend/src/main/java/studywell/uploads/infrastructure/persistence/JpaUploadRepository.java).

## 5. Xác thực và phân quyền

![SW-05. Đăng nhập, kiểm tra family và xoay refresh token](diagrams/05-authentication.svg)

- **Cấp phiên.** Đăng nhập thành công trả `user`, `accessToken` và `csrfToken`. Access token HS256 mặc định sống 900 giây. Trình duyệt giữ JWT và CSRF trong bộ nhớ. Cookie `lp_refresh_token` dùng HttpOnly, SameSite=Strict, path `/api/auth`. `SECURE_COOKIES` mặc định tắt trong môi trường HTTP cục bộ.
- **Kiểm tra yêu cầu.** [RequestGuardFilter](../backend/src/main/java/studywell/iam/infrastructure/security/RequestGuardFilter.java) đối chiếu host và cổng hiệu lực của Origin, dự phòng bằng Referer. Kể cả đăng nhập, đăng ký và refresh đều qua kiểm tra này. Với route riêng tư, server xác thực Bearer và kiểm tra family còn ít nhất một refresh token hiệu lực. Thao tác ghi đã xác thực cần thêm `X-CSRF-Token` khớp JWT.
- **Đổi token.** Server lưu SHA-256 của refresh token. Khi đổi, IAM khóa hàng, thu hồi token cũ và cấp token trong cùng family với hạn tuyệt đối ban đầu, mặc định 24 giờ. Nếu nhận lại một token đã biết nhưng hết hiệu lực, server thu hồi family đó. API client gộp yêu cầu refresh đồng thời và thử lại yêu cầu ban đầu một lần.
- **Thu hồi và quyền sở hữu.** Logout thu hồi family của Bearer và xóa cookie. Với tài liệu và phiên luyện, controller lấy ID chủ sở hữu từ Principal. Tải bản gốc phải gửi Bearer nên giao diện gọi [SourceDownloadButton](../frontend/src/features/uploads/components/source-download-button.tsx) thay vì điều hướng trực tiếp đến URL.

## 6. Phiên luyện và chấm điểm

![SW-06. Khóa phiên, chấm, lưu lượt trả lời và dịch chuyển vị trí](diagrams/06-practice.svg)

Phiên mới lưu **danh sách ID và thứ tự câu**. Truy vấn phiên lấy nội dung hiện tại, do đó sửa đề sau khi tạo phiên có thể thay đổi nội dung hoặc đáp án dùng để chấm. DTO câu hỏi luyện tập loại `answer_text`. Sau khi nộp sai, thông báo phản hồi có thể cho biết đáp án.

[PracticeSessionRepository](../backend/src/main/java/studywell/practice/infrastructure/persistence/PracticeSessionRepository.java) khóa ghi phiên đúng chủ sở hữu và còn `in_progress`. Service đối chiếu `item_id` với câu tại `current_index`. Nếu hai request cùng nộp một câu, request thứ hai phải đợi. Sau đó câu hiện tại đã khác hoặc phiên đã hoàn thành nên request cũ bị từ chối. Nếu giao dịch đầu rollback, cả lượt trả lời lẫn thay đổi chỉ số đều bị hủy.

[PracticeQuestion](../backend/src/main/java/studywell/practice/domain/model/PracticeQuestion.java) bỏ khoảng trắng đầu cuối và chuẩn hóa chữ thường. Khi đáp án mẫu chứa dấu phẩy, bộ chấm sắp xếp các phần tử trước khi so sánh. Nếu thiếu đáp án mẫu, hệ thống vẫn lưu lượt trả lời. Lịch sử mặc định trả tối đa 50 phiên gần nhất, với `answered` là tổng đã trả lời, `scored` là số chấm được và `correct` là số đúng. Ví dụ 4 câu đúng, 1 sai và 2 thiếu đáp án cho kết quả 4/5, với 7 lượt đã lưu.

## 7. Hợp đồng HTTP

Bảng liệt kê 23 route do ứng dụng khai báo. Cột **Quyền** dùng `JWT` cho Bearer và `JWT + CSRF` cho Bearer kèm `X-CSRF-Token`. Mọi POST và DELETE trong bảng đều cần Origin hoặc Referer hợp lệ. Gửi JSON trừ khi ghi rõ multipart. POST thông thường trên route được bảo vệ bị giới hạn 256 KiB ở bộ lọc, ngoại trừ đường tải file và multipart.

| Phương thức và đường dẫn | Quyền | Dữ liệu quan trọng |
|---|---|---|
| `GET /health` | Công khai | `ok`, `service`. Chỉ xác nhận API phản hồi. |
| `GET /api/config` | Công khai | `maxUploadBytes` cho giao diện tải file. |
| `POST /api/auth/register` | Công khai | `email`, `displayName`, `password` dài 10–128 ký tự. Trả 201 và cấp phiên. |
| `POST /api/auth/login` | Công khai | `email`, `password`. Trả user, JWT, CSRF và đặt cookie. |
| `GET /api/auth/me` | JWT | User hiện tại và CSRF. |
| `POST /api/auth/refresh` | Cookie | Xoay token, cập nhật cookie. Token không hợp lệ trả 401. |
| `POST /api/auth/logout` | JWT + CSRF | Thu hồi phiên và xóa cookie. |
| `GET /api/uploads` | JWT | Danh sách của chủ sở hữu và số câu đã duyệt. |
| `POST /api/uploads` | JWT + CSRF | Multipart gồm `file`, `title` tùy chọn và `allow_ai_processing=yes`. Trả 201 và `id`. |
| `GET /api/uploads/{id}` | JWT | `upload` và `mode` thuộc `preview`, `preview_recovery` hoặc `review`. |
| `GET /api/uploads/{id}/source` | JWT | Tệp nhị phân dạng attachment, `Cache-Control: no-store`. |
| `DELETE /api/uploads/{id}` | JWT + CSRF | Xóa đề, dữ liệu liên quan và tệp. |
| `POST /api/uploads/{id}/confirm` | JWT + CSRF | `{"confirmed":true}` tạo nội dung từ preview. |
| `POST /api/uploads/{id}/retry` | JWT + CSRF | Phân tích lại đề bị lỗi. |
| `POST /api/uploads/{id}/retry-preview` | JWT + CSRF | Bỏ preview đang chờ và phân tích lại. |
| `POST /api/uploads/{id}/approve-bulk` | JWT + CSRF | Trả `approved`, `skipped` và `notice`. |
| `POST /api/uploads/{id}/items` | JWT + CSRF | Tạo câu thủ công cần duyệt. |
| `POST /api/items/{id}/review` | JWT + CSRF | ID câu. Gửi `action`, `number`, `prompt`, `options` dạng văn bản, `answer`, `skill` và `task_type`. Dùng `approve` để duyệt hoặc `draft` để lưu nháp. |
| `GET /api/practice/options` | JWT | Danh sách đề có thể luyện và bộ lọc khả dụng. |
| `POST /api/practice/start` | JWT + CSRF | `upload_id`, `skill`, `task_type`. Trả 201 cùng `sessionId` và `count`. |
| `GET /api/practice/session/{id}` | JWT | Phiên, câu theo thứ tự và các lượt trả lời. |
| `POST /api/practice/session/{id}/answer` | JWT + CSRF | `item_id` và `answer` dạng chuỗi hoặc `answers` là mảng chuỗi. Trả `data` và `notice`. |
| `GET /api/history` | JWT | `rows` chứa lịch sử của tài khoản đang đăng nhập. |

Đối chiếu trực tiếp với [PlatformController](../backend/src/main/java/studywell/platform/infrastructure/web/PlatformController.java), [IamController](../backend/src/main/java/studywell/iam/infrastructure/web/IamController.java), [UploadController](../backend/src/main/java/studywell/uploads/infrastructure/web/UploadController.java) và [PracticeController](../backend/src/main/java/studywell/practice/infrastructure/web/PracticeController.java). Muốn xem OpenAPI, bật `SWAGGER_ENABLED=true` khi phát triển và mở `/v3/api-docs` trên cổng Spring. Nginx mặc định chỉ proxy `/api/` và `/health`.

### Xử lý lỗi ở client

[GlobalErrorHandler](../backend/src/main/java/studywell/bootstrap/GlobalErrorHandler.java) trả `{"error":"…","code":"…"}`. Client dùng `code` cho logic và `error` cho người dùng.

| HTTP | Ví dụ | Phản ứng phù hợp |
|---|---|---|
| 400, 413, 415 | `empty_answer`, `upload_too_large`, `unsupported_media_type` | Sửa dữ liệu, kích thước hoặc Content-Type trước khi gửi lại. |
| 401, 403 | `authentication_required`, `origin_rejected`, `csrf_rejected` | Refresh một lần khi JWT hết hạn. Với 403, kiểm tra Host, Origin và CSRF của phiên. |
| 404 | `upload_not_found`, `session_not_found` | Kiểm tra ID và tài khoản. API không tiết lộ nội dung của người khác. |
| 409 | `preview_already_processed`, `session_not_available` | Tải lại đối tượng hiện tại trước khi cho người dùng thao tác tiếp. |

## 8. Vận hành và kiểm chứng

Đặt biến môi trường trong `.env` ở thư mục gốc theo [mẫu](../.env.example). [docker-compose.yml](../docker-compose.yml) khai báo giá trị mặc định cho Docker. Khi chạy trực tiếp, Spring Boot và Vite dùng [application.yaml](../backend/src/main/resources/application.yaml) và [frontend/vite.config.ts](../frontend/vite.config.ts). Khi chạy bằng Compose, kiểm tra biến có trong `web.environment` trước khi kỳ vọng việc sửa `.env` tác động đến container. Giữ khóa JWT, mật khẩu và khóa nhà cung cấp ngoài Git.

| Triệu chứng | Kiểm tra theo thứ tự |
|---|---|
| Upload trả 413 | So kích thước file với `GET /api/config`. Mặc định file tối đa 20 MiB, toàn bộ request tối đa 21 MiB. Kiểm tra cả Nginx và Spring. |
| Tài liệu chờ lâu | Kiểm tra trạng thái PostgreSQL, tuổi job, log `web`, nhóm `upload-analyzers` của stream `studywell:upload-analysis` rồi đến khóa và thời gian gọi AI. DLQ mặc định là `studywell:upload-analysis:dlq`. |
| Preview mất sau khi chuyển máy | Đối chiếu volume `studywell-data`, quyền đọc và đường dẫn theo user. Kiểm tra tệp gốc trước khi đề nghị phân tích lại. |
| Đề chưa thể luyện | Kiểm tra `preview_pending`, câu chưa được duyệt, `uploads.status`, chủ sở hữu và đúng cặp skill, task type. |
| Khởi động dừng ở Liquibase | So schema với changelog và bản sao lưu. Không đánh dấu changeset đã chạy để bỏ qua phần còn thiếu. |

**Trước khi triển khai công khai.** Cần cấu hình HTTPS và cookie Secure, xác minh Host và cổng qua proxy, kiểm thử phục hồi đồng bộ DB với tệp, đặt chính sách lưu giữ và đánh giá việc gửi tài liệu tới bên thứ ba. Cấu hình Compose trong bản vẽ là môi trường một máy.

### Kiểm tra sau khi thay đổi

Chạy ở thư mục gốc với Java 25, Node 26 và Docker. Các test tích hợp dùng PostgreSQL và Redis trong Testcontainers. Test nhà cung cấp dùng phản hồi mô phỏng.

```bash
npm --prefix frontend ci
npm --prefix frontend test
npm --prefix frontend run build
./backend/gradlew -p backend clean check bootJar
```

| Khi sửa | Test cần xem |
|---|---|
| Changelog và chấp nhận schema cũ | [DatabaseMigrationTest](../backend/src/test/java/studywell/DatabaseMigrationTest.java) |
| JWT, refresh, CSRF và phân quyền | [IamHttpTest](../backend/src/test/java/studywell/iam/infrastructure/web/IamHttpTest.java) |
| Redis, restart, lease, DLQ, duyệt đề | [UploadFlowIntegrationTest](../backend/src/test/java/studywell/uploads/integration/UploadFlowIntegrationTest.java) |
| Gửi trùng, rollback và quyền sở hữu | [PracticeServiceTest](../backend/src/test/java/studywell/practice/integration/PracticeServiceTest.java) |
| Luồng HTTP từ upload đến lịch sử | [UploadSuccessPathHttpIntegrationTest](../backend/src/test/java/studywell/uploads/infrastructure/web/UploadSuccessPathHttpIntegrationTest.java) |

### Cập nhật bản vẽ

Sửa trực tiếp SVG trong [diagrams](diagrams/). Giữ mã số SW và cập nhật SHA ở chân trang khi thay đổi mốc mô tả. Để tạo lại PDF A3 từ thư mục gốc, dùng `rsvg-convert` và `pdfunite`.

```bash
set -eu
pages=$(mktemp -d)
mkdir -p output/pdf
for svg in docs/diagrams/0*.svg; do
  name=$(basename "$svg" .svg)
  rsvg-convert -f pdf -w 420mm -h 297mm "$svg" -o "$pages/$name.pdf"
done
pdfunite "$pages"/*.pdf output/pdf/studywell-blueprint.pdf
rm "$pages"/*.pdf
rmdir "$pages"
```
