document.documentElement.classList.add('js');

const pagesDemo = location.hostname.endsWith('github.io') || new URLSearchParams(location.search).has('demo');
const demoActor = { user_id: 2, display_name: 'Facilities Team', role: 'staff', department: 'WMG' };
// The preview has no server: demo accounts mirror the seeded admin, staff and viewer users, and the
// signed-in account lives in sessionStorage so a reload keeps the same role.
const demoPassword = 'Demo-Booking-2026!';
const demoAccounts = {
  admin: { user_id: 100, display_name: 'Site Administrator', role: 'admin', department: 'WMG' },
  staff: demoActor,
  viewer: { user_id: 102, display_name: 'Planning Office', role: 'viewer', department: 'WMG' },
};
let demoCurrent = (() => { try { return JSON.parse(sessionStorage.getItem('wmg-demo-actor')); } catch { return null; } })();
function demoSignIn(actor) {
  demoCurrent = actor;
  try { if (actor) sessionStorage.setItem('wmg-demo-actor', JSON.stringify(actor)); else sessionStorage.removeItem('wmg-demo-actor'); } catch { /* Private mode: the role lasts until reload. */ }
  return actor;
}
const demoError = (message, status) => Object.assign(new Error(message), { status });
const demoDirectory = { departments: [{ department_id: 1, name: 'WMG' }, { department_id: 2, name: 'Computer Science' }, { department_id: 3, name: 'Physics' }], courses: [{ course_id: 1, name: 'Artificial Intelligence', department_id: 1 }, { course_id: 2, name: 'Computer Science', department_id: 2 }, { course_id: 3, name: 'Physics', department_id: 3 }] };
const demoResources = [
  ['IMC Project Studio 01', 'Study room', 'WMG'], ['IMC Collaboration Suite', 'Study room', 'WMG'],
  ['IDL Digital Workshop', 'Computer lab', 'Computer Science'], ['IDL Creative Lab', 'Computer lab', 'Computer Science'],
  ['Immersive Media Kit 01', 'Equipment', 'WMG'], ['MEC Materials Station', 'Equipment', 'Physics'],
  ['WMG Academic Skills Suite', 'Support session', 'WMG'], ['NAIC Collaboration Studio', 'Group workspace', 'Computer Science'],
  ['EMB Focus Room 03', 'Study room', 'Physics']
].map(([resource_name, resource_type, department], index) => ({ resource_id: index + 1, resource_name, resource_type, department, active: true, booking_count: 9 - index }));
const demoUsers = [{ user_id: 1, display_name: 'Amelia Hart', role: 'student', department: 'WMG', course: 'Artificial Intelligence', active: true }, ...Object.values(demoAccounts).map((account) => ({ ...account, active: true }))];
const demoBookings = [
  { booking_id: 128, resource_id: 3, resource_name: 'IDL Digital Workshop', user_id: 1, user_name: 'Amelia Hart', department: 'WMG', course: 'Artificial Intelligence', booking_date: '2026-12-01', start_time: '14:00', end_time: '15:00', reason: 'Collaborative study', status: 'confirmed' },
  { booking_id: 126, resource_id: 2, resource_name: 'IMC Collaboration Suite', user_id: 1, user_name: 'Amelia Hart', department: 'WMG', course: 'Artificial Intelligence', booking_date: '2026-12-01', start_time: '13:00', end_time: '14:00', reason: 'Project preparation', status: 'confirmed' },
  { booking_id: 125, resource_id: 1, resource_name: 'IMC Project Studio 01', user_id: 1, user_name: 'Amelia Hart', department: 'WMG', course: 'Artificial Intelligence', booking_date: '2026-12-01', start_time: '09:00', end_time: '10:00', reason: 'Team meeting', status: 'confirmed' }
];


const state = { availabilityMode: 'day', weekPick: null, lastBooking: null, actor: null, resources: [], users: [], bookings: [], editing: null, view: 'overview', overviewEntered: false };
const $ = (id) => document.getElementById(id);
const localDate = (date = new Date()) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
const friendlyDate = (date) => new Date(`${date}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const shortDate = (date) => new Date(`${date}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const motionEnabled = () => !reducedMotion.matches && typeof Element.prototype.animate === 'function';
const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const smoothstep = (edge0, edge1, value) => { const x = clamp((value - edge0) / (edge1 - edge0)); return x * x * (3 - 2 * x); };
const EASE_OUT = 'cubic-bezier(.23,1,.32,1)';
const EASE_ENTER = 'cubic-bezier(.16,1,.3,1)';

// Building photographs. They show WMG buildings or labs, not verified images of each room.
const buildingVisuals = {
  IMC: { name: 'International Manufacturing Centre', image: 'assets/wmg-imc.webp' },
  IDL: { name: 'International Digital Laboratory', image: 'assets/wmg-idl.webp' },
  MEC: { name: 'Materials Engineering Centre', image: 'assets/wmg-materials-lab.webp' },
  NAIC: { name: 'Prof. Lord Bhattacharyya Building', image: 'assets/wmg-naic-detail.webp' },
  EMB: { name: 'WMG campus', image: 'assets/wmg-naic-exterior.webp' },
  IMMERSIVE: { name: 'WMG lab', image: 'assets/wmg-robotics-lab.webp' },
  WMG: { name: 'WMG campus', image: 'assets/wmg-eic.webp' }
};
function resourceVisual(resource) {
  const prefix = resource.resource_name.split(' ')[0].toUpperCase();
  return buildingVisuals[prefix] || buildingVisuals.WMG;
}

/* ---------- Motion helpers ---------- */
function enter(root) {
  if (!root) return;
  root.classList.remove('is-entered');
  // Two frames so the resting "before" state is painted, then the transition runs.
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('is-entered')));
}

