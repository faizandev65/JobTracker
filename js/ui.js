/**
 * ui.js
 * Handles all DOM rendering, view switching, mobile sidebar drawer, modal visibility,
 * form error display, theme updates, and toast notifications for JobTracker.
 * Keeping UI logic separate from storage and event wiring makes the code easier to maintain.
 */

const TrackrUI = (() => {
  // Tailwind class mappings for each application status badge
  const STATUS_BADGE_CLASSES = {
    Applied:
      'bg-blue-50 text-blue-700 ring-blue-600/20 dark:bg-blue-500/15 dark:text-blue-300 dark:ring-blue-400/30',
    Interview:
      'bg-amber-50 text-amber-800 ring-amber-600/25 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/30',
    Offer:
      'bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/30',
    Rejected:
      'bg-rose-50 text-rose-700 ring-rose-600/20 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/30'
  };

  const KANBAN_STATUSES = [
    { name: 'Applied', slug: 'applied', description: 'Applications sent' },
    { name: 'Interview', slug: 'interview', description: 'Conversations in progress' },
    { name: 'Offer', slug: 'offer', description: 'Offers received' },
    { name: 'Rejected', slug: 'rejected', description: 'Closed applications' }
  ];

  const EVENT_TYPE_META = {
    interview: { label: 'Interview', slug: 'interview' },
    'follow-up': { label: 'Follow-up', slug: 'follow-up' }
  };

  // Metadata displayed in the sticky top navbar for each sidebar view
  const VIEW_META = {
    dashboard: {
      title: 'Dashboard',
      subtitle: 'JobTracker job search pipeline & application overview'
    },
    applications: {
      title: 'Applications',
      subtitle: 'Search, filter, sort, and manage all your job applications'
    },
    kanban: {
      title: 'Kanban Board',
      subtitle: 'Visual pipeline view across application stages'
    },
    calendar: {
      title: 'Calendar & Reminders',
      subtitle: 'Upcoming interviews and follow-up schedule'
    },
    analytics: {
      title: 'Analytics',
      subtitle: 'Application trends, pipeline conversion, and monthly performance'
    },
    settings: {
      title: 'Settings',
      subtitle: 'Customize appearance and manage local data backups'
    }
  };

  const NAV_ACTIVE_CLASSES = [
    'bg-indigo-50',
    'text-indigo-700',
    'dark:bg-indigo-500/15',
    'dark:text-indigo-300'
  ];
  const NAV_INACTIVE_CLASSES = [
    'text-slate-600',
    'hover:bg-slate-100',
    'hover:text-slate-900',
    'dark:text-slate-300',
    'dark:hover:bg-slate-800',
    'dark:hover:text-white'
  ];

  /**
   * Escapes special HTML characters in user-supplied strings.
   * WHY: Prevents Cross-Site Scripting (XSS) attacks when rendering text via template literals.
   */
  function escapeHtml(value) {
    if (value === null || value === undefined) {
      return '';
    }
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Validates that a URL uses a safe http:// or https:// protocol.
   * WHY: Blocks unsafe protocols like "javascript:" from being injected into clickable links.
   */
  function getSafeUrl(rawUrl) {
    if (!rawUrl || !rawUrl.trim()) {
      return null;
    }
    try {
      const parsed = new URL(rawUrl.trim());
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.href;
      }
      return null;
    } catch (error) {
      return null;
    }
  }

  /**
   * Formats an ISO date string (YYYY-MM-DD) into a readable label like "Dec 5, 2026".
   * Parses year, month, and day directly to avoid local timezone off-by-one shifts.
   */
  function formatDate(dateString) {
    if (!dateString) {
      return 'Not set';
    }
    const parts = dateString.split('-');
    if (parts.length !== 3) {
      return escapeHtml(dateString);
    }
    const year = Number(parts[0]);
    const monthIndex = Number(parts[1]) - 1;
    const day = Number(parts[2]);
    const date = new Date(year, monthIndex, day);

    if (Number.isNaN(date.getTime())) {
      return escapeHtml(dateString);
    }

    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  }

  function toLocalISODate(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function isValidCalendarDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return false;
    }
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(0);
    date.setFullYear(year, month - 1, day);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
  }

  function getCalendarEvents(jobs) {
    return jobs.flatMap((job) =>
      (Array.isArray(job.events) ? job.events : [])
        .filter((event) => EVENT_TYPE_META[event.type] && isValidCalendarDate(event.date))
        .map((event) => ({ ...event, jobId: job.id, job }))
    );
  }

  function sortCalendarEvents(events) {
    return [...events].sort(
      (a, b) => a.date.localeCompare(b.date) || a.job.company.localeCompare(b.job.company)
    );
  }

  function getNextEventForJob(job) {
    const today = toLocalISODate(new Date());
    const events = (Array.isArray(job.events) ? job.events : [])
      .filter((event) => EVENT_TYPE_META[event.type] && isValidCalendarDate(event.date) && event.date >= today)
      .map((event) => ({ ...event, jobId: job.id, job }));
    return sortCalendarEvents(events)[0] || null;
  }

  function createJobNextEventButton(job) {
    const event = getNextEventForJob(job);
    if (!event) {
      return '';
    }

    const meta = EVENT_TYPE_META[event.type];
    const summary = event.title || meta.label;
    const accessibleLabel = `Open ${meta.label.toLowerCase()} reminder for ${job.role} at ${job.company}, ${formatDate(event.date)}`;
    return `
      <button
        type="button"
        class="job-next-event job-next-event--${meta.slug}"
        data-calendar-event
        data-job-id="${escapeHtml(job.id)}"
        data-event-id="${escapeHtml(event.id)}"
        data-event-type="${event.type}"
        aria-label="${escapeHtml(accessibleLabel)}"
      >
        <span class="job-next-event__dot" aria-hidden="true"></span>
        <span class="job-next-event__type">${meta.label}</span>
        <span class="job-next-event__title">${escapeHtml(summary)}</span>
        <span class="job-next-event__date">${formatDate(event.date)}</span>
      </button>
    `;
  }

  function createUpcomingReminderHtml(event) {
    const meta = EVENT_TYPE_META[event.type];
    const safeJobId = escapeHtml(event.jobId);
    const safeEventId = escapeHtml(event.id);
    const safeCompany = escapeHtml(event.job.company);
    const safeRole = escapeHtml(event.job.role);
    const eventTitle = event.title ? escapeHtml(event.title) : safeCompany;
    const safeDate = formatDate(event.date);
    const accessibleLabel = `${meta.label}: ${event.title || event.job.company} at ${event.job.role}, ${safeDate}`;

    return `
      <button
        type="button"
        class="upcoming-reminder upcoming-reminder--${meta.slug}"
        data-calendar-event
        data-job-id="${safeJobId}"
        data-event-id="${safeEventId}"
        data-event-type="${event.type}"
        aria-label="${escapeHtml(accessibleLabel)}"
      >
        <span class="upcoming-reminder__date">${safeDate}</span>
        <span class="upcoming-reminder__main">
          <span class="upcoming-reminder__type">${meta.label}</span>
          <strong>${eventTitle}</strong>
          <span class="upcoming-reminder__application">${safeCompany} · ${safeRole}</span>
        </span>
        <span class="upcoming-reminder__arrow" aria-hidden="true">›</span>
      </button>
    `;
  }

  function getUpcomingEvents(jobs) {
    const today = toLocalISODate(new Date());
    return sortCalendarEvents(getCalendarEvents(jobs).filter((event) => event.date >= today));
  }

  function renderUpcomingEvents(jobs) {
    const list = document.getElementById('dashboard-reminders-list');
    if (!list) {
      return;
    }

    const upcoming = getUpcomingEvents(jobs).slice(0, 4);
    list.innerHTML = upcoming.length
      ? upcoming.map(createUpcomingReminderHtml).join('')
      : '<div class="reminder-empty"><span class="reminder-empty__icon" aria-hidden="true">✦</span><div><strong>No upcoming reminders</strong><p>Add an interview or follow-up to keep your next step close.</p></div></div>';
  }

  function renderCalendar(jobs, displayedMonth) {
    const grid = document.getElementById('calendar-grid');
    const monthLabel = document.getElementById('calendar-month-label');
    const upcomingList = document.getElementById('calendar-upcoming-list');
    if (!grid || !monthLabel || !upcomingList) {
      return;
    }

    const month = new Date(displayedMonth.getFullYear(), displayedMonth.getMonth(), 1);
    const year = month.getFullYear();
    const monthIndex = month.getMonth();
    const today = toLocalISODate(new Date());
    const events = sortCalendarEvents(getCalendarEvents(jobs));
    const firstOfMonth = new Date(year, monthIndex, 1);
    const gridStart = new Date(year, monthIndex, 1 - firstOfMonth.getDay());

    monthLabel.textContent = month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    grid.innerHTML = Array.from({ length: 42 }, (_, index) => {
      const date = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + index);
      const dateISO = toLocalISODate(date);
      const isOutsideMonth = date.getMonth() !== monthIndex;
      const isToday = dateISO === today;
      const dayEvents = events.filter((event) => event.date === dateISO);
      const dayClass = [
        'calendar-day',
        isOutsideMonth ? 'is-outside-month' : '',
        isToday ? 'is-today' : ''
      ].filter(Boolean).join(' ');
      const dateLabel = date.toLocaleDateString('en-US', {
        weekday: 'long', month: 'long', day: 'numeric', year: 'numeric'
      });
      const eventButtons = dayEvents.map((event) => {
        const meta = EVENT_TYPE_META[event.type];
        const label = event.title || event.job.company;
        const accessibleLabel = `${meta.label}: ${label} at ${event.job.company}, ${formatDate(dateISO)}`;
        return `
          <button
            type="button"
            class="calendar-event-chip calendar-event-chip--${meta.slug}"
            data-calendar-event
            data-job-id="${escapeHtml(event.jobId)}"
            data-event-id="${escapeHtml(event.id)}"
            data-event-type="${event.type}"
            aria-label="${escapeHtml(accessibleLabel)}"
            title="${escapeHtml(accessibleLabel)}"
          >
            <span class="calendar-event-chip__dot" aria-hidden="true"></span>
            <span>${escapeHtml(label)}</span>
          </button>
        `;
      }).join('');

      return `
        <div class="${dayClass}" aria-label="${escapeHtml(dateLabel)}">
          <button
            type="button"
            class="calendar-day__number"
            data-calendar-date="${dateISO}"
            aria-label="Add a reminder on ${escapeHtml(dateLabel)}"
            ${isToday ? 'aria-current="date"' : ''}
          >${date.getDate()}</button>
          <div class="calendar-day__events">${eventButtons}</div>
        </div>
      `;
    }).join('');

    const upcoming = getUpcomingEvents(jobs).slice(0, 8);
    upcomingList.innerHTML = upcoming.length
      ? upcoming.map(createUpcomingReminderHtml).join('')
      : '<div class="reminder-empty reminder-empty--compact"><span class="reminder-empty__icon" aria-hidden="true">✦</span><div><strong>Nothing scheduled</strong><p>Your upcoming interviews and follow-ups will show here.</p></div></div>';
  }

  function updateCalendarEventApplicationSummary(jobs, jobId) {
    const job = jobs.find((item) => item.id === jobId);
    const company = document.getElementById('calendar-event-application-company');
    const role = document.getElementById('calendar-event-application-role');
    const meta = document.getElementById('calendar-event-application-meta');
    if (!company || !role || !meta) {
      return;
    }

    company.textContent = job ? job.company : 'Choose an application';
    role.textContent = job ? job.role : 'Your reminder will be linked to this job.';
    meta.textContent = job
      ? [job.status, job.location].filter(Boolean).join(' · ')
      : '';
  }

  function openCalendarEventModal(jobs, eventRecord = null, defaultDate = null) {
    const modal = document.getElementById('calendar-event-modal');
    const form = document.getElementById('calendar-event-form');
    const jobSelect = document.getElementById('calendar-event-job');
    const eventIdInput = document.getElementById('calendar-event-id');
    const title = document.getElementById('calendar-event-form-title');
    const saveButton = document.getElementById('save-calendar-event-btn');
    const deleteButton = document.getElementById('delete-calendar-event-btn');

    if (!modal || !form || jobs.length === 0) {
      return false;
    }

    form.reset();
    jobSelect.innerHTML = jobs.map((job) => {
      const label = `${job.company} · ${job.role}`;
      return `<option value="${escapeHtml(job.id)}">${escapeHtml(label)}</option>`;
    }).join('');

    const selectedJobId = eventRecord ? eventRecord.jobId : jobs[0].id;
    jobSelect.value = selectedJobId;
    jobSelect.disabled = Boolean(eventRecord);
    eventIdInput.value = eventRecord ? eventRecord.id : '';
    document.getElementById('calendar-event-type').value = eventRecord ? eventRecord.type : 'interview';
    document.getElementById('calendar-event-date').value = eventRecord
      ? eventRecord.date
      : (isValidCalendarDate(defaultDate) ? defaultDate : toLocalISODate(new Date()));
    document.getElementById('calendar-event-title').value = eventRecord ? eventRecord.title : '';
    document.getElementById('calendar-event-notes').value = eventRecord ? eventRecord.notes : '';
    title.textContent = eventRecord ? 'Edit reminder' : 'Schedule a reminder';
    saveButton.textContent = eventRecord ? 'Save changes' : 'Save reminder';
    deleteButton.classList.toggle('hidden', !eventRecord);
    updateCalendarEventApplicationSummary(jobs, selectedJobId);

    modal.classList.remove('hidden');
    document.body.classList.add('overflow-hidden');
    document.getElementById(eventRecord ? 'calendar-event-date' : 'calendar-event-job').focus();
    return true;
  }

  function closeCalendarEventModal() {
    const modal = document.getElementById('calendar-event-modal');
    if (modal) {
      modal.classList.add('hidden');
      document.body.classList.remove('overflow-hidden');
    }
  }

  /**
   * Switches the active SaaS workspace view and updates sidebar/topbar states.
   */
  function setActiveView(viewName) {
    const resolvedView = VIEW_META[viewName] ? viewName : 'dashboard';
    const meta = VIEW_META[resolvedView];

    const titleEl = document.getElementById('topbar-title');
    const subtitleEl = document.getElementById('topbar-subtitle');
    if (titleEl) {
      titleEl.textContent = meta.title;
    }
    if (subtitleEl) {
      subtitleEl.textContent = meta.subtitle;
    }

    // Toggle active styling and aria-current across sidebar buttons
    const navButtons = document.querySelectorAll('#sidebar-nav .nav-item[data-view]');
    navButtons.forEach((btn) => {
      const isMatch = btn.dataset.view === resolvedView;
      btn.setAttribute('aria-current', isMatch ? 'page' : 'false');
      NAV_ACTIVE_CLASSES.forEach((cls) => btn.classList.toggle(cls, isMatch));
      NAV_INACTIVE_CLASSES.forEach((cls) => btn.classList.toggle(cls, !isMatch));
    });

    // Show only the sections belonging to the active view
    const statsSection = document.getElementById('stats-section');
    const remindersSection = document.getElementById('dashboard-reminders-section');
    const appsSection = document.getElementById('applications-section');
    const kanbanView = document.getElementById('view-kanban');
    const calendarView = document.getElementById('view-calendar');
    const analyticsView = document.getElementById('view-analytics');
    const settingsView = document.getElementById('view-settings');

    if (statsSection) {
      statsSection.classList.toggle('hidden', resolvedView !== 'dashboard');
    }
    if (remindersSection) {
      remindersSection.classList.toggle('hidden', resolvedView !== 'dashboard');
    }
    if (appsSection) {
      appsSection.classList.toggle(
        'hidden',
        resolvedView !== 'dashboard' && resolvedView !== 'applications'
      );
    }
    if (kanbanView) {
      kanbanView.classList.toggle('hidden', resolvedView !== 'kanban');
    }
    if (calendarView) {
      calendarView.classList.toggle('hidden', resolvedView !== 'calendar');
    }
    if (analyticsView) {
      analyticsView.classList.toggle('hidden', resolvedView !== 'analytics');
    }
    if (settingsView) {
      settingsView.classList.toggle('hidden', resolvedView !== 'settings');
    }
  }

  /**
   * Opens the slide-over sidebar drawer on mobile and tablet viewports.
   */
  function openMobileSidebar() {
    const sidebar = document.getElementById('sidebar');
    const backdrop = document.getElementById('sidebar-backdrop');
    const menuBtn = document.getElementById('mobile-menu-btn');

    if (sidebar) {
      sidebar.classList.remove('-translate-x-full');
    }
    if (backdrop) {
      backdrop.classList.remove('hidden');
    }
    if (menuBtn) {
      menuBtn.setAttribute('aria-expanded', 'true');
    }
    document.body.classList.add('overflow-hidden', 'lg:overflow-auto');
  }

  /**
   * Closes the slide-over sidebar drawer on mobile and tablet viewports.
   */
  function closeMobileSidebar() {
    const sidebar = document.getElementById('sidebar');
    const backdrop = document.getElementById('sidebar-backdrop');
    const menuBtn = document.getElementById('mobile-menu-btn');

    if (sidebar) {
      sidebar.classList.add('-translate-x-full');
    }
    if (backdrop) {
      backdrop.classList.add('hidden');
    }
    if (menuBtn) {
      menuBtn.setAttribute('aria-expanded', 'false');
    }
    document.body.classList.remove('overflow-hidden', 'lg:overflow-auto');
  }

  /**
   * Computes and updates the 5 dashboard statistic cards and sidebar count badge.
   * Uses Array.prototype.filter instead of manual loops for clarity.
   */
  function renderStats(jobs) {
    const total = jobs.length;
    const interviews = jobs.filter((job) => job.status === 'Interview').length;
    const offers = jobs.filter((job) => job.status === 'Offer').length;
    const rejected = jobs.filter((job) => job.status === 'Rejected').length;

    // Success Rate (%) = offers / total * 100 (formatted cleanly without trailing ".0")
    const successRateValue =
      total === 0 ? '0%' : `${((offers / total) * 100).toFixed(1).replace(/\.0$/, '')}%`;

    document.getElementById('stat-total').textContent = total;
    document.getElementById('stat-interviews').textContent = interviews;
    document.getElementById('stat-offers').textContent = offers;
    document.getElementById('stat-rejected').textContent = rejected;
    document.getElementById('stat-success-rate').textContent = successRateValue;

    const navBadge = document.getElementById('nav-jobs-badge');
    if (navBadge) {
      navBadge.textContent = total;
    }
  }

  const ANALYTICS_STATUSES = ['Applied', 'Interview', 'Offer', 'Rejected'];
  const ANALYTICS_COLORS = { Applied: '#7185f5', Interview: '#e8aa48', Offer: '#32b785', Rejected: '#e46c82' };

  function isoLocal(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  function isValidISODate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
    const date = new Date(`${value}T00:00:00`);
    return Number.isFinite(date.getTime()) && isoLocal(date) === value;
  }

  function getAnalyticsBounds(jobs, range = {}) {
    const today = isoLocal(new Date());
    const dated = jobs.map((job) => job.dateApplied).filter(isValidISODate).sort();
    let from = range.from;
    const to = isValidISODate(range.to) ? range.to : today;
    if (range.preset === 'all') from = dated[0] || to;
    else if (!isValidISODate(from)) {
      const days = Math.max(1, Number(range.preset) || 90);
      const start = new Date(`${to}T00:00:00`);
      start.setDate(start.getDate() - (days - 1));
      from = isoLocal(start);
    }
    return { from, to };
  }

  function calculateAnalytics(jobs, range = {}) {
    const all = Array.isArray(jobs) ? jobs : [];
    const bounds = getAnalyticsBounds(all, range);
    const inRange = all.filter((job) => {
      if (!isValidISODate(job.dateApplied)) return range.preset === 'all';
      return job.dateApplied >= bounds.from && job.dateApplied <= bounds.to;
    });
    const counts = Object.fromEntries(ANALYTICS_STATUSES.map((status) => [status, 0]));
    inRange.forEach((job) => { if (counts[job.status] !== undefined) counts[job.status] += 1; });
    const total = inRange.length;
    const interviewProgress = counts.Interview + counts.Offer;
    const rate = (n) => total ? Math.round((n / total) * 1000) / 10 : 0;
    const datedJobs = inRange.filter((job) => isValidISODate(job.dateApplied));
    const months = new Map();
    datedJobs.forEach((job) => {
      const key = job.dateApplied.slice(0, 7);
      if (!months.has(key)) months.set(key, { month: key, total: 0, Applied: 0, Interview: 0, Offer: 0, Rejected: 0 });
      const row = months.get(key);
      row.total += 1;
      if (row[job.status] !== undefined) row[job.status] += 1;
    });

    const startDate = new Date(`${bounds.from}T00:00:00`);
    const endDate = new Date(`${bounds.to}T00:00:00`);
    const weekly = [];
    if (Number.isFinite(startDate.getTime()) && Number.isFinite(endDate.getTime()) && startDate <= endDate) {
      const first = new Date(startDate);
      first.setDate(first.getDate() - first.getDay());
      const lastWeek = new Date(endDate);
      lastWeek.setDate(lastWeek.getDate() - lastWeek.getDay());
      while (first <= lastWeek) {
        weekly.push({ start: isoLocal(first), count: 0 });
        first.setDate(first.getDate() + 7);
      }
    }
    const visibleWeeks = weekly.slice(-12);
    datedJobs.forEach((job) => {
      const date = new Date(`${job.dateApplied}T00:00:00`);
      const weekStart = new Date(date);
      weekStart.setDate(weekStart.getDate() - weekStart.getDay());
      const bin = visibleWeeks.find((item) => item.start === isoLocal(weekStart));
      if (bin) bin.count += 1;
    });
    const monthKeys = [];
    if (Number.isFinite(startDate.getTime()) && Number.isFinite(endDate.getTime()) && startDate <= endDate) {
      const cursor = new Date(startDate.getFullYear(), startDate.getMonth(), 1);
      const lastMonth = new Date(endDate.getFullYear(), endDate.getMonth(), 1);
      while (cursor <= lastMonth) {
        monthKeys.push(`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`);
        cursor.setMonth(cursor.getMonth() + 1);
      }
    }
    const monthly = monthKeys.slice(-12).map((key) => months.get(key) || { month: key, total: 0, Applied: 0, Interview: 0, Offer: 0, Rejected: 0 });
    return { bounds, jobs: inRange, total, counts, interviewProgress, interviewRate: rate(interviewProgress), offerRate: rate(counts.Offer), weekly: visibleWeeks, monthly, performance: monthly.slice().reverse() };
  }

  function renderAnalytics(jobs, range) {
    const data = calculateAnalytics(jobs, range);
    const kpis = document.getElementById('analytics-kpis');
    if (!kpis) return data;
    const preset = document.getElementById('analytics-range-preset');
    const customRange = document.getElementById('analytics-custom-range');
    if (preset && preset.value !== (range.preset || '90')) preset.value = range.preset || '90';
    if (customRange) customRange.classList.toggle('hidden', range.preset !== 'custom');
    if (range.preset === 'custom') {
      const fromInput = document.getElementById('analytics-date-from');
      const toInput = document.getElementById('analytics-date-to');
      if (fromInput && !fromInput.value) fromInput.value = data.bounds.from;
      if (toInput && !toInput.value) toInput.value = data.bounds.to;
    } else {
      const fromInput = document.getElementById('analytics-date-from');
      const toInput = document.getElementById('analytics-date-to');
      if (fromInput) fromInput.value = data.bounds.from;
      if (toInput) toInput.value = data.bounds.to;
    }
    const cards = [
      ['Applications', data.total, 'In selected date range', 'indigo'],
      ['Interviews', data.counts.Interview, `${data.interviewProgress} reached interview or offer`, 'amber'],
      ['Offers', data.counts.Offer, `${data.counts.Offer} of ${data.total} applications`, 'green'],
      ['Rejections', data.counts.Rejected, 'Current status', 'rose'],
      ['Interview conversion', `${data.interviewRate}%`, `${data.interviewProgress} of ${data.total} applications`, 'violet'],
      ['Offer conversion', `${data.offerRate}%`, `${data.counts.Offer} of ${data.total} applications`, 'teal']
    ];
    kpis.innerHTML = cards.map(([label, value, detail, tone]) => `<article class="analytics-kpi analytics-kpi--${tone}"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong><small>${escapeHtml(detail)}</small></article>`).join('');

    const statusEl = document.getElementById('analytics-status-chart');
    const nonzero = ANALYTICS_STATUSES.filter((status) => data.counts[status] > 0);
    if (data.total === 0) {
      const empty = '<div class="analytics-empty"><span aria-hidden="true">◌</span><strong>No applications in this range</strong><small>Add applications or expand the date range to see analytics.</small></div>';
      statusEl.innerHTML = empty;
      document.getElementById('analytics-weekly-chart').innerHTML = empty;
      document.getElementById('analytics-monthly-chart').innerHTML = empty;
      document.getElementById('analytics-performance').innerHTML = empty;
      return data;
    }
    let offset = 0;
    const segments = nonzero.map((status) => {
      const percent = data.counts[status] / data.total * 100;
      const segment = `<circle class="analytics-donut-segment" cx="60" cy="60" r="46" fill="none" stroke="${ANALYTICS_COLORS[status]}" stroke-width="14" stroke-dasharray="${percent} ${100 - percent}" stroke-dashoffset="-${offset}" pathLength="100"/>`;
      offset += percent;
      return segment;
    }).join('');
    statusEl.innerHTML = `<div class="analytics-donut-wrap"><svg viewBox="0 0 120 120" role="img" aria-label="Application status distribution">${segments}<text x="60" y="56" text-anchor="middle" class="analytics-donut-total">${data.total}</text><text x="60" y="72" text-anchor="middle" class="analytics-donut-label">TOTAL</text></svg></div><ul class="analytics-legend">${ANALYTICS_STATUSES.map((status) => `<li><span><i style="--legend-color:${ANALYTICS_COLORS[status]}"></i>${status}</span><strong>${data.counts[status]} <small>${Math.round(data.counts[status] / data.total * 100)}%</small></strong></li>`).join('')}</ul>`;

    if (data.jobs.every((job) => !isValidISODate(job.dateApplied))) {
      const noDates = '<div class="analytics-empty"><strong>Submission dates unavailable</strong><small>These saved applications still count toward totals, but need a valid application date to appear in trend charts.</small></div>';
      document.getElementById('analytics-weekly-chart').innerHTML = noDates;
      document.getElementById('analytics-monthly-chart').innerHTML = noDates;
      document.getElementById('analytics-performance').innerHTML = noDates;
      return data;
    }

    const weekData = data.weekly;
    const width = 620; const height = 220; const padX = 32; const padY = 22;
    const maxWeek = Math.max(1, ...weekData.map((item) => item.count));
    const points = weekData.map((item, index) => {
      const x = weekData.length < 2 ? width / 2 : padX + index * (width - padX * 2) / (weekData.length - 1);
      const y = height - padY - item.count / maxWeek * (height - padY * 2);
      return { ...item, x, y };
    });
    const labels = points.filter((_, index) => index === 0 || index === points.length - 1 || index % Math.ceil(points.length / 4) === 0);
    document.getElementById('analytics-weekly-chart').innerHTML = `<svg class="analytics-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Weekly application trend"><defs><linearGradient id="analytics-area" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#7169e8" stop-opacity=".25"/><stop offset="1" stop-color="#7169e8" stop-opacity="0"/></linearGradient></defs>${[0,1,2,3].map((line)=>`<line class="analytics-gridline" x1="${padX}" x2="${width-padX}" y1="${padY+line*(height-padY*2)/3}" y2="${padY+line*(height-padY*2)/3}"/>`).join('')}<polygon points="${points.map((p)=>`${p.x},${p.y}`).join(' ')} ${points.length ? `${points[points.length-1].x},${height-padY} ${points[0].x},${height-padY}` : ''}" fill="url(#analytics-area)"/><polyline points="${points.map((p)=>`${p.x},${p.y}`).join(' ')}" fill="none" stroke="#7169e8" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>${points.map((p)=>`<circle cx="${p.x}" cy="${p.y}" r="4" fill="#7169e8"><title>${p.start}: ${p.count} applications</title></circle>`).join('')}${labels.map((p)=>`<text class="analytics-axis-label" x="${p.x}" y="${height-3}" text-anchor="middle">${escapeHtml(p.start.slice(5))}</text>`).join('')}</svg>`;

    const monthData = data.monthly;
    const barWidth = Math.max(12, Math.min(34, 420 / Math.max(monthData.length, 1)));
    const barGap = (width - padX * 2 - barWidth * monthData.length) / Math.max(monthData.length, 1);
    const maxMonth = Math.max(1, ...monthData.map((item) => item.total));
    document.getElementById('analytics-monthly-chart').innerHTML = `<svg class="analytics-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Monthly applications">${[0,1,2,3].map((line)=>`<line class="analytics-gridline" x1="${padX}" x2="${width-padX}" y1="${padY+line*(height-padY*2)/3}" y2="${padY+line*(height-padY*2)/3}"/>`).join('')}${monthData.map((item,index)=>{const x=padX+index*(barWidth+barGap);const barHeight=item.total/maxMonth*(height-padY*2);return `<rect class="analytics-bar" x="${x}" y="${height-padY-barHeight}" width="${barWidth}" height="${barHeight}" rx="5"><title>${item.month}: ${item.total} applications</title></rect>${monthData.length<=6||index%2===0||index===monthData.length-1?`<text class="analytics-axis-label" x="${x+barWidth/2}" y="${height-3}" text-anchor="middle">${escapeHtml(item.month.slice(2))}</text>`:''}`;}).join('')}</svg>`;
    document.getElementById('analytics-performance').innerHTML = `<table class="analytics-table"><thead><tr><th>Month</th><th>Total</th><th>Applied</th><th>Interview</th><th>Offer</th><th>Rejected</th></tr></thead><tbody>${data.performance.map((row)=>`<tr><th>${new Intl.DateTimeFormat(undefined,{month:'short',year:'numeric'}).format(new Date(`${row.month}-01T00:00:00`))}</th><td>${row.total}</td><td>${row.Applied}</td><td>${row.Interview}</td><td>${row.Offer}</td><td>${row.Rejected}</td></tr>`).join('')}</tbody></table>`;
    return data;
  }

  /**
   * Updates the subtle count text showing how many applications match the current filters.
   */
  function renderResultsCount(visibleCount, totalCount) {
    const countEl = document.getElementById('results-count');
    if (!countEl) {
      return;
    }

    if (totalCount === 0) {
      countEl.textContent = '0 applications logged';
      return;
    }

    if (visibleCount === totalCount) {
      const label = totalCount === 1 ? 'application' : 'applications';
      countEl.textContent = `Showing all ${totalCount} ${label}`;
      return;
    }

    countEl.textContent = `Showing ${visibleCount} of ${totalCount} applications`;
  }

  /**
   * Builds the HTML markup for a single job application card using Lucide icons.
   * Every dynamic user value is escaped via escapeHtml() before insertion.
   */
  function createJobCardHtml(job) {
    const safeId = escapeHtml(job.id);
    const safeCompany = escapeHtml(job.company);
    const safeRole = escapeHtml(job.role);
    const safeLocation = job.location ? escapeHtml(job.location) : 'Not specified';
    const safeSalary = job.salary ? escapeHtml(job.salary) : 'Not disclosed';
    const safeDate = formatDate(job.dateApplied);
    const safeNotes = job.notes ? escapeHtml(job.notes) : '';
    const safeUrl = getSafeUrl(job.link);
    const badgeClasses = STATUS_BADGE_CLASSES[job.status] || STATUS_BADGE_CLASSES.Applied;
    const safeStatus = escapeHtml(job.status);
    const nextEventHtml = createJobNextEventButton(job);

    const linkHtml = safeUrl
      ? `<a
          href="${escapeHtml(safeUrl)}"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300 underline-offset-2 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded"
        >
          <span>View Job Posting</span>
          <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 3h6v6" />
            <path d="M10 14 21 3" />
            <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
          </svg>
        </a>`
      : `<span class="text-sm text-slate-400 dark:text-slate-500">No job link added</span>`;

    const notesHtml = safeNotes
      ? `<p class="mt-3 text-sm text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-950/70 border border-slate-100 dark:border-slate-800 rounded-xl p-3 line-clamp-3 leading-relaxed">${safeNotes}</p>`
      : `<p class="mt-3 text-sm italic text-slate-400 dark:text-slate-500 bg-slate-50/70 dark:bg-slate-950/40 border border-slate-100 dark:border-slate-800/80 rounded-xl p-3">No notes added yet.</p>`;

    return `
      <article
        class="group bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:shadow-md hover:border-indigo-200 dark:hover:border-indigo-500/40 transition-all duration-200 flex flex-col justify-between"
        data-job-id="${safeId}"
      >
        <div>
          <!-- Card Header: Company, Role & Colored Status Badge -->
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <p class="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 truncate">
                ${safeCompany}
              </p>
              <h3 class="mt-1 text-lg font-semibold text-slate-900 dark:text-white leading-snug break-words">
                ${safeRole}
              </h3>
            </div>
            <span class="shrink-0 inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ring-1 ring-inset ${badgeClasses}">
              ${safeStatus}
            </span>
          </div>

          <!-- Job Metadata Details -->
          <dl class="mt-4 space-y-2 text-sm text-slate-600 dark:text-slate-300">
            <div class="flex items-center gap-2">
              <dt class="sr-only">Location</dt>
              <!-- Lucide: map-pin -->
              <svg class="w-4 h-4 text-slate-400 shrink-0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
                <circle cx="12" cy="10" r="3" />
              </svg>
              <dd class="truncate">${safeLocation}</dd>
            </div>

            <div class="flex items-center gap-2">
              <dt class="sr-only">Salary</dt>
              <!-- Lucide: circle-dollar-sign -->
              <svg class="w-4 h-4 text-slate-400 shrink-0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="10" />
                <path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8" />
                <path d="M12 18V6" />
              </svg>
              <dd class="truncate">${safeSalary}</dd>
            </div>

            <div class="flex items-center gap-2">
              <dt class="sr-only">Date Applied</dt>
              <!-- Lucide: calendar -->
              <svg class="w-4 h-4 text-slate-400 shrink-0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M8 2v4" />
                <path d="M16 2v4" />
                <rect width="18" height="18" x="3" y="4" rx="2" />
                <path d="M3 10h18" />
              </svg>
              <dd>Applied ${safeDate}</dd>
            </div>

            <div class="flex items-center gap-2 pt-0.5">
              <dt class="sr-only">Job Link</dt>
              <!-- Lucide: link-2 -->
              <svg class="w-4 h-4 text-slate-400 shrink-0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M9 17H7A5 5 0 0 1 7 7h2" />
                <path d="M15 7h2a5 5 0 1 1 0 10h-2" />
                <line x1="8" x2="16" y1="12" y2="12" />
              </svg>
              <dd class="truncate">${linkHtml}</dd>
            </div>
          </dl>

          ${nextEventHtml}

          <!-- Notes -->
          ${notesHtml}
        </div>

        <!-- Card Footer: Edit and Delete Action Buttons (handled via event delegation) -->
        <div class="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
          <button type="button" data-action="details" data-id="${safeId}" aria-label="View details for ${safeRole} at ${safeCompany}" class="application-details-trigger">Details</button>
          <button
            type="button"
            data-action="edit"
            data-id="${safeId}"
            aria-label="Edit ${safeRole} at ${safeCompany}"
            class="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <!-- Lucide: pencil -->
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
              <path d="m15 5 4 4" />
            </svg>
            <span>Edit</span>
          </button>

          <button
            type="button"
            data-action="delete"
            data-id="${safeId}"
            aria-label="Delete ${safeRole} at ${safeCompany}"
            class="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg text-rose-600 dark:text-rose-400 bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/10 dark:hover:bg-rose-500/20 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
          >
            <!-- Lucide: trash-2 -->
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 6h18" />
              <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
              <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
              <line x1="10" x2="10" y1="11" y2="17" />
              <line x1="14" x2="14" y1="11" y2="17" />
            </svg>
            <span>Delete</span>
          </button>
        </div>
      </article>
    `;
  }

  /**
   * Renders the job cards grid or a friendly empty state when no jobs are displayed.
   */
  function renderJobs(filteredJobs, totalJobsCount) {
    const jobListEl = document.getElementById('job-list');
    const emptyStateEl = document.getElementById('empty-state');
    const emptyTitleEl = document.getElementById('empty-state-title');
    const emptyMessageEl = document.getElementById('empty-state-message');
    const emptyActionBtn = document.getElementById('empty-state-action');

    renderResultsCount(filteredJobs.length, totalJobsCount);

    if (filteredJobs.length === 0) {
      jobListEl.innerHTML = '';
      jobListEl.classList.add('hidden');
      emptyStateEl.classList.remove('hidden');

      if (totalJobsCount === 0) {
        emptyTitleEl.textContent = 'No job applications yet';
        emptyMessageEl.textContent =
          'Start organizing your job search by adding your first application.';
        emptyActionBtn.textContent = 'Add Your First Job';
        emptyActionBtn.dataset.mode = 'add';
      } else {
        emptyTitleEl.textContent = 'No matching applications found';
        emptyMessageEl.textContent =
          'Try adjusting your search query or clearing your status filter.';
        emptyActionBtn.textContent = 'Reset Search & Filters';
        emptyActionBtn.dataset.mode = 'reset';
      }
      return;
    }

    emptyStateEl.classList.add('hidden');
    jobListEl.classList.remove('hidden');

    // Use Array.prototype.map to convert each job object into an HTML card string
    jobListEl.innerHTML = filteredJobs.map(createJobCardHtml).join('');
  }

  /**
   * Builds the Kanban columns from the same application state used by the dashboard.
   * Cards stay draggable on pointer devices and include a status select for keyboard/touch use.
   */
  function renderKanban(jobs) {
    const boardEl = document.getElementById('kanban-board');
    if (!boardEl) {
      return;
    }

    const sortedJobs = [...jobs].sort(
      (a, b) => b.dateApplied.localeCompare(a.dateApplied) || a.company.localeCompare(b.company)
    );

    boardEl.innerHTML = KANBAN_STATUSES.map((status) => {
      const columnJobs = sortedJobs.filter((job) => job.status === status.name);
      const safeStatus = escapeHtml(status.name);
      const cardsHtml = columnJobs.length
        ? columnJobs.map((job) => createKanbanCardHtml(job, status)).join('')
        : '<p class="kanban-column__empty">No applications here yet</p>';

      return `
        <section
          class="kanban-column kanban-column--${status.slug}"
          data-kanban-column
          data-status="${safeStatus}"
          aria-labelledby="kanban-${status.slug}-heading"
        >
          <header class="kanban-column__header">
            <div class="kanban-column__title-row">
              <span class="kanban-column__dot" aria-hidden="true"></span>
              <h3 id="kanban-${status.slug}-heading">${safeStatus}</h3>
              <span class="kanban-column__count" aria-label="${columnJobs.length} applications">
                ${columnJobs.length}
              </span>
            </div>
            <p>${escapeHtml(status.description)}</p>
          </header>
          <div class="kanban-column__list" role="list" aria-label="${safeStatus} applications">
            ${cardsHtml}
          </div>
        </section>
      `;
    }).join('');
  }

  /** Builds a compact draggable card while escaping all application-provided text. */
  function createKanbanCardHtml(job, status) {
    const safeId = escapeHtml(job.id);
    const safeCompany = escapeHtml(job.company);
    const safeRole = escapeHtml(job.role);
    const safeLocation = job.location ? escapeHtml(job.location) : 'Location not specified';
    const safeStatus = escapeHtml(status.name);
    const safeDate = formatDate(job.dateApplied);
    const safeUrl = getSafeUrl(job.link);
    const nextEventHtml = createJobNextEventButton(job);
    const statusOptions = KANBAN_STATUSES.map(
      (option) => `<option value="${option.name}"${option.name === status.name ? ' selected' : ''}>${option.name}</option>`
    ).join('');
    const postingLink = safeUrl
      ? `<a class="kanban-card__posting" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">View posting<span aria-hidden="true">↗</span></a>`
      : '';

    return `
      <article
        class="kanban-card"
        data-kanban-job
        data-id="${safeId}"
        draggable="true"
        role="listitem"
        aria-label="${safeRole} at ${safeCompany}. Use the status menu to move this application."
      >
        <div class="kanban-card__topline">
          <span class="kanban-card__company">${safeCompany}</span>
          <span class="kanban-status-chip kanban-status-chip--${status.slug}">${safeStatus}</span>
        </div>
        <h4 class="kanban-card__role">${safeRole}</h4>
        <p class="kanban-card__location">${safeLocation}</p>
        <div class="kanban-card__details">
          <span>Applied ${safeDate}</span>
          ${postingLink}
        </div>
        ${nextEventHtml}
        <div class="kanban-card__actions">
          <button type="button" data-action="details" data-id="${safeId}" aria-label="View details for ${safeRole} at ${safeCompany}">Details</button>
          <label class="sr-only" for="kanban-status-${safeId}">Change status for ${safeRole} at ${safeCompany}</label>
          <select id="kanban-status-${safeId}" data-action="change-status" data-id="${safeId}" aria-label="Change status for ${safeRole} at ${safeCompany}">
            ${statusOptions}
          </select>
          <button type="button" data-action="edit" data-id="${safeId}" aria-label="Edit ${safeRole} at ${safeCompany}">Edit</button>
          <button type="button" data-action="delete" data-id="${safeId}" aria-label="Delete ${safeRole} at ${safeCompany}">Delete</button>
        </div>
      </article>
    `;
  }

  /**
   * Clears the inline error state for a single field when the user starts typing a correction.
   */
  function clearSingleFieldError(fieldName) {
    const input = document.getElementById(`job-${fieldName}`);
    const errorEl = document.getElementById(`error-${fieldName}`);
    if (input) {
      input.removeAttribute('aria-invalid');
      input.classList.remove('border-rose-500', 'focus:ring-rose-500');
    }
    if (errorEl) {
      errorEl.textContent = '';
      errorEl.classList.add('hidden');
    }
  }

  function formatActivityDate(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? escapeHtml(value) : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  }

  function renderApplicationDetails(job) {
    const modal = document.getElementById('application-details-modal');
    const content = document.getElementById('application-details-content');
    if (!modal || !content || !job) return;
    document.getElementById('application-details-title').textContent = `${job.role} · ${job.company}`;
    document.getElementById('application-details-edit').dataset.id = job.id;
    const field = (label, value, link = false) => {
      const safe = escapeHtml(value || '—');
      const safeUrl = link && value ? getSafeUrl(value) : null;
      return `<div class="details-field"><span>${label}</span><strong>${safeUrl ? `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">${safe}</a>` : safe}</strong></div>`;
    };
    const interviews = Array.isArray(job.interviews) ? job.interviews : [];
    const results = { Pending: 'pending', Passed: 'passed', Failed: 'failed' };
    const interviewRows = interviews.length ? interviews.slice().sort((a,b)=>(a.dateTime||'').localeCompare(b.dateTime||'')).map((round) => `
      <article class="details-interview-card">
        <div class="details-interview-card__top"><div><strong>${escapeHtml(round.roundName || 'Interview round')}</strong><span>${escapeHtml(round.type || 'Interview')}${round.dateTime ? ` · ${formatActivityDate(round.dateTime)}` : ''}</span></div><span class="details-result details-result--${results[round.result] || 'pending'}">${escapeHtml(round.result || 'Pending')}</span></div>
        ${round.feedback ? `<p>${escapeHtml(round.feedback)}</p>` : '<p class="details-muted">No feedback recorded yet.</p>'}
        <div class="details-interview-actions"><button type="button" data-interview-edit="${escapeHtml(round.id)}">Edit round</button><button type="button" data-interview-delete="${escapeHtml(round.id)}">Delete</button></div>
      </article>`).join('') : '<div class="details-empty">No interview rounds yet. Add the first one below.</div>';
    const activity = (Array.isArray(job.activity) ? job.activity : []).slice().sort((a,b)=>String(b.at).localeCompare(String(a.at)));
    const timeline = activity.length ? activity.map((item)=>`<li class="details-timeline-item details-timeline-item--${escapeHtml(item.type)}"><span class="details-timeline-dot"></span><div><strong>${escapeHtml(item.label)}</strong>${item.details ? `<p>${escapeHtml(item.details)}</p>` : ''}<time>${formatActivityDate(item.at)}</time></div></li>`).join('') : '<li class="details-empty">No activity recorded yet.</li>';
    const notesSection = job.notes ? `<div class="details-section"><h3>Application notes</h3><p class="details-notes">${escapeHtml(job.notes)}</p></div>` : '';
    content.innerHTML = `
      <div class="details-hero"><div><span class="details-status">${escapeHtml(job.status)}</span><h3>${escapeHtml(job.role)}</h3><p>${escapeHtml(job.company)} · Applied ${formatDate(job.dateApplied)}</p></div><button type="button" class="details-primary-action" data-action="edit" data-id="${escapeHtml(job.id)}">Edit application</button></div>
      <div class="details-section"><h3>Company &amp; role</h3><div class="details-fields">${field('Company location',job.companyLocation || job.location)}${field('Job source',job.jobSource)}${field('Company website',job.companyWebsite,true)}${field('Job posting',job.link,true)}${field('Job description',job.jobDescription)}</div></div>
      ${notesSection}
      <div class="details-section"><h3>Recruiter</h3><div class="details-fields">${field('Name',job.recruiterName)}${field('Email',job.recruiterEmail)}${field('Phone',job.recruiterPhone)}${field('LinkedIn',job.recruiterLinkedIn,true)}</div></div>
      <div class="details-section"><h3>Compensation &amp; availability</h3><div class="details-fields">${field('Expected salary',job.expectedSalary || job.salary)}${field('Offered salary',job.offeredSalary)}${field('Notice period',job.noticePeriod)}</div></div>
      <div class="details-section"><div class="details-section-heading"><div><h3>Interview rounds</h3><p>Schedule each stage and capture feedback.</p></div><span class="details-count">${interviews.length}</span></div><div class="details-interviews">${interviewRows}</div>
        <form id="details-interview-form" class="details-interview-form"><input type="hidden" name="interviewId" value=""/><label>Round name<input name="roundName" required maxlength="80" placeholder="e.g. Technical interview" /></label><label>Interview type<select name="type"><option>Recruiter screen</option><option>Phone</option><option>Video</option><option>Technical</option><option>Behavioral</option><option>On-site</option><option>Other</option></select></label><label>Date &amp; time<input name="dateTime" type="datetime-local" /></label><label>Result<select name="result"><option>Pending</option><option>Passed</option><option>Failed</option></select></label><label class="details-interview-form__wide">Feedback &amp; notes<textarea name="feedback" rows="3" maxlength="2000" placeholder="Interview feedback, topics, and next steps"></textarea></label><div class="details-interview-form__actions"><button type="button" data-interview-cancel class="details-secondary-action hidden">Cancel edit</button><button type="submit" class="details-primary-action">Save interview round</button></div></form>
      </div>
      <div class="details-section"><h3>Activity timeline</h3><ol class="details-timeline">${timeline}</ol></div>`;
    modal.classList.remove('hidden');
    document.body.classList.add('overflow-hidden');
  }

  function closeApplicationDetails() {
    const modal = document.getElementById('application-details-modal');
    if (modal) modal.classList.add('hidden');
    document.body.classList.remove('overflow-hidden');
  }

  /**
   * Clears inline validation messages and error borders inside the job form.
   */
  function clearFormErrors() {
    const errorFields = ['company', 'role', 'dateApplied', 'link', 'recruiterEmail', 'companyWebsite', 'recruiterLinkedIn'];
    errorFields.forEach(clearSingleFieldError);
  }

  /**
   * Displays inline validation error messages next to the corresponding form inputs.
   */
  function showFormErrors(errors) {
    clearFormErrors();
    Object.entries(errors).forEach(([fieldName, message]) => {
      const input = document.getElementById(`job-${fieldName}`);
      const errorEl = document.getElementById(`error-${fieldName}`);
      if (input) {
        input.setAttribute('aria-invalid', 'true');
        input.classList.add('border-rose-500', 'focus:ring-rose-500');
      }
      if (errorEl) {
        errorEl.textContent = message;
        errorEl.classList.remove('hidden');
      }
    });

    // Move keyboard focus to the first invalid field for accessibility
    const firstInvalidField = Object.keys(errors)[0];
    if (firstInvalidField) {
      const firstInput = document.getElementById(`job-${firstInvalidField}`);
      if (firstInput) {
        firstInput.focus();
      }
    }
  }

  /**
   * Opens the Add/Edit Job modal.
   * When jobToEdit is provided, the form is pre-filled for editing; otherwise it resets for adding.
   */
  function openJobModal(jobToEdit = null) {
    const modal = document.getElementById('job-modal');
    const titleEl = document.getElementById('job-modal-title');
    const submitBtn = document.getElementById('job-submit-btn');
    const form = document.getElementById('job-form');

    form.reset();
    clearFormErrors();

    if (jobToEdit) {
      titleEl.textContent = 'Edit Job Application';
      submitBtn.textContent = 'Save Changes';
      document.getElementById('job-id').value = jobToEdit.id;
      document.getElementById('job-company').value = jobToEdit.company;
      document.getElementById('job-role').value = jobToEdit.role;
      document.getElementById('job-location').value = jobToEdit.location;
      document.getElementById('job-salary').value = jobToEdit.salary;
      document.getElementById('job-link').value = jobToEdit.link;
      document.getElementById('job-dateApplied').value = jobToEdit.dateApplied;
      document.getElementById('job-status').value = jobToEdit.status;
      document.getElementById('job-notes').value = jobToEdit.notes;
      ['recruiterName','recruiterEmail','recruiterPhone','recruiterLinkedIn','companyWebsite','companyLocation','jobDescription','jobSource','expectedSalary','offeredSalary','noticePeriod'].forEach((key) => {
        const input = document.getElementById(`job-${key}`);
        if (input) input.value = jobToEdit[key] || '';
      });
    } else {
      titleEl.textContent = 'Add Job Application';
      submitBtn.textContent = 'Add Job';
      document.getElementById('job-id').value = '';
      // Default dateApplied to today so adding a job is faster
      document.getElementById('job-dateApplied').value = new Date().toISOString().split('T')[0];
      document.getElementById('job-status').value = 'Applied';
    }

    modal.classList.remove('hidden');
    document.body.classList.add('overflow-hidden');
    document.getElementById('job-company').focus();
  }

  /**
   * Closes the Add/Edit Job modal and restores background scrolling.
   */
  function closeJobModal() {
    const modal = document.getElementById('job-modal');
    modal.classList.add('hidden');
    document.body.classList.remove('overflow-hidden');
    clearFormErrors();
  }

  /**
   * Opens the custom Delete Confirmation modal with details about the selected job.
   */
  function openConfirmModal(job, reminderDetails = null) {
    const modal = document.getElementById('confirm-modal');
    const titleEl = document.getElementById('confirm-modal-title');
    const messageEl = document.getElementById('confirm-modal-message');
    const confirmButton = document.getElementById('confirm-delete-btn');
    if (reminderDetails) {
      const eventType = EVENT_TYPE_META[reminderDetails.type]?.label || 'reminder';
      titleEl.textContent = 'Delete reminder?';
      messageEl.textContent = `Delete the ${eventType.toLowerCase()} "${job.role}" for "${job.company}" on ${formatDate(reminderDetails.date)}? This action cannot be undone.`;
      confirmButton.textContent = 'Delete reminder';
    } else {
      titleEl.textContent = 'Delete Application?';
      messageEl.textContent = `Are you sure you want to delete "${job.role}" at "${job.company}"? This action cannot be undone.`;
      confirmButton.textContent = 'Delete';
    }
    modal.classList.remove('hidden');
    document.body.classList.add('overflow-hidden');
    document.getElementById('confirm-delete-btn').focus();
  }

  /**
   * Closes the custom Delete Confirmation modal.
   */
  function closeConfirmModal() {
    const modal = document.getElementById('confirm-modal');
    modal.classList.add('hidden');
    document.body.classList.remove('overflow-hidden');
  }

  /**
   * Shows a temporary toast notification in the bottom-right corner.
   * Automatically removes itself after 3 seconds.
   */
  function showToast(message, variant = 'success') {
    const container = document.getElementById('toast-container');
    if (!container) {
      return;
    }

    const toast = document.createElement('div');
    const isDelete = variant === 'danger';
    const accentClasses = isDelete
      ? 'bg-slate-900 dark:bg-slate-800 text-white border-rose-500/50'
      : 'bg-slate-900 dark:bg-slate-800 text-white border-emerald-500/50';
    const iconColor = isDelete ? 'text-rose-400' : 'text-emerald-400';

    toast.setAttribute('role', 'status');
    toast.className = `toast-animate pointer-events-auto flex items-center gap-3 px-4 py-3 rounded-xl border shadow-lg text-sm font-medium ${accentClasses}`;
    toast.innerHTML = `
      <!-- Lucide: check-circle-2 -->
      <svg class="w-5 h-5 shrink-0 ${iconColor}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="10" />
        <path d="m9 12 2 2 4-4" />
      </svg>
      <span>${escapeHtml(message)}</span>
    `;

    container.appendChild(toast);

    setTimeout(() => {
      toast.classList.add('opacity-0', 'transition-opacity', 'duration-200');
      setTimeout(() => {
        toast.remove();
      }, 220);
    }, 3000);
  }

  /**
   * Applies the active theme ('dark' or 'light') to the document root and updates UI labels/icons.
   */
  function applyTheme(theme) {
    const isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);

    const toggleBtn = document.getElementById('theme-toggle-btn');
    const sunIcon = document.getElementById('theme-icon-sun');
    const moonIcon = document.getElementById('theme-icon-moon');
    const settingsThemeLabel = document.getElementById('settings-theme-label');

    if (toggleBtn && sunIcon && moonIcon) {
      toggleBtn.setAttribute('aria-pressed', String(isDark));
      toggleBtn.setAttribute(
        'aria-label',
        isDark ? 'Switch to light mode' : 'Switch to dark mode'
      );
      sunIcon.classList.toggle('hidden', !isDark);
      moonIcon.classList.toggle('hidden', isDark);
    }

    if (settingsThemeLabel) {
      settingsThemeLabel.textContent = isDark ? 'Dark' : 'Light';
    }
  }

  return {
    setActiveView,
    openMobileSidebar,
    closeMobileSidebar,
    renderStats,
    renderJobs,
    renderKanban,
    renderCalendar,
    renderUpcomingEvents,
    renderAnalytics,
    calculateAnalytics,
    openCalendarEventModal,
    closeCalendarEventModal,
    updateCalendarEventApplicationSummary,
    openJobModal,
    renderApplicationDetails,
    closeApplicationDetails,
    closeJobModal,
    showFormErrors,
    clearFormErrors,
    clearSingleFieldError,
    openConfirmModal,
    closeConfirmModal,
    showToast,
    applyTheme
  };
})();
