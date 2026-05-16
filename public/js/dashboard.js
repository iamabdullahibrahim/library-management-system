// ─── Auth ───────────────────────────────────────────────────────
const API = '';
function token(){ return localStorage.getItem('lms_token') || ''; }
function currentUser(){ try{ return JSON.parse(localStorage.getItem('lms_user')||'null'); }catch{ return null; } }
function authHeaders(){ return { 'Content-Type':'application/json', Authorization: 'Bearer '+token() }; }
async function api(method, url, body){
  const opts = { method, headers: authHeaders() };
  if(body) opts.body = JSON.stringify(body);
  const r = await fetch(API+url, opts);
  if(r.status === 401) { logout(); return {}; }
  return r.json();
}
function logout(){
  localStorage.clear();
  window.location.href = '/index.html';
}
function guardAuth(requiredRoles){
  const u = currentUser();
  if(!u || !token()){ logout(); return; }
  if(requiredRoles && !requiredRoles.includes(u.role)){ logout(); return; }
  return u;
}

// ─── Toast ──────────────────────────────────────────────────────
const toastEl = (()=>{ const d=document.createElement('div'); d.className='toast-container'; document.body.appendChild(d); return d; })();
function toast(msg, type='success', duration=3500){
  const icons = { success:'✅', error:'❌', warn:'⚠️', info:'ℹ️' };
  const t = document.createElement('div');
  t.className = `toast toast-${type}`;
  t.innerHTML = `<span>${icons[type]||'•'}</span> ${msg}`;
  toastEl.appendChild(t);
  setTimeout(()=>{ t.style.animation='slideIn .3s ease reverse'; setTimeout(()=>t.remove(), 300); }, duration);
}

// ─── Nav ────────────────────────────────────────────────────────
function navigate(section){
  document.querySelectorAll('.page-section').forEach(s=>s.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n=>n.classList.remove('active'));
  const sec = document.getElementById('sec-'+section);
  const nav = document.querySelector(`[data-nav="${section}"]`);
  if(sec) sec.classList.add('active');
  if(nav) nav.classList.add('active');
  // Update topbar title
  const ttl = document.getElementById('topbar-title');
  if(ttl && nav) ttl.textContent = nav.textContent.trim();
  // Update URL hash
  window.location.hash = '#' + section;
  // Close sidebar on mobile
  document.querySelector('.sidebar')?.classList.remove('open');
  // Call section init if defined
  if(window['init_'+section]) window['init_'+section]();
}

// ─── Modal ──────────────────────────────────────────────────────
function openModal(id){ document.getElementById(id)?.classList.add('open'); }
function closeModal(id){ document.getElementById(id)?.classList.remove('open'); }
// Close on overlay click
document.addEventListener('click', e => {
  if(e.target.classList.contains('modal-overlay')) e.target.classList.remove('open');
});
document.addEventListener('keydown', e => {
  if(e.key==='Escape') document.querySelectorAll('.modal-overlay.open').forEach(m=>m.classList.remove('open'));
});

// ─── Format Helpers ─────────────────────────────────────────────
function fmtDate(d){ if(!d) return '—'; return new Date(d).toLocaleDateString('en-PK',{day:'numeric',month:'short',year:'numeric'}); }
function fmtDateTime(d){ if(!d) return '—'; return new Date(d).toLocaleString('en-PK',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}); }
function fmtCur(n){ return 'PKR '+(Number(n)||0).toLocaleString(); }
function daysLeft(due){
  const diff = Math.ceil((new Date(due)-new Date())/(1000*60*60*24));
  return diff;
}
function statusBadge(status){
  const map = {
    borrowed:'<span class="badge badge-blue">📖 Borrowed</span>',
    returned:'<span class="badge badge-green">✅ Returned</span>',
    overdue:'<span class="badge badge-red">⚠️ Overdue</span>',
    lost:'<span class="badge badge-warn">❌ Lost</span>',
    pending:'<span class="badge badge-warn">🕐 Pending</span>',
    fulfilled:'<span class="badge badge-green">✅ Fulfilled</span>',
    cancelled:'<span class="badge badge-muted">✕ Cancelled</span>',
  };
  return map[status] || `<span class="badge badge-muted">${status}</span>`;
}
function roleBadge(role){
  const map = {
    admin:'<span class="badge badge-red">👑 Admin</span>',
    librarian:'<span class="badge badge-blue">📚 Librarian</span>',
    student:'<span class="badge badge-green">🎓 Student</span>',
  };
  return map[role] || `<span class="badge badge-muted">${role}</span>`;
}
function initials(name){ return (name||'?').split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2); }
function availBadge(avail, total){ return avail > 0 ? `<span class="badge badge-green">${avail}/${total} Available</span>` : `<span class="badge badge-red">Unavailable</span>`; }