function countUp(element, target, { decimals = 0, duration = 1300 } = {}) {
  const final = Number(target);
  if (!Number.isFinite(final)) { element.textContent = target; return; }
  if (!motionEnabled()) { element.textContent = final.toFixed(decimals); return; }
  const start = performance.now();
  const tick = (now) => {
    const t = clamp((now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 4);
    element.textContent = (final * eased).toFixed(decimals);
    if (t < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function stagger(elements, keyframes, { duration = 420, step = 35, delay = 0, easing = EASE_OUT } = {}) {
  if (!motionEnabled()) return;
  [...elements].forEach((element, index) => element.animate(keyframes,
    { duration, delay: delay + index * step, easing, fill: 'backwards' }));
}

const revealObserver = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    entry.target.classList.add('is-in');
    revealObserver.unobserve(entry.target);
  }
}, { threshold: .15, rootMargin: '0px 0px -8% 0px' }) : null;
document.querySelectorAll('[data-reveal]').forEach((element) => {
  if (revealObserver && !reducedMotion.matches) revealObserver.observe(element);
  else element.classList.add('is-in');
});

function updateNavGlider() {
  const active = document.querySelector('.tab.active:not([hidden])');
  const glider = $('nav-glider');
  if (!active || !glider || $('app').hidden) return;
  const tabs = active.closest('.tabs');
  if (tabs.scrollWidth > tabs.clientWidth) {
    tabs.scrollLeft = Math.max(0, active.offsetLeft - (tabs.clientWidth - active.offsetWidth) / 2);
  }
  if (!glider.dataset.ready) glider.style.transition = 'none';
  glider.style.width = `${active.offsetWidth}px`;
  glider.style.height = `${active.offsetHeight}px`;
  glider.style.transform = `translate3d(${active.offsetLeft}px, ${active.offsetTop}px, 0)`;
  glider.style.opacity = '1';
  if (!glider.dataset.ready) requestAnimationFrame(() => { glider.style.transition = ''; glider.dataset.ready = 'true'; });
}

function measureChrome() {
  const sidebar = document.querySelector('.sidebar');
  if (sidebar) document.documentElement.style.setProperty('--sidebar-h', `${sidebar.offsetHeight}px`);
}

/* ---------- Roles ---------- */
const isOperator = () => ['admin', 'staff'].includes(state.actor?.role);
const isStudent = () => state.actor?.role === 'student';
const canBook = () => isOperator() || isStudent();

/* ---------- Loading placeholders ---------- */
// First visits show a shimmer at once; refreshes only show it if the server is slow.
// Once shown it stays at least 320 ms, so it never flickers.
async function withSkeleton(container, html, work) {
  const blank = !container.textContent.trim();
  let shownAt = null;
  const show = () => { container.innerHTML = html; container.setAttribute('aria-busy', 'true'); shownAt = performance.now(); };
  const timer = blank ? (show(), null) : setTimeout(show, 160);
  try {
    return await work();
  } finally {
    clearTimeout(timer);
    if (shownAt !== null) {
      const wait = 320 - (performance.now() - shownAt);
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    }
    container.removeAttribute('aria-busy');
  }
}
const sk = (classes) => `<span class="sk ${classes}"></span>`;
const skeletonRows = (count = 5) => Array.from({ length: count }, (_, index) =>
  `<div class="sk-row">${sk(`sk-line ${['w55', 'w40', 'w65', 'w45', 'w50'][index % 5]}`)}${sk('sk-pill')}${sk('sk-line w30')}${sk('sk-line w75')}</div>`).join('');
const skeletonDay = () => `<div class="availability-head">${sk('sk-img')}<div>${sk('sk-line w30')}${sk('sk-title')}${sk('sk-line w45')}</div></div><div class="slot-grid">${Array.from({ length: 9 }, () => sk('sk-slot')).join('')}</div>`;
const skeletonWeek = () => `<div class="availability-head">${sk('sk-img')}<div>${sk('sk-line w30')}${sk('sk-title')}${sk('sk-line w45')}</div></div><div class="sk-week">${Array.from({ length: 63 }, () => sk('sk-cell')).join('')}</div>`;
const skeletonInsights = () => `<div class="metrics">${Array.from({ length: 4 }, () => `<div class="metric">${sk('sk-line w50')}${sk('sk-num')}</div>`).join('')}</div>
  <div class="chart-grid">${Array.from({ length: 2 }, () => `<section class="panel chart-panel">${sk('sk-title w45')}${Array.from({ length: 6 }, (_, index) => `<div class="sk-bar">${sk('sk-line w100')}${sk(`sk-line ${['w90', 'w75', 'w65', 'w55', 'w40', 'w30'][index]}`)}</div>`).join('')}</section>`).join('')}</div>`;

/* ---------- API and feedback ---------- */
async function api(path, options = {}) {
  if (pagesDemo) {
    const resourceMatch = path.match(/resource_id=(\d+)/);
    const resource = demoResources.find((item) => item.resource_id === Number(resourceMatch?.[1])) || demoResources[0];
    if (path === '/api/session') {
      if (!demoCurrent) throw demoError('Please log in again.', 401);
      return { actor: demoCurrent };
    }
    if (path === '/api/login') {
      const { username, password } = JSON.parse(options.body || '{}');
      const account = demoAccounts[String(username).trim().toLowerCase()];
      if (!account || password !== demoPassword) throw demoError('Invalid username or password.', 401);
      return { actor: demoSignIn(account) };
    }
    if (path === '/api/directory') return demoDirectory;
    if (path === '/api/register') { const body = JSON.parse(options.body); return { actor: demoSignIn({ user_id: 50, display_name: body.display_name, role: 'student', department: 'WMG' }) }; }
    if (path === '/api/logout') { demoSignIn(null); return {}; }
    if (path === '/api/resources') return { resources: demoResources };
    if (path === '/api/users') return { users: demoUsers };
    if (path.startsWith('/api/bookings')) return { bookings: ['student', 'viewer'].includes(demoCurrent?.role) ? [] : demoBookings };
    if (path.startsWith('/api/availability')) return { resource, date: new URLSearchParams(path.split('?')[1]).get('date') || localDate(), slots: Array.from({ length: 9 }, (_, index) => ({ start: `${String(index + 9).padStart(2, '0')}:00`, end: `${String(index + 10).padStart(2, '0')}:00`, available: ![0, 4].includes(index) })) };
    if (path.startsWith('/api/analytics')) return { summary: { total_bookings: 115, effective_bookings: 93, booked_hours: 93, cancellation_rate: .19 }, resources: demoResources.map((item, index) => ({ ...item, booking_count: Math.max(0, 18 - index * 2) })), departments: [{ department: 'WMG', booking_count: 37 }, { department: 'Computer Science', booking_count: 31 }, { department: 'Physics', booking_count: 25 }], hours: [{ hour: '09:00', booking_count: 34 }, { hour: '10:00', booking_count: 34 }, { hour: '14:00', booking_count: 17 }, { hour: '13:00', booking_count: 8 }], daily: Array.from({ length: 14 }, (_, index) => ({ date: localDate(new Date(Date.now() - (13 - index) * 86400000)), booking_count: 6 + (index % 3) })) };
    if (path === '/api/audit') {
      if (demoCurrent?.role !== 'admin') throw demoError('Your role cannot perform this operation.', 403);
      return { events: [
        { event_id: 1, actor_id: 2, booking_id: 125, action: 'create', details: '{"resource_id": 1}', recorded_at: '2026-11-30 10:02:11' },
        { event_id: 2, actor_id: 2, booking_id: 126, action: 'create', details: '{"resource_id": 2}', recorded_at: '2026-11-30 10:05:47' },
        { event_id: 3, actor_id: 100, booking_id: 119, action: 'status', details: '{"from": "confirmed", "to": "cancelled"}', recorded_at: '2026-11-30 14:21:09' },
        { event_id: 4, actor_id: 2, booking_id: 128, action: 'create', details: '{"resource_id": 3}', recorded_at: '2026-12-01 09:12:30' },
        { event_id: 5, actor_id: 100, booking_id: 112, action: 'delete', details: '{}', recorded_at: '2026-12-01 16:40:02' },
      ] };
    }
  }
  const response = await fetch(path, { credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, ...options });
  let data;
  try { data = await response.json(); } catch { data = {}; }
  if (!response.ok) {
    if (response.status === 401 && path !== '/api/session' && path !== '/api/login') showLogin();
    const error = new Error(data.error || `Request failed (${response.status}).`);
    error.status = response.status;
    throw error;
  }
  return data;
}

let toastTimer;
let toastHideTimer;
function toast(message, error = false, { action = null, duration = 4500 } = {}) {
  const box = $('toast');
  clearTimeout(toastTimer);
  clearTimeout(toastHideTimer);
  box.innerHTML = '<span class="toast-text"></span>';
  box.querySelector('.toast-text').textContent = message;
  box.classList.toggle('error', error);
  box.classList.toggle('has-action', Boolean(action));
  if (action) {
    const button = Object.assign(document.createElement('button'), { type: 'button', className: 'toast-action', textContent: action.label });
    button.addEventListener('click', () => { hideToast(); action.onClick(); }, { once: true });
    const bar = Object.assign(document.createElement('i'), { className: 'toast-progress' });
    box.append(button, bar);
    bar.style.setProperty('--toast-ms', `${duration}ms`);
  }
  box.classList.remove('showing');
  box.hidden = false;
  requestAnimationFrame(() => requestAnimationFrame(() => box.classList.add('showing')));
  toastTimer = setTimeout(hideToast, duration);
}
function hideToast() {
  const box = $('toast');
  clearTimeout(toastTimer);
  box.classList.remove('showing');
  toastHideTimer = setTimeout(() => { if (!box.classList.contains('showing')) box.hidden = true; }, 260);
}

/* ---------- Sign in and session ---------- */
function tickClock() {
  $('auth-clock').textContent = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });
}
tickClock();
setInterval(tickClock, 30000);

function showLogin() {
  clearInterval(cardTimer);
  clearInterval(sidebarTimer);
  state.actor = null;
  state.resources = [];
  state.users = [];
  state.bookings = [];
  state.overviewEntered = false;
  resetBookingForm();
  $('app').hidden = true;
  $('auth').hidden = false;
  $('username').value = '';
  $('password').value = '';
  $('login-error').textContent = '';
  $('signup-form').reset();
  $('signup-error').textContent = '';
  setAuthMode('login', { focus: false });
  enter($('auth'));
}

function setLines(element, lines) {
  element.innerHTML = lines.map((line) => `<span class="line"><span>${line}</span></span>`).join('');
}

async function showApp(session) {
  state.actor = session.actor;
  const operator = isOperator();
  const student = isStudent();
  $('actor-label').textContent = session.actor.display_name;
  $('actor-role').textContent = session.actor.role;
  $('actor-initials').textContent = session.actor.display_name.split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase();
  $('top-new-booking').hidden = !canBook();
  $('export-csv').hidden = session.actor.role !== 'admin';
  // Viewers cannot book or read booking records, so their shortcuts lead to what they can open.
  const routes = student
    ? { 'hero-primary': ['availability', 'Find an open time'], 'hero-secondary': ['bookings', 'My bookings'], 'today-link': ['bookings', 'My bookings'], 'quick-action': ['availability', 'Find a time'] }
    : operator
    ? { 'hero-primary': ['availability', 'Find an open time'], 'hero-secondary': ['bookings', 'View bookings'], 'today-link': ['bookings', 'All bookings'], 'quick-action': ['availability', 'Find a time'] }
    : { 'hero-primary': ['resources', 'Browse resources'], 'hero-secondary': ['analytics', 'View insights'], 'today-link': ['analytics', 'See insights'], 'quick-action': ['resources', 'View resources'] };
  for (const [id, [view, label]] of Object.entries(routes)) {
    $(id).dataset.go = view;
    const text = $(id).querySelector('.btn-label');
    if (text) text.textContent = label;
    else $(id).firstChild.textContent = label;
  }
  $('quick-title').textContent = canBook() ? 'Need a room?' : 'Explore spaces';
  $('quick-text').textContent = canBook() ? 'Check open hours and reserve a resource in a few steps.' : 'Browse the spaces and equipment in the collection.';
  $('overview-sub').textContent = canBook() ? 'Find a space, check when it is free and book it in a few steps.' : 'Browse the spaces at WMG and see how they are being used.';
  const allowed = student ? ['overview', 'bookings', 'resources', 'availability']
    : operator ? ['overview', 'bookings', 'resources', 'availability', 'analytics', ...(session.actor.role === 'admin' ? ['activity'] : [])]
    : ['overview', 'resources', 'analytics'];
  document.querySelectorAll('.tab').forEach((tab) => { tab.hidden = !allowed.includes(tab.dataset.view); });
  document.querySelectorAll('.tab-group').forEach((group) => {
    group.hidden = !document.querySelector(`.tab[data-group="${group.dataset.group}"]:not([hidden])`);
  });
  $('now-book').hidden = !canBook();
  const bookingsTab = document.querySelector('.tab[data-view="bookings"] span');
  bookingsTab.textContent = student ? 'My bookings' : 'Bookings';
  viewNames.bookings = bookingsTab.textContent;
  $('bookings-heading').textContent = student ? 'My bookings' : 'Bookings';
  $('bookings-intro').textContent = student ? 'Reserve a space for yourself and keep track of what you have booked.' : 'Plan, change and track reservations in one place.';
  $('booking-form-intro').textContent = student ? 'Pick a resource and a time. Conflicts are checked when you save.' : 'Pick a person, a resource and a time. Conflicts are checked when you save.';
  $('booking-list-title').textContent = student ? 'Your reservations' : 'Reservations';
  $('booking-user-field').hidden = student;
  $('today-title').textContent = student ? 'Your next bookings' : 'Booked today';
  const today = localDate();
  const fortnight = new Date();
  fortnight.setDate(fortnight.getDate() - 13);
  $('today-label').textContent = friendlyDate(today);
  $('overview-date').textContent = friendlyDate(today);
  const hour = new Date().getHours();
  const salutation = hour < 12 ? 'Good morning,' : hour < 17 ? 'Good afternoon,' : 'Good evening,';
  setLines($('overview-greeting'), [escapeHtml(salutation), `<span class="soft">${escapeHtml(session.actor.display_name.split(' ')[0])}.</span>`]);
  $('filter-from').value = today;
  $('filter-to').value = student ? '' : today;
  $('filter-sort').value = student ? 'date' : 'date_desc';
  $('availability-date').value = today;
  $('booking-date').value = today;
  $('report-from').value = localDate(fortnight);
  $('report-to').value = today;
  $('booking-start').value = '10:00';
  $('booking-end').value = '11:00';
  const [resourceData, userData] = await Promise.all([
    api('/api/resources'), operator ? api('/api/users') : Promise.resolve({ users: [] })
  ]);
  state.resources = resourceData.resources;
  state.users = student ? [{ user_id: session.actor.user_id, display_name: session.actor.display_name, role: 'student', active: 1 }] : userData.users;
  fillDirectories();
  $('auth').hidden = true;
  $('app').hidden = false;
  measureChrome();
  await activate('overview', { animateView: false });
  startSidebar();
}

