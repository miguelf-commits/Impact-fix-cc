/* Saves a copy of each valid form request in Netlify Forms ("website-request"),
   next to the FormSubmit email. It never blocks, delays or changes the email.
   The form's fields are declared in /request-backup.html, which Netlify reads on deploy. */
(function () {
  'use strict';
  var FORM_NAME = 'website-request';
  var ALIASES = {
    name: ['name', 'full_name', 'contact_name'],
    company: ['company_name'],
    phone: ['phone'],
    email: ['email'],
    preferred_contact: ['preferred_contact'],
    service: ['service', 'service_needed', 'damage_type', 'fleet_need'],
    message: ['message', 'description']
  };
  var COPIED = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid'];
  var VEHICLE = ['vehicle', 'vehicle_year', 'vehicle_make', 'vehicle_model'];
  var SKIPPED = ['language', 'form-name', 'bot-field', 'lead_summary', 'page_path', 'page_source', 'source_page', 'form_context', 'lead_type'];
  var lastSaved = '';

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
      form_type: form.hasAttribute('data-fleet-form') ? 'fleet' : (values.form_context === 'contact' ? 'contact' : 'estimate'),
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

  // Bubble phase on document: runs after the site's own checks on the form.
  document.addEventListener('submit', function (event) {
    try {
      var form = event.target;
      if (!/^https:\/\/formsubmit\.co\//.test(form.getAttribute('action') || '')) return;
      var sentByScript = form.hasAttribute('data-form-endpoint') || form.hasAttribute('data-webhook-url');
      if (event.defaultPrevented && !sentByScript) return; // the site rejected it
      if (!form.checkValidity()) return;
      var trap = form.querySelector('[name="_honey"]');
      if (trap && trap.value) return;

      var data = build(form);
      var fingerprint = JSON.stringify(data);
      if (fingerprint === lastSaved) return; // same request sent again
      lastSaved = fingerprint;
      data.request_id = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
      data['form-name'] = FORM_NAME;
      // keepalive lets the copy finish while the browser moves on to FormSubmit.
      fetch('/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(data).toString(),
        keepalive: true
      }).then(function (response) {
        if (!response.ok) lastSaved = '';
      }).catch(function () { lastSaved = ''; });
    } catch (error) { /* the email must go out even if the copy fails */ }
  });
})();
