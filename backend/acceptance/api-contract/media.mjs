import assert from 'node:assert/strict';
import { PNG } from './environment.mjs';

export function mediaCases(ctx) {
  const cases = [], add = (id, title, run) => cases.push({ id: `MEDIA-${id}`, title, run });
  const record = () => ctx.record('MAN', 'media');
  let attachment, episode, location, photo;
  const upload = async (options = {}) => ctx.api(`${(await record()).path}/attachments`, ctx.patient.token, {
    method: 'POST', raw: true, body: PNG, headers: { 'Content-Type': 'image/png', 'X-File-Name': 'synthetic.png' }, status: 201, ...options,
  });
  add('001', 'Private PNG upload persists metadata through real PG and fake provider', async () => {
    attachment = await upload(); assert.match(attachment.id, /^[1-9]\d*$/); ctx.ids.attachment = attachment.id;
  });
  add('002', 'Attachment list exposes neither provider locator nor public URL', async () => {
    const data = await ctx.api(`${(await record()).path}/attachments`, ctx.patient.token);
    assert.ok(data.items.some((row) => String(row.ma_tep || row.ma_tep_dinh_kem || row.id) === ctx.need(attachment).id));
    assert.doesNotMatch(JSON.stringify(data), /cloudinary:\/\/|res\.cloudinary\.com|duong_dan/);
  });
  add('003', 'Authorized download returns exact bytes and private no-store headers', async () => {
    const row = await record(), res = await ctx.request(`${row.path}/attachments/${ctx.need(attachment).id}/content`, ctx.patient.token);
    assert.equal(res.status, 200); assert.ok(res.bytes.equals(PNG));
    assert.match(res.headers.get('content-type'), /image\/png/); assert.match(res.headers.get('cache-control'), /private.*no-store/);
  });
  add('004', 'Other patient cannot download private bytes', async () => ctx.api(`${(await record()).path}/attachments/${ctx.need(attachment).id}/content`, ctx.outsider.token,
    { status: 404, code: '6005' }));
  add('005', 'Unassigned doctor cannot download private bytes', async () => ctx.api(`${(await record()).path}/attachments/${ctx.need(attachment).id}/content`, ctx.otherDoctor.token,
    { status: 404, code: '6005' }));
  add('006', 'Image upload requires authentication', async () => ctx.api(`${(await record()).path}/attachments`, null,
    { method: 'POST', raw: true, body: PNG, headers: { 'Content-Type': 'image/png' }, status: 401, code: '3003' }));
  add('007', 'Unsupported image type is rejected', () => upload({ headers: { 'Content-Type': 'image/gif' }, status: 415, code: '6002' }));
  add('008', 'Invalid image bytes are rejected', () => upload({ body: Buffer.from('not an image'), status: 400, code: '6002' }));
  add('009', 'Filename traversal is rejected', () => upload({ headers: { 'Content-Type': 'image/png', 'X-File-Name': '../synthetic.png' }, status: 400, code: '6002' }));
  add('010', 'Image larger than 5 MiB is rejected', () => upload({ body: Buffer.alloc(5 * 1024 * 1024 + 1), status: 413, code: '6003' }));
  add('011', 'Provider failure returns 503 and does not create attachment metadata', async () => {
    const row = await record(), before = (await ctx.api(`${row.path}/attachments`, ctx.patient.token)).total;
    ctx.state.failMedia = true;
    try { await upload({ status: 503, code: '9903' }); } finally { ctx.state.failMedia = false; }
    assert.equal((await ctx.api(`${row.path}/attachments`, ctx.patient.token)).total, before);
  });
  add('012', 'Patient creates lesion episode on own active MAN record', async () => {
    episode = await ctx.api(`${(await record()).path}/lesions`, ctx.patient.token, { method: 'POST', body: { ten_dot_ton_thuong_da: 'Synthetic API episode' }, status: 201 });
    assert.match(episode.id, /^[1-9]\d*$/); ctx.ids.episode = episode.id;
  });
  add('013', 'Patient creates body location under own episode', async () => {
    location = await ctx.api(`${(await record()).path}/lesions/${ctx.need(episode).id}/locations`, ctx.patient.token,
      { method: 'POST', body: { vi_tri_co_the: 'Synthetic API location' }, status: 201 });
    assert.match(location.id, /^[1-9]\d*$/); ctx.ids.location = location.id;
  });
  const photoBody = () => ({ ma_tep_dinh_kem: ctx.need(attachment).id, ma_vi_tri_ton_thuong: ctx.need(location).id,
    thoi_diem_chup: new Date().toISOString(), moc_tien_trien: 'start', diem_ngua_nrs: 0 });
  add('014', 'Lesion photo links attachment/location and preserves zero NRS', async () => {
    const row = await record();
    photo = await ctx.api(`${row.path}/lesions/${ctx.need(episode).id}/photos`, ctx.patient.token, { method: 'POST', body: photoBody(), status: 201 });
    const saved = (await ctx.api(`${row.path}/lesions/${episode.id}/photos`, ctx.patient.token)).items[0];
    assert.equal(saved.diem_ngua_nrs, 0); ctx.ids.photo = photo.id;
  });
  add('015', 'Photo rejects unapproved progression milestone', async () => ctx.api(`${(await record()).path}/lesions/${ctx.need(episode).id}/photos`, ctx.patient.token,
    { method: 'POST', body: { ...photoBody(), moc_tien_trien: 'unknown' }, status: 400 }));
  add('016', 'Photo rejects symptom score above 10', async () => ctx.api(`${(await record()).path}/lesions/${ctx.need(episode).id}/photos`, ctx.patient.token,
    { method: 'POST', body: { ...photoBody(), diem_ngua_nrs: 11 }, status: 400 }));
  add('017', 'Other patient cannot create a child location', async () => ctx.api(`${(await record()).path}/lesions/${ctx.need(episode).id}/locations`, ctx.outsider.token,
    { method: 'POST', body: { vi_tri_co_the: 'Denied' }, status: 404, code: '4001' }));
  add('018', 'Same-patient different record cannot reuse an attachment from this record', async () => {
    const other = await ctx.record('MAN', 'media-scope');
    const otherEpisode = await ctx.api(`${other.path}/lesions`, ctx.patient.token, { method: 'POST', body: { ten_dot_ton_thuong_da: 'Synthetic scope episode' }, status: 201 });
    await ctx.api(`${other.path}/lesions/${otherEpisode.id}/photos`, ctx.patient.token,
      { method: 'POST', body: { ...photoBody(), ma_vi_tri_ton_thuong: null }, status: 404, code: '6005' });
  });
  add('019', 'Existing photo can update approved fields without relinking owner or attachment', async () => {
    const row = await record();
    await ctx.api(`${row.path}/lesions/${ctx.need(episode).id}/photos/${ctx.need(photo).id}`, ctx.patient.token,
      { method: 'PATCH', body: { moc_tien_trien: 'peak', diem_ngua_nrs: 3 } });
    const saved = (await ctx.api(`${row.path}/lesions/${episode.id}/photos`, ctx.patient.token)).items[0];
    assert.equal(saved.moc_tien_trien, 'peak'); assert.equal(saved.diem_ngua_nrs, 3);
  });
  add('020', 'Completed record refuses uploads and lesion writes', async () => {
    const row = await record();
    await ctx.api(`${row.path}/status`, ctx.doctor.token, { method: 'PATCH', body: { status: 'completed' } });
    await upload({ status: 409, code: '4003' });
    await ctx.api(`${row.path}/lesions`, ctx.patient.token, { method: 'POST', body: { ten_dot_ton_thuong_da: 'Denied' }, status: 409, code: '4003' });
  });
  return cases;
}
