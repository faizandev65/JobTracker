/**
 * storage.js
 * Handles all localStorage read/write operations for JobTracker.
 * Keeping storage logic in its own file separates data persistence from UI rendering.
 */

const TrackrStorage = (() => {
  // Keys used in browser localStorage so our data doesn't collide with other apps
  const JOBS_STORAGE_KEY = 'jobtrackr_jobs_v1';
  const THEME_STORAGE_KEY = 'jobtrackr_theme_v1';
  const VALID_STATUSES = ['Applied', 'Interview', 'Offer', 'Rejected'];
  const VALID_EVENT_TYPES = ['interview', 'follow-up'];
  const VALID_INTERVIEW_RESULTS = ['Pending', 'Passed', 'Failed'];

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

  function isValidISODate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return false;
    }

    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(0);
    date.setFullYear(year, month - 1, day);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
  }

  function normalizeEvent(rawEvent) {
    if (!rawEvent || typeof rawEvent !== 'object') {
      return null;
    }

    const type = VALID_EVENT_TYPES.includes(rawEvent.type) ? rawEvent.type : null;
    const date = String(rawEvent.date || '').trim();
    if (!type || !isValidISODate(date)) {
      return null;
    }

    return {
      id: typeof rawEvent.id === 'string' && rawEvent.id.trim() ? rawEvent.id : generateId(),
      type,
      date,
      title: String(rawEvent.title || '').trim(),
      notes: String(rawEvent.notes || '').trim(),
      ...(typeof rawEvent.sourceInterviewId === 'string' ? { sourceInterviewId: rawEvent.sourceInterviewId } : {})
    };
  }

  function normalizeInterview(rawInterview) {
    if (!rawInterview || typeof rawInterview !== 'object') return null;
    const result = VALID_INTERVIEW_RESULTS.includes(rawInterview.result) ? rawInterview.result : 'Pending';
    return {
      id: typeof rawInterview.id === 'string' && rawInterview.id.trim() ? rawInterview.id : generateId(),
      roundName: String(rawInterview.roundName || '').trim(),
      type: String(rawInterview.type || '').trim(),
      dateTime: String(rawInterview.dateTime || '').trim(),
      feedback: String(rawInterview.feedback || '').trim(),
      result
    };
  }

  function normalizeActivity(item) {
    if (!item || typeof item !== 'object') return null;
    return {
      id: typeof item.id === 'string' && item.id.trim() ? item.id : generateId(),
      type: String(item.type || 'note').trim(),
      label: String(item.label || 'Application updated').trim(),
      details: String(item.details || '').trim(),
      at: String(item.at || new Date().toISOString())
    };
  }

  function createActivity(type, label, details = '') {
    return { id: generateId(), type, label, details, at: new Date().toISOString() };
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
      notes: String(rawJob.notes || '').trim(),
      events: Array.isArray(rawJob.events)
        ? rawJob.events.map(normalizeEvent).filter(Boolean)
        : [],
      recruiterName: String(rawJob.recruiterName || '').trim(),
      recruiterEmail: String(rawJob.recruiterEmail || '').trim(),
      recruiterPhone: String(rawJob.recruiterPhone || '').trim(),
      recruiterLinkedIn: String(rawJob.recruiterLinkedIn || '').trim(),
      companyWebsite: String(rawJob.companyWebsite || '').trim(),
      companyLocation: String(rawJob.companyLocation || '').trim(),
      jobDescription: String(rawJob.jobDescription || '').trim(),
      jobSource: String(rawJob.jobSource || '').trim(),
      expectedSalary: String(rawJob.expectedSalary || '').trim(),
      offeredSalary: String(rawJob.offeredSalary || '').trim(),
      noticePeriod: String(rawJob.noticePeriod || '').trim(),
      interviews: Array.isArray(rawJob.interviews)
        ? rawJob.interviews.map(normalizeInterview).filter(Boolean)
        : [],
      activity: Array.isArray(rawJob.activity)
        ? rawJob.activity.map(normalizeActivity).filter(Boolean)
        : []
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
        const sampleJobs = getSampleJobs().map(normalizeJob).filter(Boolean);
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
      id: generateId(),
      activity: [...(Array.isArray(jobData.activity) ? jobData.activity : []), createActivity('created', 'Application created')]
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
        const additions = [];
        if (updatedData.status && updatedData.status !== job.status) {
          additions.push(createActivity('status', `Status changed to ${updatedData.status}`, `${job.status} → ${updatedData.status}`));
        }
        if (Object.prototype.hasOwnProperty.call(updatedData, 'offeredSalary') && updatedData.offeredSalary !== job.offeredSalary) {
          additions.push(createActivity('offer', 'Offer details updated', updatedData.offeredSalary ? `Offered salary: ${updatedData.offeredSalary}` : 'Offered salary removed'));
        }
        if (Array.isArray(updatedData.interviews)) {
          updatedData.interviews.forEach((interview) => {
            const previous = job.interviews.find((item) => item.id === interview.id);
            if (!previous) additions.push(createActivity('interview', 'Interview scheduled', `${interview.roundName || 'Interview round'}${interview.dateTime ? ` · ${interview.dateTime}` : ''}`));
            else {
              if (previous.dateTime !== interview.dateTime) additions.push(createActivity('interview', interview.dateTime ? 'Interview rescheduled' : 'Interview date cleared', `${interview.roundName || 'Interview round'}${interview.dateTime ? ` · ${interview.dateTime}` : ''}`));
              if (previous.result !== interview.result) additions.push(createActivity('interview', `Interview result: ${interview.result}`, interview.roundName || 'Interview round'));
            }
          });
          job.interviews.forEach((interview) => {
            if (!updatedData.interviews.some((item) => item.id === interview.id)) additions.push(createActivity('interview', 'Interview round removed', interview.roundName || 'Interview round'));
          });
        }
        const activity = [...job.activity, ...additions];
        updatedJob = normalizeJob({ ...job, ...updatedData, activity, id: job.id });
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

  /** Adds an interview or follow-up reminder to an application without changing storage keys. */
  function addEvent(jobId, eventData) {
    const jobs = getJobs();
    const job = jobs.find((item) => item.id === jobId);
    const event = normalizeEvent({ ...eventData, id: generateId() });
    if (!job || !event) {
      return null;
    }

    job.events.push(event);
    job.activity.push(createActivity(event.type === 'interview' ? 'interview' : 'follow-up', event.type === 'interview' ? 'Interview scheduled' : 'Follow-up scheduled', `${event.title || 'Reminder'} · ${event.date}`));
    return saveJobs(jobs) ? event : null;
  }

  /** Updates one scheduled event while retaining its ID and the parent application. */
  function updateEvent(jobId, eventId, updatedData) {
    const jobs = getJobs();
    const job = jobs.find((item) => item.id === jobId);
    if (!job) {
      return null;
    }

    const eventIndex = job.events.findIndex((event) => event.id === eventId);
    if (eventIndex === -1) {
      return null;
    }

    const previousEvent = job.events[eventIndex];
    const updatedEvent = normalizeEvent({ ...previousEvent, ...updatedData, id: eventId });
    if (!updatedEvent) {
      return null;
    }

    job.events[eventIndex] = updatedEvent;
    if (updatedEvent.type === 'interview' && !updatedEvent.sourceInterviewId && updatedEvent.date !== previousEvent.date) {
      job.activity.push(createActivity('interview', 'Interview rescheduled', `${updatedEvent.title || 'Interview'} · ${updatedEvent.date}`));
    }
    return saveJobs(jobs) ? updatedEvent : null;
  }

  /** Removes a reminder from its application and persists the remaining data. */
  function deleteEvent(jobId, eventId) {
    const jobs = getJobs();
    const job = jobs.find((item) => item.id === jobId);
    if (!job) {
      return false;
    }

    const deletedEvent = job.events.find((event) => event.id === eventId);
    const remainingEvents = job.events.filter((event) => event.id !== eventId);
    if (remainingEvents.length === job.events.length) {
      return false;
    }

    job.events = remainingEvents;
    if (deletedEvent && !deletedEvent.sourceInterviewId) job.activity.push(createActivity('event', 'Reminder deleted', deletedEvent.title || deletedEvent.type));
    return saveJobs(jobs);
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
    addEvent,
    updateEvent,
    deleteEvent,
    getTheme,
    saveTheme
  };
})();
