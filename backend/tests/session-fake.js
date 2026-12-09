// Test double for the session SQL functions (phiendangnhap/refreshtoken). Wrap any fake pool with withSessions()
// so login/authentication in unrelated tests keep working; session behaviour itself is tested in sessions.test.js.
function sessionResult(sql) {
  if (/fn_tao_phien_dang_nhap/.test(sql)) return { rows: [{ session_id: '501' }] };
  if (/fn_phien_con_hieu_luc/.test(sql)) return { rows: [{ active: true }] };
  if (/fn_thu_hoi_phien/.test(sql)) return { rows: [{ revoked: true }] };
  return null;
}

function withSessions(pool) {
  if (!pool) return pool;
  return new Proxy(pool, {
    get(target, key) {
      if (key === 'query') return (sql, ...rest) => sessionResult(String(sql?.text ?? sql)) ?? target.query(sql, ...rest);
      const value = target[key];
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

module.exports = { withSessions, sessionResult };
