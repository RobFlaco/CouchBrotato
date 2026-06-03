// ── Config ────────────────────────────────────────────────────────────
const TMDB_KEY  = '1bc2da761d1a11b497ecd26ea81883e8';
const OMDB_KEY  = 'a141354';
const TMDB_BASE = 'https://api.themoviedb.org/3';
const OMDB_BASE = 'https://www.omdbapi.com';
const IMG_BASE  = 'https://image.tmdb.org/t/p/w342';

// ── State ─────────────────────────────────────────────────────────────
let state = {
  serviceId:   8,
  serviceName: 'Netflix',
  type:        'movie',
  genreId:     null,
  genreName:   'All',
  page:        1,
  totalPages:  1,
  results:     [],
};

// genre lists per type (populated from API)
const genreCache = { movie: null, tv: null };

// ── DOM refs ──────────────────────────────────────────────────────────
const serviceGrid       = document.getElementById('serviceGrid');
const genrePills        = document.getElementById('genrePills');
const resultsGrid       = document.getElementById('resultsGrid');
const resultsHeader     = document.getElementById('resultsHeader');
const searchBtn         = document.getElementById('searchBtn');
const loadMoreWrap      = document.getElementById('loadMoreWrap');
const loadMoreBtn       = document.getElementById('loadMoreBtn');
const watchlistSection  = document.getElementById('watchlistSection');
const watchlistGrid     = document.getElementById('watchlistGrid');
const watchlistHeader   = document.getElementById('watchlistHeader');
const watchlistToggleBtn= document.getElementById('watchlistToggleBtn');
const watchlistCount    = document.getElementById('watchlistCount');
const modalOverlay      = document.getElementById('modalOverlay');
const modalClose        = document.getElementById('modalClose');
const modalTitle        = document.getElementById('modalTitle');
const modalBody         = document.getElementById('modalBody');

// ── Watchlist ─────────────────────────────────────────────────────────
const WATCHLIST_KEY = 'streamfinder_watchlist';

function getWatchlist() {
  try { return JSON.parse(localStorage.getItem(WATCHLIST_KEY)) || []; }
  catch { return []; }
}

function saveWatchlist(list) {
  localStorage.setItem(WATCHLIST_KEY, JSON.stringify(list));
  updateWatchlistCount();
}

function isInWatchlist(id, type) {
  return getWatchlist().some(i => i.id === id && i.type === type);
}

function toggleWatchlist(item) {
  let list = getWatchlist();
  const idx = list.findIndex(i => i.id === item.id && i.type === item.type);
  if (idx === -1) list.push(item);
  else list.splice(idx, 1);
  saveWatchlist(list);
  return idx === -1;
}

function updateWatchlistCount() {
  const n = getWatchlist().length;
  watchlistCount.textContent = n;
  watchlistCount.style.display = n > 0 ? 'inline-block' : 'none';
}

// ── Init ──────────────────────────────────────────────────────────────
(async () => {
  if (TMDB_KEY === 'YOUR_TMDB_KEY_HERE') {
    showConfigWarning();
    return;
  }
  await Promise.all([loadGenres(), loadProviderLogos()]);
  bindEvents();
  updateWatchlistCount();
  renderEmptyState('pick');
})();

function showConfigWarning() {
  resultsGrid.innerHTML = `
    <div class="state-message">
      <span class="state-icon">🔑</span>
      <p>TMDB API key not set</p>
      <small>Open app.js and replace YOUR_TMDB_KEY_HERE with your TMDB
API key to get started.</small>
    </div>`;
}

// ── Provider logos ────────────────────────────────────────────────────
async function loadProviderLogos() {
  const [movieData, tvData] = await Promise.all([
    fetchTMDB('/watch/providers/movie?watch_region=US'),
    fetchTMDB('/watch/providers/tv?watch_region=US'),
  ]);
  const logoMap = {};
  (movieData?.results ?? []).forEach(p => { logoMap[p.provider_id] = p.logo_path; });
  (tvData?.results ?? []).forEach(p => { logoMap[p.provider_id] = p.logo_path; });
  document.querySelectorAll('.service-btn').forEach(btn => {
    const id = Number(btn.dataset.id);
    if (!logoMap[id]) return;
    const img = document.createElement('img');
    img.src    = IMG_BASE + logoMap[id];
    img.alt    = btn.dataset.name;
    img.width  = 40;
    img.height = 40;
    img.style.objectFit  = 'contain';
    img.style.borderRadius = '8px';
    btn.insertBefore(img, btn.firstChild);
  });
}