// ─── Confirm ─────────────────────────────────────────────────────
function confirm(msg, onYes){
  if(window.confirm(msg)) onYes();
}

// ─── Sidebar Toggle ─────────────────────────────────────────────
document.querySelector('.ham')?.addEventListener('click', ()=>document.querySelector('.sidebar').classList.toggle('open'));

// ─── Notifications ───────────────────────────────────────────────
async function loadNotifications(){
  try{
    const d = await api('GET','/api/admin/notifications');
    if(d.success){
      const dot = document.getElementById('notif-dot');
      if(dot) dot.style.display = d.unread > 0 ? 'block' : 'none';
      const list = document.getElementById('notif-list');
      if(list){
        list.innerHTML = d.notifications.length ? d.notifications.slice(0,8).map(n=>`
          <div class="notif-item" style="padding:12px;border-bottom:1px solid var(--border);${!n.is_read?'background:rgba(201,162,39,.04)':''}">
            <div style="font-size:13px;font-weight:${n.is_read?400:600}">${n.title}</div>
            <div style="font-size:12px;color:var(--muted);margin-top:3px">${n.message}</div>
            <div style="font-size:11px;color:var(--muted2);margin-top:4px">${fmtDateTime(n.created_at)}</div>
          </div>`).join('') : '<div style="padding:20px;text-align:center;color:var(--muted);font-size:13px">No notifications</div>';
      }
      if(d.unread > 0) api('PUT','/api/admin/notifications/read');
    }
  }catch(e){}
}

// ─── Dark/Light Mode ─────────────────────────────────────────────
let isDark = localStorage.getItem('lms_theme') !== 'light';
function toggleTheme(){
  isDark = !isDark;
  document.body.style.filter = isDark ? '' : 'invert(1) hue-rotate(180deg)';
  localStorage.setItem('lms_theme', isDark ? 'dark' : 'light');
  document.getElementById('theme-btn').textContent = isDark ? '🌙' : '☀️';
}
window.addEventListener('DOMContentLoaded', ()=>{
  if(localStorage.getItem('lms_theme')==='light') toggleTheme();
});

// ─── Chart Helper ────────────────────────────────────────────────
function makeChart(canvasId, type, labels, data, label, color='#c9a227'){
  const ctx = document.getElementById(canvasId)?.getContext('2d');
  if(!ctx) return;
  if(ctx._chart) ctx._chart.destroy();
  ctx._chart = new Chart(ctx, {
    type,
    data:{
      labels,
      datasets:[{
        label,
        data,
        backgroundColor: type==='line' ? color+'22' : Array.isArray(color)?color:labels.map((_,i)=>['#c9a227','#5b9cf6','#3ecf8e','#e05c6b','#a78bfa','#f0a940','#22d4c0','#e0803a'][i%8]),
        borderColor: type==='line' ? color : 'transparent',
        borderWidth: type==='line' ? 2 : 0,
        fill: type==='line',
        tension: .4,
        pointBackgroundColor: color,
        pointRadius: 4,
        borderRadius: type==='bar' ? 6 : 0,
      }]
    },
    options:{
      responsive:true,maintainAspectRatio:false,
      plugins:{ legend:{ display: type!=='bar', labels:{ color:'#8892a4', font:{size:12} }}, tooltip:{ backgroundColor:'#0e1628', borderColor:'#1e2d45', borderWidth:1, titleColor:'#e8eaf0', bodyColor:'#8892a4' }},
      scales: type==='doughnut' || type==='pie' ? {} : { x:{ grid:{color:'rgba(255,255,255,.04)'}, ticks:{color:'#8892a4',font:{size:11}} }, y:{ grid:{color:'rgba(255,255,255,.04)'}, ticks:{color:'#8892a4',font:{size:11}} }},
    }
  });
  return ctx._chart;
}

// ─── Hash-based routing ──────────────────────────────────────────
window.addEventListener('hashchange', ()=>{
  const section = location.hash.slice(1);
  if(section) navigate(section);
});

// ─── User Profile render ─────────────────────────────────────────
function renderUserInfo(){
  const u = currentUser();
  if(!u) return;
  document.querySelectorAll('.u-name').forEach(el=>el.textContent=u.full_name||u.username);
  document.querySelectorAll('.u-role').forEach(el=>el.textContent=u.role);
  document.querySelectorAll('.u-avatar').forEach(el=>{
    if(u.profile_picture) el.innerHTML=`<img src="${u.profile_picture}" alt="">`;
    else el.textContent = initials(u.full_name||u.username);
  });
}
