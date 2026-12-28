'use strict';

const app = document.getElementById('app');
const DEMO = !CONFIG.API_URL;

/* ---------- ตัวช่วย ---------- */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const baht = (n) => `${Number(n).toLocaleString('th-TH')}\u00a0บาท`;
const dateOf = (s) => new Date(`${s}T00:00:00`);
const thDate = (s, o = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) => (s ? dateOf(s).toLocaleDateString('th-TH', o) : '');
const saved = (k, fallback) => { try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const sum = (regs) => regs.reduce((t, r) => t + r.price, 0);

let toastTimer;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.textContent = ''; }, 4000);
}

/* ---------- ติดต่อหลังบ้าน ---------- */
const demoStore = {
  adminCode: 'demo',
  uuid: () => crypto.randomUUID(),
  read: (t) => saved(`demo.${t}`, []),
  append(t, o) { save(`demo.${t}`, [...this.read(t), o]); },
  update(t, id, o) { save(`demo.${t}`, this.read(t).map((x) => (x.id === id ? { ...x, ...o } : x))); },
  remove(t, id) { save(`demo.${t}`, this.read(t).filter((x) => x.id !== id)); },
};

function seedDemo() {
  if (localStorage.getItem('demo.events')) return;
  const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  const base = { place: '', link: '', note: '', needId: '', needAddress: '', status: 'open' };
  save('demo.events', [
    { ...base, id: 'demo1', name: 'ตัวอย่าง: วิ่งริมน้ำยามเช้า', date: day(34), deadline: day(12), place: 'สวนสาธารณะริมน้ำ',
      distances: JSON.stringify([{ name: 'Fun Run 5 กม.', price: 450 }, { name: 'มินิมาราธอน 10 กม.', price: 600 }]) },
    { ...base, id: 'demo2', name: 'ตัวอย่าง: มาราธอนประจำปี', date: day(75), deadline: day(40), place: 'ลานหน้าศาลากลาง', needId: 'yes', needAddress: 'yes',
      note: 'จัดส่งเสื้อและบิบทางไปรษณีย์',
      distances: JSON.stringify([{ name: 'มินิมาราธอน 10 กม.', price: 700 }, { name: 'ฮาล์ฟมาราธอน 21.1 กม.', price: 1000 }, { name: 'มาราธอน 42.195 กม.', price: 1400 }]) },
  ]);
}

async function api(action, body = {}) {
  const req = { ...body, action };
  if (DEMO) return JSON.parse(JSON.stringify(handleRequest_(req, demoStore)));
  let out;
  try {
    // ส่งเป็น text/plain เพราะ Apps Script ไม่รองรับ CORS preflight
    const res = await fetch(CONFIG.API_URL, { method: 'POST', body: JSON.stringify(req) });
    out = await res.json();
  } catch {
    throw new Error('ติดต่อระบบไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองใหม่');
  }
  if (!out.ok) throw new Error(out.error);
  return out.data;
}

const admin = (action, body) => api(action, { ...body, code: sessionStorage.getItem('adminCode') || '' });

/* ---------- ฟอร์มข้อมูลผู้สมัคร ---------- */
function field(name, value, o = {}) {
  const req = o.required ? 'required' : '';
  const label = `${esc(REG_LABELS[name])}${o.required ? '' : ' <i>(ถ้ามี)</i>'}`;
  let input;
  if (o.options) {
    input = `<select name="${name}" ${req}><option value="">เลือก</option>${o.options.map((x) => `<option ${x === value ? 'selected' : ''}>${x}</option>`).join('')}</select>`;
  } else if (o.area) {
    input = `<textarea name="${name}" maxlength="500" ${req}>${esc(value)}</textarea>`;
  } else {
    input = `<input name="${name}" type="${o.type || 'text'}" maxlength="500" value="${esc(value)}" ${o.attrs || ''} ${req}>`;
  }
  return `<label class="f ${o.wide ? 'wide' : ''}"><span>${label}</span>${input}</label>`;
}

