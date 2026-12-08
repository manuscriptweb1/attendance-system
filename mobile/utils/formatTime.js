/**
 * Mandatory 12-Hour Time Formatter for Mobile App
 * Formats timestamps in the company's configured timezone (from Company Country/Timezone).
 */
let activeCompanyTimeZone = 'Asia/Kolkata';

export const setCompanyTimeZone = (tz) => {
  if (!tz || typeof tz !== 'string') return;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz.trim() });
    activeCompanyTimeZone = tz.trim();
  } catch {
    // keep current fallback
  }
};

export const getCompanyTimeZone = () => activeCompanyTimeZone || 'Asia/Kolkata';

export const format24To12Hour = (timeVal, explicitTz = null) => {
  if (!timeVal) return '—';
  const tz = explicitTz || getCompanyTimeZone();
  try {
    // If it's a full ISO date string or Date object
    if (
      timeVal instanceof Date ||
      (typeof timeVal === 'string' && (timeVal.includes('T') || timeVal.includes('-') || timeVal.includes('/')))
    ) {
      let normalized = timeVal;
      if (typeof timeVal === 'string') {
        const trimmed = timeVal.trim();
        // If ISO-like without explicit timezone offset, treat as UTC
        if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(trimmed)) {
          normalized = `${trimmed.replace(' ', 'T')}Z`;
        }
      }
      const d = normalized instanceof Date ? normalized : new Date(normalized);
      if (!isNaN(d.getTime())) {
        return d.toLocaleTimeString('en-US', {
          timeZone: tz,
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        });
      }
    }

    // If it's a 24-hour time string like "16:05:00" or "09:30"
    if (typeof timeVal === 'string' && timeVal.includes(':')) {
      const parts = timeVal.split(':');
      let hours = parseInt(parts[0], 10);
      const minutes = parts[1] || '00';
      if (isNaN(hours)) return timeVal;
      const ampm = hours >= 12 ? 'PM' : 'AM';
      hours = hours % 12;
      hours = hours ? hours : 12; // '0' becomes '12'
      return `${hours}:${minutes.padStart(2, '0')} ${ampm}`;
    }

    return String(timeVal);
  } catch {
    return '—';
  }
};

export const formatHoursMinutes = (minutes, { compact = false } = {}) => {
  const total = Math.max(0, Math.round(Number(minutes || 0)));
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  if (compact) {
    if (hours <= 0) return `${mins}m`;
    if (mins === 0) return `${hours}h`;
    return `${hours}h ${String(mins).padStart(2, '0')}m`;
  }
  if (hours <= 0) return `${mins} ${mins === 1 ? 'min' : 'mins'}`;
  if (mins === 0) return `${hours} ${hours === 1 ? 'hr' : 'hrs'}`;
  return `${hours} ${hours === 1 ? 'hr' : 'hrs'} ${mins} ${mins === 1 ? 'min' : 'mins'}`;
};

export const formatDecimalHoursToHrMin = (decimalHours, { compact = false } = {}) => {
  if (decimalHours === null || decimalHours === undefined || decimalHours === '') return '—';
  const num = Number(decimalHours);
  if (!Number.isFinite(num) || num <= 0) return '—';
  return formatHoursMinutes(Math.round(num * 60), { compact });
};

export default format24To12Hour;
