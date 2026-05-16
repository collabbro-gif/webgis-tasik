/* ===================================
   WebGIS HIV/AIDS Kota Tasikmalaya
   Main JavaScript - Leaflet.js
   =================================== */

// ── Configuration ──────────────────────────────────────
const CONFIG = {
  center: [-7.35, 108.22],
  zoom: 13,
  minZoom: 11,
  maxZoom: 18,
  geojsonPath: 'data/HIV_Tasikmalaya.geojson',
  kecamatanField: 'HIV_Tasikmalaya_Kecamatan',
  hivField: 'HIV_Tasikmalaya_HIV/AIDS',
  // Choropleth color grades (light to dark red)
  grades: [0, 5, 10, 15, 20, 30, 50],
  colors: ['#FFF5F0', '#FEE0D2', '#FCBBA1', '#FC9272', '#FB6A4A', '#DE2D26', '#A50F15'],
  highlightStyle: {
    weight: 3,
    color: '#FFFFFF',
    dashArray: '',
    fillOpacity: 0.85,
  },
  defaultStyle: {
    weight: 1.5,
    color: '#FFFFFF',
    opacity: 0.9,
    dashArray: '',
    fillOpacity: 0.72,
  },
};

// ── State ──────────────────────────────────────────────
let map, geojsonLayer, baseLayers, overlays;
let kecamatanData = []; // store {name, cases, layer} for stats

// ── Initialize Map ─────────────────────────────────────
function initMap() {
  map = L.map('map', {
    center: CONFIG.center,
    zoom: CONFIG.zoom,
    minZoom: CONFIG.minZoom,
    maxZoom: CONFIG.maxZoom,
    zoomControl: false,
    attributionControl: true,
  });

  // Basemaps
  const osmStandard = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
  });

  const osmHot = L.tileLayer('https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap contributors, Tiles style by HOT',
    maxZoom: 19,
  });

  const cartoLight = L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
    attribution: '&copy; OpenStreetMap, &copy; CARTO',
    maxZoom: 19,
  });

  const cartoDark = L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
    attribution: '&copy; OpenStreetMap, &copy; CARTO',
    maxZoom: 19,
  });

  // Default basemap
  cartoLight.addTo(map);

  baseLayers = {
    'CartoDB Light': cartoLight,
    'CartoDB Dark': cartoDark,
    'OpenStreetMap': osmStandard,
    'OSM Humanitarian': osmHot,
  };

  // Add zoom control to bottom-right
  L.control.zoom({ position: 'bottomleft' }).addTo(map);

  // Add scale bar
  L.control.scale({
    position: 'bottomleft',
    imperial: false,
    metric: true,
    maxWidth: 150,
  }).addTo(map);

  // Add north arrow
  addNorthArrow();

  // Load data
  loadGeoJSON();
}

// ── Color Function ─────────────────────────────────────
function getColor(cases) {
  const n = Number(cases) || 0;
  for (let i = CONFIG.grades.length - 1; i >= 0; i--) {
    if (n >= CONFIG.grades[i]) return CONFIG.colors[i];
  }
  return CONFIG.colors[0];
}

// ── Style Function ─────────────────────────────────────
function styleFeature(feature) {
  const cases = feature.properties[CONFIG.hivField];
  return {
    fillColor: getColor(cases),
    ...CONFIG.defaultStyle,
  };
}

// ── Load GeoJSON ───────────────────────────────────────
function loadGeoJSON() {
  fetch(CONFIG.geojsonPath)
    .then((res) => {
      if (!res.ok) throw new Error('Failed to load GeoJSON');
      return res.json();
    })
    .then((data) => {
      // Filter only features that have kecamatan data
      const kecamatanFeatures = {
        type: 'FeatureCollection',
        features: data.features.filter(
          (f) => f.properties[CONFIG.kecamatanField] !== null && f.properties[CONFIG.kecamatanField] !== undefined
        ),
      };

      createChoropleth(kecamatanFeatures);
    })
    .catch((err) => {
      console.error('Error loading GeoJSON:', err);
      alert('Gagal memuat data GeoJSON. Pastikan file data/HIV_Tasikmalaya.geojson tersedia.');
    });
}

// ── Create Choropleth ──────────────────────────────────
function createChoropleth(data) {
  // Collect and sort kecamatan data FIRST (before creating layer)
  data.features.forEach((f) => {
    kecamatanData.push({
      name: f.properties[CONFIG.kecamatanField],
      cases: Number(f.properties[CONFIG.hivField]) || 0,
    });
  });
  kecamatanData.sort((a, b) => b.cases - a.cases);

  // Now create the layer (onEachFeature will have access to kecamatanData)
  geojsonLayer = L.geoJSON(data, {
    style: styleFeature,
    onEachFeature: onEachFeature,
  }).addTo(map);

  // Setup overlays for layer control
  overlays = {
    'Choropleth HIV/AIDS': geojsonLayer,
  };

  // Add layer control
  L.control.layers(baseLayers, overlays, {
    position: 'topright',
    collapsed: true,
  }).addTo(map);

  // Fit map to data bounds
  map.fitBounds(geojsonLayer.getBounds(), { padding: [60, 60] });

  // Add legend
  addLegend();

  // Update stats
  updateStats();

  // Add highlight badge
  addHighlightBadge();

  // Highlight the highest kecamatan
  highlightHighest();
}

