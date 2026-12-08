// Static prototype — fake data only (SPEC-2). No backend calls or real personal data.

const TYPE_LABELS = {
  tow: "Tow",
  battery: "Battery",
  flat_tyre: "Flat tyre",
  lockout: "Lockout",
  fuel: "Fuel",
};

const PAST_RESCUES = [
  {
    id: "RSA-1042",
    date: "2026-11-18",
    dateDisplay: "Nov 18, 2026 · 6:42 PM",
    type: "tow",
    status: "Completed",
    location: "I-80 Eastbound, Mile Marker 42 near Emeryville Exit",
    driver: "Sam Rivera",
    truck: "Flatbed #14 (Verified Driver)",
    vehicle: "2021 Silver Outback (Demo)",
    notes:
      "Engine overheated in stop-and-go traffic. Requested flatbed tow to Bayview Auto Care; driver confirmed coolant leak under radiator.",
    resolution: "Towed 9 miles to Bayview Auto Care in 38 minutes.",
    costCovered: "Covered by Premier Membership ($0 due)",
  },
  {
    id: "RSA-1035",
    date: "2026-09-04",
    dateDisplay: "Sep 4, 2026 · 8:15 AM",
    type: "battery",
    status: "Completed",
    location: "Oak Street Parking Garage, Level 3, Stall 312",
    driver: "Maya Chen",
    truck: "Battery Service Van #07 (Verified Driver)",
    vehicle: "2021 Silver Outback (Demo)",
    notes:
      "Left interior dome light on overnight. Jump-started battery and tested alternator output — alternator healthy, battery replaced on site.",
    resolution: "Battery tested and replaced on Level 3 in 24 minutes.",
    costCovered: "Battery warranty replacement ($0 due)",
  },
  {
    id: "RSA-1021",
    date: "2026-06-22",
    dateDisplay: "Jun 22, 2026 · 2:10 PM",
    type: "flat_tyre",
    status: "Completed",
    location: "Highway 101 Northbound shoulder, just south of Marin City",
    driver: "Devon Brooks",
    truck: "Light Service #22 (Verified Driver)",
    vehicle: "2021 Silver Outback (Demo)",
    notes:
      "Rear right tyre punctured by construction nail. Installed compact spare tyre and torqued lug nuts; advised visiting tyre shop within 50 miles.",
    resolution: "Mounted spare tyre and escorted back onto roadway.",
    costCovered: "Covered by Membership ($0 due)",
  },
  {
    id: "RSA-1014",
    date: "2026-03-11",
    dateDisplay: "Mar 11, 2026 · 7:55 PM",
    type: "lockout",
    status: "Completed",
    location: "450 Market Plaza, North Curbside Pickup Lane",
    driver: "Priya Patel",
    truck: "Rapid Response #03 (Verified Driver)",
    vehicle: "2021 Silver Outback (Demo)",
    notes:
      "Keys locked in trunk while unloading groceries in the rain. Unlocked driver door safely with air wedge; no trim damage.",
    resolution: "Door unlocked and keys retrieved in 14 minutes.",
    costCovered: "Covered by Membership ($0 due)",
  },
  {
    id: "RSA-1008",
    date: "2025-12-19",
    dateDisplay: "Dec 19, 2025 · 4:30 PM",
    type: "fuel",
    status: "Completed",
    location: "I-80 Westbound, Rest Area West of Vacaville",
    driver: "Sam Rivera",
    truck: "Roadside Support #11 (Verified Driver)",
    vehicle: "2019 Blue Civic (Demo)",
    notes:
      "Fuel gauge stuck at quarter tank and stalled near rest area entrance. Delivered 3 gallons of unleaded gas so car could reach next station.",
    resolution: "Delivered 3 gal unleaded fuel; engine restarted cleanly.",
    costCovered: "Covered by Membership ($0 due)",
  },
  {
    id: "RSA-1002",
    date: "2025-08-07",
    dateDisplay: "Aug 7, 2025 · 11:05 AM",
    type: "battery",
    status: "Completed",
    location: "Pinecrest Trailhead Lot, West Gravel Section",
    driver: "Jordan Ellis",
    truck: "4x4 Service Rig #09 (Verified Driver)",
    vehicle: "2019 Blue Civic (Demo)",
    notes:
      "Starter clicked after morning hike; corroded negative terminal cleaned and jump-started. Recommended checking alternator belt at next service.",
    resolution: "Terminal cleaned and vehicle jump-started in 31 minutes.",
    costCovered: "Covered by Membership ($0 due)",
  },
];

