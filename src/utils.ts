/**
 * Shuffle an array in place
 */
export function shuffleArray<T>(array: T[]): T[] {
  const newArray = [...array]; // create a copy to maintain immutability
  let currentIndex = newArray.length;

  while (currentIndex !== 0) {
    const randomIndex = Math.floor(Math.random() * currentIndex);
    currentIndex--;
    [newArray[currentIndex], newArray[randomIndex]] = [
      newArray[randomIndex],
      newArray[currentIndex],
    ];
  }
  return newArray;
}

/**
 * Converts a past Date object into a human-readable "time ago" string.
 * ex. "3 hours ago", "yesterday", "5 months ago".
 * Returns "" for an invalid date, which Intl would otherwise throw on.
 */
export function timeAgo(date: Date, locale: string = "en"): string {
  if (Number.isNaN(date.getTime())) return "";

  const now = new Date();
  const diffInMilliseconds = now.getTime() - date.getTime();
  const diffInSeconds = Math.floor(diffInMilliseconds / 1000);

  const MINUTE = 60;
  const HOUR = MINUTE * 60;
  const DAY = HOUR * 24;
  const MONTH = DAY * 30;
  const YEAR = DAY * 365;

  type RelativeTimeUnit =
    | "second"
    | "minute"
    | "hour"
    | "day"
    | "month"
    | "year";

  let unit: RelativeTimeUnit;
  let value: number;

  // determine the largest relevant unit
  if (diffInSeconds < MINUTE) {
    unit = "second";
    value = diffInSeconds;
  } else if (diffInSeconds < HOUR) {
    unit = "minute";
    value = Math.floor(diffInSeconds / MINUTE);
  } else if (diffInSeconds < DAY) {
    unit = "hour";
    value = Math.floor(diffInSeconds / HOUR);
  } else if (diffInSeconds < MONTH) {
    unit = "day";
    value = Math.floor(diffInSeconds / DAY);
  } else if (diffInSeconds < YEAR) {
    unit = "month";
    value = Math.floor(diffInSeconds / MONTH);
  } else {
    unit = "year";
    value = Math.floor(diffInSeconds / YEAR);
  }

  // use Intl human-readable string
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });

  return rtf.format(0 - value, unit);
}

const ANONYMOUS_NAME = "Anonymous User";
/** Keep in sync with the `authorDisplay` limit in database.rules.json. */
const MAX_AUTHOR_NAME_LENGTH = 100;

/** Author name that is always safe to render, whatever the stored value is. */
export const getAuthorName = (authorDisplay: unknown): string =>
  typeof authorDisplay === "string" && authorDisplay
    ? authorDisplay.slice(0, MAX_AUTHOR_NAME_LENGTH)
    : ANONYMOUS_NAME;

export const formatCompactNumber = (number: number) => {
  return Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(number);
};

/**
 * How long after creation a post, reply, or sub-reply can still be edited.
 * Keep in sync with the `900000` literal in database.rules.json (rules can't
 * import constants).
 */
export const EDIT_WINDOW_MS = 15 * 60 * 1000;

/**
 * Milliseconds left in the edit window for content created at `createdAt`.
 * An object timestamp is a pending server-timestamp placeholder (the write
 * hasn't round-tripped yet), so the content was created just now. A missing
 * timestamp is treated as expired, matching the rules (which require a number).
 */
export const getEditWindowRemainingMs = (
  createdAt: number | object | undefined,
  now: number = Date.now(),
): number => {
  if (typeof createdAt === "number") return createdAt + EDIT_WINDOW_MS - now;
  if (createdAt && typeof createdAt === "object") return EDIT_WINDOW_MS;
  return -1;
};

/**
 * Whether content created at `createdAt` can still be edited at `now`.
 * Mirrors the server rule `now <= timestamp + 900000`.
 */
export const isWithinEditWindow = (
  createdAt: number | object | undefined,
  now: number = Date.now(),
): boolean => getEditWindowRemainingMs(createdAt, now) >= 0;

/** Valid stance scores for a reply, from strongest disagreement to agreement. */
export const STANCE_VALUES = [-3, -2, -1, 0, 1, 2, 3] as const;

const STANCE_LABELS: Record<number, string> = {
  [-3]: "Strongly disagree",
  [-2]: "Disagree",
  [-1]: "Somewhat disagree",
  0: "Neutral",
  1: "Somewhat agree",
  2: "Agree",
  3: "Strongly agree",
};

/** Formats a stance score with an explicit sign, ex. "+2", "0", "-1". */
export const formatStance = (score: number): string =>
  score > 0 ? `+${score}` : `${score}`;

/** Human-readable meaning of a stance score, ex. 2 → "Agree". */
export const getStanceLabel = (score: number): string =>
  STANCE_LABELS[score] ?? "Unknown";
