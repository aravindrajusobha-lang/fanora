import { apiRequest } from './api.js';

const form = document.querySelector('[data-auth-form]');
const status = document.querySelector('[data-auth-status]');
const submit = form?.querySelector('[type="submit"]');
const accountType = form?.querySelector('[data-account-type]');
const creatorFields = form?.querySelector('[data-creator-fields]');

if (accountType && creatorFields) {
  if (new URLSearchParams(window.location.search).get('type') === 'creator') {
    accountType.value = 'creator';
  }
  const updateCreatorFields = () => {
    const isCreator = accountType.value === 'creator';
    creatorFields.hidden = !isCreator;
    creatorFields.querySelectorAll('input, select, textarea').forEach((field) => {
      field.required = isCreator && field.name === 'pageName';
    });
  };
  accountType.addEventListener('change', updateCreatorFields);
  updateCreatorFields();
}

function showMessage(message, isError = false) {
  status.textContent = message;
  status.dataset.state = isError ? 'error' : 'success';
}

form?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(form));
  const isRegister = form.dataset.authForm === 'register';
  submit.disabled = true;
  showMessage(isRegister ? 'Creating your account…' : 'Signing you in…');

  try {
    const data = await apiRequest(isRegister ? '/auth/register' : '/auth/login', {
      body: isRegister
        ? {
            username: values.username,
            email: values.email,
            password: values.password,
            displayName: values.displayName,
          }
        : { email: values.email, password: values.password },
    });

    sessionStorage.setItem('fanoraAccessToken', data.accessToken);
    sessionStorage.setItem('fanoraUser', JSON.stringify(data.user));
    if (isRegister && values.accountType === 'creator') {
      try {
        const creatorData = await apiRequest('/creators/become', {
          token: data.accessToken,
          body: {
            pageName: values.pageName || values.username.toLowerCase().replace(/_/g, '-'),
            displayName: values.displayName,
            category: values.category,
            bio: values.bio || '',
          },
        });
        if (creatorData.user) {
          sessionStorage.setItem('fanoraUser', JSON.stringify(creatorData.user));
        }
      } catch (error) {
        showMessage(`Your account was created, but creator setup failed: ${error.message}`, true);
        submit.disabled = false;
        return;
      }
    }
    showMessage(isRegister ? 'Account created. Welcome to Fanora!' : 'Signed in successfully.');
    window.location.assign('index.html');
  } catch (error) {
    showMessage(error.message, true);
    submit.disabled = false;
  }
});
