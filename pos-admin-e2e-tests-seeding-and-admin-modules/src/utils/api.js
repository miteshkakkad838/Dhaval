// @ts-check
// src/utils/api.js
//
// Thin API client for the server-side enforcement cases (@needs-endpoints).
//
// These are the highest-value tests in the suite: DL-010…DL-012 prove the Deep
// Level rule is enforced by the server rather than by a hidden menu item, and a
// 2xx from any of them is the worst defect this feature can have.
//
// Every call reuses the browser's authenticated context, so it exercises the
// same session a real user has — an endpoint that trusts the UI is exactly what
// we are hunting for.

const { endpoint } = require('../config/selectors');

/**
 * @typedef {object} ApiResult
 * @property {number} status
 * @property {boolean} ok
 * @property {unknown} body   parsed JSON, or null for an HTML error page
 * @property {string} text
 */

/**
 * @param {import('@playwright/test').APIResponse} response
 * @returns {Promise<ApiResult>}
 */
async function toResult(response) {
  const text = await response.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null; // HTML error pages are normal here
  }
  return { status: response.status(), ok: response.ok(), body, text };
}

class ApiClient {
  /** @param {import('@playwright/test').APIRequestContext} request */
  constructor(request) {
    this.request = request;
  }

  /**
   * @param {string} key
   * @param {unknown} payload
   * @param {Record<string, string|number>} [params]
   */
  async post(key, payload, params = {}) {
    const response = await this.request.post(endpoint(key, params), {
      data: /** @type {any} */ (payload),
      failOnStatusCode: false,
      headers: { Accept: 'application/json' },
    });
    return toResult(response);
  }

  /**
   * @param {string} key
   * @param {Record<string, string|number>} [params]
   */
  async get(key, params = {}) {
    const response = await this.request.get(endpoint(key, params), {
      failOnStatusCode: false,
      headers: { Accept: 'application/json' },
    });
    return toResult(response);
  }

  /**
   * @param {string} key
   * @param {unknown} payload
   * @param {Record<string, string|number>} [params]
   */
  async patch(key, payload, params = {}) {
    const response = await this.request.patch(endpoint(key, params), {
      data: /** @type {any} */ (payload),
      failOnStatusCode: false,
      headers: { Accept: 'application/json' },
    });
    return toResult(response);
  }

  /**
   * @param {string} key
   * @param {Record<string, string|number>} [params]
   */
  async delete(key, params = {}) {
    const response = await this.request.delete(endpoint(key, params), {
      failOnStatusCode: false,
      headers: { Accept: 'application/json' },
    });
    return toResult(response);
  }

  /**
   * Raw path variant, for a URL captured mid-test rather than from the map.
   * @param {string} path
   * @param {unknown} payload
   */
  async postPath(path, payload) {
    const response = await this.request.post(path, {
      data: /** @type {any} */ (payload),
      failOnStatusCode: false,
      headers: { Accept: 'application/json' },
    });
    return toResult(response);
  }
}

/**
 * 4xx — rejected. Anything else (2xx, 3xx, 5xx) fails the caller's assertion.
 * @param {ApiResult} result
 */
function isRejected(result) {
  return result.status >= 400 && result.status < 500;
}

/**
 * A 500 is never an acceptable answer to bad input (NEG-005, PA-007).
 * @param {ApiResult} result
 */
function isServerError(result) {
  return result.status >= 500;
}

module.exports = { ApiClient, isRejected, isServerError };
