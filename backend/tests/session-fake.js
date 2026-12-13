// Test double for the session SQL functions (phiendangnhap/refreshtoken). Wrap any fake pool with withSessions()
// so login/authentication in unrelated tests keep working; session behaviour itself is tested in sessions.test.js.
function sessionResult(sql) {
  if (/SELECT 1 FROM public\.taikhoan WHERE ma_tai_khoan = \$1 FOR UPDATE/.test(sql)) return { rows: [{}] };
  if (/fn_tao_phien_dang_nhap/.test(sql)) return { rows: [{ session_id: '501', revoked_others: 0 }] };
  if (/fn_phien_con_hieu_luc/.test(sql)) return { rows: [{ active: true }] };
  if (/fn_thu_hoi_phien/.test(sql)) return { rows: [{ revoked: true }] };
  return null;
}

function wrapQuery(queryFn) {
  return (sql, ...rest) => sessionResult(String(sql?.text ?? sql)) ?? queryFn(sql, ...rest);
}

function withSessions(pool) {
  if (!pool) return pool;
  return new Proxy(pool, {
    get(target, key) {
      if (key === 'query') return wrapQuery(target.query.bind(target));
      if (key === 'connect') {
        return async () => {
          let realClient = null;
          let pendingBegin = null;
          return {
            async query(sql, ...rest) {
              const text = String(sql?.text ?? sql);
              if (!realClient) {
                if (text === 'BEGIN') { pendingBegin = [sql, ...rest]; return { rows: [] }; }
                const hit = sessionResult(text);
                if (hit) return hit;
                if (text === 'COMMIT' || text === 'ROLLBACK') { pendingBegin = null; return { rows: [] }; }
                if (typeof target.connect !== 'function') return target.query(sql, ...rest);
                realClient = await target.connect();
                if (pendingBegin) { await realClient.query(...pendingBegin); pendingBegin = null; }
              }
              return sessionResult(text) ?? realClient.query(sql, ...rest);
            },
            release(...args) { return realClient?.release(...args); },
          };
        };
      }
      const value = target[key];
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

module.exports = { withSessions, sessionResult };
