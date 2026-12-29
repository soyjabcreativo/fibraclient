const MONTHS_ES_SHORT = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

/**
 * Extracts a valid recurring day of the month (1–31) from:
 * - A day number or string ("14", "05", 14)
 * - An ISO date ("2027-01-14")
 * - A DD/MM/YYYY date ("14/01/2027")
 * - Human-readable text ("Día 14 de cada mes", "los 14")
 */
export function parseCutoffDay(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    return Number.isInteger(raw) && raw >= 1 && raw <= 31 ? raw : null;
  }

  const text = String(raw).trim();
  if (!text) return null;

  // Plain 1–2 digit day ("5", "14", "05")
  if (/^\d{1,2}$/.test(text)) {
    const n = Number(text);
    return n >= 1 && n <= 31 ? n : null;
  }

  // ISO YYYY-MM-DD (or YYYY-MM-DDTHH:mm...)
  const isoMatch = text.match(/^\d{4}-\d{1,2}-(\d{1,2})(?:$|[^\d])/);
  if (isoMatch) {
    const n = Number(isoMatch[1]);
    return n >= 1 && n <= 31 ? n : null;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = text.match(/^(\d{1,2})[/-]\d{1,2}[/-]\d{4}$/);
  if (dmyMatch) {
    const n = Number(dmyMatch[1]);
    return n >= 1 && n <= 31 ? n : null;
  }

  // Text such as "Día 14", "14 de cada mes", "los 14"
  const textMatch = text.match(/\b([1-9]|[12]\d|3[01])\b/);
  if (textMatch) {
    const n = Number(textMatch[1]);
    return n >= 1 && n <= 31 ? n : null;
  }

  return null;
}

/** Normalizes any valid cutoff input into a clean recurring day string ("1".."31"), or "" if blank/invalid. */
export function normalizeCutoffValue(raw: string | number | null | undefined): string {
  const day = parseCutoffDay(raw);
  return day !== null ? String(day) : '';
}

/** Formats a cutoff value for detail displays: "Día 14 de cada mes" (or "" if blank). */
export function formatCutoffDay(raw: string | number | null | undefined): string {
  const day = parseCutoffDay(raw);
  return day !== null ? `Día ${day} de cada mes` : '';
}

/** Formats a cutoff value for compact table cells/PDFs: "Día 14" (or "" if blank). */
export function formatCutoffDayShort(raw: string | number | null | undefined): string {
  const day = parseCutoffDay(raw);
  return day !== null ? `Día ${day}` : '';
}

function daysInMonth(year: number, monthIndex0: number): number {
  return new Date(Date.UTC(year, monthIndex0 + 1, 0)).getUTCDate();
}

/**
 * Computes the next calendar ISO date (YYYY-MM-DD) for a recurring monthly cutoff day.
 * When `strictlyFuture` is true (e.g. immediately after recording a payment), advances to
 * the following month if the target day in the current month is today or already passed.
 */
export function getNextCutoffDate(
  raw: string | number | null | undefined,
  referenceIso?: string,
  strictlyFuture = false,
): string | null {
  const day = parseCutoffDay(raw);
  if (day === null) return null;

  let refYear: number;
  let refMonth0: number;
  let refDay: number;

  const isoParts = referenceIso?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoParts) {
    refYear = Number(isoParts[1]);
    refMonth0 = Number(isoParts[2]) - 1;
    refDay = Number(isoParts[3]);
  } else {
    const now = new Date();
    refYear = now.getFullYear();
    refMonth0 = now.getMonth();
    refDay = now.getDate();
  }

  let targetYear = refYear;
  let targetMonth0 = refMonth0;
  let targetDay = Math.min(day, daysInMonth(targetYear, targetMonth0));

  const alreadyPassed = strictlyFuture ? targetDay <= refDay : targetDay < refDay;
  if (alreadyPassed) {
    targetMonth0 += 1;
    if (targetMonth0 > 11) {
      targetMonth0 = 0;
      targetYear += 1;
    }
    targetDay = Math.min(day, daysInMonth(targetYear, targetMonth0));
  }

  return `${targetYear}-${String(targetMonth0 + 1).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`;
}

/** Formats an ISO date (YYYY-MM-DD) in concise Spanish without timezone shifts: "14 ene 2027". */
export function formatIsoDateShortEs(iso: string | null | undefined): string {
  if (!iso) return '';
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return iso;
  const year = m[1];
  const monthIdx = Number(m[2]) - 1;
  const day = Number(m[3]);
  const monthName = MONTHS_ES_SHORT[monthIdx];
  if (!monthName) return iso;
  return `${day} ${monthName} ${year}`;
}

/** Convenience label for the next upcoming payment date: "14 ene 2027". */
export function getNextCutoffLabel(
  raw: string | number | null | undefined,
  referenceIso?: string,
  strictlyFuture = false,
): string {
  return formatIsoDateShortEs(getNextCutoffDate(raw, referenceIso, strictlyFuture));
}

/** Returns true if today matches the client's recurring cutoff day (clamped for short months). */
export function isCutoffDueToday(
  raw: string | number | null | undefined,
  referenceIso?: string,
): boolean {
  const nextIso = getNextCutoffDate(raw, referenceIso, false);
  if (!nextIso) return false;
  if (referenceIso) {
    return nextIso === referenceIso.slice(0, 10);
  }
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return nextIso === today;
}
