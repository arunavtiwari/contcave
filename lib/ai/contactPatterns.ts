export const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;

const INTERNATIONAL_PHONE_PATTERN = /\+\d[\d\s-]{8,}\d/g;
const INDIAN_MOBILE_PATTERN = /(?<![\d₹.,])(?:\+?91[\s-]?|0)?[6-9]\d(?:[\s-]?\d){8}(?!\d)/g;

export const PHONE_PATTERNS = [INTERNATIONAL_PHONE_PATTERN, INDIAN_MOBILE_PATTERN] as const;

export const replaceContacts = (text: string, labels: { email: string; phone: string }) =>
    PHONE_PATTERNS.reduce((result, pattern) => result.replace(pattern, labels.phone), text.replace(EMAIL_PATTERN, labels.email));
