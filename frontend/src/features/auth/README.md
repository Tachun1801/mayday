# Auth Web

LoginPage/SignupPage dùng `/login`, `/register`; ProfilePage dùng chung staff `/profile` và patient `/portal/profile`. SessionProvider giữ token và recovery store theo phiên đăng nhập trong memory (tạo store mới khi `signIn`, `dispose()` khi `signOut`/hết hạn/đổi tài khoản, giữ nguyên khi `updateUser`), timeout phiên và logout; session.js kiểm tra expiry/subtype/home route và helpers `allowedActions`/`hasAllowedAction`/`hasAllAllowedActions` (fail-closed khi thiếu `user_info.allowed_actions`), context.js re-export shared context.

Signup có password confirmation, không auto-login/claim OTP; network/5xx/malformed IDs khóa retry để tránh đăng ký trùng sau COMMIT. Đổi password yêu cầu đăng nhập lại. Logout thiết bị không thu hồi JWT server còn hạn tối đa 15 phút. Backend giữ authority về quyền/own profile; tests session-api/rendering/patient-portal và browser PATIENT.
