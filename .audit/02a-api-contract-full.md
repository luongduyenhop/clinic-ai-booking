# Phụ lục 02-A — API Contract đầy đủ (sinh tự động từ OpenAPI)

> Sinh từ `app.openapi()` của code sau khi sửa ở bước 2 + guard trích từ AST router. Mọi endpoint nằm dưới prefix `/api/v1`. Response luôn bọc `ResponseEnvelope` (xem 02-be-contract.md §2).
> Ký hiệu: `*` = bắt buộc; `(p)` path, `(q)` query, `(h)` header; mã lỗi là các mã có thể xảy ra theo guard/loại thao tác — mã nghiệp vụ cụ thể của luồng trọng yếu xem 02-be-contract.md §3–§4.

## 1. Xác thực & Tài khoản (Package A)

| Method | Endpoint | Guard (role) | Params | Request body | Success | Lỗi có thể |
|---|---|---|---|---|---|---|
| POST | `/auth/login` | public | - | **LoginRequest** {`email`*:string, `mat_khau`*:string} | 200 → data: `TokenResponse?` | 409/422 |
| POST | `/auth/logout` | auth | - | - | 200 → data: `object?` | 401/409 |
| GET | `/auth/me` | auth | - | - | 200 → data: `UserProfileResponse?` | 401 |
| PUT | `/auth/me` | auth | - | **UpdateUserProfileRequest** {`ho_ten`:string?, `so_dien_thoai`:string?, `ngay_sinh`:date?, `gioi_tinh`:enum(Nam,Nữ,Khác)?, `dia_chi`:string?, `nhom_mau`:string?, `tien_su_benh`:string?, `di_ung_thuoc`:string?} | 200 → data: `UserProfileResponse?` | 401/409/422 |
| POST | `/auth/refresh` | public | - | **RefreshTokenRequest** {`refresh_token`*:string} | 200 → data: `TokenResponse?` | 409/422 |
| POST | `/auth/register` | [_allow_public_registration)] | - | **RegisterRequest** {`ho_ten`*:string, `email`*:string, `so_dien_thoai`*:string, `mat_khau`*:string, `ngay_sinh`:date?, `gioi_tinh`:enum(Nam,Nữ,Khác)?} | 201 → data: `object?` | 401/409/422 |
| POST | `/auth/register-patient` | [_allow_public_registration)] | - | **PatientRegisterRequest** {`ho_ten`*:string, `email`*:string, `mat_khau`*:string, `so_dien_thoai`:string?, `ngay_sinh`*:date, `gioi_tinh`:string, `dia_chi`:string?, `cccd_so`:string?, `nhom_mau`:string?, `tien_su_benh`:string?, `di_ung_thuoc`:string?} | 201 → data: `TokenResponse?` | 401/409/422 |
| POST | `/auth/verify-otp` | [_allow_public_registration)] | - | **VerifyOtpRequest** {`email`*:string, `otp_code`*:string} | 200 → data: `TokenResponse?` | 401/409/422 |

## 2. Đặt Lịch & Điều Phối Slot (Package B)

| Method | Endpoint | Guard (role) | Params | Request body | Success | Lỗi có thể |
|---|---|---|---|---|---|---|
| POST | `/appointments` | auth | - | **AppointmentCreateRequest** {`benh_nhan_id`:integer?, `bac_si_id`*:integer, `ngay_kham`*:date, `gio_kham`*:string, `ca_kham`:string?, `ly_do_kham`:string?, `trieu_chung_ban_dau`:string?, `phan_tich_ai_id`:integer?} | 201 → data: `AppointmentResponse?` | 401/409/422 |
| GET | `/appointments/doctor-shift` | auth | date_str(q) | - | 200 → data: `object[]?` | 401/422 |
| GET | `/appointments/doctors/{doctor_id}/slots` | public | doctor_id*(p), query_date*(q) | - | 200 → data: `DoctorScheduleSlotsResponse?` | 404/422 |
| POST | `/appointments/guest` | public | - | **GuestAppointmentCreateRequest** {`ho_ten`*:string, `so_dien_thoai`*:string, `ngay_sinh`:date?, `gioi_tinh`:enum(Nam,Nữ,Khác)?, `bac_si_id`*:integer, `ngay_kham`*:date, `gio_kham`*:string, `ca_kham`:string?, `ly_do_kham`:string?, `trieu_chung_ban_dau`:string?, `phan_tich_ai_id`:integer?} | 201 → data: `AppointmentResponse?` | 409/422 |
| GET | `/appointments/my-appointments` | auth | trang_thai(q) | - | 200 → data: `AppointmentResponse[]?` | 401/422 |
| GET | `/appointments/my-waitlist` | auth | - | - | 200 → data: `WaitlistResponse[]?` | 401 |
| POST | `/appointments/process-unconfirmed` | auth | hours_threshold(q) | - | 200 → data: `AutoProcessNoShowResponse?` | 401/409/422 |
| POST | `/appointments/waitlist` | auth | - | **WaitlistCreateRequest** {`bac_si_id`*:integer, `ngay_mong_muon`*:date, `ca_mong_muon`:enum(sang,chieu), `trieu_chung`:string?} | 201 → data: `WaitlistResponse?` | 401/409/422 |
| POST | `/appointments/waitlist/{waitlist_id}/accept` | auth | waitlist_id*(p) | - | 200 → data: `AppointmentResponse?` | 401/404/409/422 |
| POST | `/appointments/{appointment_id}/cancel` | auth | appointment_id*(p) | **AppointmentCancelRequest** {`ly_do_huy`*:string} | 200 → data: `AppointmentCancelResponse?` | 401/404/409/422 |
| POST | `/appointments/{appointment_id}/confirm` | auth | appointment_id*(p) | - | 200 → data: `AppointmentConfirmResponse?` | 401/404/409/422 |
| POST | `/appointments/{appointment_id}/no-show` | auth | appointment_id*(p) | NoShowMarkRequest? | 200 → data: `NoShowMarkResponse?` | 401/404/409/422 |
| POST | `/appointments/{appointment_id}/reschedule` | auth | appointment_id*(p) | **AppointmentRescheduleRequest** {`ngay_kham_moi`*:date, `gio_kham_moi`*:string, `bac_si_id_moi`:integer?, `ly_do_doi`:string?} | 200 → data: `AppointmentResponse?` | 401/404/409/422 |

## 3. Trí Tuệ Nhân Tạo & Red Flags (Package C)

| Method | Endpoint | Guard (role) | Params | Request body | Success | Lỗi có thể |
|---|---|---|---|---|---|---|
| POST | `/ai-triage/analyze` | optional-auth | - | **FeTriageRequest** {`symptoms`:string?, `trieu_chung`:string?} | 200 → data: `object?` | 409/422 |
| POST | `/ai/analyze-symptoms` | optional-auth | - | **SymptomTriageRequest** {`trieu_chung`*:string, `tuoi`:integer?, `gioi_tinh`:string?, `structured`:TriageContext?} | 200 → data: `SymptomTriageResponse?` | 409/422 |

## 4. Danh Mục & Y Tế Lâm Sàng (Package D, E)

| Method | Endpoint | Guard (role) | Params | Request body | Success | Lỗi có thể |
|---|---|---|---|---|---|---|
| GET | `/medical/academic-degrees` | public | specialty_id(q) | - | 200 → data: `AcademicDegreeResponse[]?` | 422 |
| GET | `/medical/doctors` | public | specialty_id(q), hoc_vi(q), page(q), page_size(q) | - | 200 → data: `DoctorResponse[]?` | 422 |
| GET | `/medical/drugs` | public | keyword(q), limit(q) | - | 200 → data: `DrugItemResponse[]?` | 422 |
| GET | `/medical/icd10` | public | keyword(q), limit(q) | - | 200 → data: `ICD10ItemResponse[]?` | 422 |
| GET | `/medical/services` | public | - | - | 200 → data: `ServiceItemResponse[]?` |  |
| GET | `/medical/specialties` | public | - | - | 200 → data: `SpecialtyResponse[]?` |  |

## 5. Khám Lâm Sàng & Bệnh Án Điện Tử (Package D)