// ── Genre loading ─────────────────────────────────────────────────────
async function loadGenres() {
  const [movieGenres, tvGenres] = await Promise.all([
    fetchTMDB('/genre/movie/list'),
    fetchTMDB('/genre/tv/list'),
  ]);
  genreCache.movie = movieGenres?.genres ?? [];
  genreCache.tv    = tvGenres?.genres   ?? [];
  renderGenrePills();
}

function renderGenrePills() {
  const genres = genreCache[state.type] ?? [];
  genrePills.innerHTML = '';

  const allPill = makePill(null, 'All');
  if (state.genreId === null) allPill.classList.add('active');
  genrePills.appendChild(allPill);

  genres.forEach(g => {
    const pill = makePill(g.id, g.name);
    if (state.genreId === g.id) pill.classList.add('active');
    genrePills.appendChild(pill);
  });
}

function makePill(id, name) {
  const btn = document.createElement('button');
  btn.className   = 'genre-pill';
  btn.textContent = name;
  btn.dataset.id  = id ?? '';
  btn.addEventListener('click', () => {
    state.genreId   = id;
    state.genreName = name;
    document.querySelectorAll('.genre-pill').forEach(p =>
p.classList.remove('active'));
    btn.classList.add('active');
  });
  return btn;
}

// ── Events ────────────────────────────────────────────────────────────
function bindEvents() {
  // Service buttons
  serviceGrid.addEventListener('click', e => {
    const btn = e.target.closest('.service-btn');
    if (!btn) return;
    document.querySelectorAll('.service-btn').forEach(b =>
b.classList.remove('active'));
    btn.classList.add('active');
    state.serviceId   = Number(btn.dataset.id);
    state.serviceName = btn.dataset.name;
  });

  // Type toggle
  document.querySelectorAll('.type-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.type-btn').forEach(b =>
b.classList.remove('active'));
      btn.classList.add('active');
      state.type    = btn.dataset.type;
      state.genreId = null;
      renderGenrePills();
    });
  });

  // Search
  searchBtn.addEventListener('click', () => startSearch());
  loadMoreBtn.addEventListener('click', () => loadMore());

  // Watchlist toggle
  watchlistToggleBtn.addEventListener('click', () => {
    const isOpen = watchlistSection.style.display !== 'none';
    if (isOpen) {
      watchlistSection.style.display = 'none';
      watchlistToggleBtn.classList.remove('active');
    } else {
      renderWatchlistPanel();
      watchlistSection.style.display = 'block';
      watchlistToggleBtn.classList.add('active');
      watchlistSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });

  // Modal close
  modalClose.addEventListener('click', closeModal);
  modalOverlay.addEventListener('click', e => {
    if (e.target === modalOverlay) closeModal();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeModal();
  });
}

// ── Search ────────────────────────────────────────────────────────────
async function startSearch() {
  state.page    = 1;
  state.results = [];
  renderLoading();
  const items = await fetchPage(1);
  state.results = items;
  state.page    = 1;
  renderResults(false);
}

async function loadMore() {
  loadMoreBtn.textContent = 'Loading…';
  loadMoreBtn.disabled    = true;
  const items = await fetchPage(state.page + 1);
  state.page   += 1;
  state.results = [...state.results, ...items];
  renderResults(true);
}

// ── Fetch page from TMDB discover ─────────────────────────────────────
async function fetchPage(page) {
  const endpoint = state.type === 'movie' ? '/discover/movie' : '/discover/tv';
  const params = new URLSearchParams({
    watch_region:          'US',
    with_watch_providers:  state.serviceId,
    sort_by:               'vote_average.desc',
    'vote_count.gte':      100,
    page,
    ...(state.genreId ? { with_genres: state.genreId } : {}),
  });
  const data = await fetchTMDB(`${endpoint}?${params}`);
  state.totalPages = data?.total_pages ?? 1;
  return data?.results ?? [];
}

// ── Render ────────────────────────────────────────────────────────────
function renderLoading() {
  searchBtn.disabled    = true;
  loadMoreWrap.style.display = 'none';
  resultsHeader.textContent  = '';
  resultsGrid.innerHTML = `
    <div class="state-message">
      <div class="spinner"></div>
      <p>Finding the best stuff on ${state.serviceName}…</p>
    </div>`;
}

