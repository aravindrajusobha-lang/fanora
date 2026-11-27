import { apiRequest } from './api.js';

document.documentElement.classList.add('js');

const healthButton = document.querySelector('[data-health-check]');
const healthStatus = document.querySelector('[data-health-status]');
const greeting = document.querySelector('[data-session-greeting]');
const logoutButton = document.querySelector('[data-logout]');
const navToggle = document.querySelector('[data-nav-toggle]');
const siteNav = document.querySelector('[data-site-nav]');

navToggle?.addEventListener('click', () => {
  const isOpen = navToggle.getAttribute('aria-expanded') === 'true';
  navToggle.setAttribute('aria-expanded', String(!isOpen));
  navToggle.setAttribute('aria-label', isOpen ? 'Open navigation' : 'Close navigation');
  siteNav?.classList.toggle('is-open', !isOpen);
});

siteNav?.querySelectorAll('a').forEach((link) => {
  link.addEventListener('click', () => {
    navToggle?.setAttribute('aria-expanded', 'false');
    siteNav.classList.remove('is-open');
  });
});

const revealObserver = 'IntersectionObserver' in window
  ? new IntersectionObserver((entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.12 })
  : null;

document.querySelectorAll('.reveal').forEach((element) => {
  if (revealObserver) revealObserver.observe(element);
  else element.classList.add('is-visible');
});

const rawUser = sessionStorage.getItem('fanoraUser');
if (rawUser && greeting && logoutButton) {
  try {
    const user = JSON.parse(rawUser);
    greeting.textContent = `Signed in as ${user.displayName || user.username}`;
    logoutButton.hidden = false;
  } catch {
    sessionStorage.removeItem('fanoraUser');
  }
}

healthButton?.addEventListener('click', async () => {
  healthButton.disabled = true;
  healthStatus.textContent = 'Checking API…';
  try {
    const health = await apiRequest('/health');
    healthStatus.textContent = `API ${health.status}; database: ${health.database}.`;
    healthStatus.dataset.state = health.database === 'connected' ? 'success' : 'error';
  } catch (error) {
    healthStatus.textContent = error.message;
    healthStatus.dataset.state = 'error';
  } finally {
    healthButton.disabled = false;
  }
});

logoutButton?.addEventListener('click', async () => {
  logoutButton.disabled = true;
  try {
    await apiRequest('/auth/logout', { method: 'POST', body: {} });
  } catch {
    // Clear the browser session even if the server is temporarily unreachable.
  }
  sessionStorage.removeItem('fanoraAccessToken');
  sessionStorage.removeItem('fanoraUser');
  window.location.reload();
});

