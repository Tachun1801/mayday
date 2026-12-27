const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createE2eRuntime, VALID_PNG } = require('./helpers/e2e-runtime');

test.describe('E2E 05 — UAS7, Cycles, AAS, PROMs, Provocation Tests, Red-Flag Screenings, Lesions & Patient Portal', () => {
  let rt;

  test.before(async () => {
    rt = await createE2eRuntime();
  });

  test.after(async () => {
    await rt.close();
  });

  test('UAS7 Cycles, Daily Scores (0..3 boundaries, duplicate 5002, cycle summary) & Sheet UAS7 (/eligibility, /week)', async () => {
    const pat1 = await rt.loginAs('patient1');
    const doc1 = await rt.loginAs('doctor1');
    const doc2 = await rt.loginAs('doctor2');
    const today = rt.todayVn();

    // Eligibility check (patient only; staff rejected 403)
    assert.equal((await rt.request('GET', '/api/v1/uas7-scores/eligibility', { token: doc1.token })).status, 403);
    const elig = await rt.request('GET', '/api/v1/uas7-scores/eligibility', { token: pat1.token });
    assert.equal(elig.status, 200);
    assert.equal(elig.json.data.eligible, 'true');
    assert.equal(elig.json.data.medical_record_id, '100');

    // Create 7-day cycle (yesterday/tomorrow rejected 400; today succeeds 201; overlapping cycle rejected 409)
    const badCycleDate = await rt.request('POST', '/api/v1/medical-records/100/uas-cycles', {
      token: pat1.token,
      body: { ngay_bat_dau: '2020-01-01' },
    });
    assert.equal(badCycleDate.status, 400);

    const cyc = await rt.request('POST', '/api/v1/medical-records/100/uas-cycles', {
      token: pat1.token,
      body: { ngay_bat_dau: today },
    });
    assert.equal(cyc.status, 201);
    const cycleId = cyc.json.data.cycle_id;

    const dupCyc = await rt.request('POST', '/api/v1/medical-records/100/uas-cycles', {
      token: pat1.token,
      body: { ngay_bat_dau: today },
    });
    assert.equal(dupCyc.status, 409);

    // Daily UAS boundaries: -1 / 4 rejected 400; completed record 102 rejected 409
    assert.equal((await rt.request('POST', '/api/v1/uas/daily', {
      token: pat1.token,
      body: { ma_ho_so_man: '100', ngay_cham_diem: today, diem_san_phu_hss: -1, diem_ngua_iss: 2 },
    })).status, 400);
    assert.equal((await rt.request('POST', '/api/v1/uas/daily', {
      token: pat1.token,
      body: { ma_ho_so_man: '100', ngay_cham_diem: today, diem_san_phu_hss: 4, diem_ngua_iss: 2 },
    })).status, 400);
    assert.equal((await rt.request('POST', '/api/v1/uas/daily', {
      token: pat1.token,
      body: { ma_ho_so_man: '102', ngay_cham_diem: today, diem_san_phu_hss: 1, diem_ngua_iss: 1 },
    })).status, 409);

    // Valid daily UAS linked to cycle + medication status (HSS=2, ISS=3 -> total=5)
    const daily = await rt.request('POST', '/api/v1/uas/daily', {
      token: pat1.token,
      body: {
        ma_ho_so_man: '100',
        ngay_cham_diem: today,
        diem_san_phu_hss: 2,
        diem_ngua_iss: 3,
        ma_chu_ky: cycleId,
        trang_thai_dung_thuoc: 'DUNG_THUOC_DEU',
      },
    });
    assert.equal(daily.status, 201);
    assert.equal(daily.json.data.diem_uas_ngay, 5);
    assert.equal(daily.json.data.ngay_thu_may_trong_chu_ky, 1);

    // Duplicate same-day submission via Sheet route -> 409/1010 (internal 5002); note refused -> 400
    assert.equal((await rt.request('POST', '/api/v1/uas7-scores', {
      token: pat1.token,
      body: { medical_record_id: '100', score_date: today, iss7: '1', hss7: '1', note: 'forbidden' },
    })).status, 400);
    const dupDay = await rt.request('POST', '/api/v1/uas7-scores', {
      token: pat1.token,
      body: { medical_record_id: '100', score_date: today, iss7: '1', hss7: '1' },
    });
    assert.equal(dupDay.status, 409);
    assert.equal(dupDay.json.code, '1010');

    // Cycle summary + Sheet weekly read (assigned Doc 1 allowed, unassigned Doc 2 blocked 403/404)
    const summary = await rt.request('GET', `/api/v1/medical-records/100/uas-cycles/${cycleId}/summary`, { token: doc1.token });
    assert.equal(summary.status, 200);
    assert.equal(summary.json.data.tong_hss_hop_le, 2);
    assert.equal(summary.json.data.tong_iss_hop_le, 3);
    assert.equal(summary.json.data.tong_uas_hop_le, 5);
    assert.equal(summary.json.data.uas7_chinh_thuc_trong_ho_so, null); // only 1 of 7 days

    assert.equal((await rt.request('GET', '/api/v1/uas7-scores/week/6', { token: doc2.token })).status, 403);
    const week = await rt.request('GET', '/api/v1/uas7-scores/week/6', { token: doc1.token });
    assert.equal(week.status, 200);
    assert.equal(week.json.data.week_score, '5');
    assert.equal(week.json.data.completed_days, '1');
    assert.equal(week.json.data.severity_label, 'Rất nhẹ'); // 1..6

    // Date overflow on start_date=9999-12-30 -> 400
    assert.equal((await rt.request('GET', '/api/v1/uas7-scores/week/6?start_date=9999-12-30', { token: pat1.token })).status, 400);
  });

  test('AAS Daily, PROMs, Provocation Tests, Red-Flag Screenings & Patient Portal Dashboard', async () => {
    const pat1 = await rt.loginAs('patient1');
    const doc1 = await rt.loginAs('doctor1');
    const today = rt.todayVn();

    // AAS: co_dot_sung_phu=true missing subscores -> 400; valid -> 201; duplicate -> 409
    assert.equal((await rt.request('POST', '/api/v1/aas/daily', {
      token: pat1.token,
      body: { ma_ho_so_man: '100', ngay_theo_doi: today, co_dot_sung_phu: true, muc_kho_chiu: 2 },
    })).status, 400);

    const aasOk = await rt.request('POST', '/api/v1/aas/daily', {
      token: pat1.token,
      body: {
        ma_ho_so_man: '100', ngay_theo_doi: today, co_dot_sung_phu: true,
        thoi_diem_xuat_hien: `${today}T08:00:00+07:00`,
        muc_kho_chiu: 2, han_che_hoat_dong: 1, anh_huong_ngoai_hinh: 3, do_nang_tong_the: 2,
      },
    });
    assert.equal(aasOk.status, 201);
    assert.equal(aasOk.json.data.diem_aas_ngay, 8);
    assert.equal((await rt.request('POST', '/api/v1/aas/daily', {
      token: pat1.token,
      body: { ma_ho_so_man: '100', ngay_theo_doi: today, co_dot_sung_phu: false, muc_kho_chiu: null, han_che_hoat_dong: null, anh_huong_ngoai_hinh: null, do_nang_tong_the: null },
    })).status, 409);

    // PROMs boundaries (uct > 16 -> 400, empty -> 400, valid -> 201)
    assert.equal((await rt.request('POST', '/api/v1/medical-records/100/visits/200/proms', { token: doc1.token, body: { uct_diem: 17 } })).status, 400);
    assert.equal((await rt.request('POST', '/api/v1/medical-records/100/visits/200/proms', { token: doc1.token, body: {} })).status, 400);
    assert.equal((await rt.request('POST', '/api/v1/medical-records/100/visits/200/proms', { token: doc1.token, body: { uct_diem: 16, dlqi_diem: 0, cu_q2ol_diem: '0.00' } })).status, 201);

    // Provocation tests: numeric + text threshold exclusivity -> 400; missing don_vi_do -> 400; valid -> 201; duplicate visit -> 409
    assert.equal((await rt.request('POST', '/api/v1/medical-records/100/visits/200/provocation-tests', {
      token: doc1.token,
      body: { items: [{ loai_nghiem_phap: '1', ket_qua: 'Duong tinh', nguong_gia_tri_so: '20', nguong_gia_tri_chu: '+', don_vi_do: 'g' }] },
    })).status, 400);

    const provOk = await rt.request('POST', '/api/v1/medical-records/100/visits/200/provocation-tests', {
      token: doc1.token,
      body: {
        ngung_khang_histamine: true, thoi_gian_ngung_histamine: '3.00',
        ngung_corticoid: false, thoi_gian_ngung_corticoid: null,
        items: [
          { loai_nghiem_phap: '1', ket_qua: 'Duong tinh', nguong_gia_tri_chu: '++', don_vi_do: 'độ', diem_ngua_nrs: 6 },
          { loai_nghiem_phap: '9', ket_qua: 'Am tinh', can_nguyen_khac_ten: 'Rung cơ học' },
        ],
      },
    });
    assert.equal(provOk.status, 201);
    assert.equal((await rt.request('POST', '/api/v1/medical-records/100/visits/200/provocation-tests', {
      token: doc1.token,
      body: { items: [{ loai_nghiem_phap: '2', ket_qua: 'Am tinh' }] },
    })).status, 409);

    // Red-Flag Screenings: CHECK constraints & outcomes
    // xac_nhan_muon_goi_cap_cuu=true without danger -> 400
    assert.equal((await rt.request('POST', '/api/v1/red-flag-screenings', {
      token: pat1.token,
      body: {
        co_kho_tho_kho_khe_nghen_hong: false, co_chong_mat_tuc_nguc_sap_ngat: false,
        co_sung_moi_luoi_co_hong: false, co_dau_bung_non_lien_tuc: false,
        xac_nhan_muon_goi_cap_cuu: true,
      },
    })).status, 400);

    const rfSafe = await rt.request('POST', '/api/v1/red-flag-screenings', {
      token: pat1.token,
      body: {
        ma_phien_ung_dung: crypto.randomUUID(),
        co_kho_tho_kho_khe_nghen_hong: false, co_chong_mat_tuc_nguc_sap_ngat: false,
        co_sung_moi_luoi_co_hong: false, co_dau_bung_non_lien_tuc: false,
      },
    });
    assert.equal(rfSafe.status, 201);
    assert.equal(rfSafe.json.data.ket_qua_dieu_huong, 'CHUYEN_BUOC_1');

    const rfDanger = await rt.request('POST', '/api/v1/red-flag-screenings', {
      token: pat1.token,
      body: {
        ma_phien_ung_dung: crypto.randomUUID(),
        co_kho_tho_kho_khe_nghen_hong: true, co_chong_mat_tuc_nguc_sap_ngat: false,
        co_sung_moi_luoi_co_hong: false, co_dau_bung_non_lien_tuc: false,
        xac_nhan_muon_goi_cap_cuu: true, da_nhan_nut_goi_cap_cuu: true,
        so_dien_thoai_cap_cuu: '115', thoi_diem_nhan_nut_goi: `${today}T09:00:00+07:00`,
      },
    });
    assert.equal(rfDanger.status, 201);
    assert.equal(rfDanger.json.data.co_nguy_co_phan_ve, true);
    assert.equal(rfDanger.json.data.ket_qua_dieu_huong, 'NGUY_CO_PHAN_VE');

    // Patient Portal Dashboard reflects today's UAS, AAS, active MAN record, upcoming follow-ups with stop instructions
    assert.equal((await rt.request('GET', '/api/v1/patient-portal/dashboard', { token: doc1.token })).status, 403);
    const dash = await rt.request('GET', '/api/v1/patient-portal/dashboard', { token: pat1.token });
    assert.equal(dash.status, 200);
    assert.equal(dash.json.data.active_man_record_id, '100');
    assert.equal(dash.json.data.uas_today.scored_today, true);
    assert.equal(dash.json.data.aas_today.scored_today, true);
    assert.ok(dash.json.data.upcoming_follow_ups.length >= 1);
  });

  test('Lesion Tracking 3-Tier (Legacy & Sheet): episode -> location -> photo, NRS boundaries, forbidden fields, FK RESTRICT', async () => {
    const pat1 = await rt.loginAs('patient1');
    const doc1 = await rt.loginAs('doctor1');
    const doc2 = await rt.loginAs('doctor2');

    // Upload an image attachment on record 100 first
    const att = await rt.request('POST', '/api/v1/medical-records/100/attachments', {
      token: pat1.token,
      headers: { 'Content-Type': 'image/png', 'X-File-Name': encodeURIComponent('lesion-arm.png') },
      rawBody: VALID_PNG,
    });
    assert.equal(att.status, 201);
    const attId = att.json.data.id;

    // Sheet forbidden fields refused -> 400
    assert.equal((await rt.request('POST', '/api/v1/lesion-episodes', {
      token: pat1.token,
      body: { medical_record_id: '100', name: 'Đợt 1', context_tags: ['cold'] },
    })).status, 400);

    // Create episode -> location -> photo
    const ep = await rt.request('POST', '/api/v1/lesion-episodes', {
      token: pat1.token,
      body: { medical_record_id: '100', name: 'Đợt sẩn phù cánh tay', occurred_at: '2026-12-27T08:00:00+07:00' },
    });
    assert.equal(ep.status, 201);
    const epId = ep.json.data.episode_id;

    const loc = await rt.request('POST', '/api/v1/lesion-locations', {
      token: pat1.token,
      body: { episode_id: epId, body_part: 'Cánh tay trái' },
    });
    assert.equal(loc.status, 201);
    const locId = loc.json.data.lesion_location_id;

    // Missing timezone on taken_at -> 400; NRS 11 -> 400; local_auas refused -> 400; invalid milestone -> 400
    assert.equal((await rt.request('POST', '/api/v1/lesion-photos', {
      token: pat1.token,
      body: { episode_id: epId, location_id: locId, attachment_id: attId, taken_at: '2026-12-27 08:30:00', milestone: 'start' },
    })).status, 400);
    assert.equal((await rt.request('POST', '/api/v1/lesion-photos', {
      token: pat1.token,
      body: { episode_id: epId, location_id: locId, attachment_id: attId, taken_at: '2026-12-27T08:30:00+07:00', milestone: 'start', itch_score: 11 },
    })).status, 400);
    assert.equal((await rt.request('POST', '/api/v1/lesion-photos', {
      token: pat1.token,
      body: { episode_id: epId, location_id: locId, attachment_id: attId, taken_at: '2026-12-27T08:30:00+07:00', milestone: 'start', local_auas: 5 },
    })).status, 400);
    assert.equal((await rt.request('POST', '/api/v1/lesion-photos', {
      token: pat1.token,
      body: { episode_id: epId, location_id: locId, attachment_id: attId, taken_at: '2026-12-27T08:30:00+07:00', milestone: 'invalid' },
    })).status, 400);

    // Valid photo -> update milestone start -> peak with NRS 0..10
    const photo = await rt.request('POST', '/api/v1/lesion-photos', {
      token: pat1.token,
      body: { episode_id: epId, location_id: locId, attachment_id: attId, taken_at: '2026-12-27T08:30:00+07:00', milestone: 'start', itch_score: 0, pain_score: 10, hives_count: 15 },
    });
    assert.equal(photo.status, 201);
    const photoId = photo.json.data.photo_id;

    const patchPhoto = await rt.request('PATCH', `/api/v1/lesion-photos/${photoId}/milestone`, {
      token: doc1.token,
      body: { milestone: 'peak', itch_score: 8, hives_count: 25 },
    });
    assert.equal(patchPhoto.status, 200);
    assert.equal(patchPhoto.json.data.milestone, 'peak');

    // Unassigned doc2 blocked -> 403
    assert.equal((await rt.request('GET', `/api/v1/lesion-episodes/${epId}`, { token: doc2.token })).status, 403);

    // FK RESTRICT: cannot delete episode/location/attachment while child photo exists -> 409
    assert.equal((await rt.request('DELETE', `/api/v1/lesion-episodes/${epId}`, { token: pat1.token })).status, 409);
    assert.equal((await rt.request('DELETE', `/api/v1/lesion-locations/${locId}`, { token: pat1.token })).status, 409);
    assert.equal((await rt.request('DELETE', `/api/v1/image-attachments/${attId}`, { token: pat1.token })).status, 409);

    // Delete leaf-to-root succeeds
    assert.equal((await rt.request('DELETE', `/api/v1/lesion-photos/${photoId}`, { token: pat1.token })).status, 200);
    assert.equal((await rt.request('DELETE', `/api/v1/lesion-locations/${locId}`, { token: pat1.token })).status, 200);
    assert.equal((await rt.request('DELETE', `/api/v1/lesion-episodes/${epId}`, { token: pat1.token })).status, 200);
  });

  // =========================================================================
  // BUG-REPRODUCING E2E TESTS
  // =========================================================================

  test('[BUG-33] Out-of-range PostgreSQL TZ displacement (+23:59) in lesion/red-flag timestamps must return 400 (not 500 PG 22009)', async () => {
    const pat1 = await rt.loginAs('patient1');
    const badEp = await rt.request('POST', '/api/v1/lesion-episodes', {
      token: pat1.token,
      body: { medical_record_id: '100', name: 'TZ Bug Test', occurred_at: '2026-12-27T10:00:00+23:59' },
    });
    assert.equal(badEp.status, 400,
      `Out-of-range TZ offset +23:59 crashed PostgreSQL 22009 -> HTTP ${badEp.status} (${JSON.stringify(badEp.json)})`);

    const badRf = await rt.request('POST', '/api/v1/red-flag-screenings', {
      token: pat1.token,
      body: {
        co_kho_tho_kho_khe_nghen_hong: true, co_chong_mat_tuc_nguc_sap_ngat: false,
        co_sung_moi_luoi_co_hong: false, co_dau_bung_non_lien_tuc: false,
        xac_nhan_muon_goi_cap_cuu: true, da_nhan_nut_goi_cap_cuu: true,
        thoi_diem_nhan_nut_goi: '2026-12-27T10:00:00+23:59',
      },
    });
    assert.equal(badRf.status, 400,
      `Out-of-range TZ offset +23:59 on red-flag crashed PostgreSQL 22009 -> HTTP ${badRf.status}`);
  });

  test('[BUG-34] Reusing red-flag screening UUID with conflicting anaphylaxis symptoms must return 409 (not silently return stale CHUYEN_BUOC_1)', async () => {
    const pat1 = await rt.loginAs('patient1');
    const sharedUuid = crypto.randomUUID();
    const first = await rt.request('POST', '/api/v1/red-flag-screenings', {
      token: pat1.token,
      body: {
        ma_phien_ung_dung: sharedUuid,
        co_kho_tho_kho_khe_nghen_hong: false, co_chong_mat_tuc_nguc_sap_ngat: false,
        co_sung_moi_luoi_co_hong: false, co_dau_bung_non_lien_tuc: false,
      },
    });
    assert.equal(first.status, 201);
    assert.equal(first.json.data.ket_qua_dieu_huong, 'CHUYEN_BUOC_1');

    // Same UUID submitted with life-threatening anaphylaxis symptoms!
    const conflicting = await rt.request('POST', '/api/v1/red-flag-screenings', {
      token: pat1.token,
      body: {
        ma_phien_ung_dung: sharedUuid,
        co_kho_tho_kho_khe_nghen_hong: true, co_chong_mat_tuc_nguc_sap_ngat: true,
        co_sung_moi_luoi_co_hong: false, co_dau_bung_non_lien_tuc: false,
        xac_nhan_muon_goi_cap_cuu: true,
      },
    });
    assert.equal(conflicting.status, 409,
      `PATIENT SAFETY BUG: Conflicting anaphylaxis screening with reused UUID returned HTTP ${conflicting.status} with ket_qua_dieu_huong="${conflicting.json?.data?.ket_qua_dieu_huong}"`);

    // Identical anaphylaxis (true) network retry on same UUID must succeed idempotently (201)
    const dangerUuid = crypto.randomUUID();
    const dangerPayload = {
      ma_phien_ung_dung: dangerUuid,
      co_kho_tho_kho_khe_nghen_hong: true, co_chong_mat_tuc_nguc_sap_ngat: false,
      co_sung_moi_luoi_co_hong: false, co_dau_bung_non_lien_tuc: false,
      xac_nhan_muon_goi_cap_cuu: true, da_nhan_nut_goi_cap_cuu: false,
    };
    const danger1 = await rt.request('POST', '/api/v1/red-flag-screenings', { token: pat1.token, body: dangerPayload });
    assert.equal(danger1.status, 201);
    assert.equal(danger1.json.data.ket_qua_dieu_huong, 'NGUY_CO_PHAN_VE');
    const dangerRetry = await rt.request('POST', '/api/v1/red-flag-screenings', { token: pat1.token, body: dangerPayload });
    assert.equal(dangerRetry.status, 201);
    assert.equal(dangerRetry.json.data.id, danger1.json.data.id);

    // Reverse conflict (true -> false) reusing the danger UUID must be rejected 409
    const reverseConflict = await rt.request('POST', '/api/v1/red-flag-screenings', {
      token: pat1.token,
      body: {
        ma_phien_ung_dung: dangerUuid,
        co_kho_tho_kho_khe_nghen_hong: false, co_chong_mat_tuc_nguc_sap_ngat: false,
        co_sung_moi_luoi_co_hong: false, co_dau_bung_non_lien_tuc: false,
      },
    });
    assert.equal(reverseConflict.status, 409);
  });

  test('[BUG-38] Doctor UAS7 assessment must reject mathematically impossible partial totals (hss7=15, uas7=5, iss7=null)', async () => {
    const doc1 = await rt.loginAs('doctor1');
    // Create fresh visit 2 on record 100 since visit 200 already has an assessment
    const v2 = await rt.request('POST', '/api/v1/medical-records/100/visits', {
      token: doc1.token,
      body: { ngay_kham: rt.todayVn(), ma_phong_kham: '100' },
    });
    assert.equal(v2.status, 201);
    const badAssess = await rt.request('POST', `/api/v1/medical-records/100/visits/${v2.json.data.visit_id}/uas-assessments`, {
      token: doc1.token,
      body: { hss7_san_phu_dung_thuoc_deu: 15, uas7_tong_dung_thuoc_deu: 5 },
    });
    assert.equal(badAssess.status, 400,
      `Accepted mathematically impossible UAS7 total (5 < HSS7 15) with HTTP ${badAssess.status}`);
  });
});
