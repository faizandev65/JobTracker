/**
 * storage.js
 * Handles all localStorage read/write operations for JobTracker.
 * Keeping storage logic in its own file separates data persistence from UI rendering.
 */

const JobTrackerStorage = (() => {
  // Keys used in browser localStorage so our data doesn't collide with other apps
  const JOBS_STORAGE_KEY = 'jobTracker_jobs_v1';
  const THEME_STORAGE_KEY = 'jobTracker_theme_v1';
  const VALID_STATUSES = ['Applied', 'Interview', 'Offer', 'Rejected'];

  /**
   * Generates a unique ID for each job application.
   * Uses crypto.randomUUID when available, with a timestamp + random fallback
   * for older browsers or non-secure file:// contexts.
   */
  function generateId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `job_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  }

  /**
   * Formats a Date from N days ago as YYYY-MM-DD.
   * Used so the 3 sample jobs always have realistic recent dates on first load.
   */
  function getDaysAgoISO(daysAgo) {
    const date = new Date();
    date.setDate(date.getDate() - daysAgo);
    return date.toISOString().split('T')[0];
  }

  /**
   * Returns 3 starter jobs for first-time visitors.
   * Gives users an immediate feel for the dashboard stats, badges, and filters.
   */
  function getSampleJobs() {
    return [
      {
        id: generateId(),
        company: 'Stripe',
        role: 'Frontend Engineer',
        location: 'Remote (US)',
        salary: '$145,000 - $165,000',
        link: 'https://stripe.com/jobs',
        status: 'Interview',
        dateApplied: getDaysAgoISO(2),
        notes: 'Completed recruiter screen. Technical UI coding round scheduled for next week.'
      },
      {
        id: generateId(),
        company: 'Vercel',
        role: 'Junior Web Developer',
        location: 'San Francisco, CA / Hybrid',
        salary: '$125,000',
        link: 'https://vercel.com/careers',
        status: 'Offer',
        dateApplied: getDaysAgoISO(9),
        notes: 'Final team chat went great! Reviewing compensation and start date details.'
      },
      {
        id: generateId(),
        company: 'Linear',
        role: 'Product Engineer',
        location: 'Remote',
        salary: '$135,000',
        link: 'https://linear.app/careers',
        status: 'Applied',
        dateApplied: getDaysAgoISO(5),
        notes: 'Submitted application with portfolio link and case study.'
      }
    ];
  }

  /**
   * Normalizes a raw job object to ensure every expected property exists with a safe type.
   * Protects the UI from crashing if stored data was partially edited or corrupted.
   */
  function normalizeJob(rawJob) {
    if (!rawJob || typeof rawJob !== 'object') {
      return null;
    }

    const status = VALID_STATUSES.includes(rawJob.status) ? rawJob.status : 'Applied';

    return {
      id: typeof rawJob.id === 'string' && rawJob.id.trim() ? rawJob.id : generateId(),
      company: String(rawJob.company || '').trim(),
      role: String(rawJob.role || '').trim(),
      location: String(rawJob.location || '').trim(),
      salary: String(rawJob.salary || '').trim(),
      link: String(rawJob.link || '').trim(),
      status,
      dateApplied: String(rawJob.dateApplied || '').trim(),
      notes: String(rawJob.notes || '').trim()
    };
  }

  /**
   * Saves the full array of job objects to localStorage as a JSON string.
   * Wrapped in try/catch to gracefully handle quota errors or disabled storage.
   */
  function saveJobs(jobs) {
    try {
      localStorage.setItem(JOBS_STORAGE_KEY, JSON.stringify(jobs));
      return true;
    } catch (error) {
      // Storage might be full or blocked in private browsing
      return false;
    }
  }

  /**
   * Reads all jobs from localStorage.
   * - On very first visit (key is null), seeds and saves 3 sample jobs.
   * - If stored data is corrupted JSON, safely falls back to an empty array without throwing.
   */
  function getJobs() {
    try {
      const rawValue = localStorage.getItem(JOBS_STORAGE_KEY);

      // First-ever load: no entry exists yet in localStorage
      if (rawValue === null) {
        const sampleJobs = getSampleJobs();
        saveJobs(sampleJobs);
        return sampleJobs;
      }

      const parsed = JSON.parse(rawValue);
      if (!Array.isArray(parsed)) {
        return [];
      }

      // Clean each item and drop invalid entries
      return parsed.map(normalizeJob).filter(Boolean);
    } catch (error) {
      // Corrupted JSON or blocked localStorage: return safe empty list
      return [];
    }
  }

  /**
   * Creates a new job object, adds it to the list, and persists to localStorage.
   * Returns the newly created job object.
   */
  function addJob(jobData) {
    const jobs = getJobs();
    const newJob = normalizeJob({
      ...jobData,
      id: generateId()
    });
    const updatedJobs = [newJob, ...jobs];
    saveJobs(updatedJobs);
    return newJob;
  }

  /**
   * Finds an existing job by ID, updates its fields, and saves the list.
   * Returns the updated job object, or null if no matching ID was found.
   */
  function updateJob(id, updatedData) {
    const jobs = getJobs();
    let updatedJob = null;

    const updatedJobs = jobs.map((job) => {
      if (job.id === id) {
        updatedJob = normalizeJob({ ...job, ...updatedData, id: job.id });
        return updatedJob;
      }
      return job;
    });

    if (updatedJob) {
      saveJobs(updatedJobs);
    }
    return updatedJob;
  }

  /**
   * Removes a job matching the given ID and persists the remaining jobs.
   * Returns true if a job was removed, false otherwise.
   */
  function deleteJob(id) {
    const jobs = getJobs();
    const filteredJobs = jobs.filter((job) => job.id !== id);
    if (filteredJobs.length === jobs.length) {
      return false;
    }
    saveJobs(filteredJobs);
    return true;
  }

  /**
   * Reads the user's saved color theme ('dark' or 'light') from localStorage.
   * Returns null if no preference has been saved yet.
   */
  function getTheme() {
    try {
      const theme = localStorage.getItem(THEME_STORAGE_KEY);
      return theme === 'dark' || theme === 'light' ? theme : null;
    } catch (error) {
      return null;
    }
  }

  /**
   * Persists the user's chosen theme ('dark' or 'light') to localStorage.
   */
  function saveTheme(theme) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch (error) {
      // Ignore storage errors for non-critical UI preferences
    }
  }

  // Expose only the public API needed by the rest of the app
  return {
    getJobs,
    saveJobs,
    addJob,
    updateJob,
    deleteJob,
    getTheme,
    saveTheme
  };
})();
