// Fixed CAP/MAN forms; field types match verified PostgreSQL writable columns.
export const editorFields = {
  "hosobenhan": {
    "ngay_bat_dau_dieu_tri_ngoai_tru": {
      "type": "date",
      "label": "Bắt đầu điều trị ngoại trú"
    },
    "ngay_ket_thuc_dieu_tri_ngoai_tru": {
      "type": "date",
      "label": "Kết thúc điều trị ngoại trú"
    },
    "chan_doan_tuyen_truoc": {
      "type": "text",
      "label": "Chẩn đoán tuyến trước"
    },
    "chan_doan_ban_dau_phong_kham": {
      "type": "text",
      "label": "Chẩn đoán ban đầu phòng khám"
    },
    "ket_qua_dieu_tri_bao_hiem": {
      "type": "text",
      "options": [
        "Khoi benh",
        "Do",
        "Khong do",
        "Nang hon",
        "Chet",
        "Bien chung"
      ],
      "label": "Kết quả điều trị bảo hiểm"
    },
    "thoi_gian_khoi_phat_tuan": {
      "type": "decimal",
      "precision": 12,
      "scale": 2,
      "label": "Thời gian khởi phát (tuần)",
      "minimum": "0"
    },
    "tien_su_gia_dinh": {
      "type": "text",
      "options": [
        "Co",
        "Khong",
        "Khong ro"
      ],
      "label": "Tiền sử gia đình"
    },
    "tien_su_gia_dinh_ghi_ro": {
      "type": "text",
      "label": "Chi tiết tiền sử gia đình"
    },
    "da_dieu_tri_truoc_kham": {
      "type": "boolean",
      "label": "Đã điều trị trước khám"
    }
  },
  "benhanmaydaycap": {
    "nhap_vien": {
      "type": "boolean",
      "label": "Nhập viện"
    },
    "cd_soc_phan_ve": {
      "type": "boolean",
      "label": "Chẩn đoán sốc phản vệ đã ghi nhận"
    },
    "cd_phan_ve": {
      "type": "boolean",
      "label": "Chẩn đoán phản vệ đã ghi nhận"
    },
    "cd_may_day_cap_nang": {
      "type": "boolean",
      "label": "Chẩn đoán mề đay cấp nặng đã ghi nhận"
    },
    "cd_may_day_cap_thong_thuong": {
      "type": "boolean",
      "label": "Chẩn đoán mề đay cấp thông thường đã ghi nhận"
    },
    "tien_su_benh_nen_da": {
      "type": "text",
      "label": "Tiền sử bệnh nền da liễu"
    },
    "tien_su_benh_nen_ho_hap": {
      "type": "text",
      "label": "Tiền sử bệnh nền hô hấp"
    },
    "tien_su_benh_nen_tuan_hoan": {
      "type": "text",
      "label": "Tiền sử bệnh nền tuần hoàn"
    },
    "tien_su_benh_tim_mach_ghi_ro": {
      "type": "text",
      "label": "Chi tiết bệnh tim mạch"
    },
    "tien_su_benh_tieu_hoa_man_tinh_ghi_ro": {
      "type": "text",
      "label": "Chi tiết bệnh tiêu hóa mạn tính"
    },
    "tien_su_benh_nen_tieu_hoa": {
      "type": "text",
      "label": "Tiền sử bệnh nền tiêu hóa"
    },
    "nhom_yeu_to_nghi_ngo": {
      "type": "text",
      "label": "Nhóm yếu tố nghi ngờ khởi phát"
    },
    "co_nghi_ngo_dot_nay": {
      "type": "boolean",
      "label": "Có nghi ngờ yếu tố khởi phát đợt này"
    },
    "ten_yeu_to_nghi_ngo": {
      "type": "text",
      "label": "Tên yếu tố nghi ngờ"
    },
    "loai_tien_su": {
      "type": "text",
      "label": "Phân loại tiền sử phản ứng"
    },
    "da_tung_phan_ung_truoc_day": {
      "type": "boolean",
      "label": "Đã từng phản ứng trước đây"
    },
    "thoi_gian_tiep_xuc_den_khoi_phat": {
      "type": "interval",
      "label": "Thời gian từ tiếp xúc đến khởi phát"
    },
    "thoi_gian_keo_dai_tb": {
      "type": "interval",
      "label": "Thời gian kéo dài trung bình"
    },
    "dot_gan_nhat_cach": {
      "type": "interval",
      "label": "Khoảng cách từ đợt gần nhất"
    },
    "tien_su_phan_ve_ghi_ro": {
      "type": "text",
      "label": "Chi tiết tiền sử phản vệ"
    },
    "tien_su_di_ung_ghi_ro": {
      "type": "text",
      "label": "Chi tiết tiền sử dị ứng"
    },
    "da_dieu_tri_benh_dot_nay": {
      "type": "boolean",
      "label": "Đã điều trị bệnh trong đợt này"
    },
    "tuoi_lan_dau_bi_benh": {
      "type": "integer",
      "min": 0,
      "max": 2147483647,
      "label": "Tuổi lần đầu mắc bệnh"
    },
    "so_lan_may_day_cap_truoc": {
      "type": "integer",
      "min": 0,
      "max": 2147483647,
      "label": "Số lần mắc mề đay cấp trước đây"
    },
    "benh_phu": {
      "type": "text",
      "label": "Bệnh kèm theo (bệnh phụ)"
    }
  },
  "benhanmaydayman": {
    "chan_doan_chinh": {
      "type": "text",
      "options": [
        "CSU",
        "CIndU",
        "CSU + CIndU",
        "Phu mach don thuan"
      ],
      "label": "Chẩn đoán chính đã ghi nhận"
    },
    "phan_nhom_csu": {
      "type": "text",
      "options": [
        "CSU Type I",
        "CSU Type IIb",
        "Chong lap Type I + Type IIb",
        "Khong xac dinh"
      ],
      "label": "Phân nhóm cơ chế CSU"
    },
    "chung_da_ve_noi": {
      "type": "boolean",
      "label": "Chứng da vẽ nổi có triệu chứng"
    },
    "may_day_cholinergic": {
      "type": "boolean",
      "label": "Mày đay Cholinergic"
    },
    "may_day_do_lanh": {
      "type": "boolean",
      "label": "Mày đay do lạnh"
    },
    "may_day_adrenergic": {
      "type": "boolean",
      "label": "Mày đay Adrenergic"
    },
    "may_day_do_nuoc": {
      "type": "boolean",
      "label": "Mày đay do nước"
    },
    "may_day_do_anh_sang": {
      "type": "boolean",
      "label": "Mày đay do ánh sáng"
    },
    "may_day_cam_ung_khac": {
      "type": "boolean",
      "label": "Mày đay cảm ứng khác"
    },
    "may_day_cam_ung_khac_ghi_ro": {
      "type": "text",
      "label": "Chi tiết mày đay cảm ứng khác"
    },
    "bieu_hien_qua_trinh_benh": {
      "type": "text",
      "options": [
        "Chi san phu",
        "Chi phu mach",
        "San phu + phu mach"
      ],
      "label": "Biểu hiện trong quá trình bệnh"
    }
  },
  "phienkham": {
    "loai_phien_kham": {
      "type": "text",
      "label": "Phân loại phiên khám"
    },
    "luu_huyet_thanh": {
      "type": "boolean",
      "label": "Lưu huyết thanh"
    },
    "sot": {
      "type": "boolean",
      "label": "Sốt"
    },
    "sot_nhiet_do_c": {
      "type": "decimal",
      "precision": 4,
      "scale": 1,
      "label": "Nhiệt độ khi sốt (°C)",
      "positive": true
    },
    "ngay_hen_tai_kham": {
      "type": "date",
      "label": "Ngày hẹn tái khám"
    },
    "tom_tat_buoi_kham": {
      "type": "text",
      "label": "Tóm tắt buổi khám"
    },
    "huong_xu_tri_lan_sau": {
      "type": "text",
      "label": "Hướng xử trí lần sau"
    },
    "dan_do": {
      "type": "text",
      "label": "Dặn dò"
    }
  },
  "phienkhamcap": {
    "trieu_chung_da": {
      "type": "text",
      "label": "Triệu chứng da – niêm mạc"
    },
    "trieu_chung_ho_hap": {
      "type": "text",
      "label": "Triệu chứng hô hấp"
    },
    "so_voi_thuong_ngay_ho_hap": {
      "type": "text",
      "label": "Hô hấp so với thường ngày"
    },
    "trieu_chung_tuan_hoan": {
      "type": "text",
      "label": "Triệu chứng tuần hoàn"
    },
    "so_voi_thuong_ngay_tuan_hoan": {
      "type": "text",
      "label": "Tuần hoàn so với thường ngày"
    },
    "trieu_chung_tieu_hoa": {
      "type": "text",
      "label": "Triệu chứng tiêu hóa"
    },
    "so_voi_thuong_ngay_tieu_hoa": {
      "type": "text",
      "label": "Tiêu hóa so với thường ngày"
    },
    "co_san_phu": {
      "type": "boolean",
      "label": "Có sẩn phù"
    },
    "co_anh_san_phu": {
      "type": "boolean",
      "label": "Có ảnh chụp sẩn phù"
    },
    "so_lan_non": {
      "type": "integer",
      "min": 0,
      "max": 2147483647,
      "label": "Số lần nôn"
    }
  },
  "phienkhamman": {
    "hien_tai_co_san_phu": {
      "type": "boolean",
      "label": "Hiện tại đang có sẩn phù"
    },
    "uu_the_ngau_nhien": {
      "type": "boolean",
      "label": "Ưu thế xuất hiện ngẫu nhiên"
    },
    "vi_tri_san_phu": {
      "type": "text",
      "label": "Vị trí sẩn phù"
    },
    "yeu_to_lam_nang_sa_phu": {
      "type": "text",
      "label": "Yếu tố làm nặng sẩn phù"
    },
    "hoan_canh_xuat_hien_san_phu": {
      "type": "text",
      "label": "Hoàn cảnh xuất hiện sẩn phù"
    },
    "trong_dot_co_phu_mach": {
      "type": "boolean",
      "label": "Trong đợt có phù mạch"
    },
    "hien_tai_co_phu_mach": {
      "type": "boolean",
      "label": "Hiện tại đang có phù mạch"
    },
    "so_lan_phu_mach_dot_nay": {
      "type": "integer",
      "min": 0,
      "max": 2147483647,
      "label": "Số lần phù mạch đợt này"
    },
    "hoan_canh_xuat_hien_phu_mach": {
      "type": "text",
      "label": "Hoàn cảnh xuất hiện phù mạch"
    },
    "so_lan_phu_mach_nang_phai_nhap_vien": {
      "type": "integer",
      "min": 0,
      "max": 2147483647,
      "label": "Số lần phù mạch nặng phải nhập viện"
    },
    "thoi_gian_ton_tai_phu_mach_co_dung_thuoc": {
      "type": "text",
      "label": "Thời gian tồn tại phù mạch khi có dùng thuốc"
    },
    "thoi_gian_ton_tai_phu_mach_khong_dung_thuoc": {
      "type": "text",
      "label": "Thời gian tồn tại phù mạch khi không dùng thuốc"
    },
    "ben_phu_mach": {
      "type": "text",
      "label": "Tính chất đối xứng / bên phù mạch"
    },
    "thoi_gian_ngau_nhien_tuan": {
      "type": "decimal",
      "precision": 12,
      "scale": 2,
      "label": "Số ngày/tuần xuất hiện ngẫu nhiên",
      "minimum": "0"
    },
    "uu_the_kich_thich": {
      "type": "boolean",
      "label": "Ưu thế xuất hiện sau kích thích"
    },
    "thoi_gian_kich_thich_tuan": {
      "type": "decimal",
      "precision": 12,
      "scale": 2,
      "label": "Số ngày/tuần xuất hiện sau kích thích",
      "minimum": "0"
    },
    "uu_the_tuong_duong": {
      "type": "boolean",
      "label": "Ngẫu nhiên và kích thích tương đương"
    },
    "uu_the_khong_ro": {
      "type": "boolean",
      "label": "Chưa rõ ưu thế khởi phát"
    },
    "thu_tu_xuat_hien_so_voi_san_phu": {
      "type": "text",
      "label": "Thứ tự xuất hiện so với sẩn phù"
    },
    "phu_mach_1_tuan_gan_day": {
      "type": "boolean",
      "label": "Có phù mạch trong 1 tuần gần đây"
    },
    "chan_doan_tai_kham": {
      "type": "text",
      "label": "Chẩn đoán phiên khám / tái khám"
    },
    "khoang_cach_xuat_hien": {
      "type": "text",
      "label": "Tần suất / khoảng cách xuất hiện"
    },
    "phu_mi_mat": {
      "type": "boolean",
      "label": "Phù mi mắt"
    },
    "phu_luoi": {
      "type": "boolean",
      "label": "Phù lưỡi"
    },
    "phu_moi": {
      "type": "boolean",
      "label": "Phù môi"
    },
    "phu_vung_mat_khac": {
      "type": "boolean",
      "label": "Phù vùng mặt khác"
    },
    "phu_thanh_quan": {
      "type": "boolean",
      "label": "Phù thanh quản (nguy cơ tắc nghẽn đường thở)"
    },
    "phu_ban_chan": {
      "type": "boolean",
      "label": "Phù bàn chân"
    },
    "phu_sinh_duc": {
      "type": "boolean",
      "label": "Phù bộ phận sinh dục"
    },
    "phu_vi_tri_khac": {
      "type": "boolean",
      "label": "Phù vị trí khác"
    },
    "phu_vi_tri_khac_ghi_ro": {
      "type": "text",
      "label": "Chi tiết vị trí phù khác"
    },
    "phu_ban_tay": {
      "type": "boolean",
      "label": "Phù bàn tay"
    }
  },
  "tiensubanthan": {
    "tien_su_co_dia": {
      "type": "boolean",
      "label": "Tiền sử bệnh lý cơ địa (viêm mũi dị ứng, hen, viêm da cơ địa)"
    },
    "tien_su_co_dia_ghi_ro": {
      "type": "text",
      "label": "Chi tiết tiền sử cơ địa"
    },
    "tien_su_tuyen_giap": {
      "type": "boolean",
      "label": "Tiền sử bệnh lý tuyến giáp"
    },
    "tien_su_tuyen_giap_ghi_ro": {
      "type": "text",
      "label": "Chi tiết tiền sử tuyến giáp"
    },
    "tien_su_tu_mien": {
      "type": "boolean",
      "label": "Tiền sử bệnh tự miễn"
    },
    "tien_su_tu_mien_ghi_ro": {
      "type": "text",
      "label": "Chi tiết bệnh tự miễn"
    },
    "tien_su_di_ung": {
      "type": "boolean",
      "label": "Tiền sử dị ứng thuốc / thức ăn / dị nguyên"
    },
    "tien_su_di_ung_ghi_ro": {
      "type": "text",
      "label": "Chi tiết tiền sử dị ứng"
    },
    "tien_su_phan_ve": {
      "type": "boolean",
      "label": "Tiền sử phản vệ / sốc phản vệ"
    },
    "tien_su_phan_ve_ghi_ro": {
      "type": "text",
      "label": "Chi tiết tiền sử phản vệ"
    },
    "tien_su_viem_nhiem_man": {
      "type": "boolean",
      "label": "Tiền sử ổ viêm nhiễm mạn tính (răng hàm mặt, tai mũi họng, HP dạ dày)"
    },
    "tien_su_viem_nhiem_man_ghi_ro": {
      "type": "text",
      "label": "Chi tiết viêm nhiễm mạn tính"
    },
    "tien_su_benh_khac": {
      "type": "boolean",
      "label": "Tiền sử bệnh nội ngoại khoa khác"
    },
    "tien_su_benh_khac_ghi_ro": {
      "type": "text",
      "label": "Chi tiết bệnh lý khác"
    }
  },
  "benhsucacdotbenhtruoc": {
    "tung_co_dot_tuong_tu": {
      "type": "boolean",
      "label": "Từng có đợt bệnh tương tự trước đây"
    },
    "tuoi_khoi_phat": {
      "type": "integer",
      "min": 0,
      "max": 32767,
      "label": "Tuổi khởi phát lần đầu"
    },
    "so_dot_truoc": {
      "type": "integer",
      "min": 0,
      "max": 2147483647,
      "label": "Số đợt bệnh trước đây"
    },
    "kieu_dien_bien": {
      "type": "text",
      "label": "Kiểu diễn biến qua các đợt"
    },
    "bieu_hien_dot_truoc": {
      "type": "text",
      "label": "Biểu hiện lâm sàng các đợt trước"
    },
    "da_tung_nhap_vien": {
      "type": "boolean",
      "label": "Đã từng phải nhập viện vì mề đay / phù mạch"
    },
    "so_lan_nhap_vien": {
      "type": "integer",
      "min": 0,
      "max": 2147483647,
      "label": "Số lần nhập viện"
    },
    "thoi_gian_tu_dot_gan_nhat": {
      "type": "decimal",
      "label": "Khoảng thời gian từ đợt gần nhất",
      "minimum": "0"
    },
    "dien_bien_cac_dot_truoc": {
      "type": "text",
      "label": "Chi tiết diễn biến và đáp ứng điều trị các đợt trước"
    }
  },
  "hoancanhkhoiphatdiung": {
    "thuc_an_nghi_ngo": {
      "type": "text",
      "label": "Thức ăn nghi ngờ gây khởi phát"
    },
    "thuc_an_thoi_gian": {
      "type": "decimal",
      "label": "Thời gian sau ăn đến khi khởi phát (giờ)",
      "minimum": "0"
    },
    "thuc_an_tung_bi": {
      "type": "boolean",
      "label": "Đã từng phản ứng với thức ăn này"
    },
    "thuc_an_loai_tien_su": {
      "type": "text",
      "label": "Loại phản ứng thức ăn trước đây"
    },
    "thuc_an_tien_su_ghi_ro": {
      "type": "text",
      "label": "Chi tiết tiền sử dị ứng thức ăn"
    },
    "thuoc_nghi_ngo": {
      "type": "text",
      "label": "Thuốc nghi ngờ gây khởi phát (NSAIDs, kháng sinh, ACEi…)"
    },
    "thuoc_thoi_gian": {
      "type": "decimal",
      "label": "Thời gian sau dùng thuốc đến khi khởi phát (giờ)",
      "minimum": "0"
    },
    "thuoc_tung_bi": {
      "type": "boolean",
      "label": "Đã từng phản ứng với thuốc này"
    },
    "thuoc_loai_tien_su": {
      "type": "text",
      "label": "Loại phản ứng thuốc trước đây"
    },
    "thuoc_tien_su_ghi_ro": {
      "type": "text",
      "label": "Chi tiết tiền sử dị ứng thuốc"
    },
    "con_trung_nghi_ngo": {
      "type": "text",
      "label": "Côn trùng đốt / tiếp xúc nghi ngờ"
    },
    "con_trung_thoi_gian": {
      "type": "decimal",
      "label": "Thời gian sau tiếp xúc côn trùng (giờ)",
      "minimum": "0"
    },
    "con_trung_tung_bi": {
      "type": "boolean",
      "label": "Đã từng phản ứng với côn trùng này"
    },
    "con_trung_loai_tien_su": {
      "type": "text",
      "label": "Loại phản ứng côn trùng trước đây"
    },
    "con_trung_tien_su_ghi_ro": {
      "type": "text",
      "label": "Chi tiết tiền sử phản ứng côn trùng"
    },
    "khac_nghi_ngo": {
      "type": "text",
      "label": "Yếu tố nghi ngờ khác"
    },
    "khac_thoi_gian": {
      "type": "decimal",
      "label": "Thời gian sau tiếp xúc yếu tố khác (giờ)",
      "minimum": "0"
    },
    "khac_tung_bi": {
      "type": "boolean",
      "label": "Đã từng phản ứng với yếu tố khác"
    },
    "khac_loai_tien_su": {
      "type": "text",
      "label": "Loại phản ứng yếu tố khác trước đây"
    },
    "khac_tien_su_ghi_ro": {
      "type": "text",
      "label": "Chi tiết tiền sử yếu tố khác"
    }
  },
  "tinhtrangnhiemtrung": {
    "ho_hap_ho": {
      "type": "boolean",
      "label": "Hô hấp: Ho"
    },
    "ho_hap_dau_hong": {
      "type": "boolean",
      "label": "Hô hấp: Đau họng"
    },
    "ho_hap_hat_hoi": {
      "type": "boolean",
      "label": "Hô hấp: Hắt hơi"
    },
    "ho_hap_so_mui": {
      "type": "boolean",
      "label": "Hô hấp: Sổ mũi"
    },
    "ho_hap_thoi_gian": {
      "type": "decimal",
      "label": "Thời gian triệu chứng hô hấp (ngày)",
      "minimum": "0"
    },
    "ho_hap_khoang_cach": {
      "type": "decimal",
      "label": "Khoảng cách đến đợt mề đay (ngày)",
      "minimum": "0"
    },
    "tiet_nieu_tieu_rat": {
      "type": "boolean",
      "label": "Tiết niệu: Tiểu rát"
    },
    "tiet_nieu_tieu_buot": {
      "type": "boolean",
      "label": "Tiết niệu: Tiểu buốt"
    },
    "tiet_nieu_thoi_gian": {
      "type": "decimal",
      "label": "Thời gian triệu chứng tiết niệu (ngày)",
      "minimum": "0"
    },
    "tiet_nieu_khoang_cach": {
      "type": "decimal",
      "label": "Khoảng cách tiết niệu đến đợt mề đay (ngày)",
      "minimum": "0"
    },
    "da_mun": {
      "type": "boolean",
      "label": "Nhiễm trùng da: Mụn mủ"
    },
    "da_nhot": {
      "type": "boolean",
      "label": "Nhiễm trùng da: Nhọt"
    },
    "da_thoi_gian": {
      "type": "decimal",
      "label": "Thời gian nhiễm trùng da (ngày)",
      "minimum": "0"
    },
    "da_khoang_cach": {
      "type": "decimal",
      "label": "Khoảng cách nhiễm trùng da đến đợt mề đay (ngày)",
      "minimum": "0"
    },
    "khac_ghi_ro": {
      "type": "text",
      "label": "Ổ nhiễm trùng khác (ghi rõ)"
    },
    "khac_thoi_gian": {
      "type": "decimal",
      "label": "Thời gian nhiễm trùng khác (ngày)",
      "minimum": "0"
    },
    "khac_khoang_cach": {
      "type": "decimal",
      "label": "Khoảng cách nhiễm trùng khác đến đợt mề đay (ngày)",
      "minimum": "0"
    }
  },
  "dauhieusinhton": {
    "thoi_diem": {
      "type": "timestamp",
      "label": "Thời điểm đo sinh hiệu"
    },
    "tri_giac": {
      "type": "text",
      "label": "Tình trạng tri giác"
    },
    "nhiet_do": {
      "type": "decimal",
      "label": "Nhiệt độ (°C)"
    },
    "spo2": {
      "type": "decimal",
      "label": "Độ bão hòa oxy ngoại vi SpO2 (%)",
      "minimum": "0",
      "maximum": "100"
    },
    "mach": {
      "type": "decimal",
      "label": "Mạch (lần/phút)",
      "minimum": "0"
    },
    "huyet_ap_tam_thu": {
      "type": "decimal",
      "label": "Huyết áp tâm thu (mmHg)",
      "minimum": "0"
    },
    "huyet_ap_tam_truong": {
      "type": "decimal",
      "label": "Huyết áp tâm trương (mmHg)",
      "minimum": "0"
    },
    "nhip_tho": {
      "type": "decimal",
      "label": "Nhịp thở (lần/phút)",
      "minimum": "0"
    },
    "bat_thuong_co_quan_khac": {
      "type": "boolean",
      "label": "Có bất thường khám cơ quan khác"
    },
    "bat_thuong_co_quan_khac_ghi_ro": {
      "type": "text",
      "label": "Chi tiết khám cơ quan (tim, phổi, bụng, tai mũi họng…)"
    }
  },
  "chitiettonthuongcaptinh": {
    "dang_ton_thuong": {
      "type": "text",
      "label": "Hình thái tổn thương da cấp tính"
    },
    "dang_ton_thuong_khac": {
      "type": "text",
      "label": "Hình thái tổn thương khác (ghi rõ)"
    },
    "kich_thuoc_max_mm": {
      "type": "decimal",
      "label": "Kích thước sẩn phù tối đa (mm)",
      "minimum": "0"
    },
    "kich_thuoc_min_mm": {
      "type": "decimal",
      "label": "Kích thước sẩn phù tối thiểu (mm)",
      "minimum": "0"
    },
    "kich_thuoc_dong_deu_mm": {
      "type": "decimal",
      "label": "Kích thước sẩn phù đồng đều (mm)",
      "minimum": "0"
    },
    "loai_kich_thuoc": {
      "type": "text",
      "label": "Tính chất phân bố kích thước"
    },
    "thoi_gian_ton_tai_tb": {
      "type": "decimal",
      "label": "Thời gian tồn tại trung bình mỗi nốt sẩn (giờ)",
      "minimum": "0"
    },
    "dien_bien": {
      "type": "text",
      "label": "Diễn biến tổn thương cấp tính"
    },
    "so_luong_san_phu": {
      "type": "integer",
      "min": 0,
      "max": 2147483647,
      "label": "Ước tính số lượng nốt sẩn phù"
    },
    "phu_mach_ben": {
      "type": "boolean",
      "label": "Kèm phù mạch"
    },
    "vi_tri": {
      "type": "text",
      "label": "Vị trí phân bố trên cơ thể"
    },
    "vi_tri_dac_biet_ghi_ro": {
      "type": "text",
      "label": "Vị trí đặc biệt (ghi rõ)"
    }
  },
  "chitiettonthuongsanphu": {
    "dang_ton_thuong": {
      "type": "text",
      "label": "Hình thái nốt sẩn phù"
    },
    "kich_thuoc": {
      "type": "decimal",
      "label": "Kích thước trung bình (mm)",
      "minimum": "0"
    },
    "thoi_gian_ton_tai": {
      "type": "decimal",
      "label": "Thời gian tồn tại mỗi nốt sẩn (giờ)",
      "minimum": "0"
    },
    "thoi_diem": {
      "type": "timestamp",
      "label": "Thời điểm ghi nhận tổn thương"
    },
    "tinh_trang_dung_thuoc": {
      "type": "text",
      "label": "Tình trạng dùng thuốc khi ghi nhận"
    },
    "so_luong": {
      "type": "integer",
      "min": 0,
      "max": 2147483647,
      "label": "Số lượng nốt sẩn phù"
    },
    "vi_tri": {
      "type": "text",
      "label": "Vị trí phân bố sẩn phù"
    }
  },
  "ketquacanlamsang": {
    "wbc": {
      "type": "decimal",
      "precision": 12,
      "scale": 4,
      "label": "WBC (G/L)",
      "minimum": "0"
    },
    "crp": {
      "type": "decimal",
      "precision": 12,
      "scale": 4,
      "label": "CRP (mg/L)",
      "minimum": "0"
    },
    "ige_toan_phan": {
      "type": "decimal",
      "precision": 12,
      "scale": 4,
      "label": "IgE toàn phần (IU/mL)",
      "minimum": "0"
    },
    "can_lam_sang_khac_ghi_chu": {
      "type": "text",
      "label": "Ghi chú cận lâm sàng khác"
    },
    "xet_nghiem_khac": {
      "type": "text",
      "label": "Xét nghiệm khác"
    },
    "thoi_diem_thuc_hien": {
      "type": "timestamp",
      "label": "Thời điểm thực hiện"
    }
  },
  "ketquacanlamsangcap": {
    "lym": {
      "type": "decimal",
      "precision": 12,
      "scale": 4,
      "label": "LYM (G/L)",
      "minimum": "0"
    },
    "neu": {
      "type": "decimal",
      "precision": 12,
      "scale": 4,
      "label": "NEU (G/L)",
      "minimum": "0"
    },
    "plt": {
      "type": "decimal",
      "precision": 12,
      "scale": 4,
      "label": "PLT (G/L)",
      "minimum": "0"
    },
    "tryptase_cap": {
      "type": "decimal",
      "precision": 12,
      "scale": 4,
      "label": "Tryptase cấp (ng/mL)",
      "minimum": "0"
    },
    "tryptase_nen": {
      "type": "decimal",
      "precision": 12,
      "scale": 4,
      "label": "Tryptase nền (ng/mL)",
      "minimum": "0"
    }
  },
  "ketquacanlamsangman": {
    "test_huyet_thanh_tu_than": {
      "type": "text",
      "maxLength": 12,
      "options": [
        "Duong tinh",
        "Am tinh",
        "Chua lam"
      ],
      "label": "Test huyết thanh tự thân (ASST)"
    },
    "ige_khang_tpo_ket_qua": {
      "type": "text",
      "maxLength": 12,
      "options": [
        "Duong tinh",
        "Am tinh",
        "Chua lam"
      ],
      "label": "Kết quả IgE kháng TPO"
    },
    "bat_ket_qua": {
      "type": "text",
      "maxLength": 12,
      "options": [
        "Duong tinh",
        "Am tinh",
        "Chua lam"
      ],
      "label": "Test hoạt hóa bạch cầu ái kiềm (BAT)"
    },
    "ige_khang_il24_ket_qua": {
      "type": "text",
      "maxLength": 12,
      "options": [
        "Duong tinh",
        "Am tinh",
        "Chua lam"
      ],
      "label": "Kết quả IgE kháng IL-24"
    },
    "asst_duong_kinh_mm": {
      "type": "decimal",
      "precision": 12,
      "scale": 4,
      "label": "Đường kính sẩn test ASST (mm)",
      "minimum": "0"
    },
    "eo": {
      "type": "decimal",
      "precision": 12,
      "scale": 4,
      "label": "Bạch cầu ưa acid · EO (G/L)",
      "minimum": "0"
    },
    "ba_bach_cau": {
      "type": "decimal",
      "precision": 12,
      "scale": 4,
      "label": "Bạch cầu ưa bazơ · BA (G/L)",
      "minimum": "0"
    },
    "anti_tpo": {
      "type": "decimal",
      "precision": 12,
      "scale": 4,
      "label": "Kháng thể Anti-TPO (IU/mL)",
      "minimum": "0"
    },
    "tsh": {
      "type": "decimal",
      "precision": 12,
      "scale": 4,
      "label": "Hormone TSH (micro-IU/mL)",
      "minimum": "0"
    },
    "ft4": {
      "type": "decimal",
      "precision": 12,
      "scale": 4,
      "label": "Hormone tuyến giáp FT4 (pmol/L)",
      "minimum": "0"
    },
    "ft3": {
      "type": "decimal",
      "precision": 12,
      "scale": 4,
      "label": "Hormone tuyến giáp FT3 (pmol/L)",
      "minimum": "0"
    },
    "mau_lang_2h": {
      "type": "decimal",
      "precision": 12,
      "scale": 4,
      "label": "Tốc độ máu lắng 2 giờ (mm)",
      "minimum": "0"
    },
    "mau_lang_1h": {
      "type": "decimal",
      "precision": 12,
      "scale": 4,
      "label": "Tốc độ máu lắng 1 giờ (mm)",
      "minimum": "0"
    },
    "ana_hep2": {
      "type": "text",
      "maxLength": 12,
      "options": [
        "Duong tinh",
        "Am tinh"
      ],
      "label": "Kháng thể kháng nhân ANA (HEp-2)"
    },
    "sieu_am_tuyen_giap": {
      "type": "text",
      "label": "Kết luận siêu âm tuyến giáp"
    }
  },
  "nguoi": {
    "ho_ten": {
      "type": "text",
      "maxLength": 150,
      "label": "Họ tên"
    },
    "so_dien_thoai": {
      "type": "text",
      "maxLength": 10,
      "label": "Số điện thoại"
    },
    "ngay_sinh": {
      "type": "date",
      "label": "Ngày sinh"
    },
    "gioi_tinh": {
      "type": "text",
      "options": [
        "Nam",
        "Nu"
      ],
      "label": "Giới tính"
    },
    "dia_chi_tinh_tp": {
      "type": "text",
      "maxLength": 100,
      "label": "Tỉnh/thành phố"
    },
    "dia_chi_xa_phuong": {
      "type": "text",
      "maxLength": 100,
      "label": "Xã/phường"
    },
    "dia_chi_so_nha_thon_pho": {
      "type": "text",
      "maxLength": 255,
      "label": "Số nhà/thôn/phố"
    }
  },
  "benhnhan": {
    "ma_his": {
      "type": "text",
      "maxLength": 50,
      "label": "Mã HIS"
    },
    "nghe_nghiep": {
      "type": "text",
      "maxLength": 40,
      "options": [
        "Cong nhan",
        "Nong dan",
        "Hoc sinh - Sinh vien",
        "Can bo cong chuc",
        "Khac"
      ],
      "label": "Nghề nghiệp"
    },
    "dan_toc": {
      "type": "text",
      "maxLength": 50,
      "label": "Dân tộc"
    },
    "bhyt_so_the": {
      "type": "text",
      "maxLength": 30,
      "label": "Số thẻ bảo hiểm y tế"
    },
    "bhyt_gia_tri_den": {
      "type": "date",
      "label": "Bảo hiểm có giá trị đến"
    },
    "nguoi_nha_ho_ten_dia_chi": {
      "type": "text",
      "label": "Họ tên/địa chỉ người nhà"
    },
    "nguoi_nha_so_dien_thoai": {
      "type": "text",
      "maxLength": 10,
      "label": "Điện thoại người nhà"
    }
  }
}
