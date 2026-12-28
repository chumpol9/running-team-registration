/**
 * ระบบหลังบ้าน: วางไฟล์นี้ทั้งไฟล์ใน Apps Script ของ Google Sheet (ดูวิธีใน README.md)
 * หน้าเว็บก็โหลดไฟล์นี้ด้วย เพื่อใช้ชื่อฟิลด์และกฎการตรวจข้อมูลชุดเดียวกัน
 */

const EVENT_LABELS = {
  id: 'รหัสรายการ', name: 'ชื่อรายการ', date: 'วันวิ่ง', place: 'สถานที่', deadline: 'ปิดรับ',
  link: 'ลิงก์', note: 'หมายเหตุ', needId: 'ใช้เลขบัตร', needAddress: 'ใช้ที่อยู่',
  status: 'สถานะ', distances: 'ระยะและราคา',
};

const REG_LABELS = {
  id: 'รหัสใบสมัคร', eventId: 'รหัสรายการ', eventName: 'ชื่อรายการ', distance: 'ระยะ', price: 'ค่าสมัคร',
  paid: 'จ่ายแล้ว', firstName: 'ชื่อ', lastName: 'นามสกุล', firstNameEn: 'ชื่อ (อังกฤษ)',
  lastNameEn: 'นามสกุล (อังกฤษ)', nickname: 'ชื่อเล่น', gender: 'เพศ', birthDate: 'วันเกิด',
  idNumber: 'เลขบัตรประชาชน/พาสปอร์ต', phone: 'เบอร์โทร', email: 'อีเมล', blood: 'กรุ๊ปเลือด',
  shirt: 'ไซซ์เสื้อ', emergencyName: 'ผู้ติดต่อฉุกเฉิน', emergencyPhone: 'เบอร์ฉุกเฉิน',
  medical: 'โรคประจำตัว/แพ้ยา', address: 'ที่อยู่จัดส่ง', memo: 'ข้อความถึงผู้ดูแล',
  createdAt: 'สมัครเมื่อ', updatedAt: 'แก้ไขเมื่อ', token: 'รหัสแก้ไข (ห้ามเผยแพร่)',
};

const PERSON_FIELDS = ['firstName', 'lastName', 'firstNameEn', 'lastNameEn', 'nickname', 'gender', 'birthDate',
  'idNumber', 'phone', 'email', 'blood', 'shirt', 'emergencyName', 'emergencyPhone', 'medical', 'address', 'memo'];
const REQUIRED_FIELDS = ['firstName', 'lastName', 'nickname', 'gender', 'birthDate', 'phone', 'shirt',
  'emergencyName', 'emergencyPhone'];

/* ---------- กฎการทำงาน (ไม่ผูกกับ Google) ---------- */

function fail_(message) {
  const e = new Error(message);
  e.userError = true;
  throw e;
}

function clean_(v, max) {
  return String(v === undefined || v === null ? '' : v).trim().slice(0, max || 500);
}

