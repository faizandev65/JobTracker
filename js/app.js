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
    pendingDeleteId: null,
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
      notes: document.getElementById('job-notes').value.trim()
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
    } else if (action === 'delete') {
      state.pendingDeleteId = id;
      TrackrUI.openConfirmModal(targetJob);
    }
  }

  /**
   * Confirms deletion of the selected job, updates storage, and refreshes the UI.
   */
  function handleConfirmDelete() {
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
    state.pendingDeleteId = null;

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
    document.getElementById('job-list').addEventListener('click', handleJobListClick);

    // Kanban interactions: existing edit/delete actions, accessible status menu, and drag/drop.
    const kanbanBoard = document.getElementById('kanban-board');
    kanbanBoard.addEventListener('click', handleJobListClick);
    kanbanBoard.addEventListener('change', handleKanbanStatusChange);
    kanbanBoard.addEventListener('dragstart', handleKanbanDragStart);
    kanbanBoard.addEventListener('dragend', handleKanbanDragEnd);
    kanbanBoard.addEventListener('dragover', handleKanbanDragOver);
    kanbanBoard.addEventListener('dragleave', handleKanbanDragLeave);
    kanbanBoard.addEventListener('drop', handleKanbanDrop);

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
    ['company', 'role', 'dateApplied', 'link'].forEach((fieldName) => {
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

    // Close open modals or mobile sidebar drawer when pressing Escape
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') {
        return;
      }

      const jobModalOpen = !document.getElementById('job-modal').classList.contains('hidden');
      const confirmModalOpen = !document
        .getElementById('confirm-modal')
        .classList.contains('hidden');

      if (jobModalOpen || confirmModalOpen) {
        closeActiveModals();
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
