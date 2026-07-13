(function (root) {
  "use strict";

  var VERSION = "0.1.0";
  var STORAGE_PREFIX = "eminderlog_";
  var state = {
    config: null,
    anonymousId: "",
    sessionId: "",
    userId: "",
    lastPageUrl: "",
    boundClick: false,
    boundError: false,
    boundRoute: false
  };

  function now() {
    return Date.now();
  }

  function isObject(value) {
    return value && typeof value === "object" && !Array.isArray(value);
  }

  function merge(target, source) {
    target = target || {};
    if (!isObject(source)) return target;
    Object.keys(source).forEach(function (key) {
      target[key] = source[key];
    });
    return target;
  }

  function safeString(value) {
    if (value == null) return "";
    return String(value);
  }

  function truncate(value, max) {
    value = safeString(value);
    return value.length > max ? value.slice(0, max) : value;
  }

  function storage(type) {
    try {
      return root[type + "Storage"];
    } catch (_) {
      return null;
    }
  }

  function getStored(type, key) {
    var store = storage(type);
    if (!store) return "";
    try {
      return store.getItem(STORAGE_PREFIX + key) || "";
    } catch (_) {
      return "";
    }
  }

  function setStored(type, key, value) {
    var store = storage(type);
    if (!store) return;
    try {
      store.setItem(STORAGE_PREFIX + key, value);
    } catch (_) {
      // Ignore storage failures.
    }
  }

  function removeStored(type, key) {
    var store = storage(type);
    if (!store) return;
    try {
      store.removeItem(STORAGE_PREFIX + key);
    } catch (_) {
      // Ignore storage failures.
    }
  }

  function uuid() {
    if (root.crypto && typeof root.crypto.randomUUID === "function") {
      return root.crypto.randomUUID();
    }
    return "id-" + now().toString(36) + "-" + Math.random().toString(36).slice(2);
  }

  function localDate() {
    var date = new Date();
    var month = String(date.getMonth() + 1).padStart(2, "0");
    var day = String(date.getDate()).padStart(2, "0");
    return date.getFullYear() + "-" + month + "-" + day;
  }

  function ensureIds() {
    state.anonymousId = getStored("local", "anonymous_id");
    if (!state.anonymousId) {
      state.anonymousId = uuid();
      setStored("local", "anonymous_id", state.anonymousId);
    }

    state.sessionId = getStored("session", "session_id");
    if (!state.sessionId) {
      state.sessionId = uuid();
      setStored("session", "session_id", state.sessionId);
    }

    state.userId = getStored("local", "user_id");
    if (!getStored("local", "first_day")) {
      setStored("local", "first_day", localDate());
    }
  }

  function isFirstDay() {
    return getStored("local", "first_day") === localDate();
  }

  function base64Utf8(input) {
    if (root.TextEncoder) {
      var bytes = new root.TextEncoder().encode(input);
      var binary = "";
      for (var i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
      return root.btoa(binary);
    }
    return root.btoa(unescape(encodeURIComponent(input)));
  }

  function currentUrl() {
    return root.location ? root.location.href : "";
  }

  function currentPath() {
    return root.location ? root.location.pathname || "/" : "/";
  }

  function queryValue(name) {
    if (!root.location || !root.URLSearchParams) return "";
    try {
      return new root.URLSearchParams(root.location.search).get(name) || "";
    } catch (_) {
      return "";
    }
  }

  function defaultProperties() {
    var nav = root.navigator || {};
    var screen = root.screen || {};
    var doc = root.document || {};
    return {
      $url: currentUrl(),
      $url_path: currentPath(),
      $title: doc.title || "",
      $referrer: doc.referrer || "",
      $user_agent: nav.userAgent || "",
      $is_first_day: String(isFirstDay()),
      $is_first_time: "false",
      $event_session_id: state.sessionId,
      $screen_height: screen.height || "",
      $screen_width: screen.width || "",
      $viewport_height: root.innerHeight || "",
      $viewport_width: root.innerWidth || "",
      $utm_source: queryValue("utm_source"),
      $utm_medium: queryValue("utm_medium"),
      $utm_campaign: queryValue("utm_campaign"),
      $utm_content: queryValue("utm_content"),
      $utm_term: queryValue("utm_term"),
      $latest_utm_source: queryValue("utm_source"),
      $latest_utm_medium: queryValue("utm_medium"),
      $latest_utm_campaign: queryValue("utm_campaign"),
      $latest_utm_content: queryValue("utm_content"),
      $latest_utm_term: queryValue("utm_term")
    };
  }

  function buildEvent(eventName, properties) {
    var timestamp = now();
    var distinctId = state.userId || state.anonymousId;
    var event = {
      distinct_id: distinctId,
      anonymous_id: state.anonymousId,
      type: "track",
      event: eventName,
      time: timestamp,
      _flush_time: timestamp,
      lib: {
        $lib: "js",
        $lib_method: "sdk",
        $lib_version: VERSION
      },
      properties: merge(defaultProperties(), properties)
    };
    if (state.userId) {
      event.identities = {
        user_key: state.userId,
        $identity_cookie_id: state.anonymousId
      };
    }
    return event;
  }

  function post(events) {
    var config = state.config;
    if (!config || !config.receiverUrl || !config.project || config.enabled === false) return false;
    if (config.sampleRate != null && Math.random() > Number(config.sampleRate)) return false;

    var body = new root.URLSearchParams({
      project: config.project,
      token: config.token || "",
      gzip: "0",
      crc: "",
      data: base64Utf8(JSON.stringify(events))
    });

    try {
      if (root.navigator && typeof root.navigator.sendBeacon === "function") {
        if (root.navigator.sendBeacon(config.receiverUrl, body)) return true;
      }
    } catch (_) {
      // Fall back to fetch.
    }

    if (typeof root.fetch === "function") {
      root.fetch(config.receiverUrl, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: body,
        keepalive: true
      }).catch(function () {});
      return true;
    }
    return false;
  }

  function track(eventName, properties) {
    if (!eventName) return false;
    ensureIds();
    var event = buildEvent(eventName, properties || {});
    if (state.config && state.config.debug) {
      root.console && root.console.log && root.console.log("[EMinderLog]", event);
    }
    return post([event]);
  }

  function pageview(properties) {
    state.lastPageUrl = currentUrl();
    return track("pageview", properties);
  }

  function identify(userId) {
    state.userId = safeString(userId);
    if (state.userId) setStored("local", "user_id", state.userId);
    return state.userId;
  }

  function logout() {
    state.userId = "";
    removeStored("local", "user_id");
  }

  function closestTrackElement(target) {
    while (target && target !== root.document) {
      if (target.getAttribute && target.getAttribute("data-eminderlog-event")) return target;
      target = target.parentNode;
    }
    return null;
  }

  function parseProps(value) {
    if (!value) return {};
    try {
      var parsed = JSON.parse(value);
      return isObject(parsed) ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function bindAutoClick() {
    if (!root.document || state.boundClick) return;
    state.boundClick = true;
    root.document.addEventListener("click", function (event) {
      var el = closestTrackElement(event.target);
      if (!el) return;
      var props = parseProps(el.getAttribute("data-eminderlog-props"));
      props.$element_id = el.id || "";
      props.$element_content = truncate(el.textContent || el.value || "", 200);
      props.$element_type = (el.tagName || "").toLowerCase();
      props.$element_class_name = safeString(el.className || "");
      track(el.getAttribute("data-eminderlog-event"), props);
    }, true);
  }

  function bindAutoError() {
    if (state.boundError) return;
    state.boundError = true;
    root.addEventListener("error", function (event) {
      track("app_crashed", {
        app_crashed_reason: truncate(event.message || "script error", 1000),
        $screen_name: event.filename || "",
        $element_position: [event.lineno || 0, event.colno || 0].join(":"),
        $element_content: event.error && event.error.stack ? truncate(event.error.stack, 1000) : ""
      });
    });
    root.addEventListener("unhandledrejection", function (event) {
      var reason = event.reason;
      track("app_crashed", {
        app_crashed_reason: truncate(reason && reason.message ? reason.message : reason, 1000),
        $element_content: truncate(reason && reason.stack ? reason.stack : "", 1000)
      });
    });
  }

  function wrapHistory(method) {
    if (!root.history || !root.history[method]) return;
    var original = root.history[method];
    root.history[method] = function () {
      var result = original.apply(this, arguments);
      setTimeout(onRouteChange, 0);
      return result;
    };
  }

  function onRouteChange() {
    if (currentUrl() === state.lastPageUrl) return;
    pageview();
  }

  function bindAutoRoute() {
    if (state.boundRoute) return;
    state.boundRoute = true;
    wrapHistory("pushState");
    wrapHistory("replaceState");
    root.addEventListener("popstate", onRouteChange);
    root.addEventListener("hashchange", onRouteChange);
  }

  function init(config) {
    state.config = merge({
      autoPageview: true,
      autoRoute: true,
      autoError: true,
      autoClick: true,
      enabled: true,
      sampleRate: 1
    }, config || {});

    ensureIds();
    if (state.config.userId) identify(state.config.userId);
    if (state.config.autoClick) bindAutoClick();
    if (state.config.autoError) bindAutoError();
    if (state.config.autoRoute) bindAutoRoute();
    if (state.config.autoPageview) pageview();
    return api;
  }

  var api = {
    init: init,
    track: track,
    pageview: pageview,
    identify: identify,
    setUser: identify,
    logout: logout,
    version: VERSION
  };

  root.EMinderLog = api;
})(typeof window !== "undefined" ? window : globalThis);
