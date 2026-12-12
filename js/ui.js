/**
 * ui.js
 * Handles all DOM rendering, modal visibility, form error display, theme updates,
 * and toast notifications for JobTracker.
 * Keeping UI logic separate from storage and event wiring makes the code easier to maintain.
 */

const JobTrackerUI = (() => {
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

  /**
   * Computes and updates the 5 dashboard statistic cards from the full jobs array.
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
   * Builds the HTML markup for a single job application card.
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

    const linkHtml = safeUrl
      ? `<a
          href="${escapeHtml(safeUrl)}"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300 underline-offset-2 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded"
        >
          <span>View Job Posting</span>
          <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
          </svg>
        </a>`
      : `<span class="text-sm text-slate-400 dark:text-slate-500">No job link added</span>`;

    const notesHtml = safeNotes
      ? `<p class="mt-3 text-sm text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-700/70 rounded-xl p-3 line-clamp-3 leading-relaxed">${safeNotes}</p>`
      : `<p class="mt-3 text-sm italic text-slate-400 dark:text-slate-500 bg-slate-50/70 dark:bg-slate-900/40 border border-slate-100 dark:border-slate-800 rounded-xl p-3">No notes added yet.</p>`;

    return `
      <article
        class="group bg-white dark:bg-slate-800/90 border border-slate-200/90 dark:border-slate-700/80 rounded-2xl p-5 shadow-sm hover:shadow-md hover:border-indigo-200 dark:hover:border-indigo-500/40 transition-all duration-200 flex flex-col justify-between"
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
              <svg class="w-4 h-4 text-slate-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
              <dd class="truncate">${safeLocation}</dd>
            </div>

            <div class="flex items-center gap-2">
              <dt class="sr-only">Salary</dt>
              <svg class="w-4 h-4 text-slate-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <dd class="truncate">${safeSalary}</dd>
            </div>

            <div class="flex items-center gap-2">
              <dt class="sr-only">Date Applied</dt>
              <svg class="w-4 h-4 text-slate-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              <dd>Applied ${safeDate}</dd>
            </div>

            <div class="flex items-center gap-2 pt-0.5">
              <dt class="sr-only">Job Link</dt>
              <svg class="w-4 h-4 text-slate-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
              </svg>
              <dd class="truncate">${linkHtml}</dd>
            </div>
          </dl>

          <!-- Notes -->
          ${notesHtml}
        </div>

        <!-- Card Footer: Edit and Delete Action Buttons (handled via event delegation) -->
        <div class="mt-4 pt-4 border-t border-slate-100 dark:border-slate-700/70 flex items-center justify-end gap-2">
          <button
            type="button"
            data-action="edit"
            data-id="${safeId}"
            aria-label="Edit ${safeRole} at ${safeCompany}"
            class="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-slate-700/70 dark:hover:bg-slate-700 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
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
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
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
   * Clears inline validation messages and error borders inside the job form.
   */
  function clearFormErrors() {
    const errorFields = ['company', 'role', 'dateApplied', 'link'];
    errorFields.forEach((fieldName) => {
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
    });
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
  function openConfirmModal(job) {
    const modal = document.getElementById('confirm-modal');
    const messageEl = document.getElementById('confirm-modal-message');
    messageEl.textContent = `Are you sure you want to delete "${job.role}" at "${job.company}"? This action cannot be undone.`;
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
      <svg class="w-5 h-5 shrink-0 ${iconColor}" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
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
   * Applies the active theme ('dark' or 'light') to the document root and updates the toggle button.
   */
  function applyTheme(theme) {
    const isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);

    const toggleBtn = document.getElementById('theme-toggle-btn');
    const sunIcon = document.getElementById('theme-icon-sun');
    const moonIcon = document.getElementById('theme-icon-moon');

    if (toggleBtn && sunIcon && moonIcon) {
      toggleBtn.setAttribute('aria-pressed', String(isDark));
      toggleBtn.setAttribute(
        'aria-label',
        isDark ? 'Switch to light mode' : 'Switch to dark mode'
      );
      sunIcon.classList.toggle('hidden', !isDark);
      moonIcon.classList.toggle('hidden', isDark);
    }
  }

  return {
    renderStats,
    renderJobs,
    openJobModal,
    closeJobModal,
    showFormErrors,
    clearFormErrors,
    openConfirmModal,
    closeConfirmModal,
    showToast,
    applyTheme
  };
})();