function personForm(event, v, editing) {
  const f = (name, o = {}) => field(name, v[name], { required: REQUIRED_FIELDS.includes(name), ...o });
  return `<form id="person">
    <fieldset><legend>เลือกระยะ</legend>
      ${event.distances.map((d) => `<label class="pick"><input type="radio" name="distance" value="${esc(d.name)}" required ${v.distance === d.name ? 'checked' : ''}><span>${esc(d.name)}</span><b class="num">${baht(d.price)}</b></label>`).join('')}
    </fieldset>
    <fieldset><legend>ข้อมูลผู้สมัคร</legend>
      ${f('firstName', { attrs: 'autocomplete="given-name"' })}${f('lastName', { attrs: 'autocomplete="family-name"' })}
      ${f('firstNameEn')}${f('lastNameEn')}
      ${f('nickname')}${f('gender', { options: ['ชาย', 'หญิง', 'อื่น ๆ'] })}
      ${f('birthDate', { type: 'date', attrs: `max="${todayBangkok_()}" min="1900-01-01"` })}
      ${event.needId ? f('idNumber', { required: true, attrs: 'autocomplete="off"' }) : ''}
      ${f('phone', { type: 'tel', attrs: 'autocomplete="tel"' })}${f('email', { type: 'email', attrs: 'autocomplete="email"' })}
      ${f('shirt', { options: ['SS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL'] })}
      ${event.needAddress ? f('address', { required: true, area: true, wide: true }) : ''}
    </fieldset>
    <fieldset><legend>กรณีฉุกเฉิน</legend>
      ${f('emergencyName')}${f('emergencyPhone', { type: 'tel' })}
      ${f('blood', { options: ['A', 'B', 'AB', 'O', 'ไม่ทราบ'] })}${f('medical')}
    </fieldset>
    <fieldset><legend>เพิ่มเติม</legend>${f('memo', { area: true, wide: true })}</fieldset>
    <div>
      ${editing ? '' : `<label class="check"><input type="checkbox" name="consent" required><span>ยินยอมให้ผู้ดูแลทีมเก็บข้อมูลนี้และส่งต่อให้ผู้จัดงาน เพื่อใช้สมัครรายการนี้ ชื่อเล่นและระยะจะแสดงให้คนที่เปิดเว็บเห็น</span></label>`}
      <label class="check"><input type="checkbox" name="remember" ${saved('profile') ? 'checked' : ''}><span>จำข้อมูลไว้ในเครื่องนี้ ครั้งหน้าไม่ต้องกรอกใหม่ (อย่าเลือกถ้าใช้เครื่องร่วมกับคนอื่น)</span></label>
    </div>
    <p class="err" role="alert"></p>
    <div class="row"><button>${editing ? 'บันทึกการแก้ไข' : 'ส่งใบสมัคร'}</button>${editing ? '<a class="btn ghost" href="#/mine">ไม่แก้ไข</a>' : ''}</div>
  </form>`;
}

// ปิดปุ่มระหว่างส่ง และแสดงข้อผิดพลาดในฟอร์ม
function onSubmit(form, work) {
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = form.querySelector('button:not([type=button])');
    const err = form.querySelector('.err');
    err.textContent = '';
    btn.disabled = true;
    try { await work(new FormData(form)); } catch (e) { err.textContent = e.message; }
    btn.disabled = false;
  });
}

function readPerson(fd) {
  const data = { distance: fd.get('distance') };
  PERSON_FIELDS.forEach((k) => { data[k] = fd.get(k) ?? ''; });
  return data;
}

function rememberProfile(fd, data) {
  if (!fd.get('remember')) return localStorage.removeItem('profile');
  const { distance, memo, ...profile } = data;
  const old = saved('profile', {});
  // บางงานไม่ถามเลขบัตรหรือที่อยู่ จึงเก็บค่าเดิมไว้
  save('profile', { ...profile, idNumber: profile.idNumber || old.idNumber || '', address: profile.address || old.address || '' });
}

/* ---------- หน้าต่าง ๆ ---------- */
const byDate = (a, b) => a.date.localeCompare(b.date);