| Method | Endpoint | Guard (role) | Params | Request body | Success | Lỗi có thể |
|---|---|---|---|---|---|---|
| POST | `/clinical/ai-feedback` | auth | - | **AiFeedbackRequest** {`phan_tich_ai_id`*:integer, `so_sao`*:integer, `nhan_xet`:string?} | 200 → data: `AiFeedbackResponse?` | 401/409/422 |
| POST | `/clinical/allergy-check` | roles([BAC_SI, ADMIN]) | - | **AllergyCheckRequest** {`patient_id`*:integer, `active_ingredient`*:string} | 200 → data: `AllergyCheckResponse?` | 401/403/409/422 |
| POST | `/clinical/amendments/{amendment_id}/approve` | auth | amendment_id*(p) | **AmendmentApproveRequest** {`ghi_chu`:string?, `ma_kiem_thao`:string?, `thoi_gian_kiem_thao`:date-time?} | 200 → data: `AmendmentResponse?` | 401/404/409/422 |
| POST | `/clinical/amendments/{amendment_id}/reject` | auth | amendment_id*(p) | **AmendmentApproveRequest** {`ghi_chu`:string?, `ma_kiem_thao`:string?, `thoi_gian_kiem_thao`:date-time?} | 200 → data: `AmendmentResponse?` | 401/404/409/422 |
| GET | `/clinical/doctor/completed-encounters` | roles([BAC_SI, ADMIN]) | days(q), limit(q) | - | 200 → data: `object[]?` | 401/403/422 |
| POST | `/clinical/encounters` | auth | - | **app__schemas__clinical__EncounterCreateRequest** {`lich_kham_id`*:integer, `ma_kcb`:string?, `ly_do_vao_kham`:string?, `benh_su`:string?, `trieu_chung`:string?, `chan_doan_so_bo`:string?, `tien_su_di_ung`:string?, `mach_lan_phut`:integer?, `nhiet_do_c`:number?, `huyet_ap_tam_thu`:integer?, `huyet_ap_tam_truong`:integer?, `nhip_tho_lan_phut`:integer?, `can_nang_kg`:number?, `chieu_cao_cm`:number? …(+3)} | 201 → data: `app__core__response__ResponseEnvelope_EncounterResponse___1` | 401/409/422 |
| GET | `/clinical/encounters/{encounter_id}` | auth | encounter_id*(p) | - | 200 → data: `app__core__response__ResponseEnvelope_EncounterResponse___1` | 401/404/422 |
| GET | `/clinical/encounters/{encounter_id}/amendments` | auth | encounter_id*(p) | - | 200 → data: `AmendmentResponse[]?` | 401/404/422 |
| POST | `/clinical/encounters/{encounter_id}/amendments` | auth | encounter_id*(p) | **AmendmentCreateRequest** {`thuc_the_loai`*:string, `thuc_the_id`*:integer, `ly_do_ma`:string?, `ly_do_text`*:string, `noi_dung_moi_json`*:object, `muc_do_nghiem_trong`:string?, `ghi_chu`:string?} | 201 → data: `AmendmentResponse?` | 401/404/409/422 |
| POST | `/clinical/encounters/{encounter_id}/complete` | auth | encounter_id*(p) | **EncounterCompleteRequest** {`ket_luan_dieu_tri`:string?, `loi_dan_bac_si`:string?, `ngay_hen_tai_kham`:date?, `loi_dan_tai_kham`:string?} | 200 → data: `app__core__response__ResponseEnvelope_EncounterResponse___1` | 401/404/409/422 |
| POST | `/clinical/encounters/{encounter_id}/copy-prescription/{source_prescription_id}` | auth | encounter_id*(p), source_prescription_id*(p) | - | 201 → data: `PrescriptionResponse?` | 401/404/409/422 |
| POST | `/clinical/encounters/{encounter_id}/diagnoses` | auth | encounter_id*(p) | **DiagnosisCreateRequest** {`ma_icd10`*:string, `ten_benh_chan_doan`:string?, `loai_chan_doan`:enum(chinh,phu), `ghi_chu_chuyen_mon`:string?} | 201 → data: `DiagnosisResponse?` | 401/404/409/422 |
| GET | `/clinical/encounters/{encounter_id}/orders` | auth | encounter_id*(p) | - | 200 → data: `OrderResponse[]?` | 401/404/422 |
| POST | `/clinical/encounters/{encounter_id}/orders` | auth | encounter_id*(p) | **OrderCreateRequest** {`dich_vu_id`*:integer, `so_luong`:integer} | 201 → data: `OrderResponse?` | 401/404/409/422 |
| GET | `/clinical/encounters/{encounter_id}/physical-exam` | auth | encounter_id*(p) | - | 200 → data: `PhysicalExamResponse?` | 401/404/422 |
| POST | `/clinical/encounters/{encounter_id}/physical-exam` | auth | encounter_id*(p) | **PhysicalExamRequest** {`chieu_cao`:number/string?, `can_nang`:number/string?, `mach`:integer?, `huyet_ap_tam_thu`:integer?, `huyet_ap_tam_truong`:integer?, `nhiet_do`:number/string?, `nhip_tho`:integer?, `thi_luc_mat_phai`:string?, `thi_luc_mat_trai`:string?, `tai_mui_hong`:string?, `rang_ham_mat`:string?, `tuan_hoan`:string?, `ho_hap`:string?, `tieu_hoa`:string? …(+3)} | 200 → data: `PhysicalExamResponse?` | 401/404/409/422 |
| GET | `/clinical/encounters/{encounter_id}/prescriptions` | auth | encounter_id*(p) | - | 200 → data: `PrescriptionResponse?` | 401/404/422 |
| POST | `/clinical/encounters/{encounter_id}/prescriptions` | auth | encounter_id*(p) | **PrescriptionCreateRequest** {`so_ngay_dung`:integer, `loi_dan_uong_thuoc`:string?, `ghi_chu_duoc_lam_sang`:string?, `danh_sach_thuoc`*:PrescriptionItemCreateRequest[]} | 201 → data: `PrescriptionResponse?` | 401/404/409/422 |
| POST | `/clinical/encounters/{encounter_id}/seal-and-sign` | auth | encounter_id*(p) | - | 200 → data: `SealAndSignResponse?` | 401/404/409/422 |
| GET | `/clinical/encounters/{encounter_id}/specialties` | auth | encounter_id*(p) | - | 200 → data: `object?` | 401/404/422 |
| GET | `/clinical/encounters/{encounter_id}/specialty/{dept_code}` | auth | encounter_id*(p), dept_code*(p) | - | 200 → data: `object?` | 401/404/422 |
| PUT | `/clinical/encounters/{encounter_id}/specialty/{dept_code}` | auth | encounter_id*(p), dept_code*(p) | object | 200 → data: `object?` | 401/404/409/422 |
| POST | `/clinical/encounters/{encounter_id}/vitals` | auth | encounter_id*(p) | **VitalsCreateRequest** {`systolic_bp`*:number, `diastolic_bp`*:number, `heart_rate`*:number, `body_temperature`*:number, `respiratory_rate`:number?, `spo2_percentage`:number?, `height_cm`:number?, `weight_kg`:number?} | 201 → data: `VitalsResponse?` | 401/404/409/422 |
| GET | `/clinical/icd10/search` | auth | q*(q) | - | 200 → data: `Icd10SearchItem[]?` | 401/422 |
| GET | `/clinical/my-history` | auth | - | - | 200 → data: `app__schemas__clinical__EncounterResponse[]?` | 401 |
| PUT | `/clinical/orders/{order_id}/result` | auth | order_id*(p) | **OrderResultUpdateRequest** {`ket_qua_chi_tiet`*:string, `tep_dinh_kem_url`:string?, `thoi_gian_tra_ket_qua`:date-time?, `ket_qua_phan_loai`:enum(BINH_THUONG,BAT_THUONG,NGUY_KICH)?, `trang_thai`:string?} | 200 → data: `OrderResponse?` | 401/404/409/422 |
| GET | `/clinical/patients/{patient_id}/history` | auth | patient_id*(p) | - | 200 → data: `app__schemas__clinical__EncounterResponse[]?` | 401/404/422 |
| GET | `/clinical/prescriptions/{prescription_id}` | auth | prescription_id*(p) | - | 200 → data: `PrescriptionResponse?` | 401/404/422 |
| PUT | `/clinical/prescriptions/{prescription_id}` | auth | prescription_id*(p) | **PrescriptionUpdateRequest** {`so_ngay_dung`:integer?, `loi_dan_uong_thuoc`:string?, `ghi_chu_duoc_lam_sang`:string?, `danh_sach_thuoc`:PrescriptionItemCreateRequest[]?} | 200 → data: `PrescriptionResponse?` | 401/404/409/422 |
| POST | `/clinical/prescriptions/{prescription_id}/issue` | auth | prescription_id*(p) | PrescriptionIssueRequest? | 200 → data: `PrescriptionResponse?` | 401/404/409/422 |
| POST | `/clinical/prescriptions/{prescription_id}/retry-gateway` | auth | prescription_id*(p), Idempotency-Key(h) | PrescriptionGatewayRetryRequest? | 200 → data: `GatewaySubmissionResult?` | 401/404/409/422 |
| POST | `/clinical/prescriptions/{prescription_id}/sign` | auth | prescription_id*(p) | **PrescriptionSignRequest** {`chu_ky_so`*:string, `ghi_chu`:string?} | 200 → data: `PrescriptionResponse?` | 401/404/409/422 |
| POST | `/clinical/prescriptions/{prescription_id}/submit-gateway` | auth | prescription_id*(p), Idempotency-Key(h) | PrescriptionGatewaySubmitRequest? | 200 → data: `GatewaySubmissionResult?` | 401/404/409/422 |
| POST | `/clinical/prescriptions/{prescription_id}/supersede` | auth | prescription_id*(p) | **PrescriptionSupersedeRequest** {`ly_do`*:string, `loi_dan_uong_thuoc`:string?, `ghi_chu_duoc_lam_sang`:string?, `danh_sach_thuoc`:object[]?} | 200 → data: `PrescriptionSupersedeResponse?` | 401/404/409/422 |
| POST | `/clinical/prescriptions/{prescription_id}/validate` | auth | prescription_id*(p) | - | 200 → data: `PrescriptionResponse?` | 401/404/409/422 |
| POST | `/clinical/queue/call-next` | auth | - | - | 200 → data: `CallNextResponse?` | 401/409 |
| POST | `/clinical/queue/{ticket_id}/postpone` | auth | ticket_id*(p) | - | 200 → data: `QueueTicketResponse?` | 401/404/409/422 |
| GET | `/clinical/workspace-state` | roles([BAC_SI, ADMIN]) | doctor_id(q) | - | 200 → data: `object?` | 401/403/422 |
| PUT | `/clinical/workspace-state` | roles([BAC_SI, ADMIN]) | - | **WorkspaceStateUpdate** {`queue`:WorkspaceTicketUpdate[], `encounters`:object} | 200 → data: `object?` | 401/403/409/422 |

## 6. Tiếp Đón & Điều Phối Hàng Đợi (Bahmni Queue Module)

