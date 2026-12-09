// Small helpers for errors and input validation.
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function text(body, field, max, { required = true } = {}) {
  const value = typeof body?.[field] === 'string' ? body[field].trim() : '';
  const name = field.replaceAll('_', ' ');
  if (!value) {
    if (required) throw new HttpError(400, `Please enter the ${name}.`);
    return null;
  }
  if (value.length > max) throw new HttpError(400, `The ${name} must be ${max} characters or fewer.`);
  return value;
}

function oneOf(body, field, allowed) {
  if (!allowed.includes(body?.[field])) {
    throw new HttpError(400, `Please choose a valid ${field.replaceAll('_', ' ')}.`);
  }
  return body[field];
}

// A positive whole number, used for database ids.
function id(value, name) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > 2147483647) {
    throw new HttpError(400, `Please choose a valid ${name}.`);
  }
  return number;
}

// An optional measurement: blank becomes null.
function measurement(body, field, min, max, { decimal = false } = {}) {
  const raw = body?.[field];
  if (raw === undefined || raw === null || raw === '') return null;
  const number = Number(raw);
  if (!Number.isFinite(number) || number < min || number > max || (!decimal && !Number.isInteger(number))) {
    throw new HttpError(400, `The ${field.replaceAll('_', ' ')} must be between ${min} and ${max}.`);
  }
  return number;
}

function birthDate(body) {
  const value = text(body, 'date_of_birth', 10);
  const date = new Date(`${value}T00:00:00Z`);
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(date.getTime())
    && date.toISOString().startsWith(value) && value >= '1900-01-01' && date <= new Date();
  if (!valid) throw new HttpError(400, 'Please enter a valid date of birth.');
  return value;
}

module.exports = { HttpError, text, oneOf, id, measurement, birthDate };