let state = {
  query: "",
  type: "all",
  sort: "newest",
  selectedId: PAST_RESCUES[0].id,
};

const searchInput = document.getElementById("search-input");
const clearBtn = document.getElementById("clear-btn");
const resultsList = document.getElementById("results-list");
const resultsCount = document.getElementById("results-count");
const emptyState = document.getElementById("empty-state");
const emptyMessage = document.getElementById("empty-message");
const detailPanel = document.getElementById("detail-panel");
const sortSelect = document.getElementById("sort-select");
const resetAllBtn = document.getElementById("reset-all-btn");
const toastEl = document.getElementById("toast");

let toastTimer = null;

function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function highlight(text, query) {
  const safeText = escapeHtml(text);
  const terms = query
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!terms.length) return safeText;
  const pattern = new RegExp(`(${terms.map(escapeRegExp).join("|")})`, "gi");
  return safeText.replace(pattern, "<mark>$1</mark>");
}

function getMatchedFields(rescue, terms) {
  if (!terms.length) return [];
  const checks = [
    ["Location", rescue.location],
    ["Notes", `${rescue.notes} ${rescue.resolution}`],
    ["Driver", `${rescue.driver} ${rescue.truck}`],
    ["ID / Type", `${rescue.id} ${TYPE_LABELS[rescue.type]}`],
  ];
  return checks
    .filter(([, value]) => terms.some((t) => value.toLowerCase().includes(t)))
    .map(([label]) => label);
}

function filterRescues() {
  const terms = state.query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  const filtered = PAST_RESCUES.filter((rescue) => {
    if (state.type !== "all" && rescue.type !== state.type) return false;
    if (!terms.length) return true;
    const haystack = [
      rescue.id,
      TYPE_LABELS[rescue.type],
      rescue.location,
      rescue.notes,
      rescue.resolution,
      rescue.driver,
      rescue.truck,
      rescue.vehicle,
      rescue.dateDisplay,
    ]
      .join(" ")
      .toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });

  filtered.sort((a, b) =>
    state.sort === "newest"
      ? b.date.localeCompare(a.date)
      : a.date.localeCompare(b.date)
  );

  return { filtered, terms };
}

function showToast(message) {
  toastEl.textContent = message;
  toastEl.hidden = false;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
  }, 2600);
}

function renderDetail(rescue) {
  if (!rescue) {
    detailPanel.innerHTML = `
      <div class="detail-header">
        <div>
          <h2>Select a rescue</h2>
          <div class="date-text">Click any rescue on the left to inspect its full details.</div>
        </div>
      </div>
    `;
    return;
  }

  const q = state.query;
  detailPanel.innerHTML = `
    <div class="detail-header">
      <div>
        <h2>${highlight(rescue.id, q)} &middot; ${escapeHtml(TYPE_LABELS[rescue.type])}</h2>
        <div class="date-text">${escapeHtml(rescue.dateDisplay)}</div>
      </div>
      <span class="status-badge">${escapeHtml(rescue.status)}</span>
    </div>

    <div class="detail-grid">
      <div class="detail-item">
        <div class="detail-label">Location</div>
        <div class="detail-value">${highlight(rescue.location, q)}</div>
      </div>
      <div class="detail-item">
        <div class="detail-label">Driver &amp; Unit</div>
        <div class="detail-value">${highlight(rescue.driver, q)} &mdash; ${highlight(rescue.truck, q)}</div>
      </div>
      <div class="detail-item">
        <div class="detail-label">Notes</div>
        <div class="detail-value">${highlight(rescue.notes, q)}</div>
      </div>
      <div class="detail-item">
        <div class="detail-label">Resolution</div>
        <div class="detail-value">${highlight(rescue.resolution, q)}</div>
      </div>
      <div class="detail-item">
        <div class="detail-label">Vehicle &amp; Coverage</div>
        <div class="detail-value">${escapeHtml(rescue.vehicle)} &middot; ${escapeHtml(rescue.costCovered)}</div>
      </div>
    </div>

    <div class="detail-actions">
      <button id="receipt-btn" class="btn-primary" type="button">Download receipt (demo)</button>
      <button id="copy-btn" class="btn-secondary" type="button">Copy summary</button>
    </div>
  `;

  document.getElementById("receipt-btn").addEventListener("click", () => {
    showToast(`Demo receipt prepared for ${rescue.id} (prototype only — no file sent).`);
  });

  document.getElementById("copy-btn").addEventListener("click", () => {
    const summary = `${rescue.id} (${TYPE_LABELS[rescue.type]}, ${rescue.date}) — ${rescue.location} — Driver: ${rescue.driver} — ${rescue.notes}`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(summary).then(
        () => showToast(`Copied ${rescue.id} summary to clipboard.`),
        () => showToast(`Summary ready for ${rescue.id}.`)
      );
    } else {
      showToast(`Summary ready for ${rescue.id}.`);
    }
  });
}

