/** Authenticated API boundary. This module does not read or write local storage. */
(() => {
  const APPLICATIONS_URL = '/api/v1/applications';

  class ApiError extends Error {
    constructor(message, { code = 'API_ERROR', status = 0, retryable = false } = {}) {
      super(message);
      this.name = 'ApiError';
      this.code = code;
      this.status = status;
      this.retryable = retryable;
    }
  }

  function normalizeApplication(application) {
    if (!application || typeof application !== 'object' || Array.isArray(application)) return application;
    return application._id === undefined || application._id === null
      ? { ...application }
      : { ...application, id: String(application._id) };
  }

  async function request(path, { method = 'GET', body } = {}) {
    if (!window.JobTrackerAuth || typeof window.JobTrackerAuth.getAccessToken !== 'function') {
      throw new ApiError('Authentication is not available.', { code: 'AUTH_UNAVAILABLE' });
    }

    let token;
    try {
      token = await window.JobTrackerAuth.getAccessToken();
    } catch (error) {
      const expired = error && error.error === 'login_required';
      throw new ApiError(expired ? 'Your session expired. Please log in again.' : 'Could not obtain an access token. Please log in again.', {
        code: expired ? 'SESSION_EXPIRED' : 'AUTH_REQUIRED', status: 401
      });
    }

    const headers = { accept: 'application/json', authorization: `Bearer ${token}` };
    const options = { method, headers };
    if (body !== undefined) {
      headers['content-type'] = 'application/json';
      options.body = JSON.stringify(body);
    }

    let response;
    try {
      response = await fetch(path, options);
    } catch {
      throw new ApiError('Could not reach JobTracker. Check your connection and retry.', { code: 'NETWORK_ERROR', retryable: true });
    }

    if (!response.ok) {
      let payload = null;
      try { payload = await response.json(); } catch {}
      const status = response.status;
      const serverCode = payload && payload.error && payload.error.code;
      const serverMessage = payload && payload.error && payload.error.message;
      const expired = status === 401;
      const message = expired
        ? 'Your session expired or is no longer valid. Please log in again.'
        : typeof serverMessage === 'string' && status < 500
          ? serverMessage
          : status === 503
            ? 'JobTracker is temporarily unavailable. Please try again shortly.'
            : 'JobTracker could not complete the request.';
      throw new ApiError(message, {
        code: expired ? 'SESSION_EXPIRED' : serverCode || 'API_ERROR',
        status,
        retryable: status === 429 || status >= 500
      });
    }

    if (response.status === 204) return null;
    let payload;
    try { payload = await response.json(); }
    catch { throw new ApiError('JobTracker returned an unreadable response.', { code: 'INVALID_RESPONSE', status: response.status }); }

    if (Array.isArray(payload.applications)) {
      return { ...payload, applications: payload.applications.map(normalizeApplication) };
    }
    if (payload.application) return { ...payload, application: normalizeApplication(payload.application) };
    return payload;
  }

  function listApplications({ limit, cursor } = {}) {
    const query = new URLSearchParams();
    if (limit !== undefined) query.set('limit', String(limit));
    if (cursor !== undefined && cursor !== null) query.set('cursor', cursor);
    const suffix = query.size ? `?${query.toString()}` : '';
    return request(`${APPLICATIONS_URL}${suffix}`);
  }

  window.JobTrackerApi = Object.freeze({
    ApiError,
    normalizeApplication,
    listApplications,
    getApplication(id) { return request(`${APPLICATIONS_URL}/${encodeURIComponent(id)}`); },
    createApplication(application) { return request(APPLICATIONS_URL, { method: 'POST', body: application }); },
    updateApplication(id, fields) { return request(`${APPLICATIONS_URL}/${encodeURIComponent(id)}`, { method: 'PATCH', body: fields }); },
    deleteApplication(id) { return request(`${APPLICATIONS_URL}/${encodeURIComponent(id)}`, { method: 'DELETE' }); }
  });
})();