// ── Feature Interaction ────────────────────────────────
function onEachFeature(feature, layer) {
  // Hover effects
  layer.on({
    mouseover: highlightFeature,
    mouseout: resetHighlight,
    click: zoomToFeature,
  });

  // Bind popup
  const kecamatan = feature.properties[CONFIG.kecamatanField];
  const cases = Number(feature.properties[CONFIG.hivField]) || 0;

  // Calculate rank
  const rank = getRank(kecamatan, cases);

  const popupHTML = `
    <div class="popup-content">
      <div class="popup-header">
        <h3>Kec. ${kecamatan}</h3>
        <div class="popup-subtitle">Kota Tasikmalaya</div>
      </div>
      <div class="popup-body">
        <div class="popup-stat">
          <div class="popup-stat-icon" style="background: ${getColor(cases)}20; color: ${getColor(cases)}">
            📊
          </div>
          <div class="popup-stat-info">
            <div class="popup-stat-value">${cases}</div>
            <div class="popup-stat-label">Kasus HIV/AIDS (2023)</div>
          </div>
        </div>
        <div class="popup-rank">
          <span class="rank-badge">Peringkat ${rank}</span>
          <span>dari 10 kecamatan</span>
        </div>
      </div>
    </div>
  `;

  layer.bindPopup(popupHTML, {
    maxWidth: 280,
    closeButton: true,
    className: 'custom-popup',
  });
}

function getRank(name, cases) {
  // Simple ranking by cases
  const sorted = [...kecamatanData].length
    ? kecamatanData
    : [{ name, cases }];

  const idx = sorted.findIndex((d) => d.name === name);
  return idx >= 0 ? idx + 1 : '-';
}

function highlightFeature(e) {
  const layer = e.target;
  layer.setStyle({
    ...CONFIG.highlightStyle,
    fillColor: layer.options.fillColor,
  });
  layer.bringToFront();
}

function resetHighlight(e) {
  geojsonLayer.resetStyle(e.target);
  // Re-apply highest highlight
  highlightHighest();
}

function zoomToFeature(e) {
  map.fitBounds(e.target.getBounds(), { padding: [80, 80], maxZoom: 15 });
}

// ── Highlight Highest Kecamatan ────────────────────────
function highlightHighest() {
  if (!kecamatanData.length) return;
  const highest = kecamatanData[0];

  geojsonLayer.eachLayer((layer) => {
    const kecName = layer.feature.properties[CONFIG.kecamatanField];
    if (kecName === highest.name) {
      layer.setStyle({
        weight: 3.5,
        color: '#FFD600',
        dashArray: '6 4',
        fillOpacity: 0.82,
        fillColor: getColor(highest.cases),
      });
      layer.bringToFront();
    }
  });
}

// ── Legend Control ──────────────────────────────────────
function addLegend() {
  const legend = L.control({ position: 'bottomright' });

  legend.onAdd = function () {
    const div = L.DomUtil.create('div', 'legend-control');

    div.innerHTML = '<h4>Jumlah Kasus</h4>';

    for (let i = 0; i < CONFIG.grades.length; i++) {
      const from = CONFIG.grades[i];
      const to = CONFIG.grades[i + 1];
      div.innerHTML += `
        <div class="legend-item">
          <div class="legend-color" style="background:${CONFIG.colors[i]}"></div>
          <span class="legend-label">${from}${to ? ' – ' + to : '+'} kasus</span>
        </div>
      `;
    }

    return div;
  };

  legend.addTo(map);
}

// ── North Arrow ────────────────────────────────────────
function addNorthArrow() {
  const northArrow = L.control({ position: 'topright' });

  northArrow.onAdd = function () {
    const div = L.DomUtil.create('div', 'north-arrow');
    div.innerHTML = `
      <div class="arrow">▲</div>
      <div class="label">N</div>
    `;
    return div;
  };

  northArrow.addTo(map);
}

// ── Stats Bar ──────────────────────────────────────────
function updateStats() {
  const totalCases = kecamatanData.reduce((sum, d) => sum + d.cases, 0);
  const totalKec = kecamatanData.length;
  const maxCases = kecamatanData.length ? kecamatanData[0].cases : 0;
  const avgCases = totalKec ? Math.round(totalCases / totalKec * 10) / 10 : 0;

  const statsEl = document.getElementById('stats-bar');
  statsEl.innerHTML = `
    <div class="stat-card">
      <div class="stat-value">${totalCases}</div>
      <div class="stat-label">Total Kasus</div>
    </div>
    <div class="stat-card">
      <div class="stat-value">${totalKec}</div>
      <div class="stat-label">Kecamatan</div>
    </div>
    <div class="stat-card">
      <div class="stat-value">${maxCases}</div>
      <div class="stat-label">Kasus Tertinggi</div>
    </div>
    <div class="stat-card">
      <div class="stat-value">${avgCases}</div>
      <div class="stat-label">Rata-rata</div>
    </div>
  `;
}

// ── Highlight Badge ────────────────────────────────────
function addHighlightBadge() {
  if (!kecamatanData.length) return;
  const highest = kecamatanData[0];

  const badge = document.getElementById('highlight-badge');
  badge.innerHTML = `
    <div class="badge-label">⚠ Kasus Tertinggi</div>
    <div class="badge-kecamatan">Kec. ${highest.name}</div>
    <div class="badge-value">
      <span class="dot"></span>
      ${highest.cases} Kasus HIV/AIDS
    </div>
  `;
  badge.style.display = 'block';
}

// ── Description Panel Toggle ───────────────────────────
function toggleDescPanel() {
  const panel = document.getElementById('desc-panel');
  panel.classList.toggle('collapsed');
  const btn = panel.querySelector('.toggle-btn');
  btn.textContent = panel.classList.contains('collapsed') ? 'ℹ' : '✕';
}

// ── Initialize ─────────────────────────────────────────
document.addEventListener('DOMContentLoaded', initMap);