function todayBangkok_() {
  return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

function isDate_(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function isIdNumber_(s) {
  if (!/^\d{13}$/.test(s)) return /^[A-Z0-9]{6,12}$/i.test(s);
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(s[i]) * (13 - i);
  return (11 - (sum % 11)) % 10 === Number(s[12]);
}

function eventOut_(e) {
  return Object.assign({}, e, {
    needId: e.needId === 'yes', needAddress: e.needAddress === 'yes',
    distances: JSON.parse(e.distances || '[]'),
  });
}

function regOut_(r) {
  const out = Object.assign({}, r, { price: Number(r.price) || 0, paid: r.paid === 'yes' });
  delete out.token;
  return out;
}

function isOpen_(e) {
  return e.status !== 'closed' && e.date >= todayBangkok_() && (!e.deadline || e.deadline >= todayBangkok_());
}

function checkEvent_(input) {
  const e = {
    name: clean_(input.name, 150), date: clean_(input.date, 10), place: clean_(input.place, 200),
    deadline: clean_(input.deadline, 10), link: clean_(input.link, 500), note: clean_(input.note, 1000),
    needId: input.needId ? 'yes' : '', needAddress: input.needAddress ? 'yes' : '',
    status: input.status === 'closed' ? 'closed' : 'open',
  };
  if (!e.name) fail_('กรุณากรอกชื่อรายการ');
  if (!isDate_(e.date)) fail_('กรุณาเลือกวันวิ่ง');
  if (e.deadline && !isDate_(e.deadline)) fail_('วันปิดรับไม่ถูกต้อง');
  if (e.deadline > e.date) fail_('วันปิดรับต้องไม่เกินวันวิ่ง');
  if (e.link && !/^https?:\/\//i.test(e.link)) fail_('ลิงก์ต้องขึ้นต้นด้วย https://');
  const seen = {};
  const distances = (Array.isArray(input.distances) ? input.distances : []).slice(0, 20).map(function (d) {
    const name = clean_(d.name, 60);
    const price = Number(d.price);
    if (!name) fail_('กรุณากรอกชื่อระยะให้ครบ');
    if (clean_(d.price) === '' || !isFinite(price) || price < 0) fail_('ราคาของระยะ ' + name + ' ไม่ถูกต้อง');
    if (seen['_' + name]) fail_('มีระยะ ' + name + ' ซ้ำกัน');
    seen['_' + name] = true;
    return { name: name, price: price };
  });
  if (!distances.length) fail_('ต้องมีอย่างน้อย 1 ระยะ');
  e.distances = JSON.stringify(distances);
  return e;
}

function checkPerson_(input, event) {
  const p = {};
  PERSON_FIELDS.forEach(function (k) { p[k] = clean_(input[k]); });
  if (!event.needId) p.idNumber = '';
  if (!event.needAddress) p.address = '';
  p.idNumber = p.idNumber.replace(/[\s-]/g, '');
  const required = REQUIRED_FIELDS.concat(event.needId ? ['idNumber'] : [], event.needAddress ? ['address'] : []);
  required.forEach(function (k) { if (!p[k]) fail_('กรุณากรอก' + REG_LABELS[k]); });
  if (!isDate_(p.birthDate) || p.birthDate > todayBangkok_()) fail_('วันเกิดไม่ถูกต้อง');
  ['phone', 'emergencyPhone'].forEach(function (k) {
    if (!/^\+?\d{9,15}$/.test(p[k].replace(/[\s-]/g, ''))) fail_(REG_LABELS[k] + 'ไม่ถูกต้อง');
  });
  if (p.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email)) fail_('อีเมลไม่ถูกต้อง');
  if (event.needId && !isIdNumber_(p.idNumber)) fail_('เลขบัตรประชาชน/พาสปอร์ตไม่ถูกต้อง กรุณาตรวจอีกครั้ง');
  const distance = event.distances.filter(function (d) { return d.name === clean_(input.distance); })[0];
  if (!distance) fail_('กรุณาเลือกระยะ');
  p.distance = distance.name;
  p.price = distance.price; // ใช้ราคาจากรายการเสมอ ไม่เชื่อราคาที่ส่งมาจากหน้าเว็บ
  return p;
}

/**
 * store: { read(table), append(table, obj), update(table, id, obj), remove(table, id), adminCode, uuid() }
 */
function handleRequest_(req, store) {
  const findEvent = function (id) {
    const e = store.read('events').filter(function (x) { return x.id === id; })[0];
    if (!e) fail_('ไม่พบรายการวิ่งนี้');
    return eventOut_(e);
  };
  const findMine = function () {
    const r = store.read('regs').filter(function (x) {
      return req.token && x.id === req.id && x.token === req.token;
    })[0];
    if (!r) fail_('ไม่พบใบสมัครนี้ หรือไม่มีสิทธิ์แก้ไข');
    if (r.paid === 'yes') fail_('ใบสมัครนี้จ่ายเงินแล้ว กรุณาติดต่อผู้ดูแลทีมเพื่อแก้ไข');
    return r;
  };
  const checkDuplicate = function (p, eventId, ownId) {
    const dup = store.read('regs').some(function (r) {
      return r.id !== ownId && r.eventId === eventId && r.firstName === p.firstName && r.lastName === p.lastName;
    });
    if (dup) fail_('ชื่อนี้สมัครรายการนี้ไว้แล้ว');
  };

  switch (req.action) {
    case 'list': {
      const regs = store.read('regs');
      return store.read('events').map(function (e) {
        const out = eventOut_(e);
        out.open = isOpen_(e);
        // ส่งออกสู่สาธารณะเฉพาะชื่อเล่นกับระยะเท่านั้น
        out.runners = regs.filter(function (r) { return r.eventId === e.id; })
          .map(function (r) { return { nickname: r.nickname, distance: r.distance }; });
        return out;
      });
    }
    case 'register': {
      const event = findEvent(req.eventId);
      if (!isOpen_(event)) fail_('รายการนี้ปิดรับสมัครแล้ว');
      if (!req.consent) fail_('กรุณายินยอมให้ใช้ข้อมูลเพื่อสมัครรายการวิ่ง');
      const p = checkPerson_(req.data || {}, event);
      checkDuplicate(p, event.id);
      const now = new Date().toISOString();
      const reg = Object.assign(p, {
        id: store.uuid(), token: store.uuid(), eventId: event.id, eventName: event.name,
        paid: '', createdAt: now, updatedAt: now,
      });
      store.append('regs', reg);
      return { id: reg.id, token: reg.token };
    }
    case 'mine': {
      const keys = {};
      (Array.isArray(req.items) ? req.items : []).forEach(function (i) { if (i && i.token) keys[i.id] = i.token; });
      return store.read('regs').filter(function (r) { return keys[r.id] && keys[r.id] === r.token; }).map(regOut_);
    }
    case 'updateMine': {
      const old = findMine();
      const event = findEvent(old.eventId);
      if (!isOpen_(event)) fail_('รายการนี้ปิดรับแล้ว กรุณาติดต่อผู้ดูแลทีม');
      const p = checkPerson_(req.data || {}, event);
      checkDuplicate(p, event.id, old.id);
      store.update('regs', old.id, Object.assign(p, { updatedAt: new Date().toISOString() }));
      return true;
    }
    case 'cancelMine':
      store.remove('regs', findMine().id);
      return true;
  }

  if (String(req.action).indexOf('admin') !== 0) fail_('ไม่รู้จักคำสั่งนี้');
  if (!store.adminCode || req.code !== store.adminCode) fail_('รหัสผู้ดูแลไม่ถูกต้อง');

  switch (req.action) {
    case 'adminData':
      return { events: store.read('events').map(eventOut_), regs: store.read('regs').map(regOut_) };
    case 'adminSaveEvent': {
      const e = checkEvent_(req.event || {});
      if (req.event.id) {
        findEvent(req.event.id);
        store.update('events', req.event.id, e);
        return req.event.id;
      }
      e.id = store.uuid().slice(0, 8);
      store.append('events', e);
      return e.id;
    }
    case 'adminDeleteEvent':
      if (store.read('regs').some(function (r) { return r.eventId === req.id; })) {
        fail_('มีคนสมัครรายการนี้แล้ว จึงลบไม่ได้ ให้เปลี่ยนเป็นปิดรับสมัครแทน');
      }
      store.remove('events', req.id);
      return true;
    case 'adminSetPaid':
      store.update('regs', req.id, { paid: req.paid ? 'yes' : '' });
      return true;
    case 'adminDeleteReg':
      store.remove('regs', req.id);
      return true;
  }
  fail_('ไม่รู้จักคำสั่งนี้');
}

/* ---------- ส่วนที่ทำงานบน Google Apps Script ---------- */

const TABLES = {
  events: { sheet: 'รายการวิ่ง', labels: EVENT_LABELS },
  regs: { sheet: 'ผู้สมัคร', labels: REG_LABELS },
};

/** รันฟังก์ชันนี้ 1 ครั้งหลังวางโค้ด: สร้างชีตและรหัสผู้ดูแล */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(TABLES).forEach(function (t) {
    if (ss.getSheetByName(TABLES[t].sheet)) return;
    const labels = Object.keys(TABLES[t].labels).map(function (k) { return TABLES[t].labels[k]; });
    const sh = ss.insertSheet(TABLES[t].sheet);
    sh.getRange(1, 1, sh.getMaxRows(), labels.length).setNumberFormat('@'); // เป็นข้อความ เลข 0 หน้าเบอร์โทรไม่หาย
    const priceCol = labels.indexOf(REG_LABELS.price);
    if (priceCol >= 0) sh.getRange(1, priceCol + 1, sh.getMaxRows(), 1).setNumberFormat('#,##0');
    sh.getRange(1, 1, 1, labels.length).setValues([labels]).setFontWeight('bold');
    sh.setFrozenRows(1);
  });
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('ADMIN_CODE')) {
    props.setProperty('ADMIN_CODE', Utilities.getUuid().replace(/-/g, '').slice(0, 12));
  }
  Logger.log('รหัสผู้ดูแล: ' + props.getProperty('ADMIN_CODE'));
}

