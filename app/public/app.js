const API_BASE = '';

// PRIVACY: every location is rounded to 1 decimal place (~11 km square) the moment
// we get it, on the phone. The exact position never leaves the device.
function coarsen(v) { return Math.round(Number(v) * 10) / 10; }
const GEO_OPTIONS = { enableHighAccuracy: false, maximumAge: 10 * 60 * 1000, timeout: 15000 };

const state = {
  lat: null,
  lng: null,
  timeWindow: '72h',
  selectedSymptoms: new Set(),
  severity: null,
  duration: null,
  heatmap: {
    symptom: '',
    timeWindow: '72h'
  }
};

function $(selector) { return document.querySelector(selector); }
function $$(selector) { return document.querySelectorAll(selector); }

// Tab switching
document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    $$('.tab').forEach(t => t.classList.remove('active'));
    $$('.tab-content').forEach(c => c.classList.remove('active'));
    tab.classList.add('active');
    $(`#tab-${tab.dataset.tab}`).classList.add('active');
    if (tab.dataset.tab === 'heatmap') {
      initHeatmap();
    }
  });
});

// ---- Location: ONE shared location for both tabs, always shown on both,
// so a report never silently goes to an area the parent looked up for someone else.
const GPS_LABEL = '<span class="icon">&#127759;</span> ';

function applyLocation(lat, lng, where, from) {
  state.lat = coarsen(lat);
  state.lng = coarsen(lng);
  $('#location-status').textContent = `Showing trends ${where}`;
  $('#report-location-status').textContent = `Reporting ${where} (only the ~11 km area is sent)`;
  ['#location-status', '#report-location-status'].forEach(s => $(s).classList.remove('error-hint'));
  $('#btn-locate').innerHTML = GPS_LABEL + 'Update My Location';
  $('#btn-locate-report').innerHTML = GPS_LABEL + 'Update GPS';
  // Keep the dashboard in step if the location was changed from the report tab.
  if (from === 'dashboard' || !$('#summary-card').classList.contains('hidden')) fetchTrends();
}

function useGps(context) {
  const btn = context === 'dashboard' ? $('#btn-locate') : $('#btn-locate-report');
  const statusEl = context === 'dashboard' ? $('#location-status') : $('#report-location-status');
  if (!navigator.geolocation) {
    statusEl.textContent = 'Location is not available on this device. Try a ZIP code.';
    return;
  }
  const label = btn.innerHTML;
  btn.innerHTML = '...locating';
  btn.disabled = true;
  navigator.geolocation.getCurrentPosition(
    pos => {
      btn.disabled = false;
      applyLocation(coarsen(pos.coords.latitude), coarsen(pos.coords.longitude), 'for your area', context);
    },
    err => {
      btn.innerHTML = label;
      btn.disabled = false;
      statusEl.textContent = 'Could not get your location. Try entering a ZIP code.';
      statusEl.classList.add('error-hint');
    },
    GEO_OPTIONS
  );
}

$('#btn-locate').addEventListener('click', () => useGps('dashboard'));
$('#btn-locate-report').addEventListener('click', () => useGps('report'));

// ZIP boxes: digits only, look up on Enter, Go, or when 5 digits are typed and the box loses focus.
[['dashboard', '#dashboard-zip', '#btn-zip-dashboard'], ['report', '#report-zip', '#btn-zip-report']].forEach(([context, input, button]) => {
  $(input).addEventListener('input', () => { $(input).value = $(input).value.replace(/\D/g, '').slice(0, 5); });
  $(input).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); lookupZip(context); } });
  $(input).addEventListener('blur', () => { if ($(input).value.length === 5) lookupZip(context); });
  $(button).addEventListener('click', () => lookupZip(context));
});

async function lookupZip(context) {
  const input = context === 'dashboard' ? $('#dashboard-zip') : $('#report-zip');
  const zip = input.value.trim();

  if (!/^\d{5}$/.test(zip)) {
    setZipError(context, 'Please enter a valid 5-digit ZIP code.');
    return;
  }

  const btn = context === 'dashboard' ? $('#btn-zip-dashboard') : $('#btn-zip-report');
  btn.disabled = true;
  btn.textContent = '...';

  try {
    // PRIVACY: the ZIP is looked up on the phone, in a table downloaded whole.
    // The ZIP itself is never sent to us or to anyone else.
    const area = await findZipArea(zip);
    btn.disabled = false;
    btn.textContent = 'Go';
    if (!area) {
      setZipError(context, 'ZIP code not found. Please try another.');
      return;
    }
    // Show the same ZIP in both boxes so it's clear where reports go.
    $('#dashboard-zip').value = zip;
    $('#report-zip').value = zip;
    applyLocation(coarsen(area[0]), coarsen(area[1]), `near ZIP ${zip}`, context);
  } catch (err) {
    setZipError(context, 'Could not look up ZIP code. Please try again.');
    btn.disabled = false;
    btn.textContent = 'Go';
  }
}