async function pageEvents() {
  const events = (await api('list')).sort(byDate);
  const today = todayBangkok_();
  const next = events.filter((e) => e.date >= today);
  const past = events.filter((e) => e.date < today).reverse();
  const card = (e) => `<a class="bib ${e.open ? '' : 'closed'}" href="#/event/${esc(e.id)}">
    <span class="month">${thDate(e.date, { month: 'long', year: 'numeric' })}</span>
    <span class="day">${dateOf(e.date).getDate()}</span>
    <span class="body"><h2>${esc(e.name)}</h2>
      ${e.place ? `<span class="muted">${esc(e.place)}</span>` : ''}
      <ul class="dists">${e.distances.map((d) => `<li><span>${esc(d.name)}</span><b class="num">${baht(d.price)}</b></li>`).join('')}</ul>
      <span class="small muted">${e.open ? (e.deadline ? `ปิดรับ ${thDate(e.deadline)}` : 'เปิดรับสมัคร') : 'ปิดรับแล้ว'}, สมัครแล้ว ${e.runners.length} คน</span>
    </span></a>`;
  return {
    html: `<h1>รายการวิ่งที่กำลังจะมา</h1>
      ${next.length ? `<div class="bibs">${next.map(card).join('')}</div>` : '<div class="panel"><p>ยังไม่มีรายการวิ่ง ผู้ดูแลเพิ่มรายการได้ที่เมนู “ผู้ดูแล”</p></div>'}
      ${past.length ? `<h2>รายการที่ผ่านมา</h2><div class="bibs">${past.map(card).join('')}</div>` : ''}`,
  };
}

async function pageEvent(id) {
  const e = (await api('list')).find((x) => x.id === id);
  if (!e) return { html: '<div class="panel"><h1>ไม่พบรายการนี้</h1><p><a href="#/">ดูรายการวิ่งทั้งหมด</a></p></div>' };
  const groups = e.distances.map((d) => d.name).concat(e.runners.map((r) => r.distance)).filter((x, i, a) => a.indexOf(x) === i)
    .map((name) => [name, e.runners.filter((r) => r.distance === name)]).filter(([, r]) => r.length);
  return {
    html: `<div class="panel">
        <h1>${esc(e.name)}</h1>
        <dl><div><dt>วันวิ่ง</dt><dd>${thDate(e.date, { dateStyle: 'full' })}</dd></div>
          ${e.place ? `<div><dt>สถานที่</dt><dd>${esc(e.place)}</dd></div>` : ''}
          ${e.deadline ? `<div><dt>ปิดรับสมัคร</dt><dd>${thDate(e.deadline)}</dd></div>` : ''}</dl>
        ${e.note ? `<p class="pre">${esc(e.note)}</p>` : ''}
        <div class="row">${/^https?:/i.test(e.link) ? `<a class="btn ghost" href="${esc(e.link)}" target="_blank" rel="noopener noreferrer">เว็บไซต์ของงาน</a>` : ''}
          <button type="button" class="ghost" id="copy">คัดลอกลิงก์ส่งให้เพื่อน</button></div>
      </div>
      <div class="panel"><h2>สมัครแล้ว ${e.runners.length} คน</h2>
        ${groups.length ? `<dl>${groups.map(([n, r]) => `<div><dt>${esc(n)} (${r.length})</dt><dd>${r.map((x) => esc(x.nickname)).join(', ')}</dd></div>`).join('')}</dl>` : '<p class="muted">ยังไม่มีใครสมัคร</p>'}
      </div>
      <div class="panel">${e.open ? `<h2>กรอกใบสมัคร</h2>${personForm(e, saved('profile', {}))}` : '<p>รายการนี้ปิดรับสมัครแล้ว หากต้องการสมัครเพิ่ม กรุณาติดต่อผู้ดูแลทีม</p>'}</div>`,
    ready() {
      document.getElementById('copy').onclick = async () => {
        try { await navigator.clipboard.writeText(location.href); toast('คัดลอกลิงก์แล้ว'); } catch { prompt('คัดลอกลิงก์นี้', location.href); }
      };
      const form = document.getElementById('person');
      if (form) onSubmit(form, async (fd) => {
        const data = readPerson(fd);
        const key = await api('register', { eventId: e.id, data, consent: !!fd.get('consent') });
        save('mine', [...saved('mine', []), key]);
        rememberProfile(fd, data);
        location.hash = '#/mine';
        toast('ส่งใบสมัครแล้ว');
      });
    },
  };
}

async function myRegs() {
  const keys = saved('mine', []);
  if (!keys.length) return [];
  const [regs, events] = await Promise.all([api('mine', { items: keys }), api('list')]);
  return regs.map((r) => ({ ...r, token: keys.find((k) => k.id === r.id).token, event: events.find((e) => e.id === r.eventId) }))
    .sort((a, b) => (a.event?.date || '').localeCompare(b.event?.date || ''));
}

