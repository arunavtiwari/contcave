import { replaceContacts } from "@/lib/ai/contactPatterns";

export const redactPersonalData = (text: string) => replaceContacts(text, { email: "[email]", phone: "[phone]" });

export const containsPersonalData = (text: string) => redactPersonalData(text) !== text;
