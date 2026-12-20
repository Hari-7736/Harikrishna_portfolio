document.getElementById('year').textContent = new Date().getFullYear();

  /* Photo: stays put while the page scrolls, then blurs, dims and fades out. The top bar hides on the way down and returns on the way up or on a tap. */
  var photo = document.getElementById('photo');
  var space = document.querySelector('.photo-space');
  var bar = document.getElementById('bar');
  var phone = window.matchMedia('(max-width: 640px)');
  var ticking = false, lastY = window.pageYOffset || 0;

  function placePhoto() {
    if (phone.matches || !space) { photo.style.left = ''; photo.style.top = ''; photo.style.width = ''; return; }
    var r = space.getBoundingClientRect();
    photo.style.left = r.left + 'px';
    photo.style.top = (r.top + (window.pageYOffset || 0)) + 'px';
    photo.style.width = r.width + 'px';
  }
  function frame() {
    ticking = false;
    var y = window.pageYOffset || document.documentElement.scrollTop || 0;
    var vh = window.innerHeight || 700;
    var start = phone.matches ? vh * 0.04 : 0;
    var range = phone.matches ? vh * 0.8 : vh * 0.7;
    var p = Math.min(1, Math.max(0, (y - start) / range));
    photo.style.setProperty('--po', (1 - p).toFixed(3));
    if (phone.matches) { photo.style.removeProperty('--pb'); photo.style.removeProperty('--pbr'); }
    else { photo.style.setProperty('--pb', (p * 18).toFixed(1) + 'px'); photo.style.setProperty('--pbr', (1 - 0.55 * p).toFixed(3)); }
    photo.style.visibility = p >= 1 ? 'hidden' : '';

    if (bar) {
      bar.classList.toggle('solid', y > 24);
      var dy = y - lastY;
      if (Math.abs(dy) > 6) {
        if (dy > 0 && y > 120) bar.classList.add('hide');
        else if (dy < 0) bar.classList.remove('hide');
        lastY = y;
      }
      if (y <= 24) bar.classList.remove('hide');
    }
  }
  function onScroll() { if (!ticking) { ticking = true; requestAnimationFrame(frame); } }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', function () { placePhoto(); onScroll(); });
  window.addEventListener('load', function () { placePhoto(); onScroll(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { placePhoto(); onScroll(); });
  if (bar) {
    document.addEventListener('pointerdown', function (e) { if (e.pointerType === 'touch') bar.classList.remove('hide'); }, { passive: true });
    document.addEventListener('mousemove', function (e) { if (e.clientY < 70) bar.classList.remove('hide'); }, { passive: true });
    bar.addEventListener('focusin', function () { bar.classList.remove('hide'); });
  }
  placePhoto();
  frame();


  /* Reveal on scroll */
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var hasIO = 'IntersectionObserver' in window;
  if (hasIO) {
    var rvObs = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('in'); rvObs.unobserve(en.target); }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    [].forEach.call(document.querySelectorAll('.rv'), function (el) { rvObs.observe(el); });
  }

  /* Count-up numbers (runs on every load / refresh, once visible) */
  function countUp(el) {
    var end = parseInt(el.getAttribute('data-count'), 10) || 0;
    var suf = el.getAttribute('data-suffix') || '';
    var dur = 1700, t0 = null;
    function step(ts) {
      if (t0 === null) t0 = ts;
      var p = Math.min(1, (ts - t0) / dur);
      var eased = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(end * eased) + suf;
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
  if (hasIO && !reduce) {
    var cObs = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { countUp(en.target); cObs.unobserve(en.target); }
      });
    }, { threshold: 0.6 });
    [].forEach.call(document.querySelectorAll('[data-count]'), function (el) {
      el.textContent = '0' + (el.getAttribute('data-suffix') || '');
      cObs.observe(el);
    });
  }

  /* Soft orange light that follows the cursor inside a box (mouse only) */
  document.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch' || !e.target.closest) return;
    var box = e.target.closest('.spot');
    if (!box) return;
    var r = box.getBoundingClientRect();
    box.style.setProperty('--mx', (e.clientX - r.left) + 'px');
    box.style.setProperty('--my', (e.clientY - r.top) + 'px');
  }, { passive: true });

  /* Photo fallback if the file is missing */
  var img = document.getElementById('portrait');
  img.addEventListener('error', function () {
    var box = document.createElement('div');
    box.className = 'monogram glass';
    var inner = document.createElement('div'); var b = document.createElement('b'); b.textContent = 'hk';
    inner.appendChild(b); inner.appendChild(document.createTextNode('Photo not found')); box.appendChild(inner);
    img.replaceWith(box);
  });

  /* Copy email */
  var copyBtn = document.getElementById('copy');
  copyBtn.addEventListener('click', function () {
    var el = document.getElementById('email');
    function done() { copyBtn.textContent = 'Copied'; setTimeout(function () { copyBtn.textContent = 'Copy'; }, 1800); }
    function fallback() {
      var r = document.createRange(); r.selectNodeContents(el);
      var s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
      copyBtn.textContent = 'Press Ctrl+C';
    }
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(el.textContent).then(done, fallback); }
    else { fallback(); }
  });

  /* Email links: desktop opens Gmail compose in a new tab, phones open the default mail app (usually Gmail) */
  if (window.matchMedia('(pointer: coarse)').matches) {
    ['email', 'mail-btn'].forEach(function (id) {
      var a = document.getElementById(id);
      if (a && a.getAttribute('data-mailto')) { a.href = a.getAttribute('data-mailto'); a.removeAttribute('target'); }
    });
  }

  /* Contact form: posts to /api/contact (a Resend-backed serverless function, see README) */
  var form = document.getElementById('contact-form');
  var sendBtn = document.getElementById('send');
  var statusEl = document.getElementById('form-status');
  var FALLBACK_EMAIL = 'harikrishna773626@gmail.com';
  var openedAt = Date.now();

  function setErr(id, msg) {
    document.getElementById('e-' + id).textContent = msg || '';
    document.getElementById('g-' + id).classList.toggle('bad', !!msg);
  }
  function validate() {
    var name = form.name.value.trim(), email = form.email.value.trim(), msg = form.message.value.trim();
    var ok = true;
    setErr('name', name ? '' : 'Please enter your name.'); if (!name) ok = false;
    var emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
    setErr('email', emailOk ? '' : 'Please enter a valid email so I can reply.'); if (!emailOk) ok = false;
    setErr('message', msg.length >= 10 ? '' : 'Please write at least a sentence or two.'); if (msg.length < 10) ok = false;
    return ok;
  }
  ['name', 'email', 'message'].forEach(function (k) {
    form[k].addEventListener('input', function () { setErr(k, ''); });
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    statusEl.className = 'note'; statusEl.textContent = '';
    if (!validate()) { statusEl.textContent = 'Please fix the highlighted fields.'; statusEl.classList.add('fail'); return; }
    sendBtn.disabled = true; sendBtn.textContent = 'Sending…';
    var payload = {
      name: form.name.value.trim(),
      email: form.email.value.trim(),
      message: form.message.value.trim(),
      company: form.company.value,
      elapsed: Date.now() - openedAt
    };
    fetch('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', referrerPolicy: 'same-origin', body: JSON.stringify(payload) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, body: j }; }); })
      .then(function (res) {
        if (!res.ok) { throw new Error((res.body && res.body.error) || 'failed'); }
        form.reset();
        statusEl.textContent = 'Thanks, your message is on its way. I will reply to the email you gave.';
        statusEl.classList.add('ok');
      })
      .catch(function () {
        statusEl.textContent = 'That did not go through. Please email me at ' + FALLBACK_EMAIL + ' instead.';
        statusEl.classList.add('fail');
      })
      .then(function () { sendBtn.disabled = false; sendBtn.textContent = 'Send message'; });
  });
