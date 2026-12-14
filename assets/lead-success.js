(function () {
  var receipt = document.cookie.split('; ').find(function (entry) { return entry.indexOf('ifx_lead_success=') === 0; });
  if (!receipt) return;
  var parts = receipt.slice('ifx_lead_success='.length).split('.');
  var language = document.documentElement.lang === 'es' ? 'es' : 'en';
  if (!/^(contact|estimate)$/.test(parts[0]) || parts[1] !== language || !parts[2]) return;
  document.cookie = 'ifx_lead_success=; Path=/; Max-Age=0; SameSite=Lax; Secure';
  var name = parts[0] + '_form_success';
  var params = { form_name: parts[0] + '_request', language: language, page_path: location.pathname };
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push(Object.assign({ event: name }, params));
  if (typeof window.gtag === 'function') window.gtag('event', name, params);
})();
