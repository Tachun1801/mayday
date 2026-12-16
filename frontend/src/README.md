# Frontend source

`main.jsx` mount React và `index.css` nạp hệ thống Design System CSS module hóa từ `styles/`.

- [app/](app/README.md): router, layout phân nhóm và providers.
- [features/](features/README.md): màn hình/nghiệp vụ.
- [shared/](shared/README.md): HTTP, session context, hooks và UI dùng chung.
- [styles/](styles/README.md): CSS tokens, base controls, layout và component styles theo giao diện Clinical Precision.

Feature dùng public shared APIs; không SQL, secrets hoặc authorization quyết định ở client.