function fillDirectories() {
  const activeResources = state.resources.filter((resource) => resource.active);
  $('sidebar-resource-count').textContent = activeResources.length;
  const resourceOptions = activeResources.map((resource) =>
    `<option value="${resource.resource_id}">${escapeHtml(resource.resource_name)} · ${escapeHtml(resource.resource_type)}</option>`).join('');
  $('booking-resource').innerHTML = resourceOptions;
  $('availability-resource').innerHTML = resourceOptions;
  $('filter-resource').innerHTML = '<option value="">All resources</option>' + state.resources.map((resource) =>
    `<option value="${resource.resource_id}">${escapeHtml(resource.resource_name)}</option>`).join('');
  $('booking-user').innerHTML = state.users.filter((user) => user.active).map((user) =>
    `<option value="${user.user_id}">${escapeHtml(user.display_name)} · ${escapeHtml(user.role)}</option>`).join('');
  const types = [...new Set(state.resources.map((resource) => resource.resource_type))].sort();
  $('resource-type').innerHTML = '<option value="">All types</option>' + types.map((type) =>
    `<option value="${escapeHtml(type)}">${escapeHtml(type)}</option>`).join('');
}

/* ---------- Navigation ---------- */
const viewNames = { overview: 'Overview', bookings: 'Bookings', resources: 'Resources', availability: 'Availability', analytics: 'Insights', activity: 'Activity' };
let navigationGeneration = 0;
async function activate(view, { animateView = true } = {}) {
  const next = $(`${view}-view`);
  if (!next) return;
  dismissBookingSuccess();
  const generation = ++navigationGeneration;
  const current = document.querySelector('.view:not([hidden])');
  state.view = view;
  // The overview fills before it appears so its entrance can count up; other screens open at once
  // and show loading placeholders while their data arrives.
  if (view === 'overview') await loadOverview();
  if (generation !== navigationGeneration) return;
  document.querySelectorAll('.tab').forEach((tab) => {
    const active = tab.dataset.view === view;
    tab.classList.toggle('active', active);
    if (active) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  });
  document.querySelectorAll('.view').forEach((section) => { section.hidden = section !== next; });
  document.querySelectorAll('.backdrop img').forEach((image) => image.classList.toggle('on', image.dataset.for === view));
  next.classList.remove('view-in');
  if (current !== next && animateView && motionEnabled()) { void next.offsetWidth; next.classList.add('view-in'); }
  updateNavGlider();
  window.scrollTo({ top: 0, behavior: 'auto' });
  $('breadcrumb-current').textContent = viewNames[view];
  if (view === 'bookings') await loadBookings();
  if (view === 'resources') loadResources();
  if (view === 'availability') await loadAvailability();
  if (view === 'analytics') await loadAnalytics();
  if (view === 'activity') await loadActivity();
  if (view === 'overview' && !state.overviewEntered) {
    state.overviewEntered = true;
    enter($('overview-hero'));
  } else if (view === 'overview') {
    $('overview-hero').classList.add('is-entered');
  }
  requestScroll();
}

/* ---------- Overview ---------- */
async function loadOverview() {
  const today = localDate();
  const active = state.resources.filter((resource) => resource.active);
  const operator = isOperator();
  if (isStudent()) return loadStudentOverview(today, active);
  try {
    const [report, bookingData] = await Promise.all([
      api(`/api/analytics?date_from=${today}&date_to=${today}`),
      operator ? api(`/api/bookings?date_from=${today}&date_to=${today}&sort=date`) : Promise.resolve({ bookings: [] })
    ]);
    const records = bookingData.bookings;
    const confirmed = records.filter((item) => item.status === 'confirmed').length;
    const totals = [
      [report.summary.total_bookings, 0, 'Bookings today'],
      [operator ? confirmed : report.summary.effective_bookings, 0, operator ? 'Confirmed' : 'Scheduled'],
      [Number(report.summary.booked_hours), 1, 'Hours booked'],
      [active.length, 0, 'Active resources']
    ];
    $('overview-metrics').innerHTML = totals.map(([, , label]) => `<div class="stat"><strong>0</strong><span>${escapeHtml(label)}</span></div>`).join('');
    const firstEntry = !state.overviewEntered;
    $('overview-metrics').querySelectorAll('strong').forEach((element, index) =>
      setTimeout(() => countUp(element, totals[index][0], { decimals: totals[index][1] }), firstEntry && motionEnabled() ? 650 + index * 90 : 0));
    const live = records.filter((item) => item.status !== 'cancelled').slice(0, 6);
    $('overview-booking-list').innerHTML = operator
      ? (live.length ? live.map((item) => `<article class="today-row"><time>${escapeHtml(item.start_time)}</time><div><h3>${escapeHtml(item.resource_name)}</h3><p>${escapeHtml(item.user_name)} · ${escapeHtml(item.reason)}</p></div><span class="chip ${escapeHtml(item.status)}">${escapeHtml(item.status)}</span></article>`).join('')
        : '<p class="empty">No active bookings today.</p>')
      : '<p class="empty">Booking details are available to staff and administrators.</p>';
    if (operator && active.length) {
      const resource = active[0];
      const availability = await api(`/api/availability?resource_id=${resource.resource_id}&date=${today}`);
      const free = availability.slots.filter((slot) => slot.available).length;
      $('overview-availability').innerHTML = `<p class="small-label">Open today</p><h2>${escapeHtml(resource.resource_name)}</h2>
        <div class="avail-number"><b id="avail-free">0</b><span> of ${availability.slots.length} hours</span></div>
        <div class="hour-strip" aria-hidden="true">${availability.slots.map((slot) => `<i class="${slot.available ? '' : 'busy'}" title="${slot.start}"></i>`).join('')}</div>
        <div class="hour-scale"><span>09:00</span><span>13:00</span><span>18:00</span></div>`;
      countUp($('avail-free'), free, { duration: 900 });
      stagger($('overview-availability').querySelectorAll('.hour-strip i'),
        [{ transform: 'scaleY(.15)', opacity: 0 }, { transform: 'scaleY(1)', opacity: 1 }], { duration: 520, step: 45, delay: 250, easing: EASE_ENTER });
    } else {
      $('overview-availability').innerHTML = `<p class="small-label">The collection</p><h2>${active.length} active resources</h2><p class="footnote">Browse the campus resource directory.</p>`;
    }
  } catch (error) {
    $('overview-metrics').innerHTML = `<p class="empty">${escapeHtml(error.message)}</p>`;
    $('overview-booking-list').innerHTML = '';
    $('overview-availability').innerHTML = '';
  }
}

async function openToday(resource, today) {
  const availability = await api(`/api/availability?resource_id=${resource.resource_id}&date=${today}`);
  const free = availability.slots.filter((slot) => slot.available).length;
  $('overview-availability').innerHTML = `<p class="small-label">Open today</p><h2>${escapeHtml(resource.resource_name)}</h2>
    <div class="avail-number"><b id="avail-free">0</b><span> of ${availability.slots.length} hours</span></div>
    <div class="hour-strip" aria-hidden="true">${availability.slots.map((slot) => `<i class="${slot.available ? '' : 'busy'}" title="${slot.start}"></i>`).join('')}</div>
    <div class="hour-scale"><span>09:00</span><span>13:00</span><span>18:00</span></div>`;
  countUp($('avail-free'), free, { duration: 900 });
  stagger($('overview-availability').querySelectorAll('.hour-strip i'),
    [{ transform: 'scaleY(.15)', opacity: 0 }, { transform: 'scaleY(1)', opacity: 1 }], { duration: 520, step: 45, delay: 250, easing: EASE_ENTER });
}

// Students have no access to campus-wide figures, so their overview is about their own bookings.
async function loadStudentOverview(today, active) {
  try {
    const { bookings } = await api(`/api/bookings?date_from=${today}&sort=date`);
    const upcoming = bookings.filter((item) => item.status === 'confirmed');
    const minutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
    const hours = upcoming.reduce((sum, item) => sum + (minutes(item.end_time) - minutes(item.start_time)) / 60, 0);
    const totals = [
      [upcoming.filter((item) => item.booking_date === today).length, 0, 'Booked today'],
      [upcoming.length, 0, 'Upcoming'],
      [hours, 1, 'Hours reserved'],
      [active.length, 0, 'Spaces to book']
    ];
    $('overview-metrics').innerHTML = totals.map(([, , label]) => `<div class="stat"><strong>0</strong><span>${escapeHtml(label)}</span></div>`).join('');
    const firstEntry = !state.overviewEntered;
    $('overview-metrics').querySelectorAll('strong').forEach((element, index) =>
      setTimeout(() => countUp(element, totals[index][0], { decimals: totals[index][1] }), firstEntry && motionEnabled() ? 650 + index * 90 : 0));
    $('overview-booking-list').innerHTML = upcoming.length
      ? upcoming.slice(0, 6).map((item) => `<article class="today-row"><time>${escapeHtml(item.booking_date === today ? item.start_time : shortDate(item.booking_date))}</time><div><h3>${escapeHtml(item.resource_name)}</h3><p>${escapeHtml(item.start_time)}–${escapeHtml(item.end_time)} · ${escapeHtml(item.reason)}</p></div><span class="chip confirmed">confirmed</span></article>`).join('')
      : '<p class="empty">Nothing booked yet. Find an open hour and it will show up here.</p>';
    if (active.length) await openToday(active[0], today);
  } catch (error) {
    $('overview-metrics').innerHTML = `<p class="empty">${escapeHtml(error.message)}</p>`;
  }
}

