# Dashboard Phân tích Lâm sàng & Điều hành (`/analytics`)

`AnalyticsPage.jsx` hiển thị bảng điều khiển thống kê y khoa và vận hành cơ sở y tế theo thời gian thực từ `GET /api/v1/analytics/overview` (`BEGIN TRANSACTION READ ONLY`):

- **Biểu đồ SVG thuần không thư viện ngoài:** Biểu đồ vòng Donut phân bố `CAP / MAN / TUY_CHINH` và thể bệnh `CSU / CIndU`, biểu đồ thanh ngang phân bố dải điểm tham chiếu `UAS7` (`P07`) và bậc thang điều trị EAACI 4 bước (`chitietdonthuoc.ma_ke_hoach_dieu_tri`). Màu nhóm bệnh án theo token CAP/MAN, xanh thương hiệu cho hồ sơ tùy chỉnh và các thanh tổng hợp. Dải mức độ vẫn phân biệt theo nhãn và màu cảnh báo.
- **Tách bạch quyền & bảo mật PII:** Nhánh `clinical_cohort` chỉ hiển thị số liệu trên hồ sơ bác sĩ đang phụ trách (tuân thủ `P08` cho chu kỳ nhật ký UAS7); nhánh `branch_operations` chỉ hiển thị số đếm tổng hợp cấp chi nhánh/khoa/phòng, thời gian trả kết quả CLS và tỷ lệ khớp gợi ý phân loại `medrec02` (`v_doi_chieu_phan_loai`).
- Hỗ trợ làm mới trực tiếp và in báo cáo khổ A4 (`window.print()`).
