// รัน: node --test tests/
// ทดสอบ Code.js ผ่าน doPost จริง โดยจำลองบริการของ Google
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

function boot() {
  const sheets = {};
  const props = {};
  const norm = (v) => (typeof v === 'string' && v[0] === "'" ? v.slice(1) : v);
  const mkSheet = () => {
    const rows = [];
    const range = (r, c) => ({
      setNumberFormat() { return this; }, setFontWeight() { return this; },
      setValues(v) { v.forEach((row, i) => { rows[r - 1 + i] = row.map(norm); }); return this; },
      setValue(v) { rows[r - 1][c - 1] = norm(v); return this; },
    });
    return {
      rows, getMaxRows: () => 1000, getRange: range, setFrozenRows() {},
      getDataRange: () => ({ getValues: () => rows.map((r) => r.slice()) }),
      appendRow: (r) => { r.forEach((v) => assert.ok(!/^[=+]/.test(v), 'formula reached sheet')); rows.push(r.map(norm)); },
      deleteRow: (n) => rows.splice(n - 1, 1),
    };
  };
  const ctx = vm.createContext({
    console, Date,
    SpreadsheetApp: { getActiveSpreadsheet: () => ({
      getSheetByName: (n) => sheets[n] || null, insertSheet: (n) => (sheets[n] = mkSheet()),
      getSpreadsheetTimeZone: () => 'Asia/Bangkok' }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: { getUuid: () => crypto.randomUUID(), formatDate: (d) => d.toISOString().slice(0, 10) },
    Logger: { log() {} },
    ContentService: { MimeType: { JSON: 1 }, createTextOutput: (s) => ({ s, setMimeType() { return this; } }) },
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../server/Code.js'), 'utf8'), ctx);
  ctx.setup();
  const call = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).s);
  return { call, code: props.ADMIN_CODE, sheets };
}

const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const event = (x) => ({ name: 'งานทดสอบ', date: day(30), deadline: day(10), distances: [{ name: '10K', price: 700 }, { name: '21K', price: 900 }], ...x });
const person = (x) => ({ firstName: 'สมชาย', lastName: 'ทดสอบ', nickname: 'ชาย', gender: 'ชาย', birthDate: '1990-05-01',
  phone: '0812345678', shirt: 'M', emergencyName: 'สมหญิง', emergencyPhone: '0898765432', distance: '10K', ...x });

function withEvent(x) {
  const s = boot();
  const r = s.call({ action: 'adminSaveEvent', code: s.code, event: event(x) });
  assert.ok(r.ok, r.error);
  return { ...s, eventId: r.data, reg: (p, more) => s.call({ action: 'register', eventId: r.data, consent: true, data: person(p), ...more }) };
}

test('สมัคร แก้ไข และยกเลิก', () => {
  const s = withEvent();
  const r = s.reg({ price: 1 });
  assert.ok(r.ok, r.error);
  let mine = s.call({ action: 'mine', items: [r.data] }).data;
  assert.equal(mine[0].price, 700);
  assert.equal(mine[0].phone, '0812345678');
  assert.equal(mine[0].token, undefined);
  assert.ok(s.call({ action: 'updateMine', ...r.data, data: person({ distance: '21K' }) }).ok);
  mine = s.call({ action: 'mine', items: [r.data] }).data;
  assert.equal(mine[0].price, 900);
  assert.ok(s.call({ action: 'cancelMine', ...r.data }).ok);
  assert.equal(s.call({ action: 'mine', items: [r.data] }).data.length, 0);
});

test('หน้าสาธารณะเห็นเฉพาะชื่อเล่นกับระยะ', () => {
  const s = withEvent();
  s.reg();
  const list = s.call({ action: 'list' }).data;
  assert.deepEqual(list[0].runners, [{ nickname: 'ชาย', distance: '10K' }]);
  assert.ok(!JSON.stringify(list).includes('0812345678'));
});

test('ต้องมีสิทธิ์จึงเข้าถึงข้อมูลได้', () => {
  const s = withEvent();
  const r = s.reg();
  for (const code of [undefined, '', 'x']) assert.equal(s.call({ action: 'adminData', code }).ok, false);
  assert.equal(s.call({ action: 'mine', items: [{ id: r.data.id, token: 'x' }, { id: r.data.id }] }).data.length, 0);
  assert.equal(s.call({ action: 'cancelMine', id: r.data.id, token: 'x' }).ok, false);
  assert.equal(s.call({ action: 'cancelMine', id: r.data.id }).ok, false);
  const admin = s.call({ action: 'adminData', code: s.code }).data;
  assert.equal(admin.regs.length, 1);
  assert.ok(!JSON.stringify(admin).includes(r.data.token));
});

test('ตรวจข้อมูลก่อนบันทึก', () => {
  const s = withEvent({ needId: true });
  assert.match(s.reg().error, /เลขบัตร/);
  assert.match(s.reg({ idNumber: '1234567890123' }).error, /เลขบัตร/);
  assert.match(s.reg({ idNumber: '1-2345-67890-12-1', phone: '12' }).error, /เบอร์โทร/);
  assert.match(s.reg({ idNumber: '1234567890121', distance: '5K' }).error, /ระยะ/);
  assert.match(s.reg({ idNumber: '1234567890121' }, { consent: false }).error, /ยินยอม/);
  assert.ok(s.reg({ idNumber: '1234567890121' }).ok);
  assert.match(s.reg({ idNumber: '1234567890121' }).error, /สมัครรายการนี้ไว้แล้ว/);
});

test('ปิดรับแล้วสมัครไม่ได้', () => {
  assert.match(withEvent({ status: 'closed' }).reg().error, /ปิดรับ/);
  assert.match(withEvent({ deadline: day(-3) }).reg().error, /ปิดรับ/);
});

test('จ่ายแล้วสมาชิกแก้เองไม่ได้ และลบงานที่มีคนสมัครไม่ได้', () => {
  const s = withEvent();
  const r = s.reg();
  s.call({ action: 'adminSetPaid', code: s.code, id: r.data.id, paid: true });
  assert.match(s.call({ action: 'cancelMine', ...r.data }).error, /จ่ายเงินแล้ว/);
  assert.equal(s.call({ action: 'adminDeleteEvent', code: s.code, id: s.eventId }).ok, false);
  assert.ok(s.call({ action: 'adminDeleteReg', code: s.code, id: r.data.id }).ok);
  assert.ok(s.call({ action: 'adminDeleteEvent', code: s.code, id: s.eventId }).ok);
});

test('ข้อความที่ขึ้นต้นด้วย = ไม่กลายเป็นสูตร', () => {
  assert.ok(withEvent().reg({ medical: '=IMPORTXML("http://x")' }).ok);
});
