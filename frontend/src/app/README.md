# App

`App.jsx` lắp BrowserRouter/SessionProvider, tách chunk các màn hình nghiệp vụ bằng `React.lazy` + `Suspense`, và tổ chức hai workspace. Public `/login`, `/register`, `/system`; staff `/patients` (new/first-contact/detail), `/medical-records` (detail/visit), `/facilities`, `/drugs`, `/profile`, `/admin`; patient `/portal` (records/detail/uas/profile).

Guard dựa session/subtype: patient-only về portal, staff-only không vào portal; dual identity có nút chuyển khu vực. Sidebar nhân viên và cổng bệnh nhân phân nhóm điều hướng trực quan kèm SVG icons, tự thu thành thanh Topbar kèm nút mở/đóng ngăn menu trên thiết bị di động (`≤ 820px`). Có skip link, 404 và đăng xuất thu hồi phiên trên máy chủ. Guard chỉ phục vụ UX; backend vẫn kiểm tra capability/resource scope. Tests session/render và browser opt-in.