async function pageMine() {
  const regs = await myRegs();
  const due = regs.filter((r) => !r.paid);
  return {
    html: `<div><h1>ใบสมัครของฉัน</h1><p class="muted">แสดงเฉพาะใบที่ส่งจากเบราว์เซอร์เครื่องนี้</p></div>
      ${regs.length ? `<div class="panel"><p>ค่าสมัครทั้งหมด <b>${baht(sum(regs))}</b>, ยังไม่จ่าย <b>${baht(sum(due))}</b></p></div>` : '<div class="panel"><p>ยังไม่มีใบสมัคร</p><div><a class="btn" href="#/">เลือกรายการวิ่ง</a></div></div>'}
      ${regs.map((r) => `<div class="panel"><div class="head"><h2>${esc(r.event?.name || r.eventName)}</h2><span class="tag ${r.paid ? 'paid' : 'due'}">${r.paid ? 'จ่ายแล้ว' : 'ยังไม่จ่าย'}</span></div>
        <dl><div><dt>ผู้สมัคร</dt><dd>${esc(r.firstName)} ${esc(r.lastName)}</dd></div><div><dt>วันวิ่ง</dt><dd>${thDate(r.event?.date)}</dd></div>
        <div><dt>ระยะ</dt><dd>${esc(r.distance)}</dd></div><div><dt>ค่าสมัคร</dt><dd>${baht(r.price)}</dd></div></dl>
        ${r.paid ? '<p class="muted small">จ่ายเงินแล้ว หากต้องการแก้ไข กรุณาติดต่อผู้ดูแลทีม</p>' : `<div class="row">${r.event?.open ? `<a class="btn ghost" href="#/edit/${esc(r.id)}">แก้ไข</a>` : ''}<button type="button" class="danger" data-cancel="${esc(r.id)}">ยกเลิกใบสมัคร</button></div>`}</div>`).join('')}`,
    ready() {
      app.querySelectorAll('[data-cancel]').forEach((b) => {
        b.onclick = async () => {
          const r = regs.find((x) => x.id === b.dataset.cancel);
          if (!confirm(`ยกเลิกใบสมัครของ ${r.firstName} ในรายการ ${r.eventName}? ข้อมูลจะถูกลบและกู้คืนไม่ได้`)) return;
          b.disabled = true;
          try { await api('cancelMine', { id: r.id, token: r.token }); toast('ยกเลิกแล้ว'); render(); } catch (e) { toast(e.message); b.disabled = false; }
        };
      });
    },
  };
}

async function pageEdit(id) {
  const r = (await myRegs()).find((x) => x.id === id);
  if (!r || !r.event) return { html: '<div class="panel"><h1>ไม่พบใบสมัครนี้</h1><p><a href="#/mine">กลับไปใบสมัครของฉัน</a></p></div>' };
  return {
    html: `<div class="panel"><h1>แก้ไขใบสมัคร: ${esc(r.event.name)}</h1>${personForm(r.event, r, true)}</div>`,
    ready() {
      onSubmit(document.getElementById('person'), async (fd) => {
        const data = readPerson(fd);
        await api('updateMine', { id: r.id, token: r.token, data });
        rememberProfile(fd, data);
        location.hash = '#/mine';
        toast('บันทึกการแก้ไขแล้ว');
      });
    },
  };
}

/* ---------- ผู้ดูแล ---------- */
function pageLogin(message = '') {
  return {
    html: `<div class="panel"><h1>เข้าสู่หน้าผู้ดูแล</h1><form id="login"><label class="f"><span>รหัสผู้ดูแล</span><input name="code" type="password" autocomplete="current-password" required></label><p class="err" role="alert">${esc(message)}</p><div><button>เข้าสู่ระบบ</button></div></form></div>`,
    ready() {
      onSubmit(document.getElementById('login'), async (fd) => {
        const code = fd.get('code').trim();
        await api('adminData', { code });
        sessionStorage.setItem('adminCode', code);
        render();
      });
    },
  };
}