function renderResults(append) {
  searchBtn.disabled = false;

  if (!append) {
    const label = state.type === 'movie' ? 'Movies' : 'TV Shows';
    const genre = state.genreName !== 'All' ? ` · ${state.genreName}` : '';
    resultsHeader.innerHTML =
      `${state.serviceName} · ${label}${genre} ·
<strong>${state.results.length}+ titles</strong>, ranked by rating`;
  }

  if (state.results.length === 0) {
    renderEmptyState('empty');
    return;
  }

  if (!append) resultsGrid.innerHTML = '';

  const startRank = append ? (state.results.length -
state.results.slice(-20).length) + 1 : 1;
  const newItems  = append ? state.results.slice(-20) : state.results;

  newItems.forEach((item, i) => {
    const rank = startRank + i;
    const card = buildCard({ ...item, type: state.type }, rank);
    resultsGrid.appendChild(card);
  });

  // Load more button
  if (state.page < state.totalPages && state.totalPages > 1) {
    loadMoreWrap.style.display = 'block';
    loadMoreBtn.textContent    = 'Load More';
    loadMoreBtn.disabled       = false;
  } else {
    loadMoreWrap.style.display = 'none';
  }

  if (!append) {
    document.getElementById('resultsSection').scrollIntoView({
behavior: 'smooth', block: 'start' });
  }
}

function renderEmptyState(mode) {
  if (mode === 'pick') {
    resultsGrid.innerHTML = `
      <div class="state-message">
        <span class="state-icon">🎬</span>
        <p>Pick your filters above and hit search.</p>
        <small>We'll rank everything available by rating.</small>
      </div>`;
  } else {
    resultsGrid.innerHTML = `
      <div class="state-message">
        <span class="state-icon">🔍</span>
        <p>No results found for that combination.</p>
        <small>Try a different genre or service.</small>
      </div>`;
  }
  loadMoreWrap.style.display = 'none';
}

// ── Card builder ──────────────────────────────────────────────────────
function buildCard(item, rank, inWatchlist = false) {
  const title    = item.title || item.name || 'Unknown';
  const year     = (item.release_date || item.first_air_date || '').slice(0, 4);
  const poster   = item.poster_path ? IMG_BASE + item.poster_path : null;
  const tmdbScore= item.vote_average ? item.vote_average.toFixed(1) : null;
  const mediaType= item.type || state.type;

  const card = document.createElement('div');
  card.className = 'movie-card';

  // rank badge
  const rankEl = document.createElement('div');
  rankEl.className = `card-rank${rank <= 3 ? ' top3' : ''}`;
  rankEl.textContent = `#${rank}`;
  card.appendChild(rankEl);

  // bookmark button
  const bookmarkBtn = document.createElement('button');
  bookmarkBtn.className = 'card-bookmark' + (isInWatchlist(item.id, mediaType) ? ' saved' : '');
  bookmarkBtn.title = 'Save to Watchlist';
  bookmarkBtn.textContent = '🔖';
  bookmarkBtn.addEventListener('click', e => {
    e.stopPropagation();
    const saved = toggleWatchlist({
      id: item.id, type: mediaType, title, year,
      poster_path: item.poster_path,
      vote_average: item.vote_average,
    });
    bookmarkBtn.classList.toggle('saved', saved);
    if (inWatchlist) {
      card.remove();
      const remaining = getWatchlist();
      watchlistHeader.textContent = `My Watchlist · ${remaining.length} title${remaining.length !== 1 ? 's' : ''}`;
      if (remaining.length === 0) renderWatchlistPanel();
    }
  });
  card.appendChild(bookmarkBtn);

  // poster (clicking opens trailer)
  const posterWrapper = document.createElement('div');
  posterWrapper.style.cursor = 'pointer';
  posterWrapper.addEventListener('click', () => openTrailerModal({ ...item, type: mediaType }));

  if (poster) {
    const img = document.createElement('img');
    img.className = 'card-poster';
    img.src       = poster;
    img.alt       = title;
    img.loading   = 'lazy';
    img.onerror   = () => img.replaceWith(fallbackPoster());
    posterWrapper.appendChild(img);
  } else {
    posterWrapper.appendChild(fallbackPoster());
  }
  card.appendChild(posterWrapper);

  // body
  const body = document.createElement('div');
  body.className = 'card-body';

  const titleEl = document.createElement('div');
  titleEl.className   = 'card-title';
  titleEl.textContent = title;
  body.appendChild(titleEl);

  const meta = document.createElement('div');
  meta.className = 'card-meta';
  if (year) {
    const yearEl = document.createElement('span');
    yearEl.className   = 'card-year';
    yearEl.textContent = year;
    meta.appendChild(yearEl);
  }
  body.appendChild(meta);

  // ratings row
  const ratingsEl = document.createElement('div');
  ratingsEl.className = 'card-ratings';

  if (tmdbScore) {
    ratingsEl.appendChild(ratingBadge('⭐', tmdbScore, 'rating-tmdb'));
  }

  body.appendChild(ratingsEl);
  card.appendChild(body);

  // lazy-load IMDB rating
  if (item.imdb_id) {
    fetchIMDB(item.imdb_id).then(imdb => {
      if (imdb) ratingsEl.appendChild(ratingBadge('🎞', imdb, 'rating-imdb'));
    });
  } else {
    // fetch external IDs to get imdb_id
    const mediaType = state.type;
    fetchTMDB(`/${mediaType}/${item.id}/external_ids`).then(ext => {
      if (ext?.imdb_id) {
        fetchIMDB(ext.imdb_id).then(imdb => {
          if (imdb) ratingsEl.appendChild(ratingBadge('🎞', imdb,
'rating-imdb'));
        });
      }
    });
  }

  return card;
}

