/* PlacementManager shared frontend API client using native Fetch. */
"use strict";

(function attachApiClient(globalScope) {
  const API_PREFIX = "/api/v1";

  function normalizePath(path) {
    const raw = String(path || "").trim();
    if (!raw) {
      throw new Error("API request path is required.");
    }
    if (/^https?:\/\//i.test(raw) || raw.startsWith("/api/")) {
      return raw;
    }
    if (raw.startsWith("/")) {
      return `${API_PREFIX}${raw}`;
    }
    return `${API_PREFIX}/${raw}`;
  }

  function mapStatusToCode(status) {
    if (status === 400) return "VALIDATION_ERROR";
    if (status === 404) return "NOT_FOUND";
    if (status === 409) return "DUPLICATE";
    if (status === 503) return "SERVICE_UNAVAILABLE";
    if (status >= 500) return "INTERNAL_ERROR";
    return "API_ERROR";
  }

  function createApiError(message, status, code, details = null) {
    const error = new Error(message || "Request failed.");
    error.name = "ApiError";
    error.status = status;
    error.code = code || mapStatusToCode(status);
    error.details = details;
    return error;
  }

  async function request(method, path, data, options = {}) {
    const url = normalizePath(path);
    const headers = {
      Accept: "application/json",
      ...(options && options.headers ? options.headers : {})
    };

    if (options && options.idempotencyKey) {
      headers["Idempotency-Key"] = String(options.idempotencyKey).trim();
    }

    const fetchOptions = {
      method,
      headers
    };

    if (data !== undefined) {
      headers["Content-Type"] = "application/json";
      fetchOptions.body = JSON.stringify(data);
    }

    let response;
    try {
      response = await fetch(url, fetchOptions);
    } catch (networkError) {
      throw createApiError(
        "Unable to reach the server. Please check your connection and try again.",
        0,
        "NETWORK_ERROR"
      );
    }

    let payload = null;
    const rawText = await response.text();
    if (rawText) {
      try {
        payload = JSON.parse(rawText);
      } catch (parseError) {
        if (!response.ok) {
          throw createApiError(
            response.statusText || "Server returned an invalid response.",
            response.status,
            mapStatusToCode(response.status)
          );
        }
        throw createApiError(
          "Received malformed JSON response from server.",
          response.status,
          "INVALID_RESPONSE"
        );
      }
    }

    if (!response.ok || (payload && payload.success === false)) {
      const apiErr = payload && payload.error ? payload.error : null;
      const message =
        (apiErr && apiErr.message) ||
        (payload && payload.message) ||
        response.statusText ||
        "Request failed.";
      const code = (apiErr && apiErr.code) || mapStatusToCode(response.status);
      const details = (apiErr && apiErr.details) || null;
      throw createApiError(message, response.status, code, details);
    }

    if (payload && typeof payload === "object" && payload.success === true && "data" in payload) {
      return payload.data;
    }

    return payload;
  }

  async function download(path, fallbackFilename = "export.csv") {
    const url = normalizePath(path);
    let response;
    try {
      response = await fetch(url, { method: "GET" });
    } catch (networkError) {
      throw createApiError(
        "Unable to reach the server. Please check your connection and try again.",
        0,
        "NETWORK_ERROR"
      );
    }

    if (!response.ok) {
      let message = response.statusText || "Export failed.";
      let code = mapStatusToCode(response.status);
      try {
        const errPayload = await response.json();
        if (errPayload && errPayload.error) {
          message = errPayload.error.message || message;
          code = errPayload.error.code || code;
        }
      } catch {}
      throw createApiError(message, response.status, code);
    }

    const disposition = response.headers.get("Content-Disposition") || "";
    const match = /filename="?([^";\n]+)"?/i.exec(disposition);
    const filename = (match && match[1]) || fallbackFilename;

    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    return filename;
  }

  globalScope.api = Object.freeze({
    get(path, options) {
      return request("GET", path, undefined, options);
    },
    post(path, data, options) {
      return request("POST", path, data, options);
    },
    patch(path, data, options) {
      return request("PATCH", path, data, options);
    },
    delete(path, options) {
      return request("DELETE", path, undefined, options);
    },
    download(path, fallbackFilename) {
      return download(path, fallbackFilename);
    }
  });
})(window);
