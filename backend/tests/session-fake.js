// Test double for the session SQL functions (phiendangnhap/refreshtoken). Wrap any fake pool with withSessions()
// so login/authentication in unrelated tests keep working; session behaviour itself is tested in sessions.test.js.
function sessionResult(sql, params, accountStates) {
  if (/FROM public\.taikhoan WHERE ma_tai_khoan = \$1 FOR UPDATE/.test(sql)) {
    const state = accountStates?.get(String(params?.[0]));
    return state ? { rows: [state] } : null;
  }
  if (/fn_tao_phien_dang_nhap/.test(sql)) return { rows: [{ session_id: '501', revoked_others: 0 }] };
  if (/fn_phien_con_hieu_luc/.test(sql)) return { rows: [{ active: true }] };
  if (/fn_thu_hoi_phien/.test(sql)) return { rows: [{ revoked: true }] };
  return null;
}

function rememberAccounts(result, accountStates) {
  if (accountStates && Array.isArray(result?.rows)) {
    for (const row of result.rows) {
      if (row && row.account_id != null && Object.hasOwn(row, 'password_hash')) {
        accountStates.set(String(row.account_id), { is_active: row.is_active, password_hash: row.password_hash });
      }
    }
  }
  return result;
}

function wrapQuery(queryFn, accountStates) {
  return async (sql, ...rest) => {
    const hit = sessionResult(String(sql?.text ?? sql), rest[0], accountStates);
    if (hit) return hit;
    return rememberAccounts(await queryFn(sql, ...rest), accountStates);
  };
}

function withSessions(pool) {
  if (!pool) return pool;
  const accountStates = new Map();
  return new Proxy(pool, {
    get(target, key) {
      if (key === 'query') return wrapQuery(target.query.bind(target), accountStates);
      if (key === 'connect') {
        return async () => {
          let realClient = null;
          let pendingBegin = null;
          return {
            async query(sql, ...rest) {
              const text = String(sql?.text ?? sql);
              if (!realClient) {
                if (text === 'BEGIN') { pendingBegin = [sql, ...rest]; return { rows: [] }; }
                const hit = sessionResult(text, rest[0], accountStates);
                if (hit) return hit;
                if (text === 'COMMIT' || text === 'ROLLBACK') { pendingBegin = null; return { rows: [] }; }
                if (typeof target.connect !== 'function') return rememberAccounts(await target.query(sql, ...rest), accountStates);
                realClient = await target.connect();
                if (pendingBegin) { await realClient.query(...pendingBegin); pendingBegin = null; }
              }
              const hit = sessionResult(text, rest[0], accountStates);
              if (hit) return hit;
              return rememberAccounts(await realClient.query(sql, ...rest), accountStates);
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