// ── Watchlist Panel ───────────────────────────────────────────────────
function renderWatchlistPanel() {
  const list = getWatchlist();
  watchlistHeader.textContent = `My Watchlist · ${list.length} title${list.length !== 1 ? 's' : ''}`;
  watchlistGrid.innerHTML = '';
  if (list.length === 0) {
    watchlistGrid.innerHTML = `
      <div class="state-message">
        <span class="state-icon">🔖</span>
        <p>Your watchlist is empty.</p>
        <small>Click the bookmark icon on any title to save it here.</small>
      </div>`;
    return;
  }
  list.forEach((item, i) => {
    const card = buildCard(item, i + 1, true);
    watchlistGrid.appendChild(card);
  });
}

// ── Trailer Modal ─────────────────────────────────────────────────────
async function openTrailerModal(item) {
  modalTitle.textContent = item.title || item.name || 'Trailer';
  modalBody.innerHTML = '<div class="modal-no-trailer"><span>⏳</span><p>Loading trailer…</p></div>';
  modalOverlay.classList.add('open');
  document.body.style.overflow = 'hidden';

  const endpoint = (item.type || state.type) === 'movie'
    ? `/movie/${item.id}/videos`
    : `/tv/${item.id}/videos`;
  const data = await fetchTMDB(endpoint);
  const videos = data?.results ?? [];
  const trailer = videos.find(v => v.site === 'YouTube' && v.type === 'Trailer')
    || videos.find(v => v.site === 'YouTube');

  if (trailer) {
    modalBody.innerHTML = `<iframe
      src="https://www.youtube.com/embed/${trailer.key}?autoplay=1&rel=0"
      allow="autoplay; encrypted-media"
      allowfullscreen></iframe>`;
  } else {
    modalBody.innerHTML = `
      <div class="modal-no-trailer">
        <span>🎬</span>
        <p>No trailer available for this title.</p>
      </div>`;
  }
}

function closeModal() {
  modalOverlay.classList.remove('open');
  document.body.style.overflow = '';
  modalBody.innerHTML = '';
}

function fallbackPoster() {
  const div = document.createElement('div');
  div.className   = 'card-poster-fallback';
  div.textContent = '🎬';
  return div;
}

function ratingBadge(icon, score, cls) {
  const el = document.createElement('div');
  el.className = `rating-badge ${cls}`;
  el.innerHTML = `<span class="icon">${icon}</span> ${score}`;
  return el;
}

// ── API helpers ───────────────────────────────────────────────────────
async function fetchTMDB(path) {
  try {
    const sep = path.includes('?') ? '&' : '?';
    const res = await fetch(`${TMDB_BASE}${path}${sep}api_key=${TMDB_KEY}`);
    if (!res.ok) return null;
    return res.json();
  } catch { return null; }
}

async function fetchIMDB(imdbId) {
  try {
    const res = await fetch(`${OMDB_BASE}/?i=${imdbId}&apikey=${OMDB_KEY}`);
    if (!res.ok) return null;
    const data = await res.json();
    return data?.imdbRating && data.imdbRating !== 'N/A' ?
data.imdbRating : null;
  } catch { return null; }
}