// ใส่ ' นำหน้าข้อความ เพื่อไม่ให้ Sheet ตีความสิ่งที่ผู้ใช้กรอกเป็นสูตร
function toCell_(v) {
  return typeof v === 'number' || v === '' ? v : "'" + v;
}

function sheetStore_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const open = function (table) {
    const sh = ss.getSheetByName(TABLES[table].sheet);
    if (!sh) fail_('ยังไม่ได้ตั้งค่าระบบ: ให้รันฟังก์ชัน setup ก่อน');
    const rows = sh.getDataRange().getValues();
    const labels = TABLES[table].labels;
    const cols = {}; // หาคอลัมน์จากชื่อหัวตาราง จึงสลับลำดับคอลัมน์ได้
    Object.keys(labels).forEach(function (k) {
      cols[k] = rows[0].indexOf(labels[k]);
      if (cols[k] < 0) fail_('ไม่พบคอลัมน์ ' + labels[k] + ' ในชีต');
    });
    return { sh: sh, rows: rows, cols: cols };
  };
  const rowOf = function (t, id) {
    for (let i = 1; i < t.rows.length; i++) if (id && String(t.rows[i][t.cols.id]) === id) return i + 1;
    fail_('ไม่พบข้อมูลนี้');
  };
  return {
    adminCode: PropertiesService.getScriptProperties().getProperty('ADMIN_CODE'),
    uuid: function () { return Utilities.getUuid(); },
    read: function (table) {
      const t = open(table);
      return t.rows.slice(1).filter(function (r) { return r[t.cols.id] !== ''; }).map(function (r) {
        const o = {};
        Object.keys(t.cols).forEach(function (k) {
          const v = r[t.cols[k]];
          o[k] = v instanceof Date ? Utilities.formatDate(v, ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd')
            : typeof v === 'number' ? v : String(v);
        });
        return o;
      });
    },
    append: function (table, obj) {
      const t = open(table);
      const row = t.rows[0].map(function () { return ''; });
      Object.keys(t.cols).forEach(function (k) { row[t.cols[k]] = toCell_(obj[k] === undefined ? '' : obj[k]); });
      t.sh.appendRow(row);
    },
    update: function (table, id, obj) {
      const t = open(table);
      const n = rowOf(t, id);
      Object.keys(obj).forEach(function (k) { t.sh.getRange(n, t.cols[k] + 1).setValue(toCell_(obj[k])); });
    },
    remove: function (table, id) {
      const t = open(table);
      t.sh.deleteRow(rowOf(t, id));
    },
  };
}

function doPost(e) {
  let out;
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    out = { ok: true, data: handleRequest_(JSON.parse(e.postData.contents), sheetStore_()) };
  } catch (err) {
    if (!err.userError) console.error(err);
    out = { ok: false, error: err.userError ? err.message : 'ระบบขัดข้อง กรุณาลองใหม่อีกครั้ง' };
  } finally {
    lock.releaseLock();
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return ContentService.createTextOutput('ระบบหลังบ้านทำงานอยู่');
}
