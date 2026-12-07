/* PIGD SoB — prototype shell: public header/footer + dashboard sidebar/topbar + countdowns */
(function () {
  var body = document.body;
  var d = document;
  var role = body.getAttribute('data-role');
  var isPublic = body.hasAttribute('data-public');
  var active = body.getAttribute('data-active') || '';
  var pubPage = body.getAttribute('data-public') || '';

  function icon(name, cls) {
    return '<i data-lucide="' + name + '"' + (cls ? ' class="' + cls + '"' : '') + '></i>';
  }
  function el(html) {
    var t = d.createElement('template');
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  }
  function brandHTML() {
    return '<a class="brand" href="p-landing.html" aria-label="PIGD School of Biodiversity home">' +
      '<span class="brand-mark">' + icon('leaf') + '</span>' +
      '<span><span class="brand-name">PIGD</span><span class="brand-sub">School of Biodiversity</span></span>' +
      '</a>';
  }

  /* ---------------- public header / footer ---------------- */
  if (isPublic) {
    var navItems = [
      { href: 'p-landing.html#about', label: 'Why SoB', key: 'about' },
      { href: 'p-programme.html', label: 'Programme', key: 'programme' },
      { href: 'p-news.html', label: 'News', key: 'news' },
      { href: 'p-landing.html#faq', label: 'FAQ', key: 'faq' },
      { href: 'p-landing.html#contact', label: 'Contact', key: 'contact' }
    ];
    var activeKeys = { home: 'about', programme: 'programme', news: 'news', article: 'news' };
    var currentKey = activeKeys[pubPage] || '';
    var nav = navItems.map(function (n) {
      return '<a href="' + n.href + '"' + (currentKey === n.key ? ' class="active" aria-current="page"' : '') + '>' + n.label + '</a>';
    }).join('');

    var header = el(
      '<header class="pub-head">' +
        '<div class="wrap pub-head-in">' +
          brandHTML() +
          '<nav class="pub-nav" id="pubNav">' + nav + '</nav>' +
          '<div class="pub-actions">' +
            '<span class="pill pill-open pub-status"><span class="dot"></span>Applications open</span>' +
            '<a class="btn btn-ghost btn-sm pub-login" href="p-login.html">Student login</a>' +
            '<a class="btn btn-gold btn-sm" href="p-apply.html">Apply now ' + icon('arrow-right') + '</a>' +
            '<button class="menu-btn" id="menuBtn" aria-label="Open menu" aria-expanded="false">' + icon('menu') + '</button>' +
          '</div>' +
        '</div>' +
      '</header>'
    );
    body.insertBefore(header, body.firstChild);

    var menuBtn = header.querySelector('#menuBtn');
    var pubNavEl = header.querySelector('#pubNav');
    menuBtn.addEventListener('click', function () {
      var open = pubNavEl.classList.toggle('open');
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });

    var footer = el(
      '<footer class="footer" id="contact">' +
        '<div class="wrap footer-cta">' +
          '<div><p class="eyebrow" style="color:#D6B26A">Cohort C2027</p>' +
          '<h3 style="margin-top:8px">The next cohort starts March 2027.</h3>' +
          '<p style="color:#9FB2A7;font-size:14px;margin-top:8px">Applications close 24 December 2026 · 9 months · live online</p></div>' +
          '<div style="display:flex;gap:10px;flex-wrap:wrap">' +
            '<a class="btn btn-gold btn-lg" href="p-apply.html">Start your application ' + icon('arrow-right') + '</a>' +
            '<a class="btn btn-outline btn-lg" style="background:transparent;color:#F2EDDF;border-color:rgba(255,255,255,.25)" href="p-programme.html">Explore the programme</a>' +
          '</div>' +
        '</div>' +
        '<div class="wrap footer-grid">' +
          '<div>' + brandHTML() +
            '<p style="font-size:13.5px;color:#9FB2A7;margin-top:14px;max-width:34ch">A nine-month, field-grounded online programme equipping a new generation to study, protect and restore biodiversity.</p>' +
            '<p style="font-size:12.5px;color:#8FA398;margin-top:14px">An initiative of PIGD · Kaduna, Nigeria</p>' +
          '</div>' +
          '<div><h4>Explore</h4>' +
            '<a class="f-link" href="p-landing.html#about">About the school</a>' +
            '<a class="f-link" href="p-programme.html">Programme & modules</a>' +
            '<a class="f-link" href="p-programme.html#scheme">Scheme of work</a>' +
            '<a class="f-link" href="p-news.html">News & publications</a>' +
          '</div>' +
          '<div><h4>Applicants</h4>' +
            '<a class="f-link" href="p-apply.html">Apply now</a>' +
            '<a class="f-link" href="p-track.html">Track application</a>' +
            '<a class="f-link" href="p-login.html">Student login</a>' +
            '<a class="f-link" href="p-verify.html">Verify a certificate</a>' +
          '</div>' +
          '<div><h4>Contact</h4>' +
            '<p style="font-size:13.5px;color:#A9BBB0">sob@pigd.org<br>+234 800 000 0000<br>Kaduna, Nigeria</p>' +
            '<p style="font-size:12.5px;color:#8FA398;margin-top:12px">Mon–Fri · 9:00–17:00 WAT</p>' +
          '</div>' +
        '</div>' +
        '<div class="wrap footer-bottom">' +
          '<span>© 2026 PIGD. School of Biodiversity. All rights reserved.</span>' +
          '<span style="display:flex;gap:18px"><a href="#">Privacy</a><a href="#">Data protection</a><a href="#">Accessibility</a></span>' +
        '</div>' +
      '</footer>'
    );
    body.appendChild(footer);
  }

  /* ---------------- dashboard shell ---------------- */
  var PROFILE = {
    student: { name: 'Amina Yusuf', meta: 'SOB/C2026/014', initials: 'AY', roleLabel: 'Student' },
    admin: { name: 'Adaeze Obi', meta: 'Administrator', initials: 'AO', roleLabel: 'Admin' }
  };
  var COHORT = body.getAttribute('data-cohort') ||
    (role === 'student' ? 'C2026 · Active' : 'C2027 · Applications open');
  var NAVS = {
    student: [
      { group: 'Learning', items: [
        { id: 'overview', label: 'Overview', icon: 'layout-dashboard' },
        { id: 'modules', label: 'Modules & materials', icon: 'book-open' },
        { id: 'assignments', label: 'Assignments', icon: 'file-text', count: '2' }
      ]},
      { group: 'Schedule', items: [
        { id: 'calendar', label: 'Calendar & live classes', icon: 'calendar-days' },
        { id: 'attendance', label: 'Attendance', icon: 'user-check' }
      ]},
      { group: 'Progress', items: [
        { id: 'assessments', label: 'Assessments', icon: 'clipboard-check', count: '1' },
        { id: 'results', label: 'Results & record', icon: 'graduation-cap' }
      ]},
      { group: 'Account', items: [
        { id: 'profile', label: 'My profile', icon: 'user-round' }
      ]}
    ],
    admin: [
      { group: 'Programme', items: [
        { id: 'overview', label: 'Overview', icon: 'layout-dashboard' },
        { id: 'applications', label: 'Applications', icon: 'inbox', count: '12' },
        { id: 'students', label: 'Students', icon: 'users' },
        { id: 'modules', label: 'Modules', icon: 'book-open' }
      ]},
      { group: 'Academic', items: [
        { id: 'calendar', label: 'Calendar & sessions', icon: 'calendar-days' },
        { id: 'attendance', label: 'Attendance', icon: 'user-check' },
        { id: 'assessments', label: 'Assessments', icon: 'clipboard-check' },
        { id: 'results', label: 'Results', icon: 'bar-chart-3' },
        { id: 'graduation', label: 'Graduation & certificates', icon: 'award' }
      ]},
      { group: 'Communications', items: [
        { id: 'emails', label: 'Emails & reminders', icon: 'mail' },
        { id: 'news', label: 'News & publications', icon: 'newspaper' }
      ]},
      { group: 'System', items: [
        { id: 'settings', label: 'Settings', icon: 'settings' },
        { id: 'activity', label: 'Activity log', icon: 'history' }
      ]}
    ]
  };

  function buildNav(roleKey) {
    var groups = NAVS[roleKey];
    var activeLabel = 'Overview';
    var html = groups.map(function (g) {
      var links = g.items.map(function (it) {
        var isActive = it.id === active;
        if (isActive) activeLabel = it.label;
        return '<a class="side-link' + (isActive ? ' active' : '') + '" href="' + roleKey.charAt(0) + '-' + it.id + '.html"' +
          (isActive ? ' aria-current="page"' : '') + '>' + icon(it.icon) + '<span class="truncate">' + it.label + '</span>' +
          (it.count ? '<span class="count">' + it.count + '</span>' : '') + '</a>';
      }).join('');
      return '<div class="side-group">' + g.group + '</div>' + links;
    }).join('');
    return { html: html, activeLabel: activeLabel };
  }

  if (role) {
    var profile = PROFILE[role];
    var navData = buildNav(role);
    var page = d.getElementById('page');
    var shell = el(
      '<div class="app" id="app">' +
        '<aside class="sidebar" aria-label="Primary">' +
          '<div class="side-brand">' + brandHTML() + '</div>' +
          '<div class="cohort-chip"><span class="dot"></span> ' + COHORT + ' ' + icon('chevron-down', 'chev') + '</div>' +
          '<div class="side-scroll">' + navData.html + '</div>' +
          '<div class="side-foot">' +
            '<a class="side-wa" href="#">' + icon('message-circle') + ' WhatsApp community</a>' +
            '<div class="side-user"><span class="avatar">' + profile.initials + '</span>' +
              '<div style="min-width:0"><div class="name truncate">' + profile.name + '</div><div class="role">' + profile.meta + '</div></div>' +
              icon('log-out', 'logout') +
            '</div>' +
          '</div>' +
        '</aside>' +
        '<div class="app-main">' +
          '<div class="topbar">' +
            '<button class="icon-btn menu-toggle" id="sideToggle" aria-label="Open menu">' + icon('menu') + '</button>' +
            '<div class="crumb">' + (role === 'admin' ? 'Admin' : 'Student portal') + icon('chevron-right') + '<b>' + navData.activeLabel + '</b></div>' +
            '<div class="top-search">' + icon('search') + '<input type="search" placeholder="' + (role === 'admin' ? 'Search students, applications…' : 'Search modules, classes…') + '" aria-label="Search"></div>' +
            '<button class="icon-btn" aria-label="Notifications">' + icon('bell') + '<span class="dot-badge"></span></button>' +
            '<button class="icon-btn" aria-label="Help">' + icon('circle-help') + '</button>' +
            '<div class="top-user"><span class="avatar">' + profile.initials + '</span>' +
              '<div class="who"><div class="name">' + profile.name + '</div><div class="role">' + profile.roleLabel + '</div></div>' +
              icon('chevron-down') +
            '</div>' +
          '</div>' +
          '<div class="app-content" id="app-content"></div>' +
        '</div>' +
      '</div>'
    );
    body.insertBefore(shell, body.firstChild);
    d.getElementById('app-content').appendChild(page);

    var toggle = shell.querySelector('#sideToggle');
    toggle.addEventListener('click', function () {
      shell.classList.toggle('side-open');
    });
    // close drawer when clicking outside (mobile)
    d.addEventListener('click', function (e) {
      if (window.innerWidth < 1024 && shell.classList.contains('side-open') &&
          !e.target.closest('.sidebar') && !e.target.closest('#sideToggle')) {
        shell.classList.remove('side-open');
      }
    });
  }

  /* ---------------- countdowns ---------------- */
  var deadline = '2026-12-24T23:59:00+01:00';
  function renderCountdowns() {
    var nodes = d.querySelectorAll('[data-countdown]');
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      var target = new Date(node.getAttribute('data-countdown') || deadline).getTime();
      var diff = Math.max(0, target - Date.now());
      var days = Math.floor(diff / 86400000); diff -= days * 86400000;
      var hrs = Math.floor(diff / 3600000); diff -= hrs * 3600000;
      var mins = Math.floor(diff / 60000); diff -= mins * 60000;
      var secs = Math.floor(diff / 1000);
      var compact = node.getAttribute('data-format') === 'compact';
      function pad(n) { return String(n).padStart(2, '0'); }
      if (compact) {
        node.innerHTML = '<span class="cd-block"><b>' + days + '</b><small>d</small></span>' +
          '<span class="cd-block"><b>' + pad(hrs) + '</b><small>h</small></span>' +
          '<span class="cd-block"><b>' + pad(mins) + '</b><small>m</small></span>';
      } else {
        node.innerHTML = '<span class="cd-block"><b>' + days + '</b><small>days</small></span>' +
          '<span class="cd-block"><b>' + pad(hrs) + '</b><small>hrs</small></span>' +
          '<span class="cd-block"><b>' + pad(mins) + '</b><small>min</small></span>' +
          '<span class="cd-block"><b>' + pad(secs) + '</b><small>sec</small></span>';
      }
    }
  }
  renderCountdowns();
  setInterval(renderCountdowns, 1000);

  if (window.lucide) {
    window.lucide.createIcons();
  }
})();
