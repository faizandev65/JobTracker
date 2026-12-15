/**
 * app.js
 * Main application controller for JobTracker.
 * Connects user interactions (events) with data persistence (storage.js) and DOM updates (ui.js).
 */

(() => {
  // Application state kept in memory and synced with localStorage
  const state = {
    jobs: [],
    activeView: 'dashboard',
    searchQuery: '',
    statusFilter: 'All',
    sortBy: 'newest',
    analyticsRange: { preset: '90', from: '', to: '' },
    calendarMonth: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
    pendingDeleteId: null,
    pendingDeleteEvent: null,
    lastFocusedElement: null
  };
  const APPLICATION_STATUSES = ['Applied', 'Interview', 'Offer', 'Rejected'];

  /**
   * Filters and sorts the jobs list based on the current search text, status dropdown, and sort option.
   * All three controls work together in a single pipeline without mutating state.jobs.
   */
  function getFilteredAndSortedJobs() {
    const query = state.searchQuery.trim().toLowerCase();

    const filtered = state.jobs.filter((job) => {
      const matchesSearch =
        !query ||
        job.company.toLowerCase().includes(query) ||
        job.role.toLowerCase().includes(query);

      const matchesStatus =
        state.statusFilter === 'All' || job.status === state.statusFilter;

      return matchesSearch && matchesStatus;
    });

    // Copy before sorting so the original state.jobs array stays untouched
    return [...filtered].sort((a, b) => {
      if (state.sortBy === 'oldest') {
        return a.dateApplied.localeCompare(b.dateApplied) || a.company.localeCompare(b.company);
      }

      if (state.sortBy === 'company') {
        return (
          a.company.localeCompare(b.company, undefined, { sensitivity: 'base' }) ||
          a.role.localeCompare(b.role, undefined, { sensitivity: 'base' })
        );
      }

      // Default: 'newest' first
      return b.dateApplied.localeCompare(a.dateApplied) || a.company.localeCompare(b.company);
    });
  }

  /**
   * Re-renders both the dashboard statistics and the visible job cards list.
   * Called whenever jobs data or filter/sort settings change.
   */
  function renderApp() {
    TrackrUI.renderStats(state.jobs);
    const visibleJobs = getFilteredAndSortedJobs();
    TrackrUI.renderJobs(visibleJobs, state.jobs.length);
    TrackrUI.renderKanban(state.jobs);
    TrackrUI.renderCalendar(state.jobs, state.calendarMonth);
    TrackrUI.renderUpcomingEvents(state.jobs);
    TrackrUI.renderAnalytics(state.jobs, state.analyticsRange);
  }

  function getActiveViewHeading() {
    const headingIds = {
      dashboard: 'stats-heading',
      applications: 'jobs-heading',
      kanban: 'kanban-view-heading',
      calendar: 'calendar-view-heading',
      analytics: 'analytics-heading',
      settings: 'settings-view-heading'
    };
    const heading = document.getElementById(headingIds[state.activeView] || 'topbar-title');
    if (heading && !heading.hasAttribute('tabindex')) {
      heading.setAttribute('tabindex', '-1');
    }
    return heading;
  }

  function openReminderModal(trigger, eventRecord = null, defaultDate = null) {
    if (state.jobs.length === 0) {
      TrackrUI.showToast('Add an application before scheduling a reminder', 'danger');
      return;
    }

    state.lastFocusedElement = trigger || getActiveViewHeading();
    TrackrUI.openCalendarEventModal(state.jobs, eventRecord, defaultDate);
  }

  function handleCalendarContentClick(event) {
    const eventButton = event.target.closest('[data-calendar-event]');
    if (eventButton) {
      const job = state.jobs.find((item) => item.id === eventButton.dataset.jobId);
      const scheduledEvent = job && Array.isArray(job.events)
        ? job.events.find((item) => item.id === eventButton.dataset.eventId)
        : null;
      if (job && scheduledEvent) {
        openReminderModal(eventButton, { ...scheduledEvent, jobId: job.id });
      }
      return;
    }

    const dateButton = event.target.closest('[data-calendar-date]');
    if (dateButton) {
      openReminderModal(dateButton, null, dateButton.dataset.calendarDate);
    }
  }

  function handleCalendarEventSubmit(event) {
    event.preventDefault();
    const jobId = document.getElementById('calendar-event-job').value;
    const eventId = document.getElementById('calendar-event-id').value;
    const eventData = {
      type: document.getElementById('calendar-event-type').value,
      date: document.getElementById('calendar-event-date').value,
      title: document.getElementById('calendar-event-title').value.trim(),
      notes: document.getElementById('calendar-event-notes').value.trim()
    };

    const previousEvent = eventId
      ? state.jobs.find((job) => job.id === jobId)?.events.find((item) => item.id === eventId)
      : null;
    const savedEvent = eventId
      ? TrackrStorage.updateEvent(jobId, eventId, eventData)
      : TrackrStorage.addEvent(jobId, eventData);
    if (!savedEvent) {
      TrackrUI.showToast('Could not save this reminder. Check the date and try again.', 'danger');
      return;
    }

    if (previousEvent && previousEvent.sourceInterviewId) {
      const job = TrackrStorage.getJobs().find((item) => item.id === jobId);
      const round = job && job.interviews.find((item) => item.id === previousEvent.sourceInterviewId);
      if (job && round) {
        const time = round.dateTime.includes('T') ? round.dateTime.split('T')[1] : '09:00';
        const interviews = job.interviews.map((item) => item.id === round.id ? {
          ...item,
          roundName: eventData.title || item.roundName,
          dateTime: `${eventData.date}T${time}`,
          feedback: eventData.notes || item.feedback
        } : item);
        TrackrStorage.updateJob(jobId, { interviews });
      }
    }

    state.jobs = TrackrStorage.getJobs();
    state.lastFocusedElement = getActiveViewHeading();
    renderApp();
    closeActiveModals();
    TrackrUI.showToast(eventId ? 'Reminder updated' : 'Reminder added');
  }

  function handleCalendarEventDelete() {
    const jobId = document.getElementById('calendar-event-job').value;
    const eventId = document.getElementById('calendar-event-id').value;
    const job = state.jobs.find((item) => item.id === jobId);
    const scheduledEvent = job && Array.isArray(job.events)
      ? job.events.find((item) => item.id === eventId)
      : null;
    if (!job || !scheduledEvent) {
      TrackrUI.showToast('Could not find this reminder', 'danger');
      return;
    }

    state.pendingDeleteEvent = { jobId, eventId, sourceInterviewId: scheduledEvent.sourceInterviewId || null };
    TrackrUI.closeCalendarEventModal();
    TrackrUI.openConfirmModal(
      { company: job.company, role: scheduledEvent.title || scheduledEvent.type },
      { type: scheduledEvent.type, date: scheduledEvent.date }
    );
  }

  function changeCalendarMonth(offset) {
    state.calendarMonth = new Date(
      state.calendarMonth.getFullYear(),
      state.calendarMonth.getMonth() + offset,
      1
    );
    renderApp();
  }

  /** Saves a Kanban status change through the existing storage layer, then refreshes every view. */
  function updateJobStatus(id, nextStatus) {
    if (!APPLICATION_STATUSES.includes(nextStatus)) {
      return;
    }

    const currentJob = state.jobs.find((job) => job.id === id);
    if (!currentJob || currentJob.status === nextStatus) {
      return;
    }

    const updatedJob = TrackrStorage.updateJob(id, { status: nextStatus });
    if (!updatedJob) {
      return;
    }

    state.jobs = TrackrStorage.getJobs();
    const savedJob = state.jobs.find((job) => job.id === id);
    renderApp();

    if (!savedJob || savedJob.status !== nextStatus) {
      TrackrUI.showToast('Could not save the status change', 'danger');
      return;
    }

    TrackrUI.showToast(`${currentJob.company} moved to ${nextStatus}`);
  }

  function handleKanbanStatusChange(event) {
    const statusSelect = event.target.closest('select[data-action="change-status"]');
    if (statusSelect) {
      updateJobStatus(statusSelect.dataset.id, statusSelect.value);
    }
  }

  function clearKanbanDropStyles() {
    document
      .querySelectorAll('#kanban-board .is-dragging, #kanban-board .is-drag-over')
      .forEach((element) => element.classList.remove('is-dragging', 'is-drag-over'));
  }

  function handleKanbanDragStart(event) {
    const card = event.target.closest('[data-kanban-job]');
    if (!card || !event.dataTransfer) {
      return;
    }

    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', card.dataset.id);
    card.classList.add('is-dragging');
  }

  function handleKanbanDragEnd() {
    clearKanbanDropStyles();
  }

  function handleKanbanDragOver(event) {
    const column = event.target.closest('[data-kanban-column]');
    if (!column) {
      return;
    }

    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
    document
      .querySelectorAll('#kanban-board .is-drag-over')
      .forEach((element) => element.classList.remove('is-drag-over'));
    column.classList.add('is-drag-over');
  }

  function handleKanbanDragLeave(event) {
    const column = event.target.closest('[data-kanban-column]');
    if (column && !column.contains(event.relatedTarget)) {
      column.classList.remove('is-drag-over');
    }
  }

  function handleKanbanDrop(event) {
    const column = event.target.closest('[data-kanban-column]');
    if (!column) {
      return;
    }

    event.preventDefault();
    const jobId = event.dataTransfer && event.dataTransfer.getData('text/plain');
    updateJobStatus(jobId, column.dataset.status);
    clearKanbanDropStyles();
  }

  /**
   * Switches the active workspace view and closes the mobile sidebar if open.
   */
  function switchView(viewName) {
    state.activeView = viewName;
    TrackrUI.setActiveView(viewName);
    TrackrUI.closeMobileSidebar();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /**
   * Validates the Add/Edit form values and returns an object of field errors.
   * Returns an empty object {} if all fields are valid.
   */
  function validateJobForm(data) {
    const errors = {};

    if (!data.company) {
      errors.company = 'Please enter the company name.';
    }

    if (!data.role) {
      errors.role = 'Please enter the job role or title.';
    }

    if (!data.dateApplied) {
      errors.dateApplied = 'Please select the date you applied.';
    }

    if (data.link) {
      try {
        const parsedUrl = new URL(data.link);
        if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
          errors.link = 'Job link must start with http:// or https://.';
        }
      } catch (error) {
        errors.link = 'Please enter a valid URL (e.g., https://company.com/jobs).';
      }
    }

    if (data.recruiterEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.recruiterEmail)) {
      errors.recruiterEmail = 'Enter a valid recruiter email address.';
    }
    ['companyWebsite', 'recruiterLinkedIn'].forEach((field) => {
      if (!data[field]) return;
      try {
        const parsed = new URL(data[field]);
        if (!['http:', 'https:'].includes(parsed.protocol)) errors[field] = 'Enter a valid http or https link.';
      } catch (error) {
        errors[field] = 'Enter a valid web address starting with https://.';
      }
    });

    return errors;
  }

  /**
   * Reads all form fields from the Add/Edit modal and returns a clean data object.
   */
  function getFormValues() {
    return {
      id: document.getElementById('job-id').value.trim(),
      company: document.getElementById('job-company').value.trim(),
      role: document.getElementById('job-role').value.trim(),
      location: document.getElementById('job-location').value.trim(),
      salary: document.getElementById('job-salary').value.trim(),
      link: document.getElementById('job-link').value.trim(),
      dateApplied: document.getElementById('job-dateApplied').value.trim(),
      status: document.getElementById('job-status').value,
      notes: document.getElementById('job-notes').value.trim(),
      recruiterName: document.getElementById('job-recruiterName').value.trim(),
      recruiterEmail: document.getElementById('job-recruiterEmail').value.trim(),
      recruiterPhone: document.getElementById('job-recruiterPhone').value.trim(),
      recruiterLinkedIn: document.getElementById('job-recruiterLinkedIn').value.trim(),
      companyWebsite: document.getElementById('job-companyWebsite').value.trim(),
      companyLocation: document.getElementById('job-companyLocation').value.trim(),
      jobDescription: document.getElementById('job-jobDescription').value.trim(),
      jobSource: document.getElementById('job-jobSource').value,
      expectedSalary: document.getElementById('job-expectedSalary').value.trim(),
      offeredSalary: document.getElementById('job-offeredSalary').value.trim(),
      noticePeriod: document.getElementById('job-noticePeriod').value.trim()
    };
  }

  /**
   * Handles submission of the Add/Edit Job form.
   * Creates a new job or updates an existing one, then updates UI and shows a toast.
   */
  function handleJobFormSubmit(event) {
    event.preventDefault();

    const formData = getFormValues();
    const errors = validateJobForm(formData);

    if (Object.keys(errors).length > 0) {
      TrackrUI.showFormErrors(errors);
      return;
    }

    if (formData.id) {
      TrackrStorage.updateJob(formData.id, formData);
      state.jobs = TrackrStorage.getJobs();
      closeActiveModals();
      renderApp();
      TrackrUI.showToast('Job updated');
    } else {
      TrackrStorage.addJob(formData);
      state.jobs = TrackrStorage.getJobs();
      closeActiveModals();
      renderApp();
      TrackrUI.showToast('Job added');
    }
  }

  /**
   * Handles clicks inside the job cards grid using Event Delegation.
   * WHY: One listener on the parent container handles all current and future cards efficiently.
   */
  function handleJobListClick(event) {
    const actionBtn = event.target.closest('button[data-action]');
    if (!actionBtn) {
      return;
    }

    const { action, id } = actionBtn.dataset;
    const targetJob = state.jobs.find((job) => job.id === id);
    if (!targetJob) {
      return;
    }

    state.lastFocusedElement = actionBtn;

    if (action === 'edit') {
      TrackrUI.openJobModal(targetJob);
    } else if (action === 'details') {
      TrackrUI.renderApplicationDetails(targetJob);
    } else if (action === 'delete') {
      state.pendingDeleteId = id;
      TrackrUI.openConfirmModal(targetJob);
    }
  }

  /**
   * Confirms deletion of the selected job, updates storage, and refreshes the UI.
   */
  function handleConfirmDelete() {
    if (state.pendingDeleteEvent) {
      const { jobId, eventId, sourceInterviewId } = state.pendingDeleteEvent;
      state.pendingDeleteEvent = null;
      const wasDeleted = TrackrStorage.deleteEvent(jobId, eventId);
      if (wasDeleted) {
        if (sourceInterviewId) {
          const job = TrackrStorage.getJobs().find((item) => item.id === jobId);
          if (job) TrackrStorage.updateJob(jobId, { interviews: job.interviews.map((round) => round.id === sourceInterviewId ? { ...round, dateTime: '' } : round) });
        }
        state.jobs = TrackrStorage.getJobs();
        state.lastFocusedElement = getActiveViewHeading();
        closeActiveModals();
        renderApp();
        TrackrUI.showToast('Reminder deleted', 'danger');
      } else {
        closeActiveModals();
        TrackrUI.showToast('Could not delete this reminder', 'danger');
      }
      return;
    }

    if (!state.pendingDeleteId) {
      return;
    }

    const wasDeleted = TrackrStorage.deleteJob(state.pendingDeleteId);
    state.pendingDeleteId = null;

    if (wasDeleted) {
      state.jobs = TrackrStorage.getJobs();
      closeActiveModals();
      renderApp();
      TrackrUI.showToast('Job deleted', 'danger');
    } else {
      closeActiveModals();
    }
  }

  /**
   * Closes any open modal and restores keyboard focus to the trigger button.
   */
  function closeActiveModals() {
    TrackrUI.closeJobModal();
    TrackrUI.closeConfirmModal();
    TrackrUI.closeCalendarEventModal();
    TrackrUI.closeApplicationDetails();
    state.pendingDeleteId = null;
    state.pendingDeleteEvent = null;

    if (state.lastFocusedElement && typeof state.lastFocusedElement.focus === 'function') {
      state.lastFocusedElement.focus();
      state.lastFocusedElement = null;
    }
  }

  /**
   * Resets search input and status filter to their defaults and re-renders.
   */
  function resetFilters() {
    state.searchQuery = '';
    state.statusFilter = 'All';
    document.getElementById('search-input').value = '';
    document.getElementById('status-filter').value = 'All';
    renderApp();
  }

  /**
   * Exports all stored jobs as a formatted JSON file download.
   */
  function handleExportJson() {
    const dataStr = JSON.stringify(state.jobs, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const today = new Date().toISOString().split('T')[0];
    const link = document.createElement('a');
    link.href = url;
    link.download = `jobtracker-export-${today}.json`;

    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);

    TrackrUI.showToast('Jobs exported as JSON');
  }

  /**
   * Initializes the theme on page load from localStorage or the user's OS preference.
   */
  function initTheme() {
    const savedTheme = TrackrStorage.getTheme();
    const prefersDark =
      window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const activeTheme = savedTheme || (prefersDark ? 'dark' : 'light');
    TrackrUI.applyTheme(activeTheme);
  }

  /**
   * Toggles between dark and light themes and saves the preference.
   */
  function handleThemeToggle() {
    const isCurrentlyDark = document.documentElement.classList.contains('dark');
    const nextTheme = isCurrentlyDark ? 'light' : 'dark';
    TrackrUI.applyTheme(nextTheme);
    TrackrStorage.saveTheme(nextTheme);
  }

  /**
   * Registers all DOM event listeners when the page finishes loading.
   */
  function bindEvents() {
    // Sidebar navigation using event delegation
    document.getElementById('sidebar-nav').addEventListener('click', (event) => {
      const navBtn = event.target.closest('button[data-view]');
      if (!navBtn) {
        return;
      }
      switchView(navBtn.dataset.view);
    });

    // Clicking the sidebar JobTracker logo returns to Dashboard
    const brandLink = document.querySelector('[data-nav-brand="true"]');
    if (brandLink) {
      brandLink.addEventListener('click', (event) => {
        event.preventDefault();
        switchView('dashboard');
      });
    }

    // Mobile/tablet drawer toggle controls
    document
      .getElementById('mobile-menu-btn')
      .addEventListener('click', TrackrUI.openMobileSidebar);
    document
      .getElementById('close-sidebar-btn')
      .addEventListener('click', TrackrUI.closeMobileSidebar);
    document
      .getElementById('sidebar-backdrop')
      .addEventListener('click', TrackrUI.closeMobileSidebar);

    // Quick navigation & add buttons inside secondary views
    document.querySelectorAll('[data-go-view]').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.goView));
    });
    document.querySelectorAll('[data-open-add-modal="true"]').forEach((btn) => {
      btn.addEventListener('click', (event) => {
        state.lastFocusedElement = event.currentTarget;
        TrackrUI.openJobModal(null);
      });
    });

    // Navbar & Settings actions
    document.getElementById('add-job-btn').addEventListener('click', (event) => {
      state.lastFocusedElement = event.currentTarget;
      TrackrUI.openJobModal(null);
    });

    document.getElementById('theme-toggle-btn').addEventListener('click', handleThemeToggle);
    document
      .getElementById('settings-theme-toggle-btn')
      .addEventListener('click', handleThemeToggle);

    document.getElementById('export-json-btn').addEventListener('click', handleExportJson);
    document
      .getElementById('settings-export-json-btn')
      .addEventListener('click', handleExportJson);

    // Search, filter, and sort controls
    document.getElementById('search-input').addEventListener('input', (event) => {
      state.searchQuery = event.target.value;
      renderApp();
    });

    document.getElementById('status-filter').addEventListener('change', (event) => {
      state.statusFilter = event.target.value;
      renderApp();
    });

    document.getElementById('sort-select').addEventListener('change', (event) => {
      state.sortBy = event.target.value;
      renderApp();
    });

    // Event delegation on the job list container for Edit and Delete card buttons
    const jobList = document.getElementById('job-list');
    jobList.addEventListener('click', handleJobListClick);
    jobList.addEventListener('click', handleCalendarContentClick);

    // Kanban interactions: existing edit/delete actions, accessible status menu, and drag/drop.
    const kanbanBoard = document.getElementById('kanban-board');
    kanbanBoard.addEventListener('click', handleJobListClick);
    kanbanBoard.addEventListener('click', handleCalendarContentClick);
    kanbanBoard.addEventListener('change', handleKanbanStatusChange);
    kanbanBoard.addEventListener('dragstart', handleKanbanDragStart);
    kanbanBoard.addEventListener('dragend', handleKanbanDragEnd);
    kanbanBoard.addEventListener('dragover', handleKanbanDragOver);
    kanbanBoard.addEventListener('dragleave', handleKanbanDragLeave);
    kanbanBoard.addEventListener('drop', handleKanbanDrop);

    // Calendar navigation and reminder creation/editing.
    document.getElementById('calendar-prev-month').addEventListener('click', () => changeCalendarMonth(-1));
    document.getElementById('calendar-next-month').addEventListener('click', () => changeCalendarMonth(1));
    document.getElementById('calendar-today-btn').addEventListener('click', () => {
      const today = new Date();
      state.calendarMonth = new Date(today.getFullYear(), today.getMonth(), 1);
      renderApp();
    });
    document.getElementById('calendar-grid').addEventListener('click', handleCalendarContentClick);
    document.getElementById('calendar-upcoming-list').addEventListener('click', handleCalendarContentClick);
    document.getElementById('dashboard-reminders-list').addEventListener('click', handleCalendarContentClick);
    document.querySelectorAll('[data-open-reminder]').forEach((button) => {
      button.addEventListener('click', (event) => openReminderModal(event.currentTarget));
    });

    document.getElementById('calendar-event-form').addEventListener('submit', handleCalendarEventSubmit);

    const detailsModal = document.getElementById('application-details-modal');
    const detailsContent = document.getElementById('application-details-content');
    const refreshApplicationDetails = (jobId) => {
      state.jobs = TrackrStorage.getJobs();
      renderApp();
      const latest = state.jobs.find((job) => job.id === jobId);
      if (latest) TrackrUI.renderApplicationDetails(latest);
    };
    document.getElementById('application-details-close').addEventListener('click', () => {
      TrackrUI.closeApplicationDetails();
    });
    document.getElementById('application-details-edit').addEventListener('click', (event) => {
      const job = state.jobs.find((item) => item.id === event.currentTarget.dataset.id);
      if (!job) return;
      state.lastFocusedElement = event.currentTarget;
      TrackrUI.closeApplicationDetails();
      TrackrUI.openJobModal(job);
    });
    detailsModal.addEventListener('click', (event) => {
      if (event.target.dataset.detailsClose === 'true') TrackrUI.closeApplicationDetails();
    });
    detailsContent.addEventListener('click', (event) => {
      const editRound = event.target.closest('[data-interview-edit]');
      if (editRound) {
        const job = state.jobs.find((item) => item.id === document.getElementById('application-details-edit').dataset.id);
        const round = job && job.interviews.find((item) => item.id === editRound.dataset.interviewEdit);
        const form = document.getElementById('details-interview-form');
        if (!round || !form) return;
        form.elements.interviewId.value = round.id;
        form.elements.roundName.value = round.roundName;
        form.elements.type.value = [...form.elements.type.options].some((option) => option.value === round.type)
          ? round.type
          : 'Other';
        form.elements.dateTime.value = round.dateTime;
        form.elements.result.value = round.result;
        form.elements.feedback.value = round.feedback;
        form.querySelector('[data-interview-cancel]').classList.remove('hidden');
        form.querySelector('button[type="submit"]').textContent = 'Update interview round';
        form.elements.roundName.focus();
        return;
      }
      if (event.target.closest('[data-interview-cancel]')) {
        document.getElementById('details-interview-form').reset();
        document.getElementById('details-interview-form').querySelector('[data-interview-cancel]').classList.add('hidden');
        document.getElementById('details-interview-form').querySelector('button[type="submit"]').textContent = 'Save interview round';
        return;
      }
      const deleteRound = event.target.closest('[data-interview-delete]');
      if (deleteRound) {
        const jobId = document.getElementById('application-details-edit').dataset.id;
        const job = state.jobs.find((item) => item.id === jobId);
        if (!job) return;
        const remaining = job.interviews.filter((item) => item.id !== deleteRound.dataset.interviewDelete);
        const events = job.events.filter((item) => item.sourceInterviewId !== deleteRound.dataset.interviewDelete);
        TrackrStorage.updateJob(jobId, { interviews: remaining, events });
        refreshApplicationDetails(jobId);
        TrackrUI.showToast('Interview round deleted');
        return;
      }
      const editApplication = event.target.closest('button[data-action="edit"]');
      if (editApplication) {
        const job = state.jobs.find((item) => item.id === editApplication.dataset.id);
        if (job) {
          state.lastFocusedElement = document.getElementById('application-details-edit');
          TrackrUI.closeApplicationDetails();
          TrackrUI.openJobModal(job);
        }
      }
    });
    detailsContent.addEventListener('submit', (event) => {
      if (event.target.id !== 'details-interview-form') return;
      event.preventDefault();
      const form = event.target;
      const jobId = document.getElementById('application-details-edit').dataset.id;
      const job = state.jobs.find((item) => item.id === jobId);
      const roundName = form.elements.roundName.value.trim();
      if (!job || !roundName) return;
      const interview = {
        id: form.elements.interviewId.value || `round_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        roundName,
        type: form.elements.type.value,
        dateTime: form.elements.dateTime.value,
        result: form.elements.result.value,
        feedback: form.elements.feedback.value.trim()
      };
      const nextInterviews = [...job.interviews];
      const index = nextInterviews.findIndex((item) => item.id === interview.id);
      if (index >= 0) nextInterviews[index] = interview;
      else nextInterviews.push(interview);
      const nextEvents = job.events.filter((item) => item.sourceInterviewId !== interview.id);
      if (interview.dateTime) {
        nextEvents.push({ id: `interview_${interview.id}`, type: 'interview', date: interview.dateTime.slice(0, 10), title: interview.roundName, notes: interview.feedback, sourceInterviewId: interview.id });
      }
      if (!TrackrStorage.updateJob(jobId, { interviews: nextInterviews, events: nextEvents })) {
        TrackrUI.showToast('Could not save this interview round', 'danger');
        return;
      }
      refreshApplicationDetails(jobId);
      TrackrUI.showToast(index >= 0 ? 'Interview round updated' : 'Interview scheduled');
    });

    const analyticsPreset = document.getElementById('analytics-range-preset');
    analyticsPreset.addEventListener('change', (event) => {
      state.analyticsRange = { preset: event.target.value, from: '', to: '' };
      document.getElementById('analytics-range-error').classList.add('hidden');
      renderApp();
    });
    ['analytics-date-from', 'analytics-date-to'].forEach((id) => {
      document.getElementById(id).addEventListener('change', () => {
        analyticsPreset.value = 'custom';
        state.analyticsRange.preset = 'custom';
        document.getElementById('analytics-custom-range').classList.remove('hidden');
      });
    });
    document.getElementById('analytics-apply-range').addEventListener('click', () => {
      const from = document.getElementById('analytics-date-from').value;
      const to = document.getElementById('analytics-date-to').value;
      const error = document.getElementById('analytics-range-error');
      if (!from || !to || from > to) {
        error.textContent = 'Choose a valid start and end date.';
        error.classList.remove('hidden');
        return;
      }
      state.analyticsRange = { preset: 'custom', from, to };
      error.classList.add('hidden');
      renderApp();
    });
    document.getElementById('calendar-event-job').addEventListener('change', (event) => {
      TrackrUI.updateCalendarEventApplicationSummary(state.jobs, event.target.value);
    });
    document.getElementById('delete-calendar-event-btn').addEventListener('click', handleCalendarEventDelete);
    document.getElementById('close-calendar-event-btn').addEventListener('click', closeActiveModals);
    document.getElementById('cancel-calendar-event-btn').addEventListener('click', closeActiveModals);

    // Empty state CTA button (either opens Add Job modal or resets filters)
    document.getElementById('empty-state-action').addEventListener('click', (event) => {
      if (event.currentTarget.dataset.mode === 'reset') {
        resetFilters();
      } else {
        state.lastFocusedElement = event.currentTarget;
        TrackrUI.openJobModal(null);
      }
    });

    // Clear inline field validation errors as soon as the user corrects input
    ['company', 'role', 'dateApplied', 'link', 'recruiterEmail', 'companyWebsite', 'recruiterLinkedIn'].forEach((fieldName) => {
      const input = document.getElementById(`job-${fieldName}`);
      if (input) {
        input.addEventListener('input', () => TrackrUI.clearSingleFieldError(fieldName));
      }
    });

    // Job modal form submission & close controls
    document.getElementById('job-form').addEventListener('submit', handleJobFormSubmit);
    document.getElementById('close-job-modal-btn').addEventListener('click', closeActiveModals);
    document.getElementById('cancel-job-modal-btn').addEventListener('click', closeActiveModals);

    // Confirm delete modal controls
    document.getElementById('confirm-delete-btn').addEventListener('click', handleConfirmDelete);
    document.getElementById('cancel-confirm-btn').addEventListener('click', closeActiveModals);
    document.getElementById('close-confirm-modal-btn').addEventListener('click', closeActiveModals);

    // Close modals when clicking on the dark backdrop outside the dialog panel
    document.getElementById('job-modal').addEventListener('click', (event) => {
      if (event.target.dataset.modalBackdrop === 'true') {
        closeActiveModals();
      }
    });

    document.getElementById('confirm-modal').addEventListener('click', (event) => {
      if (event.target.dataset.modalBackdrop === 'true') {
        closeActiveModals();
      }
    });

    document.getElementById('calendar-event-modal').addEventListener('click', (event) => {
      if (event.target.dataset.modalBackdrop === 'true') {
        closeActiveModals();
      }
    });

    // Close open modals or mobile sidebar drawer when pressing Escape
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') {
        return;
      }

      const jobModalOpen = !document.getElementById('job-modal').classList.contains('hidden');
      const confirmModalOpen = !document
        .getElementById('confirm-modal')
        .classList.contains('hidden');
      const calendarEventModalOpen = !document
        .getElementById('calendar-event-modal')
        .classList.contains('hidden');

      if (jobModalOpen || confirmModalOpen || calendarEventModalOpen) {
        closeActiveModals();
        return;
      }

      const detailsModalOpen = !document.getElementById('application-details-modal').classList.contains('hidden');
      if (detailsModalOpen) {
        TrackrUI.closeApplicationDetails();
        return;
      }

      const sidebar = document.getElementById('sidebar');
      if (sidebar && !sidebar.classList.contains('-translate-x-full')) {
        TrackrUI.closeMobileSidebar();
      }
    });
  }

  /**
   * Application entry point: loads theme, loads persisted jobs, binds events, and renders UI.
   */
  function init() {
    initTheme();
    state.jobs = TrackrStorage.getJobs();
    TrackrUI.setActiveView(state.activeView);
    bindEvents();
    renderApp();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
