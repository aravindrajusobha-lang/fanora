import { apiRequest } from './api.js';

const handle = new URLSearchParams(window.location.search).get('handle');
const status = document.querySelector('[data-profile-status]');
const profileRoot = document.querySelector('[data-profile]');
const tiersRoot = document.querySelector('[data-tiers]');
const postsRoot = document.querySelector('[data-posts]');
const token = sessionStorage.getItem('fanoraAccessToken');
const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character]));

function showError(root, message) {
  root.innerHTML = `<p class="form-status" data-state="error">${escapeHtml(message)}</p>`;
}

async function loadCreatorPage() {
if (!handle) {
  status.textContent = 'No creator page was selected.';
} else {
  try {
    const { profile } = await apiRequest(`/creators/${encodeURIComponent(handle)}`);
    document.title = `${profile.displayName} | Fanora`;
    profileRoot.innerHTML = `
      <p class="eyebrow">${escapeHtml(profile.category)}</p>
      <h1>${escapeHtml(profile.displayName)}</h1>
      <p class="muted">@${escapeHtml(profile.pageName)} · ${profile.subscriberCount || 0} supporters</p>
      <p>${escapeHtml(profile.bio || 'This creator has not added a bio yet.')}</p>`;
    status.textContent = '';

    const tiersResponse = await apiRequest(`/creators/${encodeURIComponent(profile._id)}/tiers`);
    const tiers = tiersResponse.tiers || [];
    tiersRoot.innerHTML = tiers.length ? tiers.map((tier) => `
      <article class="creator-card">
        <h3>${escapeHtml(tier.title)}</h3>
        <p>${escapeHtml(tier.description)}</p>
        <p class="tier-price">${escapeHtml(tier.currency)} ${(tier.priceAmount / 100).toFixed(2)} / ${escapeHtml(tier.billingInterval)}</p>
        <button class="btn-primary" type="button" data-subscribe="${escapeHtml(tier._id)}">Join this tier</button>
      </article>`).join('') : '<p>No membership tiers yet.</p>';
    tiersRoot.addEventListener('click', async (event) => {
      const button = event.target.closest('[data-subscribe]');
      if (!button) return;
      if (!token) {
        window.location.assign('login.html');
        return;
      }
      button.disabled = true;
      try {
        await apiRequest('/subscriptions', { token, body: { tierId: button.dataset.subscribe } });
        status.textContent = 'Subscription started. View it from your account dashboard.';
      } catch (error) {
        status.textContent = error.message;
        status.dataset.state = 'error';
      } finally {
        button.disabled = false;
      }
    });

    try {
      const postResponse = await apiRequest(`/creators/${encodeURIComponent(profile.user?._id)}/posts`, { token });
      const posts = postResponse.items || [];
      postsRoot.innerHTML = posts.length ? posts.map((post) => `
        <article class="post-card"><h3>${escapeHtml(post.title)}</h3><p>${escapeHtml(post.body || post.previewText || 'Members-only post')}</p></article>`).join('') : '<p>No published posts yet.</p>';
    } catch (error) {
      showError(postsRoot, error.message);
    }
  } catch (error) {
    status.textContent = error.message;
    status.dataset.state = 'error';
  }
}
}

loadCreatorPage();
