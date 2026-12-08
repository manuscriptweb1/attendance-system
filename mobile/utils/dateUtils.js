/**
 * Date Utilities for Mobile App
 */
export const formatDate = (dateVal, options = {}) => {
  if (!dateVal) return '—';
  try {
    if (!options || Object.keys(options).length === 0) {
      return formatDateDMY(dateVal);
    }
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return '—';
    const defaultOpts = { day: '2-digit', month: 'short', year: 'numeric' };
    return d.toLocaleDateString('en-GB', { ...defaultOpts, ...options });
  } catch {
    return '—';
  }
};

/**
 * Formats any YYYY-MM-DD / ISO date into DD-MM-YYYY (e.g. 25-11-2026).
 */
export const formatDateDMY = (dateVal) => {
  if (!dateVal) return '—';
  try {
    if (typeof dateVal === 'string') {
      const m = dateVal.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (m) return `${m[3]}-${m[2]}-${m[1]}`;
      const dmy = dateVal.trim().match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
      if (dmy) return `${dmy[1]}-${dmy[2]}-${dmy[3]}`;
    }
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return '—';
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${day}-${month}-${year}`;
  } catch {
    return '—';
  }
};

export const formatMinutesToReadable = (mins) => {
  const total = Math.max(0, Math.round(Number(mins) || 0));
  const h = Math.floor(total / 60);
  const m = total % 60;
  const hourStr = h === 1 ? '1 hour' : `${h} hours`;
  const minStr = m === 1 ? '1 minute' : `${m} minutes`;
  if (h > 0 && m > 0) return `${hourStr} ${minStr}`;
  if (h > 0) return hourStr;
  return minStr;
};

/**
 * Normalizes any YYYY-MM-DD substrings and duration substrings
 * inside notification titles/bodies into readable grammar
 * (e.g. "(04:42 late)" -> "(4 hours 42 minutes late)", "(247m late)" -> "(4 hours 7 minutes late)").
 */
export const formatNotificationTextDates = (text) => {
  if (!text || typeof text !== 'string') return text || '';
  let out = text.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, '$3-$2-$1');
  out = out.replace(
    /\((\d{1,2}):(\d{2})(\s+late)?\)(?!\s*(?:AM|PM))/gi,
    (_, h, m, lateSuffix) => `(${formatMinutesToReadable(Number(h) * 60 + Number(m))}${lateSuffix ? ' late' : ''})`
  );
  out = out.replace(
    /\b(\d{1,2}):(\d{2})\s+late\b/gi,
    (_, h, m) => `${formatMinutesToReadable(Number(h) * 60 + Number(m))} late`
  );
  out = out.replace(
    /\b(\d+)\s*(?:hrs?|hours?|h)\s+(\d+)\s*(?:m|mins?|minutes?)\b/gi,
    (_, h, m) => formatMinutesToReadable(Number(h) * 60 + Number(m))
  );
  out = out.replace(
    /\((\d+)\s*(?:m|mins?|minutes?)(\s+late)?\)/gi,
    (_, mins, lateSuffix) => `(${formatMinutesToReadable(mins)}${lateSuffix ? ' late' : ''})`
  );
  out = out.replace(
    /\b(\d+)\s*(?:mins?|minutes?)\b/gi,
    (_, mins) => formatMinutesToReadable(mins)
  );
  out = out.replace(
    /\((\d+(?:\.\d+)?)\s*(?:hrs?|hours?|h)\)/gi,
    (_, hrs) => `(${formatMinutesToReadable(Math.round(Number(hrs) * 60))})`
  );
  return out;
};

export const toYMD = (date = new Date()) => {
  const d = new Date(date);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const calculateTenureBreakdown = (startDate) => {
  if (!startDate) return '—';
  try {
    const start = new Date(startDate);
    const now = new Date();
    if (isNaN(start.getTime())) return '—';

    let years = now.getFullYear() - start.getFullYear();
    let months = now.getMonth() - start.getMonth();
    let days = now.getDate() - start.getDate();

    if (days < 0) {
      months -= 1;
      const prevMonthLastDay = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
      days += prevMonthLastDay;
    }
    if (months < 0) {
      years -= 1;
      months += 12;
    }
    if (years < 0) return '0 Days';

    const parts = [];
    if (years > 0) parts.push(`${years} ${years === 1 ? 'Year' : 'Years'}`);
    if (months > 0) parts.push(`${months} ${months === 1 ? 'Month' : 'Months'}`);
    if (days > 0 || parts.length === 0) parts.push(`${days} ${days === 1 ? 'Day' : 'Days'}`);

    return parts.join(', ');
  } catch {
    return '—';
  }
};