async function adminData() {
  if (!sessionStorage.getItem('adminCode')) return null;
  try { return await admin('adminData'); } catch (e) {
    if (!e.message.includes('รหัสผู้ดูแล')) throw e;
    sessionStorage.removeItem('adminCode');
    return null;
  }
}

async function pageAdmin() {
  const data = await adminData();
  if (!data) return pageLogin();
  const events = data.events.sort(byDate).reverse();
  return {
    html: `<div class="head"><h1>ผู้ดูแล</h1><div class="row"><a class="btn" href="#/admin/edit/new">เพิ่มรายการวิ่ง</a><button type="button" class="ghost" id="logout">ออกจากระบบ</button></div></div>
      ${events.length ? '' : '<div class="panel"><p>ยังไม่มีรายการวิ่ง เริ่มจากกด “เพิ่มรายการวิ่ง”</p></div>'}
      ${events.map((e) => {
        const regs = data.regs.filter((r) => r.eventId === e.id);
        return `<div class="panel"><div class="head"><div><h2>${esc(e.name)}</h2><p class="muted">${thDate(e.date)}</p></div><span class="tag">${isOpen_(e) ? 'เปิดรับ' : 'ปิดรับ'}</span></div>
          <p>สมัคร ${regs.length} คน, ค่าสมัครรวม <b>${baht(sum(regs))}</b>, รับเงินแล้ว <b>${baht(sum(regs.filter((r) => r.paid)))}</b></p>
          <div class="row"><a class="btn ghost" href="#/admin/regs/${esc(e.id)}">ดูผู้สมัคร</a><a class="btn ghost" href="#/admin/edit/${esc(e.id)}">แก้ไขรายการ</a></div></div>`;
      }).join('')}`,
    ready() {
      document.getElementById('logout').onclick = () => { sessionStorage.removeItem('adminCode'); render(); };
    },
  };
}

async function pageAdminEdit(id) {
  const data = await adminData();
  if (!data) return pageLogin();
  const e = id === 'new' ? { distances: [{ name: '', price: '' }] } : data.events.find((x) => x.id === id);
  if (!e) return { html: '<div class="panel"><h1>ไม่พบรายการนี้</h1><p><a href="#/admin">กลับ</a></p></div>' };
  const row = (d) => `<div class="distrow"><input name="dname" aria-label="ชื่อระยะ" placeholder="เช่น 10 กม." maxlength="60" required value="${esc(d.name)}"><input name="dprice" aria-label="ราคา (บาท)" placeholder="บาท" type="number" min="0" step="any" required value="${esc(d.price)}"><button type="button" class="danger" data-del>ลบ</button></div>`;
  const f = (name, label, attrs, value = e[name]) => `<label class="f"><span>${label}</span><input name="${name}" value="${esc(value)}" ${attrs}></label>`;
  return {
    html: `<div class="panel"><h1>${e.id ? 'แก้ไขรายการวิ่ง' : 'เพิ่มรายการวิ่ง'}</h1><form id="event">
      <fieldset>${f('name', 'ชื่อรายการ', 'required maxlength="150"')}${f('date', 'วันวิ่ง', 'type="date" required')}
        ${f('deadline', 'วันปิดรับของทีม <i>(ถ้ามี)</i>', 'type="date"')}${f('place', 'สถานที่ <i>(ถ้ามี)</i>', 'maxlength="200"')}
        ${f('link', 'เว็บไซต์ของงาน <i>(ถ้ามี)</i>', 'type="url" placeholder="https://" maxlength="500"')}
        <label class="f wide"><span>หมายเหตุถึงสมาชิก <i>(ถ้ามี เช่น วิธีโอนเงิน)</i></span><textarea name="note" maxlength="1000">${esc(e.note)}</textarea></label></fieldset>
      <fieldset style="display:block"><legend>ระยะและค่าสมัคร</legend><div id="dists">${e.distances.map(row).join('')}</div><button type="button" class="ghost" id="add">เพิ่มระยะ</button>
        ${e.id ? '<p class="muted small">การแก้ราคาไม่เปลี่ยนยอดของคนที่สมัครไปแล้ว</p>' : ''}</fieldset>
      <div><label class="check"><input type="checkbox" name="needId" ${e.needId ? 'checked' : ''}><span>งานนี้ต้องใช้เลขบัตรประชาชน/พาสปอร์ต</span></label>
        <label class="check"><input type="checkbox" name="needAddress" ${e.needAddress ? 'checked' : ''}><span>งานนี้ต้องใช้ที่อยู่จัดส่ง</span></label>
        <label class="check"><input type="checkbox" name="closed" ${e.status === 'closed' ? 'checked' : ''}><span>ปิดรับสมัคร</span></label></div>
      <p class="err" role="alert"></p>
      <div class="row"><button>บันทึกรายการ</button><a class="btn ghost" href="#/admin">ไม่บันทึก</a>${e.id ? '<button type="button" class="danger" id="del">ลบรายการ</button>' : ''}</div></form></div>`,
    ready() {
      const list = document.getElementById('dists');
      document.getElementById('add').onclick = () => { list.insertAdjacentHTML('beforeend', row({ name: '', price: '' })); list.lastElementChild.querySelector('input').focus(); };
      list.onclick = (ev) => {
        if (!ev.target.matches('[data-del]')) return;
        if (list.children.length > 1) ev.target.parentElement.remove(); else toast('ต้องมีอย่างน้อย 1 ระยะ');
      };
      onSubmit(document.getElementById('event'), async (fd) => {
        const prices = fd.getAll('dprice');
        const event = { id: e.id, needId: !!fd.get('needId'), needAddress: !!fd.get('needAddress'), status: fd.get('closed') ? 'closed' : 'open',
          distances: fd.getAll('dname').map((name, i) => ({ name, price: prices[i] })) };
        ['name', 'date', 'deadline', 'place', 'link', 'note'].forEach((k) => { event[k] = fd.get(k); });
        await admin('adminSaveEvent', { event });
        location.hash = '#/admin';
        toast('บันทึกรายการแล้ว');
      });
      const del = document.getElementById('del');
      if (del) del.onclick = async () => {
        if (!confirm(`ลบรายการ ${e.name}? กู้คืนไม่ได้`)) return;
        try { await admin('adminDeleteEvent', { id: e.id }); location.hash = '#/admin'; toast('ลบรายการแล้ว'); } catch (err) { toast(err.message); }
      };
    },
  };
}