| Method | Endpoint | Guard (role) | Params | Request body | Success | Lỗi có thể |
|---|---|---|---|---|---|---|
| GET | `/reception/appointments` | roles([LE_TAN, ADMIN, BAC_SI, THU_NGAN]) | query_date(q), ca_kham(q), bac_si_id(q), chuyen_khoa_id(q), trang_thai(q), search(q), page(q), page_size(q) | - | 200 → data: `ReceptionAppointmentsResponse?` | 401/403/422 |
| POST | `/reception/check-in` | roles([LE_TAN, ADMIN]) | - | **CheckInRequest** {`lich_kham_id`*:integer, `ghi_chu`:string?, `ly_do_uu_tien`:LyDoUuTienEnum?} | 201 → data: `QueueTicketResponse?` | 401/403/409/422 |
| POST | `/reception/create-encounter` | roles([LE_TAN, ADMIN]) | - | **app__schemas__reception__EncounterCreateRequest** {`patient_id`*:integer, `doctor_id`*:integer, `clinic_room_number`*:string, `chief_complaint`*:string, `appointment_id`:integer?} | 201 → data: `app__core__response__ResponseEnvelope_EncounterResponse___2` | 401/403/409/422 |
| GET | `/reception/dashboard/room-status` | roles([LE_TAN, ADMIN, BAC_SI, THU_NGAN]) | query_date(q), ca_kham(q) | - | 200 → data: `RoomStatusDashboardResponse?` | 401/403/422 |
| GET | `/reception/dashboard/shift-summary` | roles([LE_TAN, ADMIN, BAC_SI, THU_NGAN]) | query_date(q), ca_kham(q) | - | 200 → data: `ShiftDashboardResponse?` | 401/403/422 |
| GET | `/reception/flow-board` | roles([LE_TAN, ADMIN, BAC_SI, THU_NGAN]) | doctor_id(q), query_date(q), ca_kham(q) | - | 200 → data: `PatientFlowBoardResponse?` | 401/403/422 |
| POST | `/reception/incidents/cancel-tickets` | roles([LE_TAN, ADMIN]) | - | **CancelIncidentTicketsRequest** {`nghi_phep_bac_si_id`*:integer, `ticket_ids`:integer[]?, `waitlist_ids`:integer[]?, `ly_do`:string?} | 200 → data: `CancelIncidentTicketsResponse?` | 401/403/409/422 |
| GET | `/reception/incidents/doctor-absences` | roles([LE_TAN, ADMIN]) | query_date(q) | - | 200 → data: `DoctorAbsenceIncidentResponse[]?` | 401/403/422 |
| POST | `/reception/incidents/rebalance-queue` | roles([LE_TAN, ADMIN]) | - | **RebalanceQueueRequest** {`nghi_phep_bac_si_id`*:integer, `ticket_ids`:integer[]?, `bac_si_nhan_id`:integer?, `assignments`:SingleTicketAssignment[]?} | 200 → data: `RebalanceQueueResponse?` | 401/403/409/422 |
| GET | `/reception/incidents/{incident_id}/affected-patients` | roles([LE_TAN, ADMIN]) | incident_id*(p) | - | 200 → data: `DoctorAbsenceAffectedPatientsResponse?` | 401/403/404/422 |
| POST | `/reception/parse-cccd-qr` | roles([LE_TAN, ADMIN, BAC_SI, THU_NGAN]) | - | **CccdQrParseRequest** {`qr_string`*:string} | 200 → data: `CccdQrParsedResponse?` | 401/403/409/422 |
| GET | `/reception/patients` | roles([LE_TAN, ADMIN, BAC_SI, THU_NGAN]) | search(q), page(q), page_size(q) | - | 200 → data: `ReceptionPatientSearchItem[]?` | 401/403/422 |
| POST | `/reception/patients` | roles([LE_TAN, ADMIN]) | - | **ReceptionPatientCreateRequest** {`ho_ten`*:string, `so_dien_thoai`*:string, `ngay_sinh`:date?, `nam_sinh`:integer?, `gioi_tinh`:string?, `dia_chi`:string?, `tien_su_benh`:string?, `di_ung_thuoc`:string?, `cccd_so`:string?, `nhom_mau`:string?} | 201 → data: `ReceptionPatientResponse?` | 401/403/409/422 |
| GET | `/reception/patients/{benh_nhan_id}` | roles([LE_TAN, ADMIN, BAC_SI, THU_NGAN]) | benh_nhan_id*(p) | - | 200 → data: `ReceptionPatientResponse?` | 401/403/404/422 |
| PUT | `/reception/patients/{benh_nhan_id}` | roles([LE_TAN, ADMIN]) | benh_nhan_id*(p) | **ReceptionPatientUpdateRequest** {`ho_ten`:string?, `so_dien_thoai`:string?, `ngay_sinh`:date?, `nam_sinh`:integer?, `gioi_tinh`:string?, `dia_chi`:string?, `tien_su_benh`:string?, `di_ung_thuoc`:string?, `cccd_so`:string?, `nhom_mau`:string?} | 200 → data: `ReceptionPatientResponse?` | 401/403/404/409/422 |
| GET | `/reception/patients/{benh_nhan_id}/history-summary` | auth | benh_nhan_id*(p) | - | 200 → data: `PatientHistorySummaryResponse?` | 401/404/422 |
| POST | `/reception/process-no-shows` | roles([LE_TAN, ADMIN]) | query_date(q), ca_kham(q) | - | 200 → data: `ProcessNoShowResponse?` | 401/403/409/422 |
| GET | `/reception/queue/stream` | roles([LE_TAN, ADMIN, BAC_SI, THU_NGAN, KY_THUAT_VIEN]) | clinic_room_number(q) | - | 200 → data: `-` | 401/403/422 |
| GET | `/reception/queue/{doctor_id}` | roles([LE_TAN, ADMIN, BAC_SI, THU_NGAN, KY_THUAT_VIEN]) | doctor_id*(p), query_date(q), ca_kham(q) | - | 200 → data: `DoctorQueueBoardResponse?` | 401/403/404/422 |
| PATCH | `/reception/queue/{ticket_id}/close` | roles([LE_TAN, ADMIN]) | ticket_id*(p) | CloseTicketRequest? | 200 → data: `CloseTicketResponse?` | 401/403/404/409/422 |
| PATCH | `/reception/queue/{ticket_id}/leave` | roles([LE_TAN, ADMIN]) | ticket_id*(p) | CloseTicketRequest? | 200 → data: `CloseTicketResponse?` | 401/403/404/409/422 |
| POST | `/reception/queue/{ticket_id}/postpone` | roles([LE_TAN, ADMIN]) | ticket_id*(p) | PostponeTicketRequest? | 200 → data: `QueueTicketResponse?` | 401/403/404/409/422 |
| POST | `/reception/queue/{ticket_id}/restore` | roles([LE_TAN, ADMIN]) | ticket_id*(p) | - | 200 → data: `QueueTicketResponse?` | 401/403/404/409/422 |
| POST | `/reception/queue/{ticket_id}/transfer` | roles([LE_TAN, ADMIN]) | ticket_id*(p) | **TransferTicketRequest** {`phong_kham_id`*:integer, `bac_si_id`:integer?, `ly_do`*:string} | 200 → data: `QueueTicketResponse?` | 401/403/404/409/422 |
| POST | `/reception/register-patient` | roles([LE_TAN, ADMIN]) | - | **ReceptionPatientCreateRequest** {`ho_ten`*:string, `so_dien_thoai`*:string, `ngay_sinh`:date?, `nam_sinh`:integer?, `gioi_tinh`:string?, `dia_chi`:string?, `tien_su_benh`:string?, `di_ung_thuoc`:string?, `cccd_so`:string?, `nhom_mau`:string?} | 201 → data: `ReceptionPatientResponse?` | 401/403/409/422 |
| GET | `/reception/reports/audit-logs` | roles([LE_TAN, ADMIN, BAC_SI, THU_NGAN]) | query_date(q), action_type(q), search(q), page(q), page_size(q) | - | 200 → data: `ReceptionAuditLogResponse?` | 401/403/422 |
| GET | `/reception/reports/summary` | roles([LE_TAN, ADMIN, BAC_SI, THU_NGAN]) | query_date(q), ca_kham(q) | - | 200 → data: `ReceptionReportSummaryResponse?` | 401/403/422 |
| GET | `/reception/resources/rooms` | roles([LE_TAN, ADMIN, BAC_SI, THU_NGAN]) | chuyen_khoa_id(q) | - | 200 → data: `RoomResourceItem[]?` | 401/403/422 |
| GET | `/reception/resources/roster` | roles([LE_TAN, ADMIN, BAC_SI, THU_NGAN]) | query_date(q), ca_kham(q), chuyen_khoa_id(q) | - | 200 → data: `RosterItem[]?` | 401/403/422 |
| GET | `/reception/resources/roster-template` | roles([LE_TAN, ADMIN, BAC_SI, THU_NGAN]) | query_date(q), ca_kham(q), chuyen_khoa_id(q), tu_ngay(q), den_ngay(q), thu_trong_tuan(q) | - | 200 → data: `RosterTemplateItem[]?` | 401/403/422 |
| GET | `/reception/search-appointments` | roles([LE_TAN, ADMIN, BAC_SI, THU_NGAN]) | q*(q), query_date(q) | - | 200 → data: `AppointmentReceptionSearchResult[]?` | 401/403/422 |
| GET | `/reception/waitlist` | roles([LE_TAN, ADMIN, BAC_SI, THU_NGAN]) | query_date(q), ca_kham(q), bac_si_id(q), chuyen_khoa_id(q) | - | 200 → data: `ReceptionWaitlistResponse?` | 401/403/422 |
| DELETE | `/reception/waitlist/{waitlist_id}` | roles([LE_TAN, ADMIN]) | waitlist_id*(p) | - | 200 → data: `object?` | 401/403/404/409/422 |
| POST | `/reception/waitlist/{waitlist_id}/check-in` | roles([LE_TAN, ADMIN]) | waitlist_id*(p) | - | 201 → data: `QueueTicketResponse?` | 401/403/404/409/422 |
| POST | `/reception/walk-in` | roles([LE_TAN, ADMIN]) | - | **WalkInCheckInRequest** {`benh_nhan_id`:integer?, `ho_ten`:string?, `so_dien_thoai`:string?, `gioi_tinh`:string?, `nam_sinh`:integer?, `bac_si_id`:integer?, `chuyen_khoa_id`:integer?, `ca_kham`:enum(sang,chieu), `ly_do_kham`:string?, `ghi_chu`:string?, `ly_do_uu_tien`:LyDoUuTienEnum?, `dang_ky_waitlist_neu_het_cho`:boolean} | 201 → data: `QueueTicketResponse?` | 401/403/409/422 |

## 7. Quản Trị Phòng Khám & Phân Ca (Admin Portal)

