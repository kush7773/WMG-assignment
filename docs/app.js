const state = { actor: null, resources: [], users: [], bookings: [], editing: null, view: 'overview' };
const pagesDemo = location.hostname.endsWith('github.io') || new URLSearchParams(location.search).has('demo');
const demoActor = { user_id: 2, display_name: 'Facilities Team', role: 'staff', department: 'WMG' };
const demoResources = [
  ['IMC Project Studio 01', 'Study room', 'WMG'], ['IMC Collaboration Suite', 'Study room', 'WMG'],
  ['IDL Digital Workshop', 'Computer lab', 'Computer Science'], ['IDL Creative Lab', 'Computer lab', 'Computer Science'],
  ['Immersive Media Kit 01', 'Equipment', 'WMG'], ['MEC Materials Station', 'Equipment', 'Physics'],
  ['WMG Academic Skills Suite', 'Support session', 'WMG'], ['NAIC Collaboration Studio', 'Group workspace', 'Computer Science'],
  ['EMB Focus Room 03', 'Study room', 'Physics']
].map(([resource_name, resource_type, department], index) => ({ resource_id: index + 1, resource_name, resource_type, department, active: true, booking_count: 9 - index }));
const demoUsers = [{ user_id: 1, display_name: 'Amelia Hart', role: 'student', department: 'WMG', course: 'Artificial Intelligence', active: true }, demoActor];
const demoBookings = [
  { booking_id: 128, resource_id: 3, resource_name: 'IDL Digital Workshop', user_id: 1, user_name: 'Amelia Hart', department: 'WMG', course: 'Artificial Intelligence', booking_date: '2026-12-01', start_time: '14:00', end_time: '15:00', reason: 'Collaborative study', status: 'confirmed' },
  { booking_id: 126, resource_id: 2, resource_name: 'IMC Collaboration Suite', user_id: 1, user_name: 'Amelia Hart', department: 'WMG', course: 'Artificial Intelligence', booking_date: '2026-12-01', start_time: '13:00', end_time: '14:00', reason: 'Project preparation', status: 'confirmed' },
  { booking_id: 125, resource_id: 1, resource_name: 'IMC Project Studio 01', user_id: 1, user_name: 'Amelia Hart', department: 'WMG', course: 'Artificial Intelligence', booking_date: '2026-12-01', start_time: '09:00', end_time: '10:00', reason: 'Team meeting', status: 'confirmed' }
];
const $ = (id) => document.getElementById(id);
const localDate = (date = new Date()) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
const friendlyDate = (date) => new Date(`${date}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const shortDate = (date) => new Date(`${date}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const motionEnabled = () => !reducedMotion.matches && typeof Element.prototype.animate === 'function';
const sceneLabels = {
  naic: 'PROF. LORD BHATTACHARYYA BUILDING',
  imc: 'INTERNATIONAL MANUFACTURING CENTRE',
  idl: 'INTERNATIONAL DIGITAL LABORATORY',
  mec: 'MATERIALS ENGINEERING CENTRE',
  eic: 'ENERGY INNOVATION CENTRE'
};
const sceneByView = { bookings: 'imc', resources: 'idl', availability: 'mec', analytics: 'eic', activity: 'naic' };
const buildingVisuals = {
  IMC: { name: 'International Manufacturing Centre', image: 'assets/wmg-imc.webp' },
  IDL: { name: 'International Digital Laboratory', image: 'assets/wmg-idl.webp' },
  MEC: { name: 'Materials Engineering Centre', image: 'assets/wmg-mec.webp' },
  NAIC: { name: 'Prof. Lord Bhattacharyya Building', image: 'assets/wmg-naic-detail.webp' },
  EMB: { name: 'WMG campus', image: 'assets/wmg-naic-exterior.webp' },
  WMG: { name: 'WMG campus', image: 'assets/wmg-naic-exterior.webp' }
};
function resourceVisual(resource) {
  const prefix = resource.resource_name.split(' ')[0].toUpperCase();
  return buildingVisuals[prefix] || buildingVisuals.WMG;
}
let activeScene = 'naic';
function setCampusScene(scene) {
  if (!sceneLabels[scene] || scene === activeScene) return;
  activeScene = scene;
  document.querySelectorAll('.campus-layer').forEach((layer) =>
    layer.classList.toggle('is-active', layer.dataset.scene === scene));
  $('scene-caption-name').textContent = sceneLabels[scene];
}

function updateNavGlider() {
  const active = document.querySelector('.tab.active:not([hidden])');
  const glider = $('nav-glider');
  if (!active || !glider || $('app').hidden) return;
  const tabs = active.closest('.tabs');
  if (tabs.scrollWidth > tabs.clientWidth) {
    const target = active.offsetLeft - (tabs.clientWidth - active.offsetWidth) / 2;
    tabs.scrollLeft = Math.max(0, target);
  }
  if (!glider.dataset.ready) glider.style.transition = 'none';
  glider.style.width = `${active.offsetWidth}px`;
  glider.style.height = `${active.offsetHeight}px`;
  glider.style.transform = `translate3d(${active.offsetLeft}px, ${active.offsetTop}px, 0)`;
  glider.style.opacity = '1';
  if (!glider.dataset.ready) requestAnimationFrame(() => {
    glider.style.transition = '';
    glider.dataset.ready = 'true';
  });
}

async function api(path, options = {}) {
  if (pagesDemo) {
    const resourceMatch = path.match(/resource_id=(\d+)/);
    const resource = demoResources.find((item) => item.resource_id === Number(resourceMatch?.[1])) || demoResources[0];
    if (path === '/api/session') return { actor: demoActor };
    if (path === '/api/login') return { actor: demoActor };
    if (path === '/api/logout') return {};
    if (path === '/api/resources') return { resources: demoResources };
    if (path === '/api/users') return { users: demoUsers };
    if (path.startsWith('/api/bookings')) return { bookings: demoBookings };
    if (path.startsWith('/api/availability')) return { resource, date: new URLSearchParams(path.split('?')[1]).get('date') || localDate(), slots: Array.from({ length: 9 }, (_, index) => ({ start: `${String(index + 9).padStart(2, '0')}:00`, end: `${String(index + 10).padStart(2, '0')}:00`, available: ![0, 4].includes(index) })) };
    if (path.startsWith('/api/analytics')) return { summary: { total_bookings: 115, active_or_completed: 93, booked_hours: 93, cancellation_rate: 19 }, resources: demoResources.map((item, index) => ({ ...item, booking_count: Math.max(0, 18 - index * 2) })), departments: [{ department: 'WMG', booking_count: 37 }, { department: 'Computer Science', booking_count: 31 }, { department: 'Physics', booking_count: 25 }], hours: [{ hour: '09:00', booking_count: 34 }, { hour: '10:00', booking_count: 34 }, { hour: '14:00', booking_count: 17 }, { hour: '13:00', booking_count: 8 }], daily: Array.from({ length: 14 }, (_, index) => ({ date: localDate(new Date(Date.now() - (13 - index) * 86400000)), booking_count: 6 + (index % 3) })) };
    if (path === '/api/audit') return { events: [] };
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
function toast(message, error = false) {
  const box = $('toast');
  clearTimeout(toastTimer);
  clearTimeout(toastHideTimer);
  box.textContent = message;
  box.classList.toggle('error', error);
  box.classList.remove('showing');
  box.hidden = false;
  requestAnimationFrame(() => box.classList.add('showing'));
  toastTimer = setTimeout(() => {
    box.classList.remove('showing');
    toastHideTimer = setTimeout(() => { if (!box.classList.contains('showing')) box.hidden = true; }, 180);
  }, 5000);
}

function showLogin() {
  state.actor = null;
  state.resources = [];
  state.users = [];
  state.bookings = [];
  resetBookingForm();
  $('app').hidden = true;
  $('auth').hidden = false;
  $('username').value = '';
  $('password').value = '';
  $('login-error').textContent = '';
  setCampusScene('naic');
}

async function showApp(session) {
  state.actor = session.actor;
  $('actor-label').textContent = session.actor.display_name;
  $('actor-role').textContent = session.actor.role;
  $('actor-initials').textContent = session.actor.display_name.split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase();
  const operator = session.actor.role === 'admin' || session.actor.role === 'staff';
  $('top-new-booking').hidden = !operator;
  for (const button of document.querySelectorAll('[data-go]')) {
    button.dataset.defaultGo ||= button.dataset.go;
    button.dataset.defaultLabel ||= button.textContent;
    button.dataset.go = operator ? button.dataset.defaultGo :
      button.dataset.defaultGo === 'availability' ? 'resources' :
        button.dataset.defaultGo === 'bookings' ? 'analytics' : button.dataset.defaultGo;
    button.textContent = operator ? button.dataset.defaultLabel :
      button.classList.contains('lime') ? 'Browse resources' :
        button.classList.contains('hero-link') ? 'View insights' :
          button.classList.contains('subtle-link') ? 'See insights' :
            button.classList.contains('quick-action') ? 'View resources' : button.dataset.defaultLabel;
  }
  const quickCard = document.querySelector('.quick-card');
  quickCard.querySelector('h2').textContent = operator ? 'Need a room?' : 'Explore spaces';
  quickCard.querySelector('p:last-child').textContent = operator
    ? 'Check open time slots and reserve a resource in a few steps.'
    : 'Browse the spaces and equipment in this collection.';
  const quickButton = quickCard.querySelector('.quick-action');
  quickButton.textContent = operator ? 'Find a time' : 'View resources';
  document.querySelectorAll('.tab').forEach((tab) => {
    tab.hidden = (!operator && !['overview', 'resources', 'analytics'].includes(tab.dataset.view)) ||
      (tab.dataset.view === 'activity' && session.actor.role !== 'admin');
  });
  const today = localDate();
  const fortnight = new Date();
  fortnight.setDate(fortnight.getDate() - 13);
  $('today-label').textContent = friendlyDate(today);
  $('overview-date').textContent = friendlyDate(today);
  const hour = new Date().getHours();
  const salutation = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  $('overview-greeting').innerHTML = `${escapeHtml(salutation)}, <em>${escapeHtml(session.actor.display_name.split(' ')[0])}.</em>`;
  $('filter-from').value = today;
  $('filter-to').value = today;
  $('filter-sort').value = 'date_desc';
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
  state.users = userData.users;
  fillDirectories();
  $('auth').hidden = true;
  $('app').hidden = false;
  await activate('overview', { animateView: false });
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

let navigationGeneration = 0;
let viewAnimation;
async function activate(view, { animateView = true } = {}) {
  const next = $(`${view}-view`);
  if (!next) return;
  dismissBookingSuccess();
  const generation = ++navigationGeneration;
  const current = document.querySelector('.view:not([hidden])');
  viewAnimation?.cancel();
  viewAnimation = null;
  state.view = view;
  if (view === 'overview') await loadOverview();
  if (view === 'bookings') await loadBookings();
  if (view === 'resources') loadResources();
  if (view === 'availability') await loadAvailability();
  if (view === 'analytics') await loadAnalytics();
  if (view === 'activity') await loadActivity();
  if (generation !== navigationGeneration) return;
  setCampusScene(sceneByView[view] || 'naic');
  document.querySelectorAll('.tab').forEach((tab) => {
    const active = tab.dataset.view === view;
    tab.classList.toggle('active', active);
    if (active) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  });
  document.querySelectorAll('.view').forEach((section) => { section.hidden = section !== next; });
  if (current !== next && animateView && motionEnabled()) {
    viewAnimation = next.animate([
    { opacity: .82, transform: 'translate3d(0, 6px, 0)' },
    { opacity: 1, transform: 'translate3d(0, 0, 0)' }
    ], { duration: 210, easing: 'cubic-bezier(.23,1,.32,1)' });
    viewAnimation.addEventListener('finish', () => { viewAnimation = null; }, { once: true });
  }
  updateNavGlider();
  window.scrollTo({ top: 0, behavior: 'auto' });
  $('breadcrumb-current').textContent = ({ overview: 'Overview', bookings: 'Bookings', resources: 'Resources', availability: 'Availability', analytics: 'Insights', activity: 'Activity' })[view];
  requestAnimationFrame(updateScrollScene);
}

async function loadOverview() {
  const today = localDate();
  const active = state.resources.filter((resource) => resource.active);
  const operator = state.actor.role === 'admin' || state.actor.role === 'staff';
  try {
    const [report, bookingData] = await Promise.all([
      api(`/api/analytics?date_from=${today}&date_to=${today}`),
      operator ? api(`/api/bookings?date_from=${today}&date_to=${today}&sort=date`) : Promise.resolve({ bookings: [] })
    ]);
    const records = bookingData.bookings;
    const confirmed = records.filter((item) => item.status === 'confirmed').length;
    const totals = [
      ['Bookings today', report.summary.total_bookings, 'All statuses'],
      [operator ? 'Confirmed' : 'Scheduled', operator ? confirmed : report.summary.effective_bookings, 'Active reservations'],
      ['Booked hours', Number(report.summary.booked_hours).toFixed(1), 'Across resources'],
      ['Active resources', active.length, 'Ready to reserve']
    ];
    $('overview-metrics').innerHTML = totals.map(([label, value, detail]) => `<div class="overview-metric"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong><small>${escapeHtml(detail)}</small></div>`).join('');
    $('overview-booking-list').innerHTML = operator
      ? (records.length ? records.filter((item) => item.status !== 'cancelled').slice(0, 5).map((item) => `<article class="overview-row"><span class="row-stripe"></span><div><h3>${escapeHtml(item.resource_name)}</h3><p>${escapeHtml(item.user_name)} · ${escapeHtml(item.reason)}</p></div><time>${escapeHtml(item.start_time)}</time></article>`).join('') || '<p class="empty">No active bookings today.</p>' : '<p class="empty">No bookings scheduled today.</p>')
      : '<p class="empty">Booking details are available to staff and administrators.</p>';
    if (operator && active.length) {
      const resource = active[0];
      const availability = await api(`/api/availability?resource_id=${resource.resource_id}&date=${today}`);
      const free = availability.slots.filter((slot) => slot.available).length;
      $('overview-availability').innerHTML = `<p class="overline">LIVE AVAILABILITY</p><h2>${escapeHtml(resource.resource_name)}</h2><div class="summary-number">${free}<span style="font-size:1rem;font-weight:500;color:#819184"> / ${availability.slots.length}</span></div><p>One-hour slots open today</p>`;
    } else {
      $('overview-availability').innerHTML = `<p class="overline">THE COLLECTION</p><h2>${active.length} active resources</h2><p>Browse the campus resource directory.</p>`;
    }
  } catch (error) {
    $('overview-metrics').innerHTML = `<p class="empty">${escapeHtml(error.message)}</p>`;
    $('overview-booking-list').innerHTML = '';
    $('overview-availability').innerHTML = '';
  }
}

async function loadBookings() {
  const query = new URLSearchParams({ sort: $('filter-sort').value });
  if ($('filter-from').value) query.set('date_from', $('filter-from').value);
  if ($('filter-to').value) query.set('date_to', $('filter-to').value);
  for (const [id, key] of [['filter-resource', 'resource_id'], ['filter-status', 'status'], ['filter-keyword', 'keyword']]) {
    if ($(id).value.trim()) query.set(key, $(id).value.trim());
  }
  const data = await api(`/api/bookings?${query}`);
  state.bookings = data.bookings;
  $('booking-count').textContent = `${data.bookings.length} shown`;
  $('booking-list').innerHTML = data.bookings.length ? data.bookings.map(renderBooking).join('') :
    '<div class="empty">No bookings match these filters.</div>';
}

function renderBooking(booking) {
  const status = ['confirmed', 'completed', 'cancelled'].includes(booking.status) ? booking.status : 'confirmed';
  const actions = [
    `<button data-action="edit" data-id="${booking.booking_id}" type="button">Edit</button>`,
    booking.status === 'cancelled'
      ? `<button data-action="restore" data-id="${booking.booking_id}" type="button">Restore</button>`
      : `<button data-action="cancel" data-id="${booking.booking_id}" type="button">Cancel booking</button>`,
    booking.status === 'confirmed'
      ? `<button data-action="complete" data-id="${booking.booking_id}" type="button">Mark completed</button>` : '',
    state.actor.role === 'admin'
      ? `<button class="danger" data-action="delete" data-id="${booking.booking_id}" type="button">Delete</button>` : ''
  ].join('');
  return `<article class="booking-item" data-booking-id="${booking.booking_id}">
    <div class="booking-item-top"><div><h3>${escapeHtml(booking.resource_name)} <span class="booking-reference">#${booking.booking_id}</span></h3>
    <p class="meta">${escapeHtml(shortDate(booking.booking_date))} · ${escapeHtml(booking.start_time)}–${escapeHtml(booking.end_time)}</p></div>
    <span class="status ${status}">${escapeHtml(status)}</span></div>
    <p>${escapeHtml(booking.user_name)} · ${escapeHtml(booking.department)}${booking.course ? ` · ${escapeHtml(booking.course)}` : ''}</p>
    <p>${escapeHtml(booking.reason)}</p><div class="row-actions">${actions}</div></article>`;
}

function loadResources() {
  const selected = $('resource-type').value;
  const resources = state.resources.filter((resource) => !selected || resource.resource_type === selected);
  const active = state.resources.filter((resource) => resource.active).length;
  $('resource-total').textContent = `${active} available resources`;
  $('resource-grid').innerHTML = resources.map((resource) => {
    const visual = resourceVisual(resource);
    return `<article class="resource-card ${resource.active ? '' : 'archived'}">
      <div class="resource-photo"><img src="${visual.image}" alt="${escapeHtml(visual.name)} at WMG" loading="lazy"><span class="resource-state ${resource.active ? 'active' : ''}">${resource.active ? 'Available to book' : 'Archived'}</span></div>
      <div class="resource-card-body"><p class="resource-building">${escapeHtml(visual.name)}</p><h2>${escapeHtml(resource.resource_name)}</h2>
      <p class="resource-facts"><span>${escapeHtml(resource.resource_type)}</span><span>${escapeHtml(resource.department)}</span></p>
      ${resource.active && state.actor.role !== 'viewer' ? `<button class="resource-link" type="button" data-resource="${resource.resource_id}">View available times <span aria-hidden="true">↗</span></button>` : ''}</div>
    </article>`;
  }).join('') || '<div class="empty">No resources match this type.</div>';
}

async function loadActivity() {
  const data = await api('/api/audit');
  const events = data.events.slice(-40).reverse();
  const titles = { create: 'Booking created', update: 'Booking updated', status: 'Status changed', delete: 'Booking deleted' };
  $('activity-list').innerHTML = events.length ? events.map((event) => {
    let details = {};
    try { details = JSON.parse(event.details); } catch { /* Keep the event readable. */ }
    const actor = state.users.find((user) => user.user_id === event.actor_id);
    const description = event.action === 'status'
      ? `${details.from || 'Unknown'} → ${details.to || 'Unknown'}`
      : event.action === 'delete' ? 'Record removed; audit event retained'
        : details.resource_id ? `Resource #${details.resource_id}` : 'Booking record';
    return `<article class="activity-item"><span class="activity-icon" aria-hidden="true">${event.action === 'delete' ? '×' : event.action === 'create' ? '+' : '•'}</span>
      <div><h3>${escapeHtml(titles[event.action] || 'Booking event')} <span>#${event.booking_id}</span></h3>
      <p>${escapeHtml(description)} · ${escapeHtml(actor?.display_name || `User #${event.actor_id}`)}</p></div>
      <time>${escapeHtml(event.recorded_at)}</time></article>`;
  }).join('') : '<div class="empty">No changes have been recorded yet.</div>';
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
  if (motionEnabled()) $('booking-form').animate([
    { outline: '0 solid #d3f28700', outlineOffset: '0px' },
    { outline: '5px solid #d3f287aa', outlineOffset: '5px', offset: .45 },
    { outline: '0 solid #d3f28700', outlineOffset: '0px' }
  ], { duration: 700, easing: 'cubic-bezier(.2,.8,.2,1)' });
  $('booking-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function spotlightBooking(id) {
  const row = document.querySelector(`.booking-item[data-booking-id="${id}"]`);
  if (!row) return;
  row.scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth', block: 'center' });
  if (motionEnabled()) row.animate([
    { backgroundColor: '#e8f6cf', boxShadow: '0 0 0 0 #c4e88600' },
    { backgroundColor: '#e8f6cf', boxShadow: '0 0 0 7px #c4e88666', offset: .45 },
    { backgroundColor: '#fff', boxShadow: '0 0 0 0 #c4e88600' }
  ], { duration: 1100, easing: 'cubic-bezier(.2,.8,.2,1)' });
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
      const resource = state.resources.find((item) => item.resource_id === data.booking.resource_id);
      $('booking-success').innerHTML = `<span class="success-symbol" aria-hidden="true">✓</span><div><strong>Booking confirmed</strong><p>${escapeHtml(resource?.resource_name || 'Resource')} · ${escapeHtml(shortDate(data.booking.booking_date))} · ${escapeHtml(data.booking.start_time)}–${escapeHtml(data.booking.end_time)}</p><button type="button" data-spotlight="${data.booking.booking_id}">View reservation #${data.booking.booking_id}</button></div>`;
      $('booking-success').hidden = false;
    }
    $('filter-from').value = data.booking.booking_date;
    $('filter-to').value = data.booking.booking_date;
    await loadBookings();
    spotlightBooking(data.booking.booking_id);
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
  if (action === 'cancel' && !confirm(`Cancel booking #${id}? This releases its time slot.`)) return;
  if (action === 'delete' && prompt(`Permanently delete booking #${id}? Type DELETE to confirm.`) !== 'DELETE') return;
  try {
    if (action === 'delete') await api(`/api/bookings/${id}`, { method: 'DELETE' });
    else await api(`/api/bookings/${id}/status`, { method: 'POST', body: JSON.stringify({ status:
      action === 'cancel' ? 'cancelled' : action === 'complete' ? 'completed' : 'confirmed' }) });
    toast(action === 'delete' ? `Booking #${id} deleted.` : `Booking #${id} changed.`);
    await loadBookings();
    if (action !== 'delete') spotlightBooking(id);
  } catch (error) { toast(error.message, true); }
}

async function loadAvailability() {
  const query = new URLSearchParams({ resource_id: $('availability-resource').value, date: $('availability-date').value });
  try {
    const data = await api(`/api/availability?${query}`);
    const visual = resourceVisual(data.resource);
    const open = data.slots.filter((slot) => slot.available).length;
    $('availability-result').innerHTML = `<div class="availability-result"><div class="availability-visual"><img src="${visual.image}" alt="${escapeHtml(visual.name)} at WMG"><div><span>${escapeHtml(visual.name)}</span><h2>${escapeHtml(data.resource.resource_name)}</h2><p>${escapeHtml(data.date)} · ${open} of ${data.slots.length} hours open</p></div></div>
      <div class="timeline-header"><div><h3>Day timeline</h3><p>Select an open hour to start a booking.</p></div><div class="timeline-legend"><span>Open</span><span>Reserved</span></div></div>
      <div class="slot-grid" role="group" aria-label="Available one-hour booking slots">${data.slots.map((slot) => `<button class="slot ${slot.available ? '' : 'busy'}" type="button"
        data-start="${slot.start}" data-end="${slot.end}" ${slot.available ? '' : 'disabled'} aria-label="${slot.start} to ${slot.end}, ${slot.available ? 'available' : 'reserved'}">
        <span class="slot-time">${slot.start}<small>${slot.end}</small></span><span class="slot-track" aria-hidden="true"><i></i></span><span class="slot-state">${slot.available ? 'Available' : 'Reserved'}</span></button>`).join('')}</div></div>`;
  } catch (error) { $('availability-result').innerHTML = `<div class="empty">${escapeHtml(error.message)}</div>`; }
}

async function chooseSlot(event) {
  const button = event.target.closest('.slot:not(.busy)');
  if (!button) return;
  button.classList.add('selected');
  $('booking-resource').value = $('availability-resource').value;
  $('booking-date').value = $('availability-date').value;
  $('booking-start').value = button.dataset.start;
  $('booking-end').value = button.dataset.end;
  resetBookingForm();
  await activate('bookings');
  $('booking-reason').focus();
}

function barRows(items, labelKey, maxItems = 10) {
  const visible = items.slice(0, maxItems);
  if (!visible.length) return '<p class="empty">No bookings in this period.</p>';
  const max = Math.max(1, ...visible.map((item) => Number(item.booking_count)));
  return visible.map((item) => `<div class="bar-row"><span class="bar-label" title="${escapeHtml(item[labelKey])}">${escapeHtml(item[labelKey])}</span>
    <progress class="bar-track" value="${Number(item.booking_count)}" max="${max}">${item.booking_count}</progress>
    <span class="bar-value">${item.booking_count}</span></div>`).join('');
}

async function loadAnalytics() {
  const query = new URLSearchParams({ date_from: $('report-from').value, date_to: $('report-to').value });
  try {
    const data = await api(`/api/analytics?${query}`);
    const summary = data.summary;
    const rate = summary.cancellation_rate === null ? '—' : `${Math.round(summary.cancellation_rate * 100)}%`;
    const activeResources = data.resources.filter((resource) => resource.active);
    const mostBooked = activeResources.find((resource) => resource.booking_count > 0);
    const leastBooked = [...activeResources].sort((a, b) => a.booking_count - b.booking_count)[0];
    const peakHour = [...data.hours].sort((a, b) => b.booking_count - a.booking_count)[0];
    $('analytics-result').innerHTML = `<div class="metrics">
      <div class="metric"><span>Total bookings</span><strong>${summary.total_bookings}</strong></div>
      <div class="metric"><span>Active or completed</span><strong>${summary.effective_bookings}</strong></div>
      <div class="metric"><span>Booked hours</span><strong>${Number(summary.booked_hours).toFixed(1)}</strong></div>
      <div class="metric"><span>Cancellation rate</span><strong>${rate}</strong></div></div>
      <div class="insight-grid">
        <div class="insight"><span>Most booked resource</span><strong>${escapeHtml(mostBooked?.resource_name || 'No bookings')}</strong><small>${mostBooked ? `${mostBooked.booking_count} effective bookings` : 'in this range'}</small></div>
        <div class="insight"><span>Lowest demand</span><strong>${escapeHtml(leastBooked?.resource_name || 'No resources')}</strong><small>${leastBooked ? `${leastBooked.booking_count} effective bookings` : 'in this range'}</small></div>
        <div class="insight"><span>Busiest start hour</span><strong>${peakHour?.booking_count ? escapeHtml(peakHour.hour) : '—'}</strong><small>${peakHour?.booking_count || 0} bookings begin then</small></div>
      </div>
      <div class="chart-grid"><section class="panel chart-panel"><h2>Resource demand</h2><p>Non-cancelled bookings</p>${barRows(data.resources, 'resource_name')}</section>
      <section class="panel chart-panel"><h2>Daily bookings · last 14 days</h2><p>Dates in the selected report range</p>${barRows(data.daily.slice(-14), 'date', 14)}</section>
      <section class="panel chart-panel"><h2>Demand by department</h2><p>Student or staff department</p>${barRows(data.departments, 'department')}</section>
      <section class="panel chart-panel"><h2>Busiest start times</h2><p>Bookings grouped by start hour</p>${barRows(data.hours.filter((hour) => hour.booking_count > 0).sort((a, b) => b.booking_count - a.booking_count), 'hour', 8)}</section></div>`;
  } catch (error) { $('analytics-result').innerHTML = `<div class="empty">${escapeHtml(error.message)}</div>`; }
}

document.querySelectorAll('.tab').forEach((tab) => tab.addEventListener('click', (event) =>
  activate(tab.dataset.view, { animateView: event.detail !== 0 }).catch((error) => toast(error.message, true))));
$('login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  $('login-error').textContent = '';
  const submit = $('login-form').querySelector('button[type="submit"]');
  submit.disabled = true;
  submit.classList.add('is-loading');
  submit.textContent = 'Signing in';
  try {
    const data = await api('/api/login', { method: 'POST', body: JSON.stringify({
      username: $('username').value.trim().toLowerCase(), password: $('password').value }) });
    const session = await api('/api/session');
    session.actor = data.actor;
    await showApp(session);
  } catch (error) { $('login-error').textContent = error.message; }
  finally {
    submit.disabled = false;
    submit.classList.remove('is-loading');
    submit.textContent = 'Sign in';
  }
});
async function signOut() {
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
$('analytics-form').addEventListener('submit', (event) => { event.preventDefault(); loadAnalytics(); });
$('refresh-activity').addEventListener('click', () => loadActivity().catch((error) => toast(error.message, true)));
document.querySelectorAll('[data-go]').forEach((button) => button.addEventListener('click', (event) =>
  activate(button.dataset.go, { animateView: event.detail !== 0 }).catch((error) => toast(error.message, true))));
$('top-new-booking').addEventListener('click', async (event) => {
  resetBookingForm();
  await activate('bookings', { animateView: event.detail !== 0 });
  $('booking-user').focus();
});
let scrollTicking = false;
function updateScrollScene() {
  if ($('app').hidden) { scrollTicking = false; return; }
  const currentY = window.scrollY;
  const maximum = Math.max(1, document.documentElement.scrollHeight - innerHeight);
  const progress = Math.min(1, currentY / maximum);
  let scene = sceneByView[state.view] || 'naic';
  if (state.view === 'overview') {
    const storyTop = document.querySelector('.campus-story').getBoundingClientRect().top;
    const gridTop = document.querySelector('.overview-grid').getBoundingClientRect().top;
    scene = storyTop <= innerHeight * .6 ? 'idl' : gridTop <= innerHeight * .5 ? 'imc' : 'naic';
  }
  setCampusScene(scene);
  document.querySelector('.scene-caption i').style.transform = `scaleY(${progress.toFixed(3)})`;
  if (!reducedMotion.matches) {
    const walk = Math.min(1, currentY / Math.max(1, innerHeight * 2));
    const image = document.querySelector('.campus-layer.is-active .campus-image');
    image.style.transform = `scale(${(1.08 + walk * .035).toFixed(3)}) translate3d(${(-walk * 13).toFixed(1)}px,${(-walk * 10).toFixed(1)}px,0)`;
    if (state.view === 'overview') {
      const heroPhoto = document.querySelector('.hero-photo');
      heroPhoto.style.transform = `scale(${(1 + Math.min(.09, currentY / Math.max(1, innerHeight) * .09)).toFixed(3)})`;
      const hero = document.querySelector('.overview-hero');
      hero.style.setProperty('--hero-progress', Math.min(1, currentY / Math.max(1, hero.offsetHeight)).toFixed(3));
      const story = document.querySelector('.campus-story');
      const storyRect = story.getBoundingClientRect();
      const storyProgress = Math.max(0, Math.min(1, (innerHeight - storyRect.top) / (innerHeight + storyRect.height)));
      story.style.setProperty('--story-shift', `${((storyProgress - .5) * 32).toFixed(1)}px`);
    }
  }
  scrollTicking = false;
}
window.addEventListener('scroll', () => {
  if (scrollTicking) return;
  scrollTicking = true;
  requestAnimationFrame(updateScrollScene);
}, { passive: true });
window.addEventListener('resize', updateScrollScene);
window.addEventListener('resize', updateNavGlider);
const campusStory = document.querySelector('.campus-story');
if (!reducedMotion.matches && 'IntersectionObserver' in window) {
  const revealObserver = new IntersectionObserver((entries, observer) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('motion-visible');
      if (entry.target.closest('.campus-story')) campusStory.classList.add('is-in-view');
      observer.unobserve(entry.target);
    }
  }, { threshold: .12, rootMargin: '0px 0px -5% 0px' });
  document.querySelectorAll('#overview-view [data-motion]').forEach((element) => revealObserver.observe(element));
  document.documentElement.classList.add('motion-ready');
} else {
  campusStory.classList.add('is-in-view');
}
api('/api/session').then(showApp).catch(() => showLogin());
