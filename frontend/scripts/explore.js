import { apiRequest } from './api.js';

const form = document.querySelector('[data-search-form]');
const list = document.querySelector('[data-creator-list]');
const status = document.querySelector('[data-results-status]');
const category = form.elements.category;

const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character]));

async function loadCategories() {
  const data = await apiRequest('/categories');
  for (const item of data.categories || []) {
    const option = document.createElement('option');
    option.value = item.id;
    option.textContent = item.name;
    category.append(option);
  }
}

async function loadCreators() {
  status.textContent = 'Loading creators…';
  list.replaceChildren();
  try {
    const query = new URLSearchParams();
    const values = new FormData(form);
    if (values.get('search')) query.set('search', values.get('search'));
    if (values.get('category')) query.set('category', values.get('category'));
    const data = await apiRequest(`/creators?${query}`);
    const creators = data.items || [];
    if (!creators.length) {
      status.textContent = 'No creator pages found. Try a different search or check back later.';
      return;
    }
    status.textContent = `${data.pagination?.total ?? creators.length} creator page${(data.pagination?.total ?? creators.length) === 1 ? '' : 's'} found.`;
    list.innerHTML = creators.map((creator) => `
      <article class="creator-card">
        <p class="eyebrow">${escapeHtml(creator.category || 'Creator')}</p>
        <h2>${escapeHtml(creator.displayName)}</h2>
        <p class="muted">@${escapeHtml(creator.pageName)}</p>
        <p>${escapeHtml(creator.bio || 'Explore this creator’s work and membership tiers.')}</p>
        <a class="btn-primary" href="creator.html?handle=${encodeURIComponent(creator.pageName)}">View creator</a>
      </article>`).join('');
  } catch (error) {
    status.textContent = error.message;
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  loadCreators();
});

async function initializeDirectory() {
  try {
    await loadCategories();
  } catch {
    // The creator search still works if category lookup is unavailable.
  }
  loadCreators();
}

initializeDirectory();
