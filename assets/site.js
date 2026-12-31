(function(){
  document.addEventListener('click',function(event){
    document.querySelectorAll('.ifx-services-menu[open]').forEach(function(menu){
      if(!menu.contains(event.target)) menu.removeAttribute('open');
    });
  });
  window.dataLayer=window.dataLayer||[];
  function track(name,params){
    var safe=Object.assign({event:name,page_path:location.pathname},params||{});
    window.dataLayer.push(safe);
    if(typeof window.gtag==='function'){
      var gaParams=Object.assign({},safe);
      delete gaParams.event;
      window.gtag('event',name,gaParams);
    }
  }
  document.querySelectorAll('a[href],button[data-track]').forEach(function(el){
    el.addEventListener('click',function(){
      var name=el.getAttribute('data-track')||'website_interaction';
      var href=el.getAttribute('href')||'';
      if(el.type==='submit') return;
      if(name==='social_facebook') return;
      if(href.indexOf('tel:')===0) track('phone_click',{interaction_name:name,phone_number:'+1-909-566-9600'});
      else if(href.indexOf('mailto:')===0) track('email_click',{interaction_name:name});
      else if(href.indexOf('https://www.google.com/maps/')===0) track('directions_click',{interaction_name:name});
      else if(name.indexOf('language')>-1) track('language_switch',{interaction_name:name});
      else if(name.indexOf('estimate')>-1||name.indexOf('appointment')>-1) track('estimate_cta_click',{interaction_name:name});
      else if(el.hasAttribute('data-track')) track('website_interaction',{interaction_name:name});
    });
  });
  var params=new URLSearchParams(location.search);
  var keys=['utm_source','utm_medium','utm_campaign','utm_term','utm_content','gclid'];
  // Capture attribution on entry pages, including service pages without forms.
  function readSession(key){try{return sessionStorage.getItem(key)||'';}catch(_){return '';}}
  function saveSession(key,value){try{sessionStorage.setItem(key,value);}catch(_){}}
  if(keys.some(function(key){return params.has(key);})){
    keys.forEach(function(key){saveSession(key,params.get(key)||'');});
    saveSession('ifx_landing_page',location.origin+location.pathname);
  }else if(!readSession('ifx_landing_page')) saveSession('ifx_landing_page',location.origin+location.pathname);
  document.querySelectorAll('form.lead-form,#lead-form').forEach(function(form){
    keys.forEach(function(key){
      var value=params.get(key)||readSession(key)||'';
      var input=form.querySelector('[name="'+key+'"]');
      if(input) input.value=value;
    });
    var landing=form.querySelector('[name="landing_page"]');
    if(landing) landing.value=readSession('ifx_landing_page')||location.origin+location.pathname;
    var spanish=document.documentElement.lang==='es';
    var email=form.querySelector('[name="email"]');
    var preferred=form.querySelector('[name="preferred_contact"]');
    function updateEmailRequired(){if(email&&preferred)email.required=preferred.value==='Email';}
    if(preferred)preferred.addEventListener('change',updateEmailRequired);
    updateEmailRequired();
    var started=false;
    form.addEventListener('input',function(){
      if(!started){
        started=true;
        var contextInput=form.querySelector('[name="form_context"]');
        var formContext=contextInput&&contextInput.value==='contact'?'contact':'estimate';
        track(formContext==='contact'?'contact_form_start':'estimate_form_start',{form_name:formContext==='contact'?'contact_request':'estimate_request'});
      }
    },{once:true});
    var submitting=false;
    form.addEventListener('submit',async function(e){
      if(submitting){e.preventDefault();return;}
      if(!form.checkValidity()){e.preventDefault();form.reportValidity();return;}
      var enhanced=typeof window.fetch==='function'&&typeof window.FormData==='function';
      if(enhanced)e.preventDefault();
      submitting=true;
      var button=form.querySelector('[type="submit"]');
      if(button){button.disabled=true;button.dataset.originalText=button.textContent;button.textContent=button.textContent.indexOf('Solicitar')>-1||button.textContent.indexOf('Enviar')>-1?'Enviando...':'Sending...';}
      var service=form.querySelector('[name="damage_type"],[name="service"]');
      var contextInput=form.querySelector('[name="form_context"]');
      var formContext=contextInput&&contextInput.value==='contact'?'contact':'estimate';
      track(formContext==='contact'?'contact_form_attempt':'estimate_form_attempt',{form_name:formContext==='contact'?'contact_request':'estimate_request',service_requested:service?service.value:'',transport_type:'beacon'});
      if(!enhanced)return; // Native POST remains available without fetch support.
      var status=form.querySelector('.ifx-form-status');
      if(status){status.hidden=false;status.textContent=spanish?'Enviando tu solicitud…':'Sending your request…';}
      form.setAttribute('aria-busy','true');
      // Saved copy in Netlify Forms (request-backup.js). It covers a FormSubmit outage.
      var copy=window.saveRequestCopy?window.saveRequestCopy(form):Promise.resolve(false);
      var stop=new AbortController();
      var timer=setTimeout(function(){stop.abort();},15000);
      try{
        // FormSubmit's AJAX endpoint emails the lead to the shop and answers {success:"true"}.
        var endpoint=form.getAttribute('data-webhook-url')||form.action;
        try{
          var response=await fetch(endpoint,{method:'POST',headers:{Accept:'application/json'},body:new FormData(form),signal:stop.signal});
          if(!response.ok)throw new Error('submission_failed');
          var result=await response.json();
          if(result.success!==true&&result.success!=='true')throw new Error('submission_failed');
        }catch(emailError){
          if(!(await copy))throw emailError;
          track(formContext+'_email_error',{form_name:formContext+'_request',error_type:'saved_without_email'});
        }finally{clearTimeout(timer);}
        var next=form.getAttribute('data-redirect-url')||'';
        if(!/^\/(?:thank-you\.html|es\/gracias\.html)(?:\?|$)/.test(next))next=spanish?'/es/gracias.html':'/thank-you.html';
        window.location.assign(next);
      }catch(_){
        track(formContext+'_form_error',{form_name:formContext+'_request',error_type:'submission_failed'});
        if(status){status.textContent=spanish?'No pudimos confirmar el envío. Tus datos siguen aquí. Inténtalo de nuevo o llama al (909) 566-9600.':'We could not confirm your request. Your details are still here. Try again or call (909) 566-9600.';status.focus();}
        submitting=false;
        form.removeAttribute('aria-busy');
        if(button){button.disabled=false;button.textContent=button.dataset.originalText;}
      }
    });
    window.addEventListener('pageshow',function(event){
      if(!event.persisted)return;
      submitting=false;form.removeAttribute('aria-busy');
      var button=form.querySelector('[type="submit"]');
      if(button){button.disabled=false;if(button.dataset.originalText)button.textContent=button.dataset.originalText;}
    });
  });
  var lightbox=document.getElementById('ifx-lightbox');
  if(lightbox){
    var img=lightbox.querySelector('img');
    var cap=lightbox.querySelector('p');
    var close=lightbox.querySelector('.ifx-lightbox-close');
    function closeBox(){lightbox.setAttribute('aria-hidden','true');img.removeAttribute('src');document.body.style.overflow='';}
    document.querySelectorAll('.js-lightbox').forEach(function(btn){
      btn.addEventListener('click',function(){
        img.src=btn.getAttribute('data-full');
        img.alt=btn.getAttribute('data-caption')||'';
        cap.textContent=btn.getAttribute('data-caption')||'';
        lightbox.setAttribute('aria-hidden','false');
        document.body.style.overflow='hidden';
        close.focus();
      });
    });
    close.addEventListener('click',closeBox);
    lightbox.addEventListener('click',function(e){if(e.target===lightbox)closeBox();});
    document.addEventListener('keydown',function(e){if(e.key==='Escape'&&lightbox.getAttribute('aria-hidden')==='false')closeBox();});
  }
})();
/* Impact Fix polish JS 2026-07-29 */
(function(){
  var menuButton=document.querySelector('.ifx-menu-button');
  var mobileNav=document.getElementById('ifx-mobile-nav');
  var closeButton=document.querySelector('.ifx-mobile-close');
  function setMenu(open){
    if(!menuButton||!mobileNav)return;
    menuButton.setAttribute('aria-expanded',String(open));
    mobileNav.hidden=!open;
    document.body.classList.toggle('ifx-menu-open',open);
    if(open){
      var first=mobileNav.querySelector('a,button,summary,input,select,textarea,[tabindex]:not([tabindex="-1"])');
      if(first) setTimeout(function(){first.focus();},0);
    }else{
      menuButton.focus();
    }
  }
  if(menuButton&&mobileNav){
    menuButton.addEventListener('click',function(event){
      event.preventDefault();
      setMenu(menuButton.getAttribute('aria-expanded')!=='true');
    });
  }
  if(closeButton) closeButton.addEventListener('click',function(){setMenu(false);});
  document.addEventListener('keydown',function(event){
    if(event.key==='Escape'&&mobileNav&&!mobileNav.hidden)setMenu(false);
    if(event.key==='Tab'&&mobileNav&&!mobileNav.hidden){
      var focusables=Array.prototype.slice.call(mobileNav.querySelectorAll('a,button,summary,input,select,textarea,[tabindex]:not([tabindex="-1"])')).filter(function(el){return !el.disabled&&el.offsetParent!==null;});
      if(!focusables.length)return;
      var first=focusables[0],last=focusables[focusables.length-1];
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
    }
  });
  document.querySelectorAll('.ifx-faq-list details').forEach(function(detail){
    var summary=detail.querySelector('summary');
    if(!summary)return;
    summary.setAttribute('aria-expanded',String(detail.open));
    detail.addEventListener('toggle',function(){summary.setAttribute('aria-expanded',String(detail.open));});
  });
  document.querySelectorAll('[data-track="social_facebook"]').forEach(function(link){
    link.addEventListener('click',function(){
      window.dataLayer=window.dataLayer||[];
      var socialParams={platform:'facebook',location:link.getAttribute('data-location')||'',language:link.getAttribute('data-language')||'',page_path:location.pathname};
      if(typeof window.gtag==='function')window.gtag('event','social_click',socialParams);
      window.dataLayer.push(Object.assign({event:'social_click'},socialParams));
    });
  });
})();
