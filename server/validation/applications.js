'use strict';

const { APPLICATION_FIELDS } = require('../repositories/applications');

const STATUSES = new Set(['Applied', 'Interview', 'Offer', 'Rejected']);
const STRING_LIMIT = 10000;
const CHILD_STRING_FIELDS = {
  events: ['id', 'type', 'date', 'title', 'notes', 'sourceInterviewId'],
  interviews: ['id', 'roundName', 'type', 'dateTime', 'feedback', 'result'],
  activity: ['id', 'type', 'label', 'details', 'at']
};

function isDateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(0);
  date.setFullYear(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function validateChildArray(name, value) {
  if (!Array.isArray(value)) return `${name} must be an array.`;
  if (value.length > 500) return `${name} cannot contain more than 500 items.`;
  for (const [index, item] of value.entries()) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return `${name}[${index}] must be an object.`;
    const allowed = CHILD_STRING_FIELDS[name];
    if (Object.keys(item).some((key) => !allowed.includes(key))) return `${name}[${index}] contains an unsupported field.`;
    for (const [key, fieldValue] of Object.entries(item)) {
      if (typeof fieldValue !== 'string' || fieldValue.length > STRING_LIMIT) return `${name}[${index}].${key} must be a string no longer than ${STRING_LIMIT} characters.`;
    }
    if (name === 'events') {
      if (!['interview', 'follow-up'].includes(item.type)) return `${name}[${index}].type is invalid.`;
      if (!isDateOnly(item.date)) return `${name}[${index}].date must be a valid YYYY-MM-DD date.`;
    }
    if (name === 'interviews' && item.result !== undefined && !['Pending', 'Passed', 'Failed'].includes(item.result)) return `${name}[${index}].result is invalid.`;
  }
  return null;
}

function validateApplication(input, { partial = false } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'Request body must be a JSON object.' };
  // Accept userId only to ignore it; the repository always assigns ownership
  // from the verified subject supplied by the route.
  const allowed = new Set([...APPLICATION_FIELDS, 'id', 'userId']);
  const unsupported = Object.keys(input).find((key) => !allowed.has(key));
  if (unsupported) return { error: `Unsupported field: ${unsupported}.` };
  if (!partial && (!String(input.company || '').trim() || !String(input.role || '').trim())) return { error: 'company and role are required.' };
  if (!partial && !isDateOnly(input.dateApplied)) return { error: 'dateApplied must be a valid YYYY-MM-DD date.' };
  if (!partial && !STATUSES.has(input.status)) return { error: 'status must be Applied, Interview, Offer, or Rejected.' };
  if (Object.hasOwn(input, 'company') && (typeof input.company !== 'string' || !input.company.trim() || input.company.length > 300)) return { error: 'company must be a non-empty string no longer than 300 characters.' };
  if (Object.hasOwn(input, 'role') && (typeof input.role !== 'string' || !input.role.trim() || input.role.length > 300)) return { error: 'role must be a non-empty string no longer than 300 characters.' };
  if (Object.hasOwn(input, 'status') && !STATUSES.has(input.status)) return { error: 'status must be Applied, Interview, Offer, or Rejected.' };
  if (Object.hasOwn(input, 'dateApplied') && !isDateOnly(input.dateApplied)) return { error: 'dateApplied must be a valid YYYY-MM-DD date.' };
  for (const field of APPLICATION_FIELDS) {
    if (!Object.hasOwn(input, field) || ['status', 'dateApplied', 'events', 'interviews', 'activity'].includes(field)) continue;
    if (typeof input[field] !== 'string' || input[field].length > STRING_LIMIT) return { error: `${field} must be a string no longer than ${STRING_LIMIT} characters.` };
  }
  if (Object.hasOwn(input, 'link') && input.link) {
    try { if (!['http:', 'https:'].includes(new URL(input.link).protocol)) return { error: 'link must use HTTP or HTTPS.' }; }
    catch { return { error: 'link must be a valid HTTP or HTTPS URL.' }; }
  }
  if (Object.hasOwn(input, 'recruiterEmail') && input.recruiterEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.recruiterEmail)) return { error: 'recruiterEmail must be a valid email address.' };
  for (const field of ['events', 'interviews', 'activity']) {
    if (Object.hasOwn(input, field)) {
      const error = validateChildArray(field, input[field]);
      if (error) return { error };
    }
  }
  if (partial && !APPLICATION_FIELDS.some((field) => Object.hasOwn(input, field))) return { error: 'At least one editable field must be provided.' };
  return { value: input };
}

module.exports = { validateApplication };