let zipTable = null; // { zip: [lat, lng] }, built once from /zip-areas.json
async function findZipArea(zip) {
  if (!zipTable) {
    const res = await fetch('/zip-areas.json');
    if (!res.ok) throw new Error('zip table');
    const cells = await res.json();
    zipTable = {};
    for (const key of Object.keys(cells)) {
      const ll = key.split(',').map(Number);
      const zips = cells[key];
      for (let i = 0; i < zips.length; i += 5) zipTable[zips.slice(i, i + 5)] = ll;
    }
  }
  return zipTable[zip] || null;
}

function setZipError(context, msg) {
  // A bad ZIP clears the location, so an old one is never used by mistake.
  state.lat = null;
  state.lng = null;
  const mine = context === 'dashboard' ? '#location-status' : '#report-location-status';
  const other = context === 'dashboard' ? '#report-location-status' : '#location-status';
  $(mine).textContent = msg;
  $(mine).classList.add('error-hint');
  $(other).textContent = 'No location set. Use GPS or enter a ZIP code.';
  $(other).classList.remove('error-hint');
}

// Dashboard time window buttons
$$('.time-btn:not(.heatmap-time-btn)').forEach(btn => {
  btn.addEventListener('click', () => {
    $$('.time-btn:not(.heatmap-time-btn)').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.timeWindow = btn.dataset.window;
    if (state.lat !== null) fetchTrends();
  });
});

async function fetchTrends() {
  const container = $('#trends-container');
  container.innerHTML = '<div class="loading-spinner">Loading trends...</div>';
  $('#summary-card').classList.add('hidden');
  $('#total-reports').classList.add('hidden');

  const params = new URLSearchParams({
    lat: state.lat,
    lng: state.lng,
    window: state.timeWindow
  });

  const res = await fetch(`${API_BASE}/api/trends?${params}`).catch(() => null);
  if (!res || !res.ok) {
    container.innerHTML = '<div class="placeholder"><div class="placeholder-icon">&#9888;</div><p>Could not load trends. Please try again.</p></div>';
    return;
  }

  const data = await res.json();
  renderTrends(data);
}

function symptomLabel(s) {
  const labels = {
    fever: '&#129298; Fever', cough: '&#128567; Cough', sore_throat: '&#128547; Sore Throat',
    runny_nose: '&#129319; Runny Nose', fatigue: '&#128564; Fatigue', headache: '&#129301; Headache',
    body_aches: '&#128553; Body Aches', nausea: '&#129314; Nausea', vomiting: '&#129326; Vomiting',
    diarrhea: '&#128701; Diarrhea'
  };
  return labels[s] || s.replace(/_/g, ' ');
}

function directionIcon(d) {
  return d === 'rising' ? '&#8679;' : d === 'decreasing' ? '&#8681;' : '&#8596;';
}

function renderTrends(data) {
  const container = $('#trends-container');

  if (data.enoughData === false) {
    container.innerHTML = '<div class="placeholder"><div class="placeholder-icon">&#128101;</div><p>To protect privacy, trends only appear once at least 5 people nearby have reported.</p></div>';
  } else if (data.trends.length === 0) {
    container.innerHTML = '<div class="placeholder"><div class="placeholder-icon">&#128994;</div><p>No single symptom stands out near you right now.</p></div>';
  } else {
    container.innerHTML = data.trends.map(t => `
      <div class="trend-card">
        <div>
          <div class="trend-name">${symptomLabel(t.symptom)}</div>
          <div class="trend-count">${t.count} report${t.count === 1 ? '' : 's'}</div>
        </div>
        <span class="trend-direction direction-${t.direction}">
          ${directionIcon(t.direction)} ${t.direction}
        </span>
      </div>
    `).join('');
  }

  if (data.summary) {
    $('#summary-text').textContent = data.summary;
    $('#summary-card').classList.remove('hidden');
  }

  if (data.enoughData !== false && data.totalReports > 0) {
    $('#total-reports').textContent = `${data.totalReports} total report${data.totalReports === 1 ? '' : 's'} in your area`;
    $('#total-reports').classList.remove('hidden');
  }
}