| Method | Endpoint | Guard (role) | Params | Request body | Success | Lỗi có thể |
|---|---|---|---|---|---|---|
| POST | `/admin/accounts/{account_id}/reset-password` | require_permission('ROLE_RBAC.update' | account_id*(p) | **AccountPasswordResetRequest** {`new_password`*:string} | 200 → data: `null` | 401/403/404/409/422 |
| PATCH | `/admin/accounts/{account_id}/status` | require_permission('ROLE_RBAC.update' | account_id*(p) | **AccountStatusUpdateRequest** {`is_active`*:boolean} | 200 → data: `null` | 401/403/404/409/422 |
| GET | `/admin/ai/accuracy` | _require_admin | - | - | 200 → data: `AIAccuracyReportResponse?` | 401/403 |
| GET | `/admin/ai/concepts` | _require_admin | loai_khai_niem(q), chuyen_khoa_id(q) | - | 200 → data: `ConceptAdminResponse[]?` | 401/403/422 |
| POST | `/admin/ai/concepts` | _require_admin | - | **ConceptCreateRequest** {`ma_khai_niem`*:string, `ten_khai_niem`*:string, `loai_khai_niem`:string, `chuyen_khoa_id`:integer?, `mo_ta`:string?, `is_active`:boolean} | 201 → data: `ConceptAdminResponse?` | 401/403/409/422 |
| DELETE | `/admin/ai/concepts/{concept_id}` | _require_admin | concept_id*(p) | - | 200 → data: `null` | 401/403/404/409/422 |
| PUT | `/admin/ai/concepts/{concept_id}` | _require_admin | concept_id*(p) | **ConceptUpdateRequest** {`ten_khai_niem`:string?, `loai_khai_niem`:string?, `chuyen_khoa_id`:integer?, `mo_ta`:string?, `is_active`:boolean?} | 200 → data: `ConceptAdminResponse?` | 401/403/404/409/422 |
| GET | `/admin/ai/red-flags` | _require_admin | - | - | 200 → data: `RedFlagAdminResponse[]?` | 401/403 |
| POST | `/admin/ai/red-flags` | _require_admin | - | **RedFlagCreateRequest** {`tu_khoa`*:string, `muc_do_nguy_hiem`:string, `huong_dan_xu_tri`:string, `van_ban_byt_ref`:string?} | 201 → data: `RedFlagAdminResponse?` | 401/403/409/422 |
| DELETE | `/admin/ai/red-flags/{rule_id}` | _require_admin | rule_id*(p) | - | 200 → data: `null` | 401/403/404/409/422 |
| PUT | `/admin/ai/red-flags/{rule_id}` | _require_admin | rule_id*(p) | **RedFlagUpdateRequest** {`tu_khoa`:string?, `muc_do_nguy_hiem`:string?, `huong_dan_xu_tri`:string?, `van_ban_byt_ref`:string?, `is_active`:boolean?} | 200 → data: `RedFlagAdminResponse?` | 401/403/404/409/422 |
| GET | `/admin/amendments` | _require_admin | trang_thai(q) | - | 200 → data: `AmendmentResponse[]?` | 401/403/422 |
| GET | `/admin/analytics/doctor-performance` | _require_admin | tu_ngay(q), den_ngay(q), chuyen_khoa_id(q) | - | 200 → data: `DoctorPerformanceResponse?` | 401/403/422 |
| GET | `/admin/analytics/room-workload` | _require_admin | tu_ngay(q), den_ngay(q) | - | 200 → data: `RoomWorkloadResponse?` | 401/403/422 |
| GET | `/admin/analytics/top-diseases` | _require_admin | tu_ngay(q), den_ngay(q), limit(q) | - | 200 → data: `TopDiseasesResponse?` | 401/403/422 |
| GET | `/admin/analytics/top-medicines` | _require_admin | tu_ngay(q), den_ngay(q), limit(q) | - | 200 → data: `TopMedicinesResponse?` | 401/403/422 |
| GET | `/admin/analytics/top-services` | _require_admin | tu_ngay(q), den_ngay(q), limit(q) | - | 200 → data: `TopServicesResponse?` | 401/403/422 |
| GET | `/admin/bootstrap` | _require_admin | - | - | 200 → data: `object?` | 401/403 |
| PUT | `/admin/catalogs/{sub_key}` | _require_admin | sub_key*(p) | **BffCatalogUpdatePayload** {`subKey`:string?, `items`:any, `auditEntry`:object?, `deletedItem`:object?, `deletedItemKey`:string?} | 200 → data: `object?` | 401/403/404/409/422 |
| PUT | `/admin/collections/{collection_key}` | _require_admin | collection_key*(p) | **BffCollectionUpdatePayload** {`collectionKey`:string?, `items`:any, `auditEntry`:object?} | 200 → data: `object?` | 401/403/404/409/422 |
| GET | `/admin/dashboard-stats` | _require_admin | query_date(q), tu_ngay(q), den_ngay(q) | - | 200 → data: `AdminDashboardStatsResponse?` | 401/403/422 |
| GET | `/admin/departments` | _require_admin | - | - | 200 → data: `DepartmentAdminResponse[]?` | 401/403 |
| POST | `/admin/departments` | _require_admin | - | **DepartmentCreateRequest** {`ma_chuyen_khoa`*:string, `ten_chuyen_khoa`*:string, `mo_ta`:string?, `vi_tri_phong`:string?, `is_active`:boolean} | 201 → data: `DepartmentAdminResponse?` | 401/403/409/422 |
| PUT | `/admin/departments/{department_id}` | _require_admin | department_id*(p) | **DepartmentUpdateRequest** {`ten_chuyen_khoa`:string?, `mo_ta`:string?, `vi_tri_phong`:string?, `is_active`:boolean?} | 200 → data: `DepartmentAdminResponse?` | 401/403/404/409/422 |
| GET | `/admin/doctors` | require_permission('ROLE_RBAC.view' | - | - | 200 → data: `DoctorAdminResponse[]?` | 401/403 |
| POST | `/admin/doctors` | require_permission('ROLE_RBAC.create' | - | **DoctorAdminCreateRequest** {`ho_ten`*:string, `email`*:string, `so_dien_thoai`*:string, `mat_khau`*:string, `chuyen_khoa_id`*:integer, `phong_kham_id`:integer?, `hoc_vi`:string, `chung_chi_hanh_nghe`*:string, `ngay_cap`:date?, `ngay_het_han`:date?, `pham_vi_chuyen_mon`:string[], `trang_thai_giay_phep`:enum(ACTIVE,EXPIRING_SOON,EXPIRED,SUSPENDED), `nam_kinh_nghiem`:integer, `gia_kham_mac_dinh`:number …(+1)} | 201 → data: `DoctorAdminResponse?` | 401/403/409/422 |
| PUT | `/admin/doctors/{doctor_id}` | require_permission('ROLE_RBAC.update' | doctor_id*(p) | **DoctorAdminUpdateRequest** {`ho_ten`:string?, `so_dien_thoai`:string?, `hoc_vi`:string?, `chuyen_khoa_id`:integer?, `phong_kham_id`:integer?, `nam_kinh_nghiem`:integer?, `gia_kham_mac_dinh`:number?, `mo_ta_chuyen_sau`:string?, `is_active`:boolean?, `chung_chi_hanh_nghe`:string?, `ngay_cap`:date?, `ngay_het_han`:date?, `pham_vi_chuyen_mon`:string[]?, `trang_thai_giay_phep`:enum(ACTIVE,EXPIRING_SOON,EXPIRED,SUSPENDED)?} | 200 → data: `DoctorAdminResponse?` | 401/403/404/409/422 |
| GET | `/admin/leaves` | _require_admin | doctor_id(q), trang_thai(q) | - | 200 → data: `DoctorLeaveResponse[]?` | 401/403/422 |
| POST | `/admin/leaves` | _require_admin | - | **DoctorLeaveCreateRequest** {`bac_si_id`*:integer, `loai_nghi`:enum(NGHI_PHEP,NGHI_DOT_XUAT), `tu_ngay`*:date, `den_ngay`*:date, `ca_lam_viec`:enum(sang,chieu)?, `ly_do`*:string} | 201 → data: `DoctorLeaveResponse?` | 401/403/409/422 |
| DELETE | `/admin/leaves/{leave_id}` | _require_admin | leave_id*(p) | - | 200 → data: `null` | 401/403/404/409/422 |
| GET | `/admin/leaves/{leave_id}/affected-bookings` | _require_admin | leave_id*(p) | - | 200 → data: `AffectedBookingItem[]?` | 401/403/404/422 |
| POST | `/admin/leaves/{leave_id}/approve` | _require_admin | leave_id*(p) | **DoctorLeaveApproveRequest** {`hanh_dong`:enum(DA_DUYET,TU_CHOI), `ghi_chu`:string?} | 200 → data: `DoctorLeaveResponse?` | 401/403/404/409/422 |
| POST | `/admin/leaves/{leave_id}/cancel` | _require_admin | leave_id*(p) | - | 200 → data: `DoctorLeaveResponse?` | 401/403/404/409/422 |
| GET | `/admin/patients` | _require_admin | search(q), page(q), page_size(q) | - | 200 → data: `PatientAdminItemResponse[]?` | 401/403/422 |
| GET | `/admin/patients/{patient_id}` | _require_admin | patient_id*(p) | - | 200 → data: `PatientAdminDetailResponse?` | 401/403/404/422 |
| PUT | `/admin/patients/{patient_id}/status` | _require_admin | patient_id*(p) | **PatientStatusUpdateRequest** {`is_blocked_booking`:boolean?, `diem_tin_nhiem`:integer?, `ghi_chu_quan_tri`:string?} | 200 → data: `PatientAdminDetailResponse?` | 401/403/404/409/422 |
| GET | `/admin/rbac/roles` | _require_admin | - | - | 200 → data: `RolePermissionAdminResponse[]?` | 401/403 |
| PUT | `/admin/rbac/roles/{role_code}/permissions` | _require_admin | role_code*(p) | **RolePermissionUpdateRequest** {`permission_codes`*:string[]} | 200 → data: `RolePermissionAdminResponse?` | 401/403/404/409/422 |
| GET | `/admin/reports/analytics` | _require_admin | tu_ngay(q), den_ngay(q) | - | 200 → data: `AdminAnalyticsReportResponse?` | 401/403/422 |
| POST | `/admin/reset-demo` | _require_admin | - | - | 200 → data: `object?` | 401/403/409 |
| GET | `/admin/rooms` | _require_admin | loai_phong(q), chuyen_khoa_id(q), is_active(q) | - | 200 → data: `RoomResponse[]?` | 401/403/422 |
| POST | `/admin/rooms` | _require_admin | - | **RoomCreateRequest** {`ma_phong`*:string, `ten_phong`*:string, `chuyen_khoa_id`:integer?, `tang`:string, `loai_phong`:string, `thiet_bi_chinh`:string?} | 201 → data: `RoomResponse?` | 401/403/409/422 |
| GET | `/admin/rosters` | _require_admin | doctor_id(q) | - | 200 → data: `RosterTemplateResponse[]?` | 401/403/422 |
| POST | `/admin/rosters` | _require_admin | - | **RosterTemplateCreateRequest** {`bac_si_id`*:integer, `thu_trong_tuan`*:integer, `ca_lam_viec`:enum(sang,chieu), `gio_bat_dau`:string?, `gio_ket_thuc`:string?, `phong_kham_id`:integer?, `thoi_luong_slot_phut`:integer, `gioi_han_ca_kham`:integer, `han_muc_dat_truoc`:integer, `han_muc_vang_lai`:integer} | 201 → data: `RosterTemplateResponse?` | 401/403/409/422 |
| POST | `/admin/rosters/generate-shifts` | _require_admin | - | **RosterBatchGenerateRequest** {`tu_ngay`*:date, `den_ngay`*:date, `bac_si_ids`:integer[]?, `template_type`:string?, `nguon_tu_ngay`:date?, `nguon_den_ngay`:date?, `ghi_de_lich_cu`:boolean?} | 200 → data: `RosterBatchGenerateResponse?` | 401/403/409/422 |
| DELETE | `/admin/rosters/{roster_id}` | _require_admin | roster_id*(p) | - | 200 → data: `null` | 401/403/404/409/422 |
| PUT | `/admin/rosters/{roster_id}` | _require_admin | roster_id*(p) | **RosterTemplateUpdateRequest** {`phong_kham_id`:integer?, `thoi_luong_slot_phut`:integer?, `gioi_han_ca_kham`:integer?, `han_muc_dat_truoc`:integer?, `han_muc_vang_lai`:integer?, `is_active`:boolean?} | 200 → data: `RosterTemplateResponse?` | 401/403/404/409/422 |
| GET | `/admin/services` | _require_admin | - | - | 200 → data: `ServiceItemAdminResponse[]?` | 401/403 |
| POST | `/admin/services` | _require_admin | - | **ServiceCreateRequest** {`ma_dich_vu`*:string, `ten_dich_vu`*:string, `chuyen_khoa_id`:integer?, `don_gia`*:number, `don_vi_tinh`:string, `quy_trinh_thuc_hien`:string?, `ma_nhom_byt`:string?, `ma_tu_dong_bhyt`:string?, `phong_thuc_hien_id`:integer?, `thoi_gian_tra_ket_qua_phut`:integer, `huong_dan_chuan_bi`:string?} | 201 → data: `ServiceItemAdminResponse?` | 401/403/409/422 |
| GET | `/admin/services/export` | _require_admin | chuyen_khoa_id(q), ma_nhom_byt(q) | - | 200 → data: `ServiceExportResponse?` | 401/403/422 |
| PUT | `/admin/services/{service_id}` | _require_admin | service_id*(p) | **ServiceUpdateRequest** {`ten_dich_vu`:string?, `chuyen_khoa_id`:integer?, `don_gia`:number?, `don_vi_tinh`:string?, `quy_trinh_thuc_hien`:string?, `ma_nhom_byt`:string?, `ma_tu_dong_bhyt`:string?, `phong_thuc_hien_id`:integer?, `thoi_gian_tra_ket_qua_phut`:integer?, `huong_dan_chuan_bi`:string?, `is_active`:boolean?} | 200 → data: `ServiceItemAdminResponse?` | 401/403/404/409/422 |
| GET | `/admin/shifts` | _require_admin | query_date(q), doctor_id(q) | - | 200 → data: `ShiftResponse[]?` | 401/403/422 |
| POST | `/admin/shifts` | _require_admin | - | **ShiftCreateRequest** {`bac_si_id`*:integer, `phong_kham_id`:integer?, `ngay_lam_viec`*:date, `ca_lam_viec`:enum(sang,chieu), `gio_bat_dau`:string?, `gio_ket_thuc`:string?, `gioi_han_ca_kham`:integer, `han_muc_dat_truoc`:integer?, `han_muc_vang_lai`:integer?} | 201 → data: `ShiftResponse?` | 401/403/409/422 |
| GET | `/admin/shifts/export-report` | _require_admin | tu_ngay*(q), den_ngay*(q), chuyen_khoa_id(q) | - | 200 → data: `DoctorTimesheetReportResponse?` | 401/403/422 |
| GET | `/admin/shifts/schedule-matrix` | _require_admin | tu_ngay*(q), den_ngay*(q), chuyen_khoa_id(q), doctor_id(q), phong_kham_id(q) | - | 200 → data: `DoctorScheduleMatrixResponse?` | 401/403/422 |
| POST | `/admin/shifts/{shift_id}/emergency-leave` | _require_admin | shift_id*(p) | **EmergencyLeaveDeclareRequest** {`ly_do_nghi`*:string, `ghi_chu`:string?} | 200 → data: `EmergencyLeaveSummaryResponse?` | 401/403/404/409/422 |
| PUT | `/admin/shifts/{shift_id}/lock` | _require_admin | shift_id*(p) | **ShiftToggleLockRequest** {`is_active`*:boolean, `ghi_chu_nghi`:string?} | 200 → data: `ShiftResponse?` | 401/403/404/409/422 |
| POST | `/admin/shifts/{shift_id}/postpone-and-cancel` | _require_admin | shift_id*(p) | - | 200 → data: `PostponeAndCancelResponse?` | 401/403/404/409/422 |
| POST | `/admin/shifts/{shift_id}/reassign` | _require_admin | shift_id*(p) | **ReassignQueueRequest** {`bac_si_thay_the_id`*:integer, `ghi_chu`:string?} | 200 → data: `ReassignQueueResponse?` | 401/403/404/409/422 |
| GET | `/admin/staff` | require_permission('ROLE_RBAC.view' | - | - | 200 → data: `StaffAdminResponse[]?` | 401/403 |
| POST | `/admin/staff` | require_permission('ROLE_RBAC.create' | - | **StaffAdminCreateRequest** {`ma_nhan_vien`*:string, `ho_ten`*:string, `email`:string?, `so_dien_thoai`:string?, `chuc_danh`*:string, `loai_nhan_vien`*:enum(LE_TAN,THU_NGAN,KY_THUAT_VIEN)} | 201 → data: `StaffAdminResponse?` | 401/403/409/422 |
| PATCH | `/admin/staff/{employee_id}` | require_permission('ROLE_RBAC.update' | employee_id*(p) | **StaffAdminUpdateRequest** {`ho_ten`:string?, `email`:string?, `so_dien_thoai`:string?, `chuc_danh`:string?, `loai_nhan_vien`:enum(LE_TAN,THU_NGAN,KY_THUAT_VIEN)?, `is_active`:boolean?} | 200 → data: `StaffAdminResponse?` | 401/403/404/409/422 |
| POST | `/admin/staff/{employee_id}/account` | require_permission('ROLE_RBAC.create' | employee_id*(p) | **StaffAccountCreateRequest** {`password`*:string} | 201 → data: `StaffAdminResponse?` | 401/403/404/409/422 |

## 7. Thu Ngân & Quản Lý Viện Phí (Cashier & Billing)

| Method | Endpoint | Guard (role) | Params | Request body | Success | Lỗi có thể |
|---|---|---|---|---|---|---|
| POST | `/cashier/close-shift` | roles([THU_NGAN, ADMIN, LE_TAN]) | - | **CloseShiftRequest** {`tien_mat_thuc_te`:number/string?, `ghi_chu`:string?} | 200 → data: `CloseShiftResponse?` | 401/403/409/422 |
| POST | `/cashier/encounters/{encounter_id}/create-invoice` | roles([THU_NGAN, ADMIN, LE_TAN]) | encounter_id*(p) | **ProdInvoiceCreateRequest** {`encounter_id`*:integer, `discount_amount`:number/string?} | 201 → data: `ProdInvoiceResponse?` | 401/403/404/409/422 |
| GET | `/cashier/encounters/{encounter_id}/fee-sheet` | roles([THU_NGAN, ADMIN, LE_TAN]) | encounter_id*(p), discount_amount(q) | - | 200 → data: `FeeSheetSummary?` | 401/403/404/422 |
| GET | `/cashier/encounters/{luot_kham_id}/invoice-preview` | roles([THU_NGAN, ADMIN, LE_TAN]) | luot_kham_id*(p) | - | 200 → data: `InvoicePreviewResponse?` | 401/403/404/422 |
| GET | `/cashier/invoices` | roles([THU_NGAN, ADMIN, LE_TAN]) | trang_thai(q), tu_khoa(q), tu_ngay(q), den_ngay(q), ca_kham(q), page(q), page_size(q) | - | 200 → data: `PendingBillsListResponse?` | 401/403/422 |
| POST | `/cashier/invoices` | roles([THU_NGAN, ADMIN, LE_TAN]) | - | **InvoiceCreateRequest** {`luot_kham_id`*:integer, `mien_giam`:number/string?, `ghi_chu`:string?, `include_cong_kham`:boolean?, `chi_dinh_ids`:integer[]?} | 201 → data: `InvoiceResponse?` | 401/403/409/422 |
| GET | `/cashier/invoices/{invoice_id}` | roles([THU_NGAN, ADMIN, LE_TAN]) | invoice_id*(p) | - | 200 → data: `InvoiceResponse?` | 401/403/404/422 |
| POST | `/cashier/invoices/{invoice_id}/cancel` | roles([THU_NGAN, ADMIN, LE_TAN]) | invoice_id*(p), ly_do(q) | - | 200 → data: `InvoiceResponse?` | 401/403/404/409/422 |
| POST | `/cashier/invoices/{invoice_id}/generate-vietqr` | [require_bank_integration)] / roles([THU_NGAN, ADMIN, LE_TAN]) | invoice_id*(p) | - | 200 → data: `VietQrGenerateResponse?` | 401/403/404/409/422 |
| POST | `/cashier/invoices/{invoice_id}/pay` | roles([THU_NGAN, ADMIN, LE_TAN]) | invoice_id*(p) | **InvoicePayRequest** {`phuong_thuc_thanh_toan`:string, `so_tien_khach_tra`*:number/string?, `ghi_chu`:string?} | 200 → data: `InvoiceResponse?` | 401/403/404/409/422 |
| POST | `/cashier/payments/webhook` | [require_bank_integration)] | X-Signature(h) | **BankWebhookPayload** {`transaction_code`*:string, `bank_transaction_id`:string?, `amount`*:number/string?, `payment_reference`:string?, `invoice_id`:integer?, `signature`:string?} | 200 → data: `BankWebhookResponse?` | 401/409/422 |
| GET | `/cashier/pending-bills` | roles([THU_NGAN, ADMIN, LE_TAN]) | ma_kcb(q), page(q), page_size(q) | - | 200 → data: `PendingBillsListResponse?` | 401/403/422 |
| POST | `/cashier/refund` | roles([LE_TAN, THU_NGAN, ADMIN] | - | **RefundInvoiceRequest** {`invoice_id`*:integer, `so_tien_hoan`:number/string?, `ly_do`*:string, `phuong_thuc`:string} | 200 → data: `RefundInvoiceResponse?` | 401/403/409/422 |
| GET | `/cashier/shift-summary` | roles([THU_NGAN, ADMIN, LE_TAN]) | - | - | 200 → data: `ShiftSummaryResponse?` | 401/403 |
| GET | `/cashier/unbilled-encounters` | roles([THU_NGAN, ADMIN, LE_TAN]) | page(q), page_size(q) | - | 200 → data: `UnbilledEncountersListResponse?` | 401/403/422 |
| POST | `/cashier/webhook/sepay` | public | authorization(h) | **SepayWebhookPayload** {`id`:integer?, `gateway`:string?, `transactionDate`:string?, `accountNumber`:string?, `code`:string?, `content`:string?, `transferType`:string?, `transferAmount`:number/string?, `accumulated`:number/string?, `subAccount`:string?, `referenceCode`:string?, `description`:string?} | 200 → data: `SepayWebhookResponse?` | 409/422 |

## 7.1 Cổng Viện Phí & VietQR (Billing Gateway)

| Method | Endpoint | Guard (role) | Params | Request body | Success | Lỗi có thể |
|---|---|---|---|---|---|---|
| POST | `/billing/encounters/{encounter_id}/create-invoice` | roles([THU_NGAN, ADMIN, LE_TAN]) | encounter_id*(p) | **ProdInvoiceCreateRequest** {`encounter_id`*:integer, `discount_amount`:number/string?} | 201 → data: `ProdInvoiceResponse?` | 401/403/404/409/422 |
| GET | `/billing/encounters/{encounter_id}/fee-sheet` | roles([THU_NGAN, ADMIN, LE_TAN]) | encounter_id*(p), discount_amount(q) | - | 200 → data: `FeeSheetSummary?` | 401/403/404/422 |
| POST | `/billing/invoices/{invoice_id}/generate-vietqr` | [require_bank_integration)] / roles([THU_NGAN, ADMIN, LE_TAN]) | invoice_id*(p) | - | 200 → data: `VietQrGenerateResponse?` | 401/403/404/409/422 |

## 7.2 Cổng Thanh Toán & Webhook (Payment Gateway)

| Method | Endpoint | Guard (role) | Params | Request body | Success | Lỗi có thể |
|---|---|---|---|---|---|---|
| POST | `/payments/webhook` | [require_bank_integration)] | X-Signature(h) | **BankWebhookPayload** {`transaction_code`*:string, `bank_transaction_id`:string?, `amount`*:number/string?, `payment_reference`:string?, `invoice_id`:integer?, `signature`:string?} | 200 → data: `BankWebhookResponse?` | 401/409/422 |

## 8. Cận Lâm Sàng & Xét Nghiệm / CĐHA (LIS & PACS)

| Method | Endpoint | Guard (role) | Params | Request body | Success | Lỗi có thể |
|---|---|---|---|---|---|---|
| POST | `/subclinical/orders/{order_id}/approve` | roles([KY_THUAT_VIEN, ADMIN] | order_id*(p) | - | 200 → data: `ClsApprovalResponse?` | 401/403/404/409/422 |
| POST | `/subclinical/orders/{order_id}/cancel` | roles([KY_THUAT_VIEN, BAC_SI, ADMIN] | order_id*(p), ly_do(q) | - | 200 → data: `SubclinicalDetailResponse?` | 401/403/404/409/422 |
| GET | `/subclinical/orders/{order_id}/files` | roles([KY_THUAT_VIEN, BAC_SI, ADMIN] | order_id*(p) | - | 200 → data: `ClsFileListResponse?` | 401/403/404/422 |
| POST | `/subclinical/orders/{order_id}/files` | roles([KY_THUAT_VIEN, BAC_SI, ADMIN] | order_id*(p) | **Body_upload_subclinical_file_api_v1_subclinical_orders__order_id__files_post** {`file`*:string} [multipart/form-data] | 201 → data: `ClsFileResponse?` | 401/403/404/409/422 |
| DELETE | `/subclinical/orders/{order_id}/files/{file_id}` | roles([KY_THUAT_VIEN, BAC_SI, ADMIN] | order_id*(p), file_id*(p) | - | 200 → data: `null` | 401/403/404/409/422 |
| GET | `/subclinical/orders/{order_id}/files/{file_id}` | auth | order_id*(p), file_id*(p) | - | 200 → data: `-` | 401/404/422 |
| POST | `/subclinical/orders/{order_id}/generate-barcode` | roles([KY_THUAT_VIEN, BAC_SI, ADMIN] | order_id*(p) | - | 200 → data: `BarcodeGenerateResponse?` | 401/403/404/409/422 |
| GET | `/subclinical/orders/{order_id}/imaging-result` | roles([KY_THUAT_VIEN, BAC_SI, ADMIN] | order_id*(p) | - | 200 → data: `ImagingResultResponse?` | 401/403/404/422 |
| POST | `/subclinical/orders/{order_id}/imaging-result` | roles([KY_THUAT_VIEN, BAC_SI, ADMIN] | order_id*(p) | **ImagingResultRequest** {`mo_ta_hinh_anh`:string?, `ket_luan`:string?, `de_nghi`:string?, `ket_qua_phan_loai`:string, `thiet_bi_thuc_hien`:string?, `hoan_tat`:boolean} | 200 → data: `ImagingResultResponse?` | 401/403/404/409/422 |
| POST | `/subclinical/orders/{order_id}/lab-results` | roles([KY_THUAT_VIEN, BAC_SI, ADMIN] | order_id*(p) | **LabResultSubmitRequest** {`chi_so`*:object, `ket_luan`:string?, `ghi_chu`:string?, `luu_nhap`:boolean} | 200 → data: `LabResultResponse?` | 401/403/404/409/422 |
| GET | `/subclinical/orders/{order_id}/lab-template` | roles([KY_THUAT_VIEN, BAC_SI, ADMIN] | order_id*(p) | - | 200 → data: `LabTemplateResponse?` | 401/403/404/422 |
| GET | `/subclinical/orders/{order_id}/report` | roles([KY_THUAT_VIEN, BAC_SI, ADMIN] | order_id*(p) | - | 200 → data: `ClsReportResponse?` | 401/403/404/422 |
| POST | `/subclinical/orders/{order_id}/results` | roles([KY_THUAT_VIEN, BAC_SI, ADMIN] | order_id*(p) | **SubclinicalResultSubmitRequest** {`ket_qua_chi_tiet`*:string, `ket_qua_phan_loai`:string?, `tri_so_chi_tiet`:object?, `file_dinh_kem_urls`:string[]?, `thiet_bi_thuc_hien`:string?, `mo_ta`:string?, `ket_luan`:string?, `ghi_chu`:string?, `de_nghi`:string?} | 200 → data: `SubclinicalDetailResponse?` | 401/403/404/409/422 |
| POST | `/subclinical/orders/{order_id}/start` | roles([KY_THUAT_VIEN, BAC_SI, ADMIN] | order_id*(p) | - | 200 → data: `SubclinicalDetailResponse?` | 401/403/404/409/422 |
| POST | `/subclinical/orders/{order_id}/verify` | roles([BAC_SI, ADMIN] | order_id*(p) | - | 200 → data: `ParaclinicalVerifyResponse?` | 401/403/404/409/422 |
| GET | `/subclinical/queue` | roles([KY_THUAT_VIEN, BAC_SI, ADMIN] | phong_thuc_hien_id(q), trang_thai(q), nhom_dich_vu(q), ngay(q), tat_ca_ngay(q), tu_khoa(q) | - | 200 → data: `SubclinicalQueueResponse?` | 401/403/422 |
| GET | `/subclinical/returned-results` | roles([BAC_SI, ADMIN] | since(q) | - | 200 → data: `ReturnedClsResultsResponse?` | 401/403/422 |
| POST | `/subclinical/workspace-orders` | roles([BAC_SI, ADMIN] | - | **WorkspaceOrdersRequest** {`workspace_encounter_id`*:string, `benh_nhan`*:WorkspacePatientIn, `ly_do_vao_kham`:string?, `chan_doan_so_bo`:string?, `dich_vu_ids`*:integer[]} | 201 → data: `WorkspaceOrdersResponse?` | 401/403/409/422 |

## 8. Cổng Khách Hàng / Bệnh Nhân (Patient Portal)

| Method | Endpoint | Guard (role) | Params | Request body | Success | Lỗi có thể |
|---|---|---|---|---|---|---|
| GET | `/patient/family-members` | auth | - | - | 200 → data: `FamilyMemberResponse[]?` | 401 |
| POST | `/patient/family-members` | auth | - | **FamilyMemberCreateRequest** {`ho_ten`*:string, `quan_he`:string, `ngay_sinh`*:date, `gioi_tinh`:string, `so_dien_thoai`:string?, `cccd_so`:string?, `tien_su_benh`:string?, `di_ung_thuoc`:string?, `nhom_mau`:string?, `ghi_chu`:string?} | 201 → data: `FamilyMemberResponse?` | 401/409/422 |
| DELETE | `/patient/family-members/{member_id}` | auth | member_id*(p) | - | 200 → data: `object?` | 401/404/409/422 |
| PUT | `/patient/family-members/{member_id}` | auth | member_id*(p) | **FamilyMemberUpdateRequest** {`ho_ten`:string?, `quan_he`:string?, `ngay_sinh`:date?, `gioi_tinh`:string?, `so_dien_thoai`:string?, `cccd_so`:string?, `tien_su_benh`:string?, `di_ung_thuoc`:string?, `nhom_mau`:string?, `ghi_chu`:string?} | 200 → data: `FamilyMemberResponse?` | 401/404/409/422 |
| POST | `/patient/feedback` | auth | - | **ServiceFeedbackCreateRequest** {`luot_kham_id`*:integer, `so_sao_bac_si`:integer, `so_sao_phong_kham`:integer, `tieu_chi_hai_long`:object?, `nhan_xet`:string?, `an_danh`:boolean} | 201 → data: `ServiceFeedbackResponse?` | 401/409/422 |
| POST | `/patient/find-lost-code` | roles([BENH_NHAN] | - | **PatientCodeLookup** {`keyword`*:string} | 200 → data: `object[]?` | 401/403/409/422 |
| GET | `/patient/invoices` | auth | - | - | 200 → data: `object[]?` | 401 |
| GET | `/patient/lab-results` | auth | page(q), page_size(q) | - | 200 → data: `PatientLabResultResponse[]?` | 401/422 |
| GET | `/patient/medical-records` | auth | - | - | 200 → data: `PatientMedicalRecordSummaryResponse[]?` | 401 |
| GET | `/patient/prescriptions` | auth | page(q), page_size(q) | - | 200 → data: `PatientPrescriptionResponse[]?` | 401/422 |
| GET | `/patient/profile` | get_patient_profile_user | - | - | 200 → data: `PatientProfileResponse?` | 401 |
| PUT | `/patient/profile` | auth | - | **PatientProfileUpdateRequest** {`ho_ten`:string?, `ngay_sinh`:date?, `gioi_tinh`:string?, `dia_chi`:string?, `cccd_so`:string?, `nhom_mau`:string?, `tien_su_benh`:string?, `di_ung_thuoc`:string?} | 200 → data: `PatientProfileResponse?` | 401/409/422 |

## 9. Thông Báo Hệ Thống & Nhắc Lịch (Notification Center)

| Method | Endpoint | Guard (role) | Params | Request body | Success | Lỗi có thể |
|---|---|---|---|---|---|---|
| GET | `/notifications/my-notifications` | auth | limit(q) | - | 200 → data: `NotificationResponse[]?` | 401/422 |
| PUT | `/notifications/read-all` | auth | - | - | 200 → data: `object?` | 401/409 |
| GET | `/notifications/unread-count` | auth | - | - | 200 → data: `UnreadCountResponse?` | 401 |
| PUT | `/notifications/{notification_id}/read` | auth | notification_id*(p) | - | 200 → data: `NotificationResponse?` | 401/404/409/422 |

## Admin Audit

| Method | Endpoint | Guard (role) | Params | Request body | Success | Lỗi có thể |
|---|---|---|---|---|---|---|
| GET | `/admin/audit/logs` | require_admin | page(q), page_size(q), action(q), actor(q), from_date(q), to_date(q) | - | 200 → data: `object?` | 401/403/422 |

## Admin BI

| Method | Endpoint | Guard (role) | Params | Request body | Success | Lỗi có thể |
|---|---|---|---|---|---|---|
| GET | `/admin/bi/dashboard-stats` | require_admin | query_date(q), tu_ngay(q), den_ngay(q) | - | 200 → data: `AdminDashboardStatsResponse?` | 401/403/422 |
| GET | `/admin/bi/export-excel` | require_admin | - | - | 200 → data: `ServiceExportResponse?` | 401/403 |

## Admin Catalog

| Method | Endpoint | Guard (role) | Params | Request body | Success | Lỗi có thể |
|---|---|---|---|---|---|---|
| GET | `/admin/catalog/departments` | auth | is_active(q) | - | 200 → data: `DepartmentAdminResponse[]?` | 401/422 |
| POST | `/admin/catalog/departments` | _require_admin | - | **DepartmentCreateRequest** {`ma_chuyen_khoa`*:string, `ten_chuyen_khoa`*:string, `mo_ta`:string?, `vi_tri_phong`:string?, `is_active`:boolean} | 201 → data: `DepartmentAdminResponse?` | 401/403/409/422 |
| DELETE | `/admin/catalog/departments/{department_id}` | _require_admin | department_id*(p) | - | 200 → data: `object?` | 401/403/404/409/422 |
| PUT | `/admin/catalog/departments/{department_id}` | _require_admin | department_id*(p) | **DepartmentUpdateRequest** {`ten_chuyen_khoa`:string?, `mo_ta`:string?, `vi_tri_phong`:string?, `is_active`:boolean?} | 200 → data: `DepartmentAdminResponse?` | 401/403/404/409/422 |
| POST | `/admin/catalog/import` | _require_admin | - | **CatalogImportPayload** {`catalog_type`*:string, `items`*:object[]} | 200 → data: `object?` | 401/403/409/422 |
| GET | `/admin/catalog/prices` | auth | service_id(q) | - | 200 → data: `object[]?` | 401/422 |
| POST | `/admin/catalog/prices` | _require_admin | - | **PriceUpdatePayload** {`service_id`*:integer, `don_gia`*:number, `ly_do`:string?} | 200 → data: `object?` | 401/403/409/422 |
| GET | `/admin/catalog/prices/history` | auth | service_id(q) | - | 200 → data: `object[]?` | 401/422 |
| GET | `/admin/catalog/rooms` | auth | loai_phong(q), chuyen_khoa_id(q), is_active(q) | - | 200 → data: `RoomResponse[]?` | 401/422 |
| POST | `/admin/catalog/rooms` | _require_admin | - | **RoomCreateRequest** {`ma_phong`*:string, `ten_phong`*:string, `chuyen_khoa_id`:integer?, `tang`:string, `loai_phong`:string, `thiet_bi_chinh`:string?} | 201 → data: `RoomResponse?` | 401/403/409/422 |
| DELETE | `/admin/catalog/rooms/{room_id}` | _require_admin | room_id*(p) | - | 200 → data: `object?` | 401/403/404/409/422 |
| PUT | `/admin/catalog/rooms/{room_id}` | _require_admin | room_id*(p) | **RoomUpdateRequest** {`ten_phong`:string?, `chuyen_khoa_id`:integer?, `tang`:string?, `loai_phong`:string?, `thiet_bi_chinh`:string?, `is_active`:boolean?} | 200 → data: `RoomResponse?` | 401/403/404/409/422 |
| GET | `/admin/catalog/services` | auth | - | - | 200 → data: `ServiceItemAdminResponse[]?` | 401 |
| POST | `/admin/catalog/services` | _require_admin | - | **ServiceCreateRequest** {`ma_dich_vu`*:string, `ten_dich_vu`*:string, `chuyen_khoa_id`:integer?, `don_gia`*:number, `don_vi_tinh`:string, `quy_trinh_thuc_hien`:string?, `ma_nhom_byt`:string?, `ma_tu_dong_bhyt`:string?, `phong_thuc_hien_id`:integer?, `thoi_gian_tra_ket_qua_phut`:integer, `huong_dan_chuan_bi`:string?} | 201 → data: `ServiceItemAdminResponse?` | 401/403/409/422 |
| DELETE | `/admin/catalog/services/{service_id}` | _require_admin | service_id*(p) | - | 200 → data: `object?` | 401/403/404/409/422 |
| PUT | `/admin/catalog/services/{service_id}` | _require_admin | service_id*(p) | **ServiceUpdateRequest** {`ten_dich_vu`:string?, `chuyen_khoa_id`:integer?, `don_gia`:number?, `don_vi_tinh`:string?, `quy_trinh_thuc_hien`:string?, `ma_nhom_byt`:string?, `ma_tu_dong_bhyt`:string?, `phong_thuc_hien_id`:integer?, `thoi_gian_tra_ket_qua_phut`:integer?, `huong_dan_chuan_bi`:string?, `is_active`:boolean?} | 200 → data: `ServiceItemAdminResponse?` | 401/403/404/409/422 |

## Admin Integration

| Method | Endpoint | Guard (role) | Params | Request body | Success | Lỗi có thể |
|---|---|---|---|---|---|---|
| GET | `/admin/integration/e-prescriptions/status` | require_admin | - | - | 200 → data: `-` | 401/403 |
| GET | `/admin/integration/prescriptions/queue` | require_admin | status(q), limit(q), offset(q) | - | 200 → data: `-` | 401/403/422 |
| GET | `/admin/integration/prescriptions/{prescription_id}/status` | require_admin | prescription_id*(p) | - | 200 → data: `-` | 401/403/404/422 |
| POST | `/admin/integration/prescriptions/{prescription_id}/sync` | require_admin | prescription_id*(p) | - | 200 → data: `-` | 401/403/404/409/422 |
| GET | `/admin/integration/queue` | require_admin | status(q), limit(q), offset(q) | - | 200 → data: `-` | 401/403/422 |
| GET | `/admin/integration/status` | require_admin | - | - | 200 → data: `-` | 401/403 |

## Admin Staff

| Method | Endpoint | Guard (role) | Params | Request body | Success | Lỗi có thể |
|---|---|---|---|---|---|---|
| GET | `/admin/staff/doctor-leaves` | _require_staff_or_admin | doctor_id(q), trang_thai(q) | - | 200 → data: `DoctorLeaveResponse[]?` | 401/403/422 |
| POST | `/admin/staff/doctor-leaves` | _require_staff_or_admin | - | **DoctorLeaveCreateRequest** {`bac_si_id`*:integer, `loai_nghi`:enum(NGHI_PHEP,NGHI_DOT_XUAT), `tu_ngay`*:date, `den_ngay`*:date, `ca_lam_viec`:enum(sang,chieu)?, `ly_do`*:string} | 201 → data: `DoctorLeaveResponse?` | 401/403/409/422 |
| POST | `/admin/staff/doctor-leaves/{leave_id}/approve` | _require_admin | leave_id*(p) | **DoctorLeaveApproveRequest** {`hanh_dong`:enum(DA_DUYET,TU_CHOI), `ghi_chu`:string?} | 200 → data: `DoctorLeaveResponse?` | 401/403/404/409/422 |
| GET | `/admin/staff/doctors` | _require_admin | - | - | 200 → data: `DoctorAdminResponse[]?` | 401/403 |
| POST | `/admin/staff/doctors` | _require_admin | - | **DoctorAdminCreateRequest** {`ho_ten`*:string, `email`*:string, `so_dien_thoai`*:string, `mat_khau`*:string, `chuyen_khoa_id`*:integer, `phong_kham_id`:integer?, `hoc_vi`:string, `chung_chi_hanh_nghe`*:string, `ngay_cap`:date?, `ngay_het_han`:date?, `pham_vi_chuyen_mon`:string[], `trang_thai_giay_phep`:enum(ACTIVE,EXPIRING_SOON,EXPIRED,SUSPENDED), `nam_kinh_nghiem`:integer, `gia_kham_mac_dinh`:number …(+1)} | 201 → data: `DoctorAdminResponse?` | 401/403/409/422 |
| PUT | `/admin/staff/doctors/{doctor_id}` | _require_admin | doctor_id*(p) | **DoctorAdminUpdateRequest** {`ho_ten`:string?, `so_dien_thoai`:string?, `hoc_vi`:string?, `chuyen_khoa_id`:integer?, `phong_kham_id`:integer?, `nam_kinh_nghiem`:integer?, `gia_kham_mac_dinh`:number?, `mo_ta_chuyen_sau`:string?, `is_active`:boolean?, `chung_chi_hanh_nghe`:string?, `ngay_cap`:date?, `ngay_het_han`:date?, `pham_vi_chuyen_mon`:string[]?, `trang_thai_giay_phep`:enum(ACTIVE,EXPIRING_SOON,EXPIRED,SUSPENDED)?} | 200 → data: `DoctorAdminResponse?` | 401/403/404/409/422 |
| GET | `/admin/staff/roles` | _require_admin | - | - | 200 → data: `-` | 401/403 |
| PUT | `/admin/staff/roles` | _require_admin | - | object | 200 → data: `-` | 401/403/409/422 |
| GET | `/admin/staff/shifts` | _require_staff_or_admin | query_date(q), doctor_id(q) | - | 200 → data: `ShiftResponse[]?` | 401/403/422 |
| POST | `/admin/staff/shifts` | _require_admin | - | **ShiftCreateRequest** {`bac_si_id`*:integer, `phong_kham_id`:integer?, `ngay_lam_viec`*:date, `ca_lam_viec`:enum(sang,chieu), `gio_bat_dau`:string?, `gio_ket_thuc`:string?, `gioi_han_ca_kham`:integer, `han_muc_dat_truoc`:integer?, `han_muc_vang_lai`:integer?} | 201 → data: `ShiftResponse?` | 401/403/409/422 |
| PUT | `/admin/staff/shifts/{shift_id}` | _require_admin | shift_id*(p) | **ShiftUpdateRequest** {`phong_kham_id`:integer?, `gio_bat_dau`:string?, `gio_ket_thuc`:string?, `gioi_han_ca_kham`:integer?, `han_muc_dat_truoc`:integer?, `han_muc_vang_lai`:integer?, `is_active`:boolean?, `ghi_chu_nghi`:string?} | 200 → data: `ShiftResponse?` | 401/403/404/409/422 |
| GET | `/admin/staff/staff` | _require_admin | - | - | 200 → data: `-` | 401/403 |
| PUT | `/admin/staff/staff` | _require_admin | - | object | 200 → data: `-` | 401/403/409/422 |

## Compliance & Credentialing (INT-05)

| Method | Endpoint | Guard (role) | Params | Request body | Success | Lỗi có thể |
|---|---|---|---|---|---|---|
| GET | `/compliance/alerts/expiring-licenses` | _require_staff | - | - | 200 → data: `LicenseExpiryAlertResponse?` | 401/403 |
| POST | `/compliance/audit/log` | auth | - | **HealthDataAccessLogCreate** {`patient_id`*:integer, `action`*:string, `resource_type`*:string, `resource_id`:integer?, `purpose`*:string} | 201 → data: `HealthDataAccessLogResponse?` | 401/409/422 |
| GET | `/compliance/audit/patients/{patient_id}` | auth | patient_id*(p), skip(q), limit(q) | - | 200 → data: `HealthDataAccessLogResponse[]?` | 401/404/422 |
| GET | `/compliance/dashboard` | _require_admin | - | - | 200 → data: `ComplianceDashboardResponse?` | 401/403 |
| GET | `/compliance/doctors/{doctor_id}/license` | _require_staff | doctor_id*(p) | - | 200 → data: `DoctorLicenseResponse?` | 401/403/404/422 |
| PUT | `/compliance/doctors/{doctor_id}/license` | _require_admin | doctor_id*(p) | **DoctorLicenseUpdateRequest** {`ngay_cap`:date-time?, `ngay_het_han`:date-time?, `pham_vi_chuyen_mon`:string[]?, `trang_thai_giay_phep`:string?, `tep_dinh_kem_url`:string?} | 200 → data: `DoctorLicenseResponse?` | 401/403/404/409/422 |
| GET | `/compliance/doctors/{doctor_id}/license/history` | _require_staff | doctor_id*(p) | - | 200 → data: `LicenseAuditHistoryResponse[]?` | 401/403/404/422 |
| POST | `/compliance/doctors/{doctor_id}/license/status` | _require_admin | doctor_id*(p) | **DoctorLicenseStatusUpdateRequest** {`trang_thai_moi`*:string, `ly_do`*:string, `ngay_hieu_luc`:date-time?, `ghi_chu`:string?} | 200 → data: `DoctorLicenseResponse?` | 401/403/404/409/422 |
| GET | `/compliance/facility-licenses` | _require_staff | skip(q), limit(q) | - | 200 → data: `FacilityLicenseResponse[]?` | 401/403/422 |
| POST | `/compliance/facility-licenses` | _require_admin | - | **FacilityLicenseCreateRequest** {`so_giay_phep`*:string, `ten_co_so`*:string, `ngay_cap`*:date-time, `ngay_het_han`:date-time?, `pham_vi_hoat_dong`:string?, `trang_thai`:string?, `tep_dinh_kem_url`:string?, `ghi_chu`:string?} | 201 → data: `FacilityLicenseResponse?` | 401/403/409/422 |
| DELETE | `/compliance/facility-licenses/{license_id}` | _require_admin | license_id*(p) | - | 200 → data: `object?` | 401/403/404/409/422 |
| GET | `/compliance/facility-licenses/{license_id}` | _require_staff | license_id*(p) | - | 200 → data: `FacilityLicenseResponse?` | 401/403/404/422 |
| PUT | `/compliance/facility-licenses/{license_id}` | _require_admin | license_id*(p) | **FacilityLicenseUpdateRequest** {`ten_co_so`:string?, `ngay_cap`:date-time?, `ngay_het_han`:date-time?, `pham_vi_hoat_dong`:string?, `trang_thai`:string?, `tep_dinh_kem_url`:string?, `ghi_chu`:string?} | 200 → data: `FacilityLicenseResponse?` | 401/403/404/409/422 |
| GET | `/compliance/gateway-ping` | _require_staff | - | - | 200 → data: `object?` | 401/403 |
| GET | `/compliance/hssk-records` | auth | limit(q) | - | 200 → data: `object[]?` | 401/422 |
| GET | `/compliance/prescriptions` | auth | status(q), q(q), limit(q) | - | 200 → data: `object?` | 401/422 |
| POST | `/compliance/prescriptions/sync-all` | _require_admin | - | - | 200 → data: `object?` | 401/403/409 |
| POST | `/compliance/prescriptions/{prescription_id}/sync` | auth | prescription_id*(p) | - | 200 → data: `object?` | 401/404/409/422 |
| GET | `/compliance/reports/export` | _require_admin | format(q) | - | 200 → data: `-` | 401/403/422 |

## Health Check

| Method | Endpoint | Guard (role) | Params | Request body | Success | Lỗi có thể |
|---|---|---|---|---|---|---|
| GET | `/` | public | - | - | 200 → data: `-` |  |
| GET | `/health` | public | - | - | 200 → data: `object?` |  |

## Khác

| Method | Endpoint | Guard (role) | Params | Request body | Success | Lỗi có thể |
|---|---|---|---|---|---|---|
| POST | `/webhook/sepay` | public (webhook: token header) | authorization(h) | **SepayWebhookPayload** {`id`:integer?, `gateway`:string?, `transactionDate`:string?, `accountNumber`:string?, `code`:string?, `content`:string?, `transferType`:string?, `transferAmount`:number/string?, `accumulated`:number/string?, `subAccount`:string?, `referenceCode`:string?, `description`:string?} | 200 → data: `SepayWebhookResponse?` | 409/422 |

## Schedules & Leaves

| Method | Endpoint | Guard (role) | Params | Request body | Success | Lỗi có thể |
|---|---|---|---|---|---|---|
| GET | `/schedules/leaves` | _require_staff | doctor_id(q), trang_thai(q) | - | 200 → data: `DoctorLeaveResponse[]?` | 401/403/422 |
| POST | `/schedules/leaves` | _require_staff | - | **DoctorLeaveCreateRequest** {`bac_si_id`*:integer, `loai_nghi`:enum(NGHI_PHEP,NGHI_DOT_XUAT), `tu_ngay`*:date, `den_ngay`*:date, `ca_lam_viec`:enum(sang,chieu)?, `ly_do`*:string} | 201 → data: `DoctorLeaveResponse?` | 401/403/409/422 |
| DELETE | `/schedules/leaves/{leave_id}` | _require_admin | leave_id*(p) | - | 200 → data: `null` | 401/403/404/409/422 |
| GET | `/schedules/leaves/{leave_id}/affected-bookings` | _require_admin_or_reception | leave_id*(p) | - | 200 → data: `AffectedBookingItem[]?` | 401/403/404/422 |
| POST | `/schedules/leaves/{leave_id}/approve` | _require_admin | leave_id*(p) | **DoctorLeaveApproveRequest** {`hanh_dong`:enum(DA_DUYET,TU_CHOI), `ghi_chu`:string?} | 200 → data: `DoctorLeaveResponse?` | 401/403/404/409/422 |
| POST | `/schedules/leaves/{leave_id}/cancel` | _require_admin | leave_id*(p) | - | 200 → data: `DoctorLeaveResponse?` | 401/403/404/409/422 |

## Staff portal

| Method | Endpoint | Guard (role) | Params | Request body | Success | Lỗi có thể |
|---|---|---|---|---|---|---|
| GET | `/staff/bootstrap` | roles([role for role in VaiTroEnum if role != BENH_NHAN]) | - | - | 200 → data: `object?` | 401/403 |
| PUT | `/staff/collections/{collection_key}` | roles([role for role in VaiTroEnum if role != BENH_NHAN]) | collection_key*(p) | **StaffCollectionUpdate** {`items`*:object[], `auditEntry`:object?} | 200 → data: `object?` | 401/403/404/409/422 |

