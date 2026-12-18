/**
 * Optional Auth0 SPA authentication foundation.
 * The Auth0 SDK keeps its token cache in memory (its default); this module never
 * writes tokens or authentication data to the application's localStorage keys.
 */
(() => {
  const AUTH_CONFIG_URL = '/api/v1/config/auth';
  const API_AUDIENCE = 'https://jobtracker-api';
  let client = null;
  let authenticated = false;
  let user = null;

  const statusEl = () => document.getElementById('auth-status');
  const errorEl = () => document.getElementById('auth-error');
  const loginButton = () => document.getElementById('auth-login-btn');
  const signupButton = () => document.getElementById('auth-signup-btn');
  const logoutButton = () => document.getElementById('auth-logout-btn');

  function setError(message) {
    const element = errorEl();
    if (!element) return;
    element.textContent = message || '';
    element.classList.toggle('hidden', !message);
  }

  function renderState(message) {
    const status = statusEl();
    if (status) status.textContent = message;
    const hasClient = Boolean(client);
    if (loginButton()) loginButton().disabled = !hasClient || authenticated;
    if (signupButton()) signupButton().disabled = !hasClient || authenticated;
    if (logoutButton()) logoutButton().classList.toggle('hidden', !authenticated);
  }

  function callbackUrl() {
    return `${window.location.origin}${window.location.pathname}`;
  }

  async function beginLogin(signup = false) {
    setError('');
    if (!client) {
      setError('Sign-in is not configured. You can continue using JobTracker locally.');
      return;
    }
    try {
      renderState(signup ? 'Opening sign-up…' : 'Opening login…');
      await client.loginWithRedirect({
        authorizationParams: {
          redirect_uri: callbackUrl(),
          audience: API_AUDIENCE,
          ...(signup ? { screen_hint: 'signup' } : {})
        }
      });
    } catch {
      renderState(authenticated ? 'Signed in' : 'Not signed in. Your local applications are available.');
      setError('Could not start sign-in. Check your connection and Auth0 application settings, then try again.');
    }
  }

  async function initialize() {
    const login = loginButton();
    const signup = signupButton();
    const logout = logoutButton();
    if (!statusEl() || !login || !signup || !logout) return;

    login.addEventListener('click', () => beginLogin(false));
    signup.addEventListener('click', () => beginLogin(true));
    logout.addEventListener('click', async () => {
      setError('');
      try {
        await client.logout({ logoutParams: { returnTo: callbackUrl() } });
      } catch {
        setError('Could not complete logout. Please try again.');
      }
    });

    renderState('Checking sign-in options…');
    try {
      const response = await fetch(AUTH_CONFIG_URL, { headers: { accept: 'application/json' } });
      if (!response.ok) throw new Error('configuration unavailable');
      const config = await response.json();
      if (!config.configured) {
        renderState('Sign-in is not configured. JobTracker remains available in local mode.');
        return;
      }
      if (config.audience !== API_AUDIENCE || typeof config.domain !== 'string' || typeof config.clientId !== 'string') {
        throw new Error('configuration invalid');
      }
      if (!window.auth0 || typeof window.auth0.createAuth0Client !== 'function') throw new Error('SDK unavailable');

      client = await window.auth0.createAuth0Client({
        domain: config.domain,
        clientId: config.clientId,
        authorizationParams: { redirect_uri: callbackUrl(), audience: API_AUDIENCE }
      });

      if (new URLSearchParams(window.location.search).has('code') && new URLSearchParams(window.location.search).has('state')) {
        try {
          await client.handleRedirectCallback();
          window.history.replaceState({}, document.title, callbackUrl());
        } catch {
          setError('Sign-in could not be completed. Check your Auth0 callback settings and try again.');
        }
      }

      authenticated = await client.isAuthenticated();
      user = authenticated ? await client.getUser() : null;
      renderState(authenticated ? `Signed in${user && user.name ? ` as ${user.name}` : ''}. Applications remain stored locally in this stage.` : 'Not signed in. You can continue using JobTracker locally.');
    } catch {
      client = null;
      authenticated = false;
      user = null;
      renderState('Auth0 is unavailable. JobTracker remains available in local mode.');
      setError('Could not initialize sign-in. Verify the public Auth0 settings, callback URL, and network connection.');
    }
  }

  window.JobTrackerAuth = Object.freeze({
    initialize,
    isAuthenticated: () => authenticated,
    getUser: () => user,
    async getAccessToken() {
      if (!client || !authenticated) throw new Error('Authentication required.');
      try {
        return await client.getTokenSilently({ authorizationParams: { audience: API_AUDIENCE } });
      } catch (error) {
        if (error && error.error === 'login_required') {
          authenticated = false;
          user = null;
          renderState('Session expired. Your local applications remain available; log in again to continue.');
        }
        throw error;
      }
    }
  });

  document.addEventListener('DOMContentLoaded', initialize);
})();
