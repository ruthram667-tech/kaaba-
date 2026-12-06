const IST_TIMEZONE = 'Asia/Kolkata';

/**
 * Return YYYY-MM-DD and HH:mm in Asia/Kolkata for a given Date.
 */
function getISTParts(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') {
      parts[part.type] = part.value;
    }
  }
  const hour = parts.hour === '24' ? '00' : parts.hour;
  return {
    dateStr: `${parts.year}-${parts.month}-${parts.day}`,
    compactDate: `${parts.year}${parts.month}${parts.day}`,
    timeStr: `${hour}:${parts.minute}`,
    minutesFromMidnight: Number(hour) * 60 + Number(parts.minute),
  };
}

function parseTimeToMinutes(hhmm) {
  if (!/^\d{2}:\d{2}$/.test(hhmm || '')) return null;
  const [hh, mm] = hhmm.split(':').map(Number);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return hh * 60 + mm;
}

function isWithinOperatingHours(openTime, closeTime, now = new Date()) {
  const openMins = parseTimeToMinutes(openTime);
  const closeMins = parseTimeToMinutes(closeTime);
  if (openMins === null || closeMins === null) return true;

  const { minutesFromMidnight } = getISTParts(now);
  if (openMins <= closeMins) {
    return minutesFromMidnight >= openMins && minutesFromMidnight < closeMins;
  }
  // Overnight schedule e.g. 18:00 -> 02:00
  return minutesFromMidnight >= openMins || minutesFromMidnight < closeMins;
}

/**
 * Convert an IST calendar date string (YYYY-MM-DD) to UTC Date range [start, end).
 */
function getISTDayRange(dateStr) {
  const target = dateStr || getISTParts().dateStr;
  const start = new Date(`${target}T00:00:00.000+05:30`);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { dateStr: target, start, end };
}

function getISTCustomRange(fromDateStr, toDateStr) {
  const { start } = getISTDayRange(fromDateStr);
  const { end } = getISTDayRange(toDateStr);
  return { from: fromDateStr, to: toDateStr, start, end };
}

function formatISTDateTime(date) {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    dateStyle: 'medium',
    timeStyle: 'short',
    hour12: true,
  }).format(new Date(date));
}

module.exports = {
  IST_TIMEZONE,
  getISTParts,
  parseTimeToMinutes,
  isWithinOperatingHours,
  getISTDayRange,
  getISTCustomRange,
  formatISTDateTime,
};