function render() {
  const { filtered, terms } = filterRescues();
  clearBtn.hidden = state.query.length === 0;

  if (!filtered.some((r) => r.id === state.selectedId)) {
    state.selectedId = filtered.length ? filtered[0].id : null;
  }

  const total = PAST_RESCUES.length;
  const querySuffix = state.query.trim() ? ` for "${state.query.trim()}"` : "";
  resultsCount.textContent = `Showing ${filtered.length} of ${total} past rescues${querySuffix}`;

  if (filtered.length === 0) {
    resultsList.innerHTML = "";
    emptyState.hidden = false;
    emptyMessage.textContent = state.query.trim()
      ? `No past rescues matched "${state.query.trim()}". Try searching another location, note, or driver.`
      : "No past rescues match the selected service type.";
    renderDetail(null);
    return;
  }

  emptyState.hidden = true;
  resultsList.innerHTML = filtered
    .map((rescue) => {
      const matched = getMatchedFields(rescue, terms);
      const isSelected = rescue.id === state.selectedId;
      const tagsHtml = matched
        .map((field) => `<span class="match-tag">Matched: ${escapeHtml(field)}</span>`)
        .join("");

      return `
        <button
          type="button"
          class="rescue-card ${isSelected ? "selected" : ""}"
          data-id="${escapeHtml(rescue.id)}"
          aria-pressed="${isSelected ? "true" : "false"}"
        >
          <div class="card-top">
            <div class="card-id-type">
              <span class="req-id">${highlight(rescue.id, state.query)}</span>
              <span class="type-badge">${escapeHtml(TYPE_LABELS[rescue.type])}</span>
            </div>
            <span class="date-text">${escapeHtml(rescue.dateDisplay)}</span>
          </div>
          <div class="card-location">${highlight(rescue.location, state.query)}</div>
          <p class="card-notes">${highlight(rescue.notes, state.query)}</p>
          <div class="card-footer">
            <span>Driver: <strong>${highlight(rescue.driver, state.query)}</strong></span>
            <div class="match-tags">${tagsHtml}</div>
          </div>
        </button>
      `;
    })
    .join("");

  resultsList.querySelectorAll(".rescue-card").forEach((card) => {
    card.addEventListener("click", () => {
      state.selectedId = card.dataset.id;
      render();
    });
  });

  const selected = filtered.find((r) => r.id === state.selectedId) || filtered[0];
  renderDetail(selected);
}

searchInput.addEventListener("input", (event) => {
  state.query = event.target.value;
  render();
});

clearBtn.addEventListener("click", () => {
  state.query = "";
  searchInput.value = "";
  searchInput.focus();
  render();
});

document.querySelectorAll(".chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    state.query = chip.dataset.query;
    searchInput.value = state.query;
    render();
  });
});

document.querySelectorAll(".filter-pill").forEach((pill) => {
  pill.addEventListener("click", () => {
    state.type = pill.dataset.type;
    document.querySelectorAll(".filter-pill").forEach((p) => p.classList.remove("active"));
    pill.classList.add("active");
    render();
  });
});

sortSelect.addEventListener("change", (event) => {
  state.sort = event.target.value;
  render();
});

resetAllBtn.addEventListener("click", () => {
  state.query = "";
  state.type = "all";
  searchInput.value = "";
  document.querySelectorAll(".filter-pill").forEach((p) => {
    p.classList.toggle("active", p.dataset.type === "all");
  });
  render();
});

render();
