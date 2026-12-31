/* FormSubmit emails each request. This file saves a copy in Netlify Forms ("website-request").
   If FormSubmit cannot be reached but the copy is saved, the visitor still gets the thank-you page.
   The form's fields are declared in /request-backup.html, which Netlify reads on deploy. */
(function () {
  'use strict';
  var FORM_NAME = 'website-request';
  var ALIASES = {
    name: ['name', 'full_name', 'contact_name', 'full-name', 'your-name'],
    company: ['company_name'],
    phone: ['phone', 'your-phone'],
    email: ['email', 'your-email'],
    preferred_contact: ['preferred_contact', 'receive-answer-by'],
    service: ['service', 'service_needed', 'damage_type', 'fleet_need'],
    message: ['message', 'description', 'your-message']
  };
  var COPIED = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid'];
  var VEHICLE = ['vehicle', 'vehicle_year', 'vehicle_make', 'vehicle_model'];
  var SKIPPED = ['language', 'form-name', 'bot-field', 'lead_summary', 'page_path', 'page_source', 'source_page', 'form_context', 'form_name', 'lead_type'];
  var WAIT = 8000;

  function read(form) {
    var values = {};
    new FormData(form).forEach(function (value, key) {
      var text = typeof value === 'string' ? value.trim() : (value && value.name) || '';
      if (text) values[key] = values[key] ? values[key] + ', ' + text : text;
    });
    return values;
  }

  function build(form) {
    var values = read(form);
    var used = SKIPPED.concat(COPIED, VEHICLE);
    var site = location.hostname.replace(/^www\./, '');
    var out = {
      site: site,
      form_type: form.hasAttribute('data-fleet-form') ? 'fleet' : (values.form_name || (values.form_context === 'contact' ? 'contact' : 'estimate')),
      language: (document.documentElement.lang || 'en').slice(0, 2),
      page: location.pathname
    };
    Object.keys(ALIASES).forEach(function (field) {
      used = used.concat(ALIASES[field]);
      out[field] = ALIASES[field].map(function (key) { return values[key]; }).filter(Boolean)[0] || '';
    });
    out.vehicle = VEHICLE.map(function (key) { return values[key]; }).filter(Boolean).join(' ');
    out.details = Object.keys(values).filter(function (key) {
      return key.charAt(0) !== '_' && used.indexOf(key) === -1;
    }).map(function (key) { return key + ': ' + values[key]; }).join('\n');
    COPIED.forEach(function (key) { out[key] = values[key] || ''; });
    out.subject = 'Saved copy: website request from ' + site;
    out['bot-field'] = '';
    return out;
  }

  function timed(url, options) {
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, WAIT);
    options.signal = controller.signal;
    return { response: fetch(url, options), done: function () { clearTimeout(timer); } };
  }

  // Resolves to true only when Netlify confirms that it saved the copy. Never rejects.
  function save(form) {
    try {
      var data = build(form);
      data.request_id = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
      data['form-name'] = FORM_NAME;
      // keepalive lets the copy finish while the browser moves to the next page.
      var call = timed('/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(data).toString(),
        keepalive: true
      });
      return call.response.then(function (response) {
        return response.ok ? response.text() : '';
      }).then(function (page) {
        return page.indexOf('Your form submission has been received') !== -1;
      }).catch(function () { return false; }).then(function (saved) { call.done(); return saved; });
    } catch (error) { return Promise.resolve(false); }
  }
  window.saveRequestCopy = save;

  // True when FormSubmit answers at all. The browser does not let us read its answer.
  function formSubmitAnswers() {
    try {
      var call = timed('https://formsubmit.co/', { mode: 'no-cors', cache: 'no-store', credentials: 'omit' });
      return call.response.then(function () { return true; }, function () { return false; })
        .then(function (up) { call.done(); return up; });
    } catch (error) { return Promise.resolve(true); }
  }

  function setBusy(form, busy) {
    form.toggleAttribute('data-sending-request', busy);
    form.querySelectorAll('[type="submit"]').forEach(function (button) { button.disabled = busy; });
  }

  // Forms that post straight to FormSubmit. Forms sent by a site's own script call saveRequestCopy.
  // Bubble phase on document: runs after the site's own checks on the form.
  document.addEventListener('submit', function (event) {
    var form = event.target;
    if (!/^https:\/\/formsubmit\.co\//.test(form.getAttribute('action') || '')) return;
    if (form.hasAttribute('data-form-endpoint') || form.hasAttribute('data-webhook-url')) return;
    if (form.hasAttribute('data-sending-request')) { event.preventDefault(); return; }
    if (event.defaultPrevented || !form.checkValidity()) return; // the site rejected it
    var trap = form.querySelector('[name="_honey"]');
    if (trap && trap.value) return;

    event.preventDefault();
    setBusy(form, true);
    var copy = save(form);
    formSubmitAnswers().then(function (up) {
      if (up) { form.submit(); return; } // the normal path: FormSubmit emails it
      return copy.then(function (saved) {
        if (saved) {
          var next = new URL(form.querySelector('[name="_next"]').value, location.href);
          location.assign(next.pathname + next.search);
          return;
        }
        setBusy(form, false);
        form.dispatchEvent(new CustomEvent('request-failed'));
      });
    });
  });

  window.addEventListener('pageshow', function (event) {
    if (!event.persisted) return;
    document.querySelectorAll('[data-sending-request]').forEach(function (form) { setBusy(form, false); });
  });
})();
