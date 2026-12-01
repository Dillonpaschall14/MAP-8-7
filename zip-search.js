/* PCG territory navigation. Published ZIP geometry and assignments remain unchanged. */
function pcgAddZipSearch(map, zipLayer) {
    'use strict';
    if (map._pcgTerritoryControl) return map._pcgTerritoryControl;
    var control = L.control({position: 'topleft'});
    map._pcgTerritoryControl = control;
    // Folium creates legacy city markers later in the same script.
    setTimeout(function () {
        var teams = {
            landry: {name: 'Bonnie / Landry', coordinator: 'Bonnie Hill', pm: 'Landry Paschall', backup: 'Shelby Holt', color: '#28864b', fill: '#71ba83'},
            michael: {name: 'Shelby / Michael', coordinator: 'Shelby Holt', pm: 'Michael Paschall', backup: 'Bonnie Hill', color: '#2873ab', fill: '#7ab4da'},
            unknown: {name: 'Assignment not recorded', coordinator: 'Not recorded', pm: 'Not recorded', backup: 'Kim Mauldin', color: '#6b7280', fill: '#cbd5e1'}
        };
        var state = {team: 'all', values: false, selected: null, collapsed: false, estimators: true};
        // Approximate city-center pins supplied by Dillon; never a home address or live location.
        var estimatorCities = [
            {name: 'Austin Chandler', city: 'Justin', initials: 'AC', latlng: [33.08484, -97.29613], direction: 'left'},
            {name: 'Ryan Kanaman', city: 'Wylie', initials: 'RK', latlng: [33.0151, -96.5389], direction: 'top'},
            {name: 'Dylan McKay', city: 'Caddo Mills', initials: 'DM', latlng: [33.065705, -96.22694], direction: 'right'}
        ];
        var estimatorLayer = L.layerGroup(), estimatorMarkers = [];
        var entries = [], byZip = Object.create(null), labelMarkers = [], teamButtons = {};
        var panel, body, input, results, status, card, legend, collapseButton, pendingSearch, labelFrame = null;
        var labelPaneName = 'pcgCityLabels';

        function normalize(value) {
            return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
                .replace(/\btexas\b|\btx\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
        }
        function cityDisplay(value) {
            return String(value || '').trim().replace(/\bMckinney\b/gi, 'McKinney').replace(/\s+TX$/i, '');
        }
        function teamKey(properties) {
            var name = String(properties.Territory || '');
            if (/Landry|Bonnie|PM1\b/i.test(name)) return 'landry';
            if (/Michael|Shelby|PM2\b/i.test(name)) return 'michael';
            return 'unknown';
        }
        function element(tag, className, text, parent) {
            var node = document.createElement(tag);
            if (className) node.className = className;
            if (text !== undefined && text !== null) node.textContent = text;
            if (parent) parent.appendChild(node);
            return node;
        }
        function button(text, className, parent, action) {
            var node = element('button', className, text, parent); node.type = 'button';
            node.addEventListener('click', action); return node;
        }
        function announce(text) { status.textContent = text; }
        function visible(entry) { return state.team === 'all' || entry.team === state.team; }

        zipLayer.eachLayer(function (layer) {
            if (!layer.feature || !layer.feature.properties || !layer.getBounds) return;
            var properties = layer.feature.properties;
            var zip = String(properties['ZIP Code'] || properties.ZCTA5CE20 || '').trim().padStart(5, '0');
            var city = cityDisplay(properties.City), aliases = city.split('/').map(normalize).filter(Boolean);
            aliases.push(normalize(city));
            var lat = Number(properties.centroid_lat), lon = Number(properties.centroid_lon);
            var center = Number.isFinite(lat) && Number.isFinite(lon) ? L.latLng(lat, lon) : layer.getBounds().getCenter();
            var entry = {zip: zip, city: city, aliases: aliases, team: teamKey(properties), layer: layer, properties: properties, center: center};
            entries.push(entry); byZip[zip] = entry;
        });
        entries.sort(function (a, b) { return a.zip.localeCompare(b.zip); });
        var oldMarkers = [];
        map.eachLayer(function (layer) {
            if (layer instanceof L.Marker && layer.options.icon instanceof L.DivIcon) oldMarkers.push(layer);
        });
        oldMarkers.forEach(function (layer) { map.removeLayer(layer); });
        Array.from(document.querySelectorAll('b,strong')).forEach(function (node) {
            if (/^Shading by (Team|PM)/.test(node.textContent.trim())) {
                var box = node.parentElement; if (box && box.style.position === 'fixed') box.remove();
            }
        });
        // Team controls own polygon visibility; suppress the legacy ZIP checkbox.
        Array.from(map.getContainer().querySelectorAll('.leaflet-control-layers')).forEach(function (node) { node.remove(); });
        if (map.zoomControl) map.zoomControl.setPosition('topright');
        var labelPane = map.getPane(labelPaneName) || map.createPane(labelPaneName);
        labelPane.style.zIndex = 610; labelPane.style.pointerEvents = 'none';
        // Draw the existing street map above the ZIP fills. Multiply keeps the
        // light background transparent to territory colors and city text dark.
        var basePane = map.getPane('tilePane');
        basePane.style.zIndex = 450;
        basePane.style.mixBlendMode = 'multiply';
        basePane.style.pointerEvents = 'none';
        basePane.style.filter = 'contrast(1.12) saturate(.7)';

        if (!document.getElementById('pcg-territory-styles')) {
            var styles = element('style'); styles.id = 'pcg-territory-styles';
            styles.textContent = `
                .pcg-panel{width:326px;max-width:calc(100vw - 78px);box-sizing:border-box;background:#fff;color:#18302d;border:1px solid #d9e3df;border-radius:14px;box-shadow:0 5px 24px #15322b26;font:14px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;overflow:hidden}
                .pcg-panel *{box-sizing:border-box}.pcg-panel button,.pcg-panel input{font:inherit}.pcg-panel button{cursor:pointer}.pcg-panel button:focus-visible,.pcg-panel input:focus-visible,.pcg-panel a:focus-visible,.pcg-panel summary:focus-visible{outline:3px solid #cf9d40;outline-offset:2px}
                .pcg-head{padding:16px 16px 12px;display:flex;align-items:flex-start;justify-content:space-between;gap:8px;background:#f7faf8;border-bottom:1px solid #e4ebe7}.pcg-eyebrow{font-size:10px;letter-spacing:1.3px;font-weight:750;color:#42745b;text-transform:uppercase}.pcg-title{margin:3px 0 1px;font-size:20px;font-weight:750;letter-spacing:-.4px;color:#18382d}.pcg-subtitle{font-size:12px;color:#61736c}.pcg-collapse{border:1px solid #d3dfd7;border-radius:7px;padding:5px 9px;background:#fff;color:#304b40;min-height:32px;font-size:12px!important}
                .pcg-body{padding:14px 16px 15px;overflow-y:auto;max-height:calc(100dvh - 125px);scrollbar-width:thin}.pcg-body[hidden]{display:none!important}.pcg-search-label{font-size:12px;font-weight:700;display:block;margin-bottom:6px}.pcg-search-row{display:flex;gap:6px}.pcg-search-input{width:100%;min-width:0;padding:10px 11px;border:1px solid #bdcec4;border-radius:8px;background:white;color:#173c2b;font-size:16px!important;min-height:44px}.pcg-search-submit{padding:9px 12px;border:0;border-radius:8px;background:#235d43;color:white;font-weight:700!important}
                .pcg-filter-label{font-size:11px;text-transform:uppercase;letter-spacing:.8px;color:#697b72;font-weight:700;margin:17px 0 7px}.pcg-team-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px}.pcg-team-button{border:1px solid #d5e0d9;border-radius:8px;background:#fff;color:#304d41;padding:8px 6px;font-size:12px!important;font-weight:650!important;min-height:40px}.pcg-team-button[data-team="all"]{grid-column:1/-1}.pcg-team-button[aria-pressed="true"]{border-color:#326c4b;box-shadow:inset 0 0 0 1px #326c4b;background:#eff7f1}.pcg-team-button[data-team="landry"]{color:#22703f}.pcg-team-button[data-team="michael"]{color:#246b9f}
                .pcg-toggle{display:flex;align-items:center;gap:9px;margin:14px 0 0;font-size:13px;cursor:pointer}.pcg-toggle input{width:17px;height:17px;margin:0;accent-color:#235d43}.pcg-status{font-size:12px;color:#586f63;margin:12px 0 0}.pcg-results{display:grid;gap:5px;max-height:210px;overflow:auto;margin-top:8px;scrollbar-width:thin}.pcg-results:empty{display:none}.pcg-result{display:block;width:100%;text-align:left;background:#f8faf8;border:1px solid #dce5df;border-radius:8px;padding:9px 10px;color:#203b2e}.pcg-result:hover{background:#eef5ef;border-color:#a9c3af}.pcg-result-main{font-weight:700;display:block}.pcg-result-sub{display:block;font-size:11px;color:#607668;margin-top:2px}
                .pcg-card{border-top:1px solid #e0e8e2;margin-top:14px;padding-top:14px}.pcg-card:empty{display:none}.pcg-card h3{margin:0;font-size:21px;line-height:1.2;letter-spacing:-.3px}.pcg-card-city{color:#566e60;font-size:13px;margin:4px 0 10px}.pcg-badge{display:inline-block;border-radius:5px;background:#edf6ef;color:#326047;font-size:10px;font-weight:750;letter-spacing:.5px;text-transform:uppercase;padding:4px 6px;margin-bottom:11px}.pcg-details{display:grid;grid-template-columns:86px 1fr;gap:7px 8px;margin:0;font-size:13px}.pcg-details dt{color:#748378;font-size:12px}.pcg-details dd{margin:0;font-weight:600;color:#2b4435}.pcg-note{font-size:12px;color:#576f5e;margin:11px 0 0}.pcg-value-details{margin-top:12px;border-top:1px solid #e6eae7;padding-top:10px;color:#566c5f;font-size:11px}.pcg-value-details summary{cursor:pointer;font-weight:650;color:#52695a}.pcg-value-details p{margin:7px 0}.pcg-panel a{color:#2a6b8a!important;background:transparent!important;width:auto!important;height:auto!important;line-height:inherit!important;border:0!important;display:inline!important}.pcg-source-link{overflow-wrap:anywhere}
                .pcg-legend{margin-top:13px;padding-top:11px;border-top:1px solid #e2e9e4;font-size:11px;color:#67786d}.pcg-legend-row{display:flex;align-items:center;gap:7px;margin:4px 0}.pcg-swatch{width:13px;height:10px;border:1px solid #0002;border-radius:2px;display:inline-block;flex:0 0 auto}.pcg-scale{display:grid;grid-template-columns:repeat(5,1fr);gap:3px;margin:6px 0 3px}.pcg-scale div{height:8px;border-radius:2px}.pcg-scale-labels{display:flex;justify-content:space-between;font-size:10px}.pcg-legend-caption{margin:8px 0 0;font-size:10px;line-height:1.45}
                .pcg-map-label{background:transparent!important;border:0!important;pointer-events:none!important}.pcg-map-label span{display:block;width:max-content;white-space:nowrap;font:600 11px/16px -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;color:#244835;text-shadow:0 0 3px white,0 0 3px white,1px 1px 0 white;transform:translate(-50%,-50%);text-align:center;pointer-events:none}.pcg-map-label.pcg-map-label-selected span{font-weight:800;color:#8c2022;background:#fffef5;border:1px solid #ddbbb7;border-radius:4px;padding:2px 5px}
                .pcg-estimator-pin{border:0;background:transparent}.pcg-estimator-pin span{display:grid;place-items:center;width:34px;height:34px;border-radius:50% 50% 50% 4px;transform:rotate(-45deg);background:#653797;border:2px solid #fff;box-shadow:0 2px 6px #28123f66;color:#fff}.pcg-estimator-pin b{transform:rotate(45deg);font:750 12px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif}
                .pcg-estimator-label{background:#fff;border:1px solid #653797;color:#38204e;box-shadow:0 2px 7px #24143025;padding:6px 9px;border-radius:6px;opacity:1;font:600 14px/1.3 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif}.pcg-estimator-label strong,.pcg-estimator-label small{display:block}.pcg-estimator-label small{font-size:12px;font-weight:500;color:#655574;margin-top:2px}.pcg-estimator-popup{font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif}.pcg-estimator-popup p{margin:8px 0!important}.pcg-estimator-swatch{width:12px;height:12px;border-radius:50%;background:#653797;flex:0 0 auto}
                @media(max-width:600px){.pcg-panel{width:290px;max-width:calc(100vw - 70px);border-radius:11px}.pcg-head{padding:11px 12px 9px}.pcg-title{font-size:18px}.pcg-body{padding:10px 12px 12px;max-height:min(47dvh,420px)}.pcg-filter-label{margin-top:12px}.pcg-results{max-height:140px}.pcg-card{margin-top:11px;padding-top:11px}.pcg-team-button{min-height:42px}.pcg-map-label span{font-size:10px}.pcg-warehouse-label{font-size:10px!important}}
                @media(max-height:480px){.pcg-body{max-height:calc(100dvh - 115px)}}
            `;
            document.head.appendChild(styles);
        }

        function styleFor(entry) {
            var team = teams[entry.team], selected = state.selected === entry;
            return {color: selected ? '#b51e2c' : team.color, weight: selected ? 4 : (map.getZoom() < 10 ? 0.8 : 1.3), opacity: visible(entry) ? (selected ? 1 : 0.78) : 0,
                fillColor: state.values ? (entry.properties.fillColor || team.fill) : team.fill,
                fillOpacity: visible(entry) ? (selected ? 0.15 : (state.values ? 0.38 : 0.30)) : 0};
        }
        function applyStyle(entry) {
            entry.layer.setStyle(styleFor(entry));
            var path = entry.layer.getElement && entry.layer.getElement();
            if (path) { path.style.display = visible(entry) ? '' : 'none'; path.style.pointerEvents = visible(entry) ? '' : 'none'; }
        }
        function applyStyles() {
            entries.forEach(applyStyle);
            if (state.selected && visible(state.selected)) state.selected.layer.bringToFront();
            queueLabels();
        }
        function ensureMapLayer() { if (!map.hasLayer(zipLayer)) zipLayer.addTo(map); }
        function fitItems(items, maxZoom) {
            var bounds = L.latLngBounds([]); items.forEach(function (entry) { bounds.extend(entry.layer.getBounds()); });
            if (!bounds.isValid()) return;
            var size = map.getSize(), rect = panel.getBoundingClientRect(), mobile = size.x <= 600;
            var left = mobile ? 24 : Math.min(rect.width + 30, size.x * 0.42);
            var top = mobile ? Math.min(rect.height + 25, size.y * 0.55) : 28;
            map.fitBounds(bounds, {paddingTopLeft: [left, top], paddingBottomRight: [40, 34], maxZoom: maxZoom || 12, animate: false});
        }
        function setCollapsed(collapsed) {
            state.collapsed = collapsed; body.hidden = collapsed;
            collapseButton.textContent = collapsed ? 'Open' : 'Hide';
            collapseButton.setAttribute('aria-expanded', String(!collapsed));
            collapseButton.setAttribute('aria-label', collapsed ? 'Open territory controls' : 'Hide territory controls');
            queueLabels();
        }
        function changeTeam(key, reset) {
            state.team = key; ensureMapLayer();
            if (reset) { state.selected = null; input.value = ''; results.replaceChildren(); card.replaceChildren(); }
            Object.keys(teamButtons).forEach(function (name) { teamButtons[name].setAttribute('aria-pressed', String(key === name)); });
            applyStyles();
        }
        function showTeam(key) {
            clearTimeout(pendingSearch); changeTeam(key, true);
            var items = entries.filter(visible);
            announce(items.length + ' ZIP codes · ' + (key === 'all' ? 'All territories' : teams[key].name)); fitItems(items);
        }
        function money(value) {
            var number = Number(String(value === undefined ? '' : value).replace(/[$,]/g, ''));
            return Number.isFinite(number) && number > 0 ? '$' + Math.round(number).toLocaleString('en-US') : 'Not recorded';
        }
        function renderCard(entry) {
            var p = entry.properties, team = teams[entry.team]; card.replaceChildren();
            element('h3', '', 'ZIP ' + entry.zip, card); element('p', 'pcg-card-city', entry.city || 'City not recorded', card);
            element('span', 'pcg-badge', 'All trades covered', card);
            var list = element('dl', 'pcg-details', null, card);
            [['Coordinator',team.coordinator],['Project manager',team.pm],['Backup',team.backup],['Escalation','Kim Mauldin']].forEach(function (pair) {
                element('dt', '', pair[0], list); element('dd', '', pair[1], list);
            });
            element('p', 'pcg-note', 'If the assigned coordinator is unavailable, contact the backup coordinator, then Kim.', card);
            var notes = p['Special Instructions'] || p['Special instructions'] || p.Notes;
            if (notes) element('p', 'pcg-note', String(notes), card);
            var details = element('details', 'pcg-value-details', null, card); details.open = state.values;
            element('summary', '', 'Property-value reference', details);
            var recordedValue = p['Median Home Value'] !== undefined && p['Median Home Value'] !== null ? p['Median Home Value'] : p['Average Property Value'];
            element('p', '', money(recordedValue) + (p['Value Basis'] ? ' · ' + String(p['Value Basis']) : ' · Existing map value'), details);
            if (!p['Value Basis'] && !p['Value Source']) {
                element('p', '', 'Source and valuation date were not recorded in the original data.', details);
            } else {
                if (!p['Value Basis']) element('p', '', 'Valuation date not recorded.', details);
                var source = String(p['Value Source'] || '');
                if (/^https?:\/\//i.test(source)) {
                    var link = element('a', 'pcg-source-link', 'View recorded source', details);
                    link.href = source; link.target = '_blank'; link.rel = 'noopener noreferrer';
                } else if (source) element('p', '', 'Source: ' + source, details);
            }
        }
        function selectEntry(entry, shouldFit) {
            clearTimeout(pendingSearch); if (!visible(entry)) changeTeam('all', false); ensureMapLayer();
            state.selected = entry; setCollapsed(false); input.value = entry.zip; results.replaceChildren(); renderCard(entry);
            announce(entry.city + ' · ' + teams[entry.team].name); applyStyles(); if (shouldFit !== false) fitItems([entry], 13);
        }
        function renderLegend() {
            legend.replaceChildren();
            if (!state.values) {
                ['landry','michael'].forEach(function (key) {
                    var row = element('div', 'pcg-legend-row', null, legend);
                    element('span', 'pcg-swatch', null, row).style.background = teams[key].fill;
                    element('span', '', teams[key].name, row);
                });
                element('p', 'pcg-legend-caption', 'All mapped ZIP codes are serviced for all trades. Select a boundary for its assigned team.', legend); return;
            }
            [['landry',['#e5f5e0','#a1d99b','#74c476','#31a354','#006d2c']],['michael',['#deebf7','#9ecae1','#6baed6','#3182bd','#08519c']]].forEach(function (item) {
                element('div', '', teams[item[0]].name, legend); var scale = element('div', 'pcg-scale', null, legend);
                item[1].forEach(function (color) { element('div', '', null, scale).style.background = color; });
            });
            var labels = element('div', 'pcg-scale-labels', null, legend); element('span', '', '< $200k', labels); element('span', '', '≥ $700k', labels);
            element('p', 'pcg-legend-caption', 'Bands: < $200k · $200–349k · $350–499k · $500–699k · ≥ $700k. Sources and dates vary; select a ZIP for its recorded basis.', legend);
        }
        function search(submitted) {
            var query = input.value.trim(), normalized = normalize(query); results.replaceChildren();
            if (!query) { state.selected = null; card.replaceChildren(); applyStyles(); announce('Search a ZIP or city, or select a boundary.'); return; }
            if (/^\d+$/.test(query)) {
                if (query.length === 5 && byZip[query]) { selectEntry(byZip[query]); return; }
                state.selected = null; card.replaceChildren(); applyStyles();
                announce(query.length === 5 ? 'ZIP ' + query + ' is not listed on this map.' : (submitted ? 'Enter a five-digit ZIP code or a city name.' : 'Keep typing a five-digit ZIP code.')); return;
            }
            state.selected = null; card.replaceChildren(); applyStyles();
            if (normalized.length < 2) { announce('Enter at least two letters for a city.'); return; }
            var exact = entries.filter(function (entry) { return entry.aliases.indexOf(normalized) !== -1; });
            var matches = exact.length ? exact : entries.filter(function (entry) { return entry.aliases.some(function (alias) { return alias.indexOf(normalized) !== -1; }); });
            if (!matches.length) { announce('No city match on this map. Try a ZIP code or another spelling.'); return; }
            if (matches.some(function (entry) { return !visible(entry); })) changeTeam('all', false);
            if (submitted && matches.length === 1) { selectEntry(matches[0]); return; }
            announce(matches.length + ' ZIP ' + (matches.length === 1 ? 'match' : 'matches') + ' · Choose a ZIP to see its assigned team.');
            matches.forEach(function (entry) {
                var choice = button('', 'pcg-result', results, function () { selectEntry(entry); });
                element('span', 'pcg-result-main', entry.zip + ' · ' + entry.city, choice);
                element('span', 'pcg-result-sub', teams[entry.team].name, choice);
                choice.setAttribute('aria-label', entry.zip + ', ' + entry.city + ', ' + teams[entry.team].name);
            });
            if (submitted) { ensureMapLayer(); fitItems(matches, 12); }
        }

        control.onAdd = function () {
            panel = element('section', 'pcg-panel'); panel.setAttribute('aria-label', 'PCG territory map controls');
            var head = element('div', 'pcg-head', null, panel), heading = element('div', '', null, head);
            element('div', 'pcg-eyebrow', 'Paschall Construction Group', heading); element('h2', 'pcg-title', 'Territory map', heading);
            element('div', 'pcg-subtitle', 'One map. Every trade.', heading);
            collapseButton = button('Hide', 'pcg-collapse', head, function () { setCollapsed(!state.collapsed); });
            collapseButton.setAttribute('aria-expanded', 'true'); collapseButton.setAttribute('aria-label', 'Hide territory controls');
            body = element('div', 'pcg-body', null, panel);
            var form = element('form', '', null, body); form.setAttribute('role', 'search');
            var label = element('label', 'pcg-search-label', 'Search ZIP or city', form);
            input = element('input', 'pcg-search-input'); input.id = 'pcg-territory-query'; label.htmlFor = input.id;
            var row = element('div', 'pcg-search-row', null, form); row.appendChild(input);
            input.type = 'search'; input.placeholder = 'ZIP code or city'; input.autocomplete = 'off'; input.setAttribute('aria-label', 'Search ZIP or city');
            var submit = element('button', 'pcg-search-submit', 'Find', row); submit.type = 'submit';
            form.addEventListener('submit', function (event) { event.preventDefault(); clearTimeout(pendingSearch); search(true); });
            input.addEventListener('input', function () { clearTimeout(pendingSearch); pendingSearch = setTimeout(function () { search(false); }, 180); });
            input.addEventListener('search', function () { clearTimeout(pendingSearch); search(false); });
            input.addEventListener('keydown', function (event) {
                if (event.key === 'Escape') { event.preventDefault(); clearTimeout(pendingSearch); input.value = ''; search(false); }
            });
            element('div', 'pcg-filter-label', 'View territory', body); var grid = element('div', 'pcg-team-grid', null, body);
            [['all','Show all territories'],['landry','Bonnie / Landry'],['michael','Shelby / Michael']].forEach(function (item) {
                var key = item[0]; teamButtons[key] = button(item[1], 'pcg-team-button', grid, function () { showTeam(key); });
                teamButtons[key].dataset.team = key; teamButtons[key].setAttribute('aria-pressed', String(key === 'all'));
            });
            var toggleLabel = element('label', 'pcg-toggle', null, body), toggle = element('input', '', null, toggleLabel);
            toggle.type = 'checkbox'; toggle.setAttribute('aria-label', 'Show property-value shading'); element('span', '', 'Show property-value shading', toggleLabel);
            toggle.addEventListener('change', function () { state.values = toggle.checked; applyStyles(); renderLegend(); if (state.selected) renderCard(state.selected); });
            var estimatorToggleLabel = element('label', 'pcg-toggle', null, body), estimatorToggle = element('input', '', null, estimatorToggleLabel);
            estimatorToggle.type = 'checkbox'; estimatorToggle.checked = true;
            estimatorToggle.setAttribute('aria-label', 'Show estimator home cities');
            element('span', 'pcg-estimator-swatch', null, estimatorToggleLabel);
            element('span', '', 'Show estimator home cities', estimatorToggleLabel);
            estimatorToggle.addEventListener('change', function () {
                state.estimators = estimatorToggle.checked;
                if (state.estimators) estimatorLayer.addTo(map); else map.removeLayer(estimatorLayer);
                queueLabels();
            });
            status = element('div', 'pcg-status', '', body); status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
            results = element('div', 'pcg-results', null, body); results.setAttribute('aria-label', 'Matching ZIP codes');
            card = element('div', 'pcg-card', null, body); card.setAttribute('aria-label', 'Selected ZIP details');
            legend = element('div', 'pcg-legend', null, body); renderLegend();
            L.DomEvent.disableClickPropagation(panel); L.DomEvent.disableScrollPropagation(panel);
            panel.addEventListener('keydown', function (event) { event.stopPropagation(); }); return panel;
        };
        control.addTo(map);
        estimatorCities.forEach(function (person) {
            var icon = element('span', '', null); element('b', '', person.initials, icon);
            var marker = L.marker(person.latlng, {
                title: person.name + ' — ' + person.city + ' (home city)',
                alt: person.name + ' — ' + person.city + ' (home city)',
                zIndexOffset: 1200,
                icon: L.divIcon({className: 'pcg-estimator-pin', html: icon, iconSize: [34, 42], iconAnchor: [17, 40], popupAnchor: [0, -36]})
            }).addTo(estimatorLayer);
            var label = element('div', '', null); element('strong', '', person.name, label); element('small', '', person.city + ' · Home city', label);
            marker.bindTooltip(label, {permanent: true, direction: person.direction, offset: person.direction === 'top' ? [0, -40] : [person.direction === 'left' ? -18 : 18, -24], className: 'pcg-estimator-label', opacity: 1});
            var popup = element('div', 'pcg-estimator-popup', null);
            element('strong', '', person.name, popup); element('p', '', 'Home city: ' + person.city + ', TX', popup);
            element('p', '', 'Approximate city center. Confirm the estimator’s current location and availability before dispatch.', popup);
            marker.bindPopup(popup); estimatorMarkers.push(marker);
        });
        estimatorLayer.addTo(map);
        // The generated map bound its tooltip to the group; replace that binding too.
        if (zipLayer.unbindTooltip) zipLayer.unbindTooltip();
        entries.forEach(function (entry) {
            entry.layer.unbindTooltip(); var tip = element('div', '', null);
            element('strong', '', entry.zip + ' · ' + entry.city, tip); element('div', '', teams[entry.team].name, tip);
            entry.layer.bindTooltip(tip, {sticky: true});
            entry.layer.on('click', function () { if (visible(entry)) selectEntry(entry); });
            entry.layer.on('add', function () { applyStyle(entry); });
        });

        function queueLabels() {
            if (labelFrame !== null) return;
            labelFrame = requestAnimationFrame(function () { labelFrame = null; updateLabels(); });
        }
        function updateLabels() {
            labelMarkers.forEach(function (marker) { map.removeLayer(marker); }); labelMarkers = [];
            if (!map.hasLayer(zipLayer)) return;
            // OpenStreetMap supplies geographically placed city names. ZIP centroids
            // are postal-area centers, so repeating city names here misplaces them.
            var zoom = map.getZoom(), size = map.getSize(), active = entries.filter(visible), candidates = [];
            if (zoom >= 11) {
                candidates = active.map(function (entry) { return {text: entry.zip, center: entry.center, selected: entry === state.selected, rank: 100}; });
            } else if (state.selected && visible(state.selected)) {
                candidates.push({text: state.selected.zip, center: state.selected.center, selected: true, rank: -1});
            }
            candidates.sort(function (a, b) { return Number(b.selected) - Number(a.selected) || a.rank - b.rank || a.text.localeCompare(b.text); });
            var occupied = [], mapRect = map.getContainer().getBoundingClientRect(), panelRect = panel.getBoundingClientRect();
            occupied.push({left: panelRect.left - mapRect.left - 8, right: panelRect.right - mapRect.left + 8, top: panelRect.top - mapRect.top - 8, bottom: panelRect.bottom - mapRect.top + 8});
            occupied.push({left: size.x - 65, right: size.x, top: 0, bottom: 135});
            // Keep ZIP labels out of the office and estimator labels.
            map.getContainer().querySelectorAll('.pcg-estimator-label,.pcg-warehouse-label,.pcg-estimator-pin').forEach(function (node) {
                var rect = node.getBoundingClientRect();
                occupied.push({left: rect.left - mapRect.left - 6, right: rect.right - mapRect.left + 6, top: rect.top - mapRect.top - 6, bottom: rect.bottom - mapRect.top + 6});
            });
            var canvas = document.createElement('canvas'), context = canvas.getContext('2d');
            if (context) context.font = '600 ' + (size.x <= 600 ? 10 : 11) + 'px Segoe UI,Arial,sans-serif';
            candidates.forEach(function (candidate) {
                var point = map.latLngToContainerPoint(candidate.center);
                var width = Math.ceil(context ? context.measureText(candidate.text).width : candidate.text.length * 6) + (candidate.selected ? 16 : 8), height = candidate.selected ? 27 : 21;
                var box = {left: point.x - width / 2, right: point.x + width / 2, top: point.y - height / 2, bottom: point.y + height / 2};
                if (box.left < 4 || box.right > size.x - 4 || box.top < 4 || box.bottom > size.y - 22) return;
                if (occupied.some(function (other) { return box.left < other.right + 5 && box.right > other.left - 5 && box.top < other.bottom + 4 && box.bottom > other.top - 4; })) return;
                occupied.push(box); var label = element('span', '', candidate.text);
                labelMarkers.push(L.marker(candidate.center, {pane: labelPaneName, interactive: false, keyboard: false,
                    icon: L.divIcon({className: 'pcg-map-label' + (candidate.selected ? ' pcg-map-label-selected' : ''), html: label, iconSize: [0, 0], iconAnchor: [0, 0]})}).addTo(map));
            });
        }
        map.on('zoomend moveend resize', queueLabels);
        map.on('zoomend', function () {
            entries.forEach(applyStyle);
            estimatorMarkers.forEach(function (marker) {
                // Compact views retain the named, clickable pins without crowding the map.
                if (map.getSize().x <= 600 || map.getZoom() < 8) marker.closeTooltip();
                else if (state.estimators) marker.openTooltip();
            });
        });
        map.on('overlayadd overlayremove', function () { applyStyles(); queueLabels(); });
        if (typeof ResizeObserver !== 'undefined') {
            var observer = new ResizeObserver(queueLabels); observer.observe(panel);
            map.on('unload', function () { observer.disconnect(); });
        }
        showTeam('all');
    }, 0);
    return control;
}