/* ---------- Bookings ---------- */
function bookingQuery() {
  const query = new URLSearchParams({ sort: $('filter-sort').value });
  if ($('filter-from').value) query.set('date_from', $('filter-from').value);
  if ($('filter-to').value) query.set('date_to', $('filter-to').value);
  for (const [id, key] of [['filter-resource', 'resource_id'], ['filter-status', 'status'], ['filter-keyword', 'keyword']]) {
    if ($(id).value.trim()) query.set(key, $(id).value.trim());
  }
  return query;
}

function saveFile(text, filename, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function fetchBookingsCsv(query) {
  if (pagesDemo) {
    const columns = ['booking_id', 'user_name', 'resource_name', 'booking_date', 'start_time', 'end_time', 'status', 'reason'];
    return '\ufeff' + [columns.join(','), ...demoBookings.map((row) => columns.map((key) => `"${String(row[key]).replace(/"/g, '""')}"`).join(','))].join('\r\n') + '\r\n';
  }
  const response = await fetch(`/api/bookings.csv?${query}`, { credentials: 'same-origin' });
  if (!response.ok) {
    let message = `Export failed (${response.status}).`;
    try { message = (await response.json()).error || message; } catch { /* Keep the status message. */ }
    throw new Error(message);
  }
  return response.text();
}

async function exportBookings() {
  const button = $('export-csv');
  button.disabled = true;
  button.classList.add('is-loading');
  try {
    const query = bookingQuery();
    const text = await fetchBookingsCsv(query);
    const range = [query.get('date_from'), query.get('date_to')].filter(Boolean).join('_to_');
    saveFile(text, `wmg-bookings${range ? `_${range}` : ''}.csv`);
    toast(`Exported ${state.bookings.length} booking${state.bookings.length === 1 ? '' : 's'} to CSV.`);
  } catch (error) { toast(error.message, true); }
  finally {
    button.disabled = false;
    button.classList.remove('is-loading');
  }
}

async function loadBookings({ animate = true } = {}) {
  const query = bookingQuery();
  const data = await withSkeleton($('booking-list'), skeletonRows(), () => api(`/api/bookings?${query}`));
  state.bookings = data.bookings;
  $('booking-count').textContent = `${data.bookings.length} shown`;
  $('booking-list').innerHTML = data.bookings.length ? data.bookings.map(renderBooking).join('') :
    '<div class="empty">No bookings match these filters.</div>';
  if (animate) stagger([...$('booking-list').children].slice(0, 12),
    [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 360, step: 30 });
}

function renderBooking(booking) {
  const status = ['confirmed', 'completed', 'cancelled'].includes(booking.status) ? booking.status : 'confirmed';
  const calendar = booking.status === 'confirmed'
    ? `<button data-action="calendar" data-id="${booking.booking_id}" type="button">${icon('calendar')}Add to calendar</button>` : '';
  const actions = isStudent() ? (booking.status === 'confirmed'
    ? `${calendar}<button data-action="cancel" data-id="${booking.booking_id}" type="button">${icon('cross')}Cancel booking</button>` : '') : [calendar,
    `<button data-action="edit" data-id="${booking.booking_id}" type="button">${icon('pencil')}Edit</button>`,
    booking.status === 'cancelled'
      ? `<button data-action="restore" data-id="${booking.booking_id}" type="button">${icon('swap')}Restore</button>`
      : `<button data-action="cancel" data-id="${booking.booking_id}" type="button">${icon('cross')}Cancel booking</button>`,
    booking.status === 'confirmed'
      ? `<button data-action="complete" data-id="${booking.booking_id}" type="button">${icon('check')}Mark completed</button>` : '',
    state.actor.role === 'admin'
      ? `<button class="danger" data-action="delete" data-id="${booking.booking_id}" type="button">Delete</button>` : ''
  ].join('');
  return `<article class="booking-item" data-booking-id="${booking.booking_id}">
    <div><h3>${escapeHtml(booking.resource_name)}<span class="booking-ref">#${booking.booking_id}</span></h3>
    <p class="when">${escapeHtml(shortDate(booking.booking_date))} · ${escapeHtml(booking.start_time)}–${escapeHtml(booking.end_time)}</p></div>
    <span class="chip ${status}">${escapeHtml(status)}</span>
    <p class="who">${escapeHtml(booking.user_name)} · ${escapeHtml(booking.department)}${booking.course ? ` · ${escapeHtml(booking.course)}` : ''}</p>
    <p class="why">${escapeHtml(booking.reason)}</p><div class="row-actions">${actions}</div></article>`;
}

function dismissBookingSuccess() {
  $('booking-success').hidden = true;
}

function resetBookingForm() {
  state.editing = null;
  dismissBookingSuccess();
  $('booking-form-title').textContent = 'New booking';
  $('booking-submit').textContent = 'Create booking';
  $('cancel-edit').hidden = true;
  $('booking-reason').value = '';
  document.querySelector('.form-panel').classList.remove('is-editing');
}

function editBooking(booking) {
  dismissBookingSuccess();
  state.editing = booking.booking_id;
  $('booking-form-title').textContent = `Edit booking #${booking.booking_id}`;
  $('booking-submit').textContent = 'Save changes';
  $('cancel-edit').hidden = false;
  $('booking-user').value = String(booking.user_id);
  $('booking-resource').value = String(booking.resource_id);
  $('booking-date').value = booking.booking_date;
  $('booking-start').value = booking.start_time;
  $('booking-end').value = booking.end_time;
  $('booking-reason').value = booking.reason;
  document.querySelector('.form-panel').classList.add('is-editing');
  document.querySelector('.form-panel').scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth', block: 'start' });
}

function spotlightBooking(id) {
  const row = document.querySelector(`.booking-item[data-booking-id="${id}"]`);
  if (!row) return;
  row.scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth', block: 'center' });
  row.classList.remove('flash');
  void row.offsetWidth;
  row.classList.add('flash');
}

async function saveBooking(event) {
  event.preventDefault();
  const payload = {
    user_id: Number($('booking-user').value), resource_id: Number($('booking-resource').value),
    booking_date: $('booking-date').value, start_time: $('booking-start').value,
    end_time: $('booking-end').value, reason: $('booking-reason').value.trim()
  };
  const editing = state.editing;
  const submit = $('booking-submit');
  submit.disabled = true;
  submit.classList.add('is-loading');
  submit.textContent = editing ? 'Saving changes' : 'Creating booking';
  try {
    const data = await api(editing ? `/api/bookings/${editing}` : '/api/bookings',
      { method: editing ? 'PUT' : 'POST', body: JSON.stringify(payload) });
    toast(`Booking #${data.booking.booking_id} ${editing ? 'updated' : 'created'}.`);
    resetBookingForm();
    if (!editing) {
      state.lastBooking = data.booking;
      const booked = data.booking;
      const visual = resourceVisual(state.resources.find((item) => item.resource_id === booked.resource_id) || booked);
      $('booking-success').innerHTML = `<div class="ticket-photo"><img src="${visual.image}" alt=""></div>
        <div class="ticket-body">
          <div class="ticket-status"><svg class="tick-draw" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m7.5 12.4 3 3 6-6.3"/></svg><strong>Booking confirmed</strong><span class="ticket-ref">#${booked.booking_id}</span></div>
          <h3>${escapeHtml(booked.resource_name)}</h3>
          <p class="ticket-when">${escapeHtml(friendlyDate(booked.booking_date))}<br><b>${escapeHtml(booked.start_time)}–${escapeHtml(booked.end_time)}</b></p>
          <p class="ticket-where">${escapeHtml(visual.name)} · WMG</p>
          <div class="ticket-actions"><button type="button" class="btn btn-dark btn-small" data-ics="${booked.booking_id}">${icon('calendar')}Add to calendar</button><button type="button" class="btn btn-quiet btn-small" data-spotlight="${booked.booking_id}">View in list</button><button type="button" class="ticket-close" data-dismiss aria-label="Close confirmation">${icon('cross')}</button></div>
        </div>`;
      $('booking-success').hidden = false;
    }
    $('filter-from').value = data.booking.booking_date;
    $('filter-to').value = data.booking.booking_date;
    await loadBookings({ animate: false });
    spotlightBooking(data.booking.booking_id);
    refreshSidebar();
  } catch (error) { toast(error.message, true); }
  finally {
    submit.disabled = false;
    submit.classList.remove('is-loading');
    submit.textContent = state.editing ? 'Save changes' : 'Create booking';
  }
}

async function bookingAction(event) {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  dismissBookingSuccess();
  const id = Number(button.dataset.id);
  const booking = state.bookings.find((item) => item.booking_id === id);
  if (!booking) return;
  const action = button.dataset.action;
  if (action === 'edit') return editBooking(booking);
  if (action === 'cancel') return scheduleCancel(booking);
  if (action === 'calendar') return downloadCalendar(booking);
  if (action === 'delete' && prompt(`Permanently delete booking #${id}? Type DELETE to confirm.`) !== 'DELETE') return;
  try {
    if (action === 'delete') await api(`/api/bookings/${id}`, { method: 'DELETE' });
    else await api(`/api/bookings/${id}/status`, { method: 'POST', body: JSON.stringify({ status:
      action === 'cancel' ? 'cancelled' : action === 'complete' ? 'completed' : 'confirmed' }) });
    toast(action === 'delete' ? `Booking #${id} deleted.` : `Booking #${id} changed.`);
    refreshSidebar();
    await loadBookings({ animate: false });
    if (action !== 'delete') spotlightBooking(id);
  } catch (error) { toast(error.message, true); }
}

// Cancelling waits five seconds before it reaches the server, so Undo needs no extra permission.
const UNDO_MS = 5000;
let pendingCancel = null;
function scheduleCancel(booking) {
  if (pendingCancel) commitCancel();
  const row = document.querySelector(`.booking-item[data-booking-id="${booking.booking_id}"]`);
  row?.classList.add('is-cancelling');
  pendingCancel = { id: booking.booking_id, timer: setTimeout(commitCancel, UNDO_MS) };
  toast(`Cancelling booking #${booking.booking_id}…`, false, { duration: UNDO_MS, action: { label: 'Undo', onClick: () => undoCancel(booking.booking_id) } });
}
function undoCancel(id) {
  if (pendingCancel?.id !== id) return;
  clearTimeout(pendingCancel.timer);
  pendingCancel = null;
  const row = document.querySelector(`.booking-item[data-booking-id="${id}"]`);
  row?.classList.remove('is-cancelling');
  if (row) spotlightBooking(id);
  toast(`Booking #${id} kept.`);
}
async function commitCancel({ keepalive = false } = {}) {
  if (!pendingCancel) return;
  const { id, timer } = pendingCancel;
  clearTimeout(timer);
  pendingCancel = null;
  try {
    await api(`/api/bookings/${id}/status`, { method: 'POST', keepalive, body: JSON.stringify({ status: 'cancelled' }) });
    if (keepalive) return;
    toast(`Booking #${id} cancelled. Its time is free again.`);
    refreshSidebar();
    if (state.view === 'bookings') await loadBookings({ animate: false });
  } catch (error) {
    document.querySelector(`.booking-item[data-booking-id="${id}"]`)?.classList.remove('is-cancelling');
    toast(error.message, true);
  }
}
window.addEventListener('pagehide', () => { commitCancel({ keepalive: true }); });

/* ---------- Calendar file ---------- */
function bookingIcs(booking) {
  const resource = state.resources.find((item) => item.resource_id === booking.resource_id) || { resource_name: booking.resource_name };
  const place = resourceVisual(resource).name;
  const text = (value) => String(value).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
  const stamp = (date, time) => `${date.replace(/-/g, '')}T${time.replace(':', '')}00`;
  const now = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  // Floating local times: calendars show them at the stated UK hour.
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//WMG Spaces//Student project//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT', `UID:wmg-spaces-booking-${booking.booking_id}@localhost`, `DTSTAMP:${now}`,
    `DTSTART:${stamp(booking.booking_date, booking.start_time)}`, `DTEND:${stamp(booking.booking_date, booking.end_time)}`,
    `SUMMARY:${text(`${booking.resource_name} · WMG Spaces`)}`, `LOCATION:${text(`${place}, WMG, University of Warwick`)}`,
    `DESCRIPTION:${text(`Booking #${booking.booking_id}: ${booking.reason}`)}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n') + '\r\n';
}
function downloadCalendar(booking) {
  saveFile(bookingIcs(booking), `wmg-booking-${booking.booking_id}.ics`, 'text/calendar;charset=utf-8');
  toast(`Calendar file for booking #${booking.booking_id} downloaded.`);
}

/* ---------- Resources ---------- */
function loadResources() {
  const selected = $('resource-type').value;
  const resources = state.resources.filter((resource) => !selected || resource.resource_type === selected);
  const active = state.resources.filter((resource) => resource.active).length;
  $('resource-total').textContent = `${active} available`;
  $('resource-grid').innerHTML = resources.map((resource) => {
    const visual = resourceVisual(resource);
    return `<article class="resource-card ${resource.active ? '' : 'archived'}">
      <div class="resource-photo"><img src="${visual.image}" alt="${escapeHtml(visual.name)} at WMG" loading="lazy"><span class="resource-state ${resource.active ? 'active' : ''}">${resource.active ? 'Available to book' : 'Archived'}</span></div>
      <div class="resource-card-body"><p class="resource-building">${escapeHtml(visual.name)}</p><h2>${escapeHtml(resource.resource_name)}</h2>
      <p class="resource-facts"><span>${escapeHtml(resource.resource_type)}</span><span>${escapeHtml(resource.department)}</span></p>
      ${resource.active && state.actor.role !== 'viewer' ? `<button class="text-link" type="button" data-resource="${resource.resource_id}">See open hours${icon('arrow')}</button>` : ''}</div>
    </article>`;
  }).join('') || '<div class="empty">No resources match this type.</div>';
  stagger($('resource-grid').children, [{ opacity: 0, transform: 'translateY(14px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 480, step: 50, easing: EASE_ENTER });
}

/* ---------- Availability ---------- */
const HOURS = Array.from({ length: 9 }, (_, index) => index + 9);
const pad = (hour) => `${String(hour).padStart(2, '0')}:00`;
const addDays = (date, days) => { const next = new Date(`${date}T12:00:00`); next.setDate(next.getDate() + days); return localDate(next); };
const weekStart = (date) => { const day = new Date(`${date}T12:00:00`).getDay(); return addDays(date, -((day + 6) % 7)); };
const isPast = (date, hour) => { const today = localDate(); return date < today || (date === today && hour <= new Date().getHours()); };

function setAvailabilityMode(mode) {
  state.availabilityMode = mode;
  document.querySelectorAll('.seg button').forEach((button) => {
    const on = button.dataset.mode === mode;
    button.classList.toggle('is-active', on);
    button.setAttribute('aria-checked', String(on));
  });
  document.querySelector('.seg').classList.toggle('is-week', mode === 'week');
}

function availabilityHead(resource, subtitle) {
  const visual = resourceVisual(resource);
  return `<div class="availability-head"><img src="${visual.image}" alt="${escapeHtml(visual.name)} at WMG"><div><span>${escapeHtml(visual.name)}</span><h2>${escapeHtml(resource.resource_name)}</h2><p>${escapeHtml(subtitle)}</p></div></div>`;
}

async function loadAvailability() {
  const resourceId = $('availability-resource').value;
  const date = $('availability-date').value;
  const week = state.availabilityMode === 'week';
  const result = $('availability-result');
  clearWeekSelection();
  try {
    const days = week ? Array.from({ length: 7 }, (_, index) => addDays(weekStart(date), index)) : [date];
    const data = await withSkeleton(result, week ? skeletonWeek() : skeletonDay(), () =>
      Promise.all(days.map((day) => api(`/api/availability?${new URLSearchParams({ resource_id: resourceId, date: day })}`))));
    if (week) return renderWeek(data);
    const [day] = data;
    const open = day.slots.filter((slot) => slot.available).length;
    result.innerHTML = `${availabilityHead(day.resource, `${friendlyDate(day.date)} · ${open} of ${day.slots.length} hours open`)}
      <div class="timeline-legend"><span>Open</span><span>Reserved</span></div>
      <div class="slot-grid" role="group" aria-label="One-hour booking slots">${day.slots.map((slot) => `<button class="slot ${slot.available ? '' : 'busy'}" type="button"
        data-start="${slot.start}" data-end="${slot.end}" ${slot.available ? '' : 'disabled'} aria-label="${slot.start} to ${slot.end}, ${slot.available ? 'available' : 'reserved'}">
        <span><strong>${slot.start}</strong><small>to ${slot.end}</small></span><span class="slot-state">${slot.available ? 'Book' : 'Reserved'}</span></button>`).join('')}</div>`;
    stagger(result.querySelectorAll('.slot'), [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 460, step: 40, easing: EASE_ENTER });
  } catch (error) { result.innerHTML = `<div class="empty">${escapeHtml(error.message)}</div>`; }
}

function renderWeek(days) {
  const today = localDate();
  let open = 0;
  const header = days.map((day) => {
    const when = new Date(`${day.date}T12:00:00`);
    return `<div class="wk-day ${day.date === today ? 'is-today' : ''}"><span>${when.toLocaleDateString('en-GB', { weekday: 'short' })}</span><b>${when.getDate()}</b></div>`;
  }).join('');
  const rows = HOURS.map((hour, row) => `<div class="wk-hour">${pad(hour)}</div>` + days.map((day, column) => {
    const slot = day.slots[row];
    const past = isPast(day.date, hour);
    const kind = !slot.available ? 'busy' : past ? 'past' : 'free';
    if (kind === 'free') open += 1;
    const label = `${friendlyDate(day.date)}, ${slot.start} to ${slot.end}, ${kind === 'free' ? 'open' : kind === 'busy' ? 'reserved' : 'in the past'}`;
    return `<button type="button" class="wk-cell ${kind}" data-date="${day.date}" data-hour="${hour}" data-col="${column}" data-row="${row}" ${kind === 'free' ? '' : 'disabled'} aria-label="${escapeHtml(label)}"></button>`;
  }).join('')).join('');
  const first = days[0].date;
  const last = days[days.length - 1].date;
  $('availability-result').innerHTML = `${availabilityHead(days[0].resource, `${shortDate(first)} – ${shortDate(last)} · ${open} open hours this week`)}
    <div class="timeline-legend"><span>Open</span><span>Reserved</span><span class="past">Past</span></div>
    <div class="week-scroll"><div class="week-grid" role="grid" aria-label="Open hours for the week"><div class="wk-corner"></div>${header}${rows}</div></div>
    <div id="week-pick" class="week-pick" hidden></div>`;
  const cells = [...$('availability-result').querySelectorAll('.wk-cell')];
  if (motionEnabled()) cells.forEach((cell) => cell.animate([{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }],
    { duration: 420, delay: Number(cell.dataset.col) * 45 + Number(cell.dataset.row) * 22, easing: EASE_ENTER, fill: 'backwards' }));
}

// Drag down one day's column to choose consecutive open hours; a tap or keypress chooses one hour.
let weekDrag = null;
function cellsFor(date) { return [...document.querySelectorAll(`.wk-cell[data-date="${date}"]`)]; }
function paintWeekSelection(date, from, to) {
  document.querySelectorAll('.wk-cell.sel').forEach((cell) => cell.classList.remove('sel', 'sel-start', 'sel-end'));
  for (const cell of cellsFor(date)) {
    const hour = Number(cell.dataset.hour);
    if (hour >= from && hour <= to) cell.classList.add('sel');
    if (hour === from) cell.classList.add('sel-start');
    if (hour === to) cell.classList.add('sel-end');
  }
}
function extendTo(anchor, hour) {
  // Grow from the anchor towards the pointer, stopping at the first hour that is not open.
  const free = new Set(cellsFor(anchor.date).filter((cell) => cell.classList.contains('free')).map((cell) => Number(cell.dataset.hour)));
  let from = anchor.hour;
  let to = anchor.hour;
  if (hour > anchor.hour) while (to < hour && free.has(to + 1)) to += 1;
  if (hour < anchor.hour) while (from > hour && free.has(from - 1)) from -= 1;
  return [from, to];
}
function showWeekPick(date, from, to) {
  state.weekPick = { date, from, to };
  const box = $('week-pick');
  const hours = to - from + 1;
  box.innerHTML = `<div><span class="small-label">Selected</span><strong>${escapeHtml(friendlyDate(date))}</strong><p>${pad(from)}–${pad(to + 1)} · ${hours} hour${hours === 1 ? '' : 's'}</p></div>
    <div class="week-pick-actions"><button type="button" class="btn btn-quiet btn-small" data-pick="clear">Clear</button><button type="button" class="btn btn-accent btn-small" data-pick="book">Book ${hours === 1 ? 'this hour' : 'these hours'}${icon('arrow')}</button></div>`;
  const wasHidden = box.hidden;
  box.hidden = false;
  if (wasHidden && motionEnabled()) box.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: EASE_ENTER });
}
function clearWeekSelection() {
  state.weekPick = null;
  document.querySelectorAll('.wk-cell.sel').forEach((cell) => cell.classList.remove('sel', 'sel-start', 'sel-end'));
  if ($('week-pick')) $('week-pick').hidden = true;
}
async function bookRange(date, start, end) {
  resetBookingForm();
  $('booking-resource').value = $('availability-resource').value;
  $('booking-date').value = date;
  $('booking-start').value = start;
  $('booking-end').value = end;
  await activate('bookings');
  $('booking-reason').focus();
}

$('availability-result').addEventListener('pointerdown', (event) => {
  const cell = event.target.closest('.wk-cell.free');
  if (!cell || event.button > 0) return;
  event.preventDefault();
  weekDrag = { date: cell.dataset.date, hour: Number(cell.dataset.hour), moved: false };
  paintWeekSelection(weekDrag.date, weekDrag.hour, weekDrag.hour);
});
window.addEventListener('pointermove', (event) => {
  if (!weekDrag) return;
  const cell = document.elementFromPoint(event.clientX, event.clientY)?.closest('.wk-cell');
  if (!cell || cell.dataset.date !== weekDrag.date) return;
  weekDrag.moved = true;
  const [from, to] = extendTo(weekDrag, Number(cell.dataset.hour));
  weekDrag.range = [from, to];
  paintWeekSelection(weekDrag.date, from, to);
});
window.addEventListener('pointerup', () => {
  if (!weekDrag) return;
  const [from, to] = weekDrag.range || [weekDrag.hour, weekDrag.hour];
  showWeekPick(weekDrag.date, from, to);
  weekDrag = null;
});
$('availability-result').addEventListener('click', (event) => {
  // Keyboard activation arrives as a click with detail 0.
  const cell = event.target.closest('.wk-cell.free');
  if (cell && event.detail === 0) {
    const hour = Number(cell.dataset.hour);
    paintWeekSelection(cell.dataset.date, hour, hour);
    showWeekPick(cell.dataset.date, hour, hour);
  }
  const pick = event.target.closest('[data-pick]');
  if (pick?.dataset.pick === 'clear') clearWeekSelection();
  if (pick?.dataset.pick === 'book' && state.weekPick) {
    const { date, from, to } = state.weekPick;
    bookRange(date, pad(from), pad(to + 1)).catch((error) => toast(error.message, true));
  }
});

async function chooseSlot(event) {
  const button = event.target.closest('.slot:not(.busy)');
  if (!button) return;
  button.classList.add('selected');
  await bookRange($('availability-date').value, button.dataset.start, button.dataset.end);
}

/* ---------- Insights ---------- */
function barRows(items, labelKey, maxItems = 10) {
  const visible = items.slice(0, maxItems);
  if (!visible.length) return '<p class="empty">No bookings in this period.</p>';
  const max = Math.max(1, ...visible.map((item) => Number(item.booking_count)));
  return visible.map((item) => `<div class="bar-row"><span class="bar-label" title="${escapeHtml(item[labelKey])}">${escapeHtml(item[labelKey])}</span>
    <span class="bar" role="img" aria-label="${escapeHtml(item[labelKey])}: ${Number(item.booking_count)}"><i data-share="${(Number(item.booking_count) / max).toFixed(4)}"></i></span>
    <span class="bar-value">${Number(item.booking_count)}</span></div>`).join('');
}

async function loadAnalytics() {
  const query = new URLSearchParams({ date_from: $('report-from').value, date_to: $('report-to').value });
  try {
    const data = await withSkeleton($('analytics-result'), skeletonInsights(), () => api(`/api/analytics?${query}`));
    const summary = data.summary;
    const activeResources = data.resources.filter((resource) => resource.active);
    const mostBooked = activeResources.find((resource) => resource.booking_count > 0);
    const leastBooked = [...activeResources].sort((a, b) => a.booking_count - b.booking_count)[0];
    const peakHour = [...data.hours].sort((a, b) => b.booking_count - a.booking_count)[0];
    $('analytics-result').innerHTML = `<div class="metrics">
      <div class="metric"><span>Total bookings</span><strong data-count="${summary.total_bookings}">0</strong></div>
      <div class="metric"><span>Active or completed</span><strong data-count="${summary.effective_bookings}">0</strong></div>
      <div class="metric"><span>Booked hours</span><strong data-count="${Number(summary.booked_hours)}" data-decimals="1">0</strong></div>
      <div class="metric"><span>Cancellation rate</span><strong>${summary.cancellation_rate === null ? '—' : `<span data-count="${Math.round(summary.cancellation_rate * 100)}">0</span>%`}</strong></div></div>
      <div class="insight-grid">
        <div class="insight"><span>Most booked resource</span><strong>${escapeHtml(mostBooked?.resource_name || 'No bookings')}</strong><small>${mostBooked ? `${mostBooked.booking_count} effective bookings` : 'in this range'}</small></div>
        <div class="insight"><span>Lowest demand</span><strong>${escapeHtml(leastBooked?.resource_name || 'No resources')}</strong><small>${leastBooked ? `${leastBooked.booking_count} effective bookings` : 'in this range'}</small></div>
        <div class="insight"><span>Busiest start hour</span><strong>${peakHour?.booking_count ? escapeHtml(peakHour.hour) : '—'}</strong><small>${peakHour?.booking_count || 0} bookings begin then</small></div>
      </div>
      <div class="chart-grid"><section class="panel chart-panel"><h2>Resource demand</h2><p>Non-cancelled bookings</p>${barRows(data.resources, 'resource_name')}</section>
      <section class="panel chart-panel"><h2>Daily bookings</h2><p>The last 14 days of the selected range</p>${barRows(data.daily.slice(-14), 'date', 14)}</section>
      <section class="panel chart-panel"><h2>Demand by department</h2><p>The booking person's department</p>${barRows(data.departments, 'department')}</section>
      <section class="panel chart-panel"><h2>Busiest start times</h2><p>Bookings grouped by start hour</p>${barRows(data.hours.filter((hour) => hour.booking_count > 0).sort((a, b) => b.booking_count - a.booking_count), 'hour', 8)}</section></div>`;
    $('analytics-result').querySelectorAll('[data-count]').forEach((element) =>
      countUp(element, element.dataset.count, { decimals: Number(element.dataset.decimals || 0) }));
    // Bars grow from zero so the comparison reads as it draws. Set via CSSOM: the page CSP blocks style attributes.
    $('analytics-result').querySelectorAll('.bar i').forEach((bar, index) => {
      const share = Number(bar.dataset.share);
      bar.style.transform = `scaleX(${share})`;
      if (motionEnabled()) bar.animate([{ transform: 'scaleX(0)' }, { transform: `scaleX(${share})` }],
        { duration: 750, delay: 120 + (index % 14) * 30, easing: EASE_ENTER, fill: 'backwards' });
    });
  } catch (error) { $('analytics-result').innerHTML = `<div class="empty">${escapeHtml(error.message)}</div>`; }
}

/* ---------- Activity ---------- */
async function loadActivity() {
  const data = await withSkeleton($('activity-list'), skeletonRows(6), () => api('/api/audit'));
  const events = data.events.slice(-40).reverse();
  const titles = { create: 'Booking created', update: 'Booking updated', status: 'Status changed', delete: 'Booking deleted' };
  const icons = { create: 'plus', update: 'pencil', status: 'swap', delete: 'cross' };
  $('activity-list').innerHTML = events.length ? events.map((event) => {
    let details = {};
    try { details = JSON.parse(event.details); } catch { /* Keep the event readable. */ }
    const actor = state.users.find((user) => user.user_id === event.actor_id);
    const description = event.action === 'status'
      ? `${details.from || 'Unknown'} → ${details.to || 'Unknown'}`
      : event.action === 'delete' ? 'Record removed; audit event retained'
        : details.resource_id ? `Resource #${details.resource_id}` : 'Booking record';
    return `<article class="activity-item"><span class="activity-icon ${escapeHtml(event.action)}">${icon(icons[event.action] || 'activity')}</span>
      <div><h3>${escapeHtml(titles[event.action] || 'Booking event')} <span>#${event.booking_id}</span></h3>
      <p>${escapeHtml(description)} · ${escapeHtml(actor?.display_name || `User #${event.actor_id}`)}</p></div>
      <time>${escapeHtml(event.recorded_at)}</time></article>`;
  }).join('') : '<div class="empty">No changes have been recorded yet.</div>';
  stagger([...$('activity-list').children].slice(0, 12), [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 360, step: 30 });
}

/* ---------- Scroll-driven overview: hero, pinned campus walk, statement, panorama ---------- */
const cine = $('cine');
const shots = [...cine.querySelectorAll('.cine-shot')];
const shotImages = shots.map((shot) => shot.querySelector('img'));
const words = [...cine.querySelectorAll('[data-word]')];
const chapters = [...cine.querySelectorAll('[data-chapter]')];
const statement = $('statement-text');
statement.innerHTML = statement.textContent.trim().split(/\s+/).map((word) => `<span class="w">${escapeHtml(word)}</span> `).join('');
const statementWords = [...statement.querySelectorAll('.w')];
let cineSmooth = null;
let scrollPending = false;

function requestScroll() {
  if (scrollPending) return;
  scrollPending = true;
  requestAnimationFrame(updateScroll);
}

function updateScroll() {
  scrollPending = false;
  if ($('app').hidden || state.view !== 'overview') return;
  const vh = window.innerHeight;
  const still = reducedMotion.matches;

  // Hero: the photograph pushes in and the copy lifts away as the page scrolls past it.
  const hero = $('overview-hero');
  const heroRect = hero.getBoundingClientRect();
  hero.style.setProperty('--hp', still ? '0' : clamp(-heroRect.top / Math.max(1, heroRect.height)).toFixed(4));

  // Campus walk: the stage pins while three chapters scrub past.
  const rect = cine.getBoundingClientRect();
  const stage = cine.querySelector('.cine-stage');
  const travel = Math.max(1, rect.height - stage.offsetHeight);
  const stickyTop = parseFloat(getComputedStyle(stage).top) || 0;
  const target = clamp((stickyTop - rect.top) / travel);
  cineSmooth = cineSmooth === null || still ? target : cineSmooth + (target - cineSmooth) * .16;
  if (Math.abs(cineSmooth - target) < .0005) cineSmooth = target;
  const p = cineSmooth;
  const entry = still ? 1 : smoothstep(vh, vh * .15, rect.top);
  cine.querySelector('.cine-frame').style.setProperty('--cine-inset', `${((1 - entry) * 7).toFixed(2)}%`);
  const count = shots.length;
  const index = Math.min(count - 1, Math.floor(p * count));
  shots.forEach((shot, i) => shot.classList.toggle('is-active', i === index));
  shotImages.forEach((image, i) => {
    const local = clamp(p * count - i);
    image.style.setProperty('--shot-scale', still ? '1' : (1.14 - local * .14).toFixed(4));
  });
  words.forEach((word, i) => {
    const local = p * count - i;
    const visible = smoothstep(-.05, .3, local) * (1 - smoothstep(.7, 1.02, local));
    word.style.setProperty('--wo', (still ? (i === index ? 1 : 0) : visible).toFixed(3));
    word.style.setProperty('--wy', `${still ? 0 : ((.5 - clamp(local)) * 140).toFixed(1)}px`);
    word.style.setProperty('--ws', still ? '1' : (.94 + clamp(local) * .08).toFixed(4));
  });
  chapters.forEach((chapter, i) => {
    const local = p * count - i;
    const visible = still ? (i === index ? 1 : 0) : smoothstep(.12, .32, local) * (1 - smoothstep(.78, .96, local));
    chapter.style.setProperty('--co', visible.toFixed(3));
    chapter.style.setProperty('--cy', `${still ? 0 : ((1 - visible) * 24).toFixed(1)}px`);
  });
  $('cine-index').textContent = String(index + 1).padStart(2, '0');
  $('cine-bar').parentElement.parentElement.style.setProperty('--cp', p.toFixed(4));

  // Statement: words light up at reading pace.
  const sRect = statement.getBoundingClientRect();
  const sProgress = still ? 1 : clamp((vh * .82 - sRect.top) / (sRect.height + vh * .3));
  const lit = Math.round(sProgress * statementWords.length);
  statementWords.forEach((word, i) => word.classList.toggle('on', i < lit));

  // Panorama: the building drifts a little slower than the page.
  const pano = $('panorama-img');
  const pRect = pano.parentElement.getBoundingClientRect();
  const pProgress = clamp((vh - pRect.top) / (vh + pRect.height));
  pano.style.setProperty('--py', `${still ? 0 : ((pProgress - .5) * -34).toFixed(1)}px`);

  if (!still && Math.abs(cineSmooth - target) > .0005) requestScroll();
}
window.addEventListener('scroll', requestScroll, { passive: true });
window.addEventListener('resize', () => { measureChrome(); updateNavGlider(); requestScroll(); });

/* ---------- Sidebar: counts, right now, rotating building card ---------- */
const nowTime = () => { const now = new Date(); return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`; };
function setCount(element, value) {
  const changed = element.textContent !== String(value);
  element.hidden = value === null;
  if (value === null || !changed) return;
  countUp(element, value, { duration: 700 });
  if (motionEnabled() && element.dataset.seen) { element.classList.remove('bump'); void element.offsetWidth; element.classList.add('bump'); }
  element.dataset.seen = 'true';
}

let sidebarBusy = false;
async function refreshSidebar() {
  if (!state.actor || sidebarBusy) return;
  sidebarBusy = true;
  try {
    $('now-clock').textContent = nowTime();
    const today = localDate();
    const hour = new Date().getHours();
    const active = state.resources.filter((resource) => resource.active);
    if (!canBook()) {
      // Viewers can't open bookings or availability, so the card stays a clock and a pointer.
      setCount($('count-bookings'), null);
      setCount($('count-free'), null);
      $('now-free').textContent = active.length;
      $('now-free-label').textContent = 'spaces in the collection';
      $('now-next').innerHTML = '';
      return;
    }
    const [{ bookings }, ...days] = await Promise.all([
      api(`/api/bookings?date_from=${today}&sort=date`),
      ...active.map((resource) => api(`/api/availability?resource_id=${resource.resource_id}&date=${today}`))
    ]);
    const live = bookings.filter((item) => item.status === 'confirmed');
    setCount($('count-bookings'), (isStudent() ? live : live.filter((item) => item.booking_date === today)).length);
    const open = hour >= 9 && hour < 18;
    const freeNow = open ? days.filter((day) => day.slots[hour - 9]?.available).length : 0;
    setCount($('count-free'), open ? freeNow : null);
    $('now-free').textContent = open ? freeNow : 'Closed';
    $('now-free').classList.toggle('closed', !open);
    $('now-free-label').textContent = open ? `of ${active.length} spaces free this hour` : 'opens 09:00';
    const time = nowTime();
    const next = live.find((item) => item.booking_date > today || item.end_time > time);
    $('now-next').innerHTML = next
      ? `<small>${isStudent() ? 'Your next booking' : 'Next booking'}</small><strong>${escapeHtml(next.resource_name)}</strong><span>${next.booking_date === today ? 'Today' : escapeHtml(shortDate(next.booking_date))} · ${escapeHtml(next.start_time)}–${escapeHtml(next.end_time)}</span>`
      : `<small>${isStudent() ? 'Your next booking' : 'Next booking'}</small><span>Nothing coming up.</span>`;
  } catch { /* The sidebar is a summary; the screens show any real error. */ }
  finally { sidebarBusy = false; }
}

// The building card cycles through the WMG photographs with a slow zoom and cross-fade.
const cardBuildings = [...new Map(Object.values(buildingVisuals).map((item) => [item.image, item])).values()];
let cardIndex = 0;
let cardTimer = null;
let sidebarTimer = null;
function buildCard() {
  if ($('card-slides').children.length) return;
  $('card-slides').innerHTML = cardBuildings.map((item, index) => `<img src="${item.image}" alt="" ${index ? 'loading="lazy"' : ''}>`).join('');
  $('card-slides').firstElementChild.classList.add('on');
  $('card-building').textContent = cardBuildings[0].name;
}
function nextCard() {
  if (document.hidden || !motionEnabled()) return;
  const slides = $('card-slides').children;
  slides[cardIndex].classList.remove('on');
  cardIndex = (cardIndex + 1) % slides.length;
  slides[cardIndex].classList.add('on');
  const label = $('card-building');
  label.classList.add('swap');
  setTimeout(() => { label.textContent = cardBuildings[cardIndex].name; label.classList.remove('swap'); }, 300);
}
function startSidebar() {
  buildCard();
  refreshSidebar();
  clearInterval(cardTimer);
  clearInterval(sidebarTimer);
  cardTimer = setInterval(nextCard, 6500);
  sidebarTimer = setInterval(() => { $('now-clock').textContent = nowTime(); if (new Date().getSeconds() < 30) refreshSidebar(); }, 30000);
}

// A soft highlight follows the pointer over the tabs; the lime marker stays on the open screen.
const navHover = $('nav-hover');
document.querySelector('.tabs').addEventListener('pointerover', (event) => {
  const tab = event.target.closest('.tab');
  if (!tab || event.pointerType !== 'mouse') return;
  navHover.style.width = `${tab.offsetWidth}px`;
  navHover.style.height = `${tab.offsetHeight}px`;
  navHover.style.transform = `translate3d(${tab.offsetLeft}px, ${tab.offsetTop}px, 0)`;
  navHover.classList.add('on');
});
document.querySelector('.tabs').addEventListener('pointerleave', () => navHover.classList.remove('on'));
$('now-book').addEventListener('click', async (event) => {
  resetBookingForm();
  await activate('bookings', { animateView: event.detail !== 0 });
  $(isStudent() ? 'booking-resource' : 'booking-user').focus();
});

/* ---------- Ambient background ---------- */
// A soft light follows the pointer and the contour map drifts a little slower than the page.
// Both are written through CSSOM, which the page's content security policy allows.
const ambient = $('ambient');
let ambientFrame = 0;
let pointer = null;
function paintAmbient() {
  ambientFrame = 0;
  if (pointer) {
    ambient.style.setProperty('--mx', `${pointer.x}px`);
    ambient.style.setProperty('--my', `${pointer.y}px`);
  }
  ambient.style.setProperty('--ay', `${(-window.scrollY * .06).toFixed(1)}px`);
}
function queueAmbient() { if (!ambientFrame && motionEnabled()) ambientFrame = requestAnimationFrame(paintAmbient); }
window.addEventListener('pointermove', (event) => {
  if (event.pointerType !== 'mouse') return;
  pointer = { x: event.clientX, y: event.clientY };
  ambient.classList.add('has-pointer');
  queueAmbient();
}, { passive: true });
document.documentElement.addEventListener('pointerleave', () => ambient.classList.remove('has-pointer'));
window.addEventListener('scroll', queueAmbient, { passive: true });

/* ---------- Theme ---------- */
const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
function savedTheme() { try { return localStorage.getItem('wmg-theme'); } catch { return null; } }
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const next = theme === 'dark' ? 'light' : 'dark';
  $('theme-toggle').setAttribute('aria-label', `Switch to ${next} mode`);
  $('theme-toggle').title = `Switch to ${next} mode`;
}
function setTheme(theme) {
  try { localStorage.setItem('wmg-theme', theme); } catch { /* The choice lasts for this visit only. */ }
  // A cross-fade of the whole page where the browser supports it; an instant swap otherwise.
  if (motionEnabled() && document.startViewTransition) document.startViewTransition(() => applyTheme(theme));
  else applyTheme(theme);
}
applyTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
$('theme-toggle').addEventListener('click', () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));
systemDark.addEventListener('change', (event) => { if (!savedTheme()) applyTheme(event.matches ? 'dark' : 'light'); });

/* ---------- Events ---------- */
document.querySelectorAll('.tab').forEach((tab) => tab.addEventListener('click', (event) =>
  activate(tab.dataset.view, { animateView: event.detail !== 0 }).catch((error) => toast(error.message, true))));
$('login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  $('login-error').textContent = '';
  const submit = $('login-form').querySelector('button[type="submit"]');
  const label = submit.querySelector('.btn-label');
  submit.disabled = true;
  submit.classList.add('is-loading');
  label.textContent = 'Signing in';
  try {
    const data = await api('/api/login', { method: 'POST', body: JSON.stringify({
      username: $('username').value.trim().toLowerCase(), password: $('password').value }) });
    const session = await api('/api/session');
    session.actor = data.actor;
    await showApp(session);
  } catch (error) {
    $('login-error').textContent = error.message;
    if (motionEnabled()) $('login-form').animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(0)' }], { duration: 320, easing: 'ease-out' });
  } finally {
    submit.disabled = false;
    submit.classList.remove('is-loading');
    label.textContent = 'Sign in';
  }
});
/* ---------- Create an account ---------- */
let directory = null;
function setAuthMode(mode, { focus = true } = {}) {
  const signup = mode === 'signup';
  document.querySelector('.auth-card').classList.toggle('is-signup', signup);
  for (const [id, on] of [['show-login', !signup], ['show-signup', signup]]) {
    $(id).classList.toggle('is-active', on);
    $(id).setAttribute('aria-selected', String(on));
  }
  $('login-form').hidden = signup;
  $('signup-form').hidden = !signup;
  if (signup) loadDirectory();
  if (focus) $(signup ? 'signup-name' : 'username').focus();
}

async function loadDirectory() {
  if (directory) return;
  try {
    directory = await api('/api/directory');
    $('signup-department').innerHTML = directory.departments.map((item) =>
      `<option value="${item.department_id}">${escapeHtml(item.name)}</option>`).join('');
    fillCourses();
  } catch (error) { $('signup-error').textContent = error.message; }
}

function fillCourses() {
  const department = Number($('signup-department').value);
  const courses = directory.courses.filter((item) => item.department_id === department);
  $('signup-course').innerHTML = '<option value="">Not listed</option>' + courses.map((item) =>
    `<option value="${item.course_id}">${escapeHtml(item.name)}</option>`).join('');
  if (courses.length) $('signup-course').value = String(courses[0].course_id);
}

function checkStudentId() {
  const value = $('signup-id').value.trim().toLowerCase().replace(/^u/, '');
  const valid = /^[0-9]{7}$/.test(value);
  $('signup-id').parentElement.classList.toggle('valid', valid);
  const hint = $('signup-id-hint');
  const tooLong = value.length > 7 || /[^0-9]/.test(value);
  hint.classList.toggle('bad', tooLong);
  hint.textContent = tooLong ? 'Use digits only: seven of them.' : 'Seven digits. Your ID becomes your sign-in name.';
  return valid ? value : null;
}

function passwordScore(value) {
  if (!value) return 0;
  let score = value.length >= 10 ? 2 : 1;
  if (/[A-Z]/.test(value) && /[a-z]/.test(value)) score += 1;
  if (/[0-9]/.test(value) && /[^A-Za-z0-9]/.test(value) && value.length >= 12) score += 1;
  return Math.min(score, 4);
}

$('show-login').addEventListener('click', () => setAuthMode('login'));
$('show-signup').addEventListener('click', () => setAuthMode('signup'));
$('signup-department').addEventListener('change', fillCourses);
$('signup-id').addEventListener('input', checkStudentId);
$('signup-password').addEventListener('input', () => {
  document.querySelector('.strength').dataset.score = String(passwordScore($('signup-password').value));
});
$('signup-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const error = $('signup-error');
  error.textContent = '';
  const studentId = checkStudentId();
  const problem = !$('signup-name').value.trim() ? ['signup-name', 'Enter your full name.']
    : !studentId ? ['signup-id', 'University ID must be seven digits, for example 2212345.']
    : $('signup-password').value.length < 10 ? ['signup-password', 'Password must contain at least 10 characters.']
    : $('signup-password').value !== $('signup-confirm').value ? ['signup-confirm', 'The two passwords do not match.'] : null;
  const shake = () => { if (motionEnabled()) $('signup-form').animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(0)' }], { duration: 320, easing: 'ease-out' }); };
  if (problem) {
    error.textContent = problem[1];
    $(problem[0]).focus();
    return shake();
  }
  const submit = $('signup-form').querySelector('button[type="submit"]');
  const label = submit.querySelector('.btn-label');
  submit.disabled = true;
  submit.classList.add('is-loading');
  label.textContent = 'Creating account';
  try {
    const data = await api('/api/register', { method: 'POST', body: JSON.stringify({
      display_name: $('signup-name').value.trim(), student_id: studentId,
      department_id: Number($('signup-department').value),
      course_id: $('signup-course').value ? Number($('signup-course').value) : null,
      password: $('signup-password').value }) });
    const session = await api('/api/session');
    session.actor = data.actor;
    $('signup-form').reset();
    await showApp(session);
    toast(`Welcome, ${data.actor.display_name.split(' ')[0]}. Sign in next time with ${studentId}.`);
  } catch (failure) {
    error.textContent = failure.message;
    shake();
  } finally {
    submit.disabled = false;
    submit.classList.remove('is-loading');
    label.textContent = 'Create account';
  }
});

async function signOut() {
  await commitCancel();
  try { await api('/api/logout', { method: 'POST', body: '{}' }); }
  finally { showLogin(); }
}
for (const button of [$('logout'), $('mobile-logout')]) {
  button.addEventListener('click', () => signOut().catch((error) => toast(error.message, true)));
}
$('booking-form').addEventListener('submit', saveBooking);
$('booking-form').addEventListener('input', dismissBookingSuccess);
$('booking-form').addEventListener('change', dismissBookingSuccess);
$('booking-success').addEventListener('click', (event) => {
  if (event.target.closest('[data-ics]') && state.lastBooking) return downloadCalendar(state.lastBooking);
  if (event.target.closest('[data-dismiss]')) return dismissBookingSuccess();
  const button = event.target.closest('button[data-spotlight]');
  if (button) {
    spotlightBooking(Number(button.dataset.spotlight));
    dismissBookingSuccess();
  }
});
$('cancel-edit').addEventListener('click', resetBookingForm);
$('filters').addEventListener('input', dismissBookingSuccess);
$('filters').addEventListener('change', dismissBookingSuccess);
$('filters').addEventListener('submit', (event) => { event.preventDefault(); dismissBookingSuccess(); loadBookings().catch((error) => toast(error.message, true)); });
$('clear-filters').addEventListener('click', () => {
  dismissBookingSuccess();
  for (const id of ['filter-from', 'filter-to', 'filter-resource', 'filter-status', 'filter-keyword']) $(id).value = '';
  $('filter-sort').value = 'date_desc';
  loadBookings().catch((error) => toast(error.message, true));
});
$('booking-list').addEventListener('click', bookingAction);
$('export-csv').addEventListener('click', exportBookings);
$('resource-type').addEventListener('change', loadResources);
$('resource-grid').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-resource]');
  if (!button) return;
  $('availability-resource').value = button.dataset.resource;
  const photo = button.closest('.resource-card').querySelector('.resource-photo img');
  if (motionEnabled() && document.startViewTransition) {
    photo.style.viewTransitionName = 'selected-resource';
    const transition = document.startViewTransition(() => activate('availability', { animateView: false }));
    transition.finished.finally(() => { photo.style.viewTransitionName = ''; }).catch((error) => toast(error.message, true));
  } else activate('availability').catch((error) => toast(error.message, true));
});
$('availability-form').addEventListener('submit', (event) => { event.preventDefault(); loadAvailability(); });
$('availability-result').addEventListener('click', chooseSlot);
document.querySelectorAll('.seg button').forEach((button) => button.addEventListener('click', () => {
  if (state.availabilityMode === button.dataset.mode) return;
  setAvailabilityMode(button.dataset.mode);
  loadAvailability();
}));
$('analytics-form').addEventListener('submit', (event) => { event.preventDefault(); loadAnalytics(); });
$('refresh-activity').addEventListener('click', () => loadActivity().catch((error) => toast(error.message, true)));
document.querySelectorAll('[data-go]').forEach((button) => button.addEventListener('click', (event) =>
  activate(button.dataset.go, { animateView: event.detail !== 0 }).catch((error) => toast(error.message, true))));
$('top-new-booking').addEventListener('click', async (event) => {
  resetBookingForm();
  await activate('bookings', { animateView: event.detail !== 0 });
  $(isStudent() ? 'booking-resource' : 'booking-user').focus();
});

api('/api/session').then(showApp).catch(() => showLogin());