// Symptom buttons (report form)
$$('.symptom-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const s = btn.dataset.symptom;
    if (state.selectedSymptoms.has(s)) {
      state.selectedSymptoms.delete(s);
      btn.classList.remove('selected');
    } else {
      state.selectedSymptoms.add(s);
      btn.classList.add('selected');
    }
  });
});

// Option buttons (severity/duration)
$$('.option-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const group = btn.dataset.group;
    $$(`[data-group="${group}"]`).forEach(b => b.classList.remove('active'));
    if (state[group] === btn.dataset.value) {
      state[group] = null;
    } else {
      btn.classList.add('active');
      state[group] = btn.dataset.value;
    }
  });
});

// Report form submission
$('#report-form').addEventListener('submit', async (e) => {
  e.preventDefault();

  if (state.selectedSymptoms.size === 0) {
    showResult('Please select at least one symptom.', 'error');
    return;
  }

  if (state.lat === null || state.lng === null) {
    $('#report-location-status').textContent = 'Please use GPS or enter a ZIP code before submitting.';
    $('#report-location-status').classList.add('error-hint');
    return;
  }

  const btn = $('#btn-submit');
  btn.disabled = true;
  btn.textContent = 'Submitting...';

  const body = {
    lat: state.lat,
    lng: state.lng,
    symptoms: Array.from(state.selectedSymptoms),
    severity: state.severity,
    duration: state.duration
  };

  const res = await fetch(`${API_BASE}/api/reports`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  }).catch(() => null);

  btn.disabled = false;
  btn.textContent = 'Submit Report';

  if (!res || !res.ok) {
    const err = res ? await res.json().catch(() => ({})) : {};
    showResult(err.error || 'Submission failed. Please try again.', 'error');
    return;
  }

  showResult('Thank you! Your report was submitted anonymously.', 'success');
  resetForm();
});

function showResult(msg, type) {
  const el = $('#submit-result');
  el.textContent = msg;
  el.className = type;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 5000);
}

function resetForm() {
  state.selectedSymptoms.clear();
  state.severity = null;
  state.duration = null;
  $$('.symptom-btn').forEach(b => b.classList.remove('selected'));
  $$('.option-btn').forEach(b => b.classList.remove('active'));
  // Location stays set (it's only the coarse ~11 km area) so a second report is quick.
}

// Heatmap
let leafletMap = null;
let heatLayer = null;
let mapInitialized = false;

$$('.heatmap-time-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    $$('.heatmap-time-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.heatmap.timeWindow = btn.dataset.window;
    if (mapInitialized) fetchHeatmapData();
  });
});

$('#heatmap-symptom').addEventListener('change', () => {
  state.heatmap.symptom = $('#heatmap-symptom').value;
  if (mapInitialized) fetchHeatmapData();
});

function initHeatmap() {
  if (mapInitialized) {
    leafletMap.invalidateSize();
    fetchHeatmapData();
    return;
  }

  leafletMap = L.map('map').setView([39.5, -98.35], 4);

  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 18
  }).addTo(leafletMap);

  mapInitialized = true;
  fetchHeatmapData();
}

async function fetchHeatmapData() {
  const statusEl = $('#heatmap-status');
  statusEl.textContent = 'Loading heat map data...';
  statusEl.classList.remove('hidden');

  const params = new URLSearchParams({ window: state.heatmap.timeWindow });
  if (state.heatmap.symptom) params.set('symptom', state.heatmap.symptom);

  const res = await fetch(`${API_BASE}/api/heatmap?${params}`).catch(() => null);
  if (!res || !res.ok) {
    statusEl.textContent = 'Could not load heat map data. Please try again.';
    return;
  }

  const data = await res.json();

  if (heatLayer) {
    leafletMap.removeLayer(heatLayer);
    heatLayer = null;
  }

  if (data.points.length === 0) {
    statusEl.textContent = `Nothing to show yet. To protect privacy, an area only appears once it has ${data.minGroup || 5}+ reports.`;
    return;
  }

  statusEl.classList.add('hidden');

  const heatData = data.points.map(p => [p.lat, p.lng, p.weight]);

  heatLayer = L.heatLayer(heatData, {
    radius: 35,
    blur: 25,
    maxZoom: 10,
    max: Math.max(...data.points.map(p => p.weight)),
    gradient: { 0.2: '#3b82f6', 0.5: '#f59e0b', 0.8: '#ef4444' }
  }).addTo(leafletMap);

  const bounds = L.latLngBounds(data.points.map(p => [p.lat, p.lng]));
  leafletMap.fitBounds(bounds, { padding: [40, 40], maxZoom: 10 });
}
