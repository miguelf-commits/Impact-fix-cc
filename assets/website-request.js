/* Sends a form request to Netlify Forms ("website-request"), which emails it to the
   people listed under Forms > Notifications in the site's Netlify project.
   The fields are declared in /website-request.html, which Netlify reads on deploy.
   Use: sendWebsiteRequest(form) returns a promise. It rejects unless Netlify confirms. */
(function () {
  'use strict';
  var FORM_NAME = 'website-request';
  var MAX_PHOTO = 7 * 1024 * 1024; // Netlify refuses requests over 8 MB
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
    out.subject = 'New request from ' + site;
    // Bots that fill the hidden fields are dropped by Netlify.
    out['bot-field'] = values._honey || values['bot-field'] || '';
    out.request_id = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    out['form-name'] = FORM_NAME;
    return out;
  }

  window.sendWebsiteRequest = function (form) {
    return new Promise(function (resolve) {
      var data = build(form);
      var input = form.querySelector('input[type="file"]');
      var photo = input && input.files && input.files[0];
      if (photo && photo.size > MAX_PHOTO) {
        data.details += '\nPhoto was too large to send. Please ask the customer for it.';
        photo = null;
      }
      var body;
      if (photo) {
        body = new FormData(); // the browser sets the multipart header itself
        Object.keys(data).forEach(function (key) { body.append(key, data[key]); });
        body.append('photo', photo);
      } else {
        body = new URLSearchParams(data);
      }
      var controller = new AbortController();
      var timer = setTimeout(function () { controller.abort(); }, photo ? 45000 : 20000);
      resolve(fetch('/', { method: 'POST', body: body, signal: controller.signal }).then(function (response) {
        if (!response.ok) throw new Error('status_' + response.status);
        return response.text();
      }).then(function (page) {
        // Without this check, a home page answer would look like success.
        if (page.indexOf('Your form submission has been received') === -1) throw new Error('not_confirmed');
      }).finally(function () { clearTimeout(timer); }));
    });
  };

  // The buttons start disabled in the HTML, so nothing is sent before this file loads.
  document.querySelectorAll('form[data-website-request] [type="submit"]').forEach(function (button) {
    button.disabled = false;
  });
})();
