/**
 * app.js
 * Main application controller for JobTracker.
 * Connects user interactions (events) with data persistence (storage.js) and DOM updates (ui.js).
 */

(() => {
  // Application state kept in memory and synced with localStorage
  const state = {
    jobs: [],
    searchQuery: '',
    statusFilter: 'All',
    sortBy: 'newest',
    pendingDeleteId: null,
    lastFocusedElement: null
  };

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
    JobTrackerUI.renderStats(state.jobs);
    const visibleJobs = getFilteredAndSortedJobs();
    JobTrackerUI.renderJobs(visibleJobs, state.jobs.length);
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
      JobTrackerUI.showFormErrors(errors);
      return;
    }

    if (formData.id) {
      JobTrackerStorage.updateJob(formData.id, formData);
      state.jobs = JobTrackerStorage.getJobs();
      closeActiveModals();
      renderApp();
      JobTrackerUI.showToast('Job updated');
    } else {
      JobTrackerStorage.addJob(formData);
      state.jobs = JobTrackerStorage.getJobs();
      closeActiveModals();
      renderApp();
      JobTrackerUI.showToast('Job added');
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
      JobTrackerUI.openJobModal(targetJob);
    } else if (action === 'delete') {
      state.pendingDeleteId = id;
      JobTrackerUI.openConfirmModal(targetJob);
    }
  }

  /**
   * Confirms deletion of the selected job, updates storage, and refreshes the UI.
   */
  function handleConfirmDelete() {
    if (!state.pendingDeleteId) {
      return;
    }

    const wasDeleted = JobTrackerStorage.deleteJob(state.pendingDeleteId);
    state.pendingDeleteId = null;

    if (wasDeleted) {
      state.jobs = JobTrackerStorage.getJobs();
      closeActiveModals();
      renderApp();
      JobTrackerUI.showToast('Job deleted', 'danger');
    } else {
      closeActiveModals();
    }
  }

  /**
   * Closes any open modal and restores keyboard focus to the trigger button.
   */
  function closeActiveModals() {
    JobTrackerUI.closeJobModal();
    JobTrackerUI.closeConfirmModal();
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
    link.download = `jobTracker-export-${today}.json`;

    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);

    JobTrackerUI.showToast('Jobs exported as JSON');
  }

  /**
   * Initializes the theme on page load from localStorage or the user's OS preference.
   */
  function initTheme() {
    const savedTheme = JobTrackerStorage.getTheme();
    const prefersDark =
      window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const activeTheme = savedTheme || (prefersDark ? 'dark' : 'light');
    JobTrackerUI.applyTheme(activeTheme);
  }

  /**
   * Toggles between dark and light themes and saves the preference.
   */
  function handleThemeToggle() {
    const isCurrentlyDark = document.documentElement.classList.contains('dark');
    const nextTheme = isCurrentlyDark ? 'light' : 'dark';
    JobTrackerUI.applyTheme(nextTheme);
    JobTrackerStorage.saveTheme(nextTheme);
  }

  /**
   * Registers all DOM event listeners when the page finishes loading.
   */
  function bindEvents() {
    // Navbar actions
    document.getElementById('add-job-btn').addEventListener('click', (event) => {
      state.lastFocusedElement = event.currentTarget;
      JobTrackerUI.openJobModal(null);
    });

    document.getElementById('theme-toggle-btn').addEventListener('click', handleThemeToggle);
    document.getElementById('export-json-btn').addEventListener('click', handleExportJson);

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

    // Empty state CTA button (either opens Add Job modal or resets filters)
    document.getElementById('empty-state-action').addEventListener('click', (event) => {
      if (event.currentTarget.dataset.mode === 'reset') {
        resetFilters();
      } else {
        state.lastFocusedElement = event.currentTarget;
        JobTrackerUI.openJobModal(null);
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

    // Close any open modal when pressing the Escape key
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        const jobModalOpen = !document.getElementById('job-modal').classList.contains('hidden');
        const confirmModalOpen = !document
          .getElementById('confirm-modal')
          .classList.contains('hidden');

        if (jobModalOpen || confirmModalOpen) {
          closeActiveModals();
        }
      }
    });
  }

  /**
   * Application entry point: loads theme, loads persisted jobs, binds events, and renders UI.
   */
  function init() {
    initTheme();
    state.jobs = JobTrackerStorage.getJobs();
    bindEvents();
    renderApp();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