function csvCell(v) {
  let s = String(v ?? '');
  if (/^0?\d{9,15}$/.test(s)) s = `="${s}"`; // ให้ Excel คงเลข 0 นำหน้าและเลขบัตร 13 หลักไว้
  else if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

function downloadCsv(event, regs) {
  const keys = ['distance', 'price', 'paid', ...PERSON_FIELDS];
  const lines = [keys.map((k) => csvCell(REG_LABELS[k])), ...regs.map((r) => keys.map((k) => csvCell(k === 'paid' ? (r.paid ? 'จ่ายแล้ว' : 'ยังไม่จ่าย') : r[k])))];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.map((l) => l.join(',')).join('\r\n')], { type: 'text/csv' }));
  a.download = `${event.date} ${event.name}.csv`.replace(/[\\/:*?"<>|]/g, '-');
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function pageAdminRegs(id) {
  const data = await adminData();
  if (!data) return pageLogin();
  const e = data.events.find((x) => x.id === id);
  if (!e) return { html: '<div class="panel"><h1>ไม่พบรายการนี้</h1><p><a href="#/admin">กลับ</a></p></div>' };
  const regs = data.regs.filter((r) => r.eventId === id);
  const details = PERSON_FIELDS.filter((k) => !['firstName', 'lastName', 'nickname'].includes(k));
  return {
    html: `<div><p><a href="#/admin">กลับไปหน้าผู้ดูแล</a></p><h1>${esc(e.name)}</h1></div>
      <div class="panel"><div class="head"><p>สมัคร ${regs.length} คน, รวม <b>${baht(sum(regs))}</b>, ค้างจ่าย <b>${baht(sum(regs.filter((r) => !r.paid)))}</b></p>
        ${regs.length ? '<button type="button" id="csv">ดาวน์โหลดเป็นไฟล์ Excel (CSV)</button>' : ''}</div>
      ${regs.length ? `<div class="scroll"><table><thead><tr><th>ผู้สมัคร</th><th>ระยะ</th><th class="right">ค่าสมัคร</th><th>การจ่าย</th><th></th></tr></thead><tbody>
        ${regs.map((r) => `<tr><td>${esc(r.firstName)} ${esc(r.lastName)} (${esc(r.nickname)})</td><td>${esc(r.distance)}</td><td class="right num">${baht(r.price)}</td>
          <td><label class="check"><input type="checkbox" data-paid="${esc(r.id)}" ${r.paid ? 'checked' : ''}>จ่ายแล้ว</label></td><td><button type="button" class="ghost" aria-expanded="false" data-more="${esc(r.id)}">รายละเอียด</button></td></tr>
          <tr hidden id="d-${esc(r.id)}"><td colspan="5"><dl>${details.filter((k) => r[k]).map((k) => `<div><dt>${esc(REG_LABELS[k])}</dt><dd>${esc(k === 'birthDate' ? thDate(r[k], { dateStyle: 'long' }) : r[k])}</dd></div>`).join('')}</dl><p style="margin-top:12px"><button type="button" class="danger" data-remove="${esc(r.id)}">ลบใบสมัครนี้</button></p></td></tr>`).join('')}
        </tbody></table></div>` : '<p class="muted">ยังไม่มีใครสมัคร</p>'}</div>`,
    ready() {
      const csv = document.getElementById('csv');
      if (csv) csv.onclick = () => downloadCsv(e, regs);
      app.querySelectorAll('[data-more]').forEach((b) => {
        b.onclick = () => { const d = document.getElementById(`d-${b.dataset.more}`); d.hidden = !d.hidden; b.setAttribute('aria-expanded', String(!d.hidden)); };
      });
      app.querySelectorAll('[data-paid]').forEach((c) => {
        c.onchange = async () => {
          c.disabled = true;
          try { await admin('adminSetPaid', { id: c.dataset.paid, paid: c.checked }); toast('บันทึกแล้ว'); render(); } catch (err) { c.checked = !c.checked; c.disabled = false; toast(err.message); }
        };
      });
      app.querySelectorAll('[data-remove]').forEach((b) => {
        b.onclick = async () => {
          const r = regs.find((x) => x.id === b.dataset.remove);
          if (!confirm(`ลบใบสมัครของ ${r.firstName} ${r.lastName}? กู้คืนไม่ได้`)) return;
          try { await admin('adminDeleteReg', { id: r.id }); toast('ลบแล้ว'); render(); } catch (err) { toast(err.message); }
        };
      });
    },
  };
}

/* ---------- เปลี่ยนหน้า ---------- */
let turn = 0;
let shown;
async function render() {
  const mine = ++turn;
  const hash = location.hash;
  const [, a = '', b, c] = hash.split('/');
  document.querySelectorAll('nav a').forEach((l) => {
    const on = l.getAttribute('href') === { '': '#/', event: '#/', mine: '#/mine', edit: '#/mine', admin: '#/admin' }[a];
    if (on) l.setAttribute('aria-current', 'page'); else l.removeAttribute('aria-current');
  });
  const moved = shown !== hash;
  if (moved) app.innerHTML = '<p class="muted">กำลังโหลด…</p>';
  let page;
  try {
    if (a === 'event') page = await pageEvent(b);
    else if (a === 'mine') page = await pageMine();
    else if (a === 'edit') page = await pageEdit(b);
    else if (a === 'admin' && b === 'edit') page = await pageAdminEdit(c);
    else if (a === 'admin' && b === 'regs') page = await pageAdminRegs(c);
    else if (a === 'admin') page = await pageAdmin();
    else page = await pageEvents();
  } catch (e) {
    page = { html: `<div class="panel"><h1>เปิดหน้านี้ไม่ได้</h1><p>${esc(e.message)}</p><div><button type="button" id="retry">ลองใหม่</button></div></div>`, ready() { document.getElementById('retry').onclick = render; } };
  }
  if (mine !== turn) return; // ผู้ใช้เปลี่ยนไปหน้าอื่นแล้ว
  app.innerHTML = page.html;
  if (page.ready) page.ready();
  if (moved) window.scrollTo(0, 0);
  shown = hash;
}

document.getElementById('brand').textContent = CONFIG.TEAM_NAME;
document.title = `สมัครงานวิ่ง ${CONFIG.TEAM_NAME}`;
if (DEMO) { document.getElementById('demo').hidden = false; seedDemo(); }
window.addEventListener('hashchange', render);
render();
