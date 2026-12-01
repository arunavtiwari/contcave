const GST_STATE_CODES: Record<string, string> = {
  "Jammu and Kashmir": "01",
  "Himachal Pradesh": "02",
  Punjab: "03",
  Chandigarh: "04",
  Uttarakhand: "05",
  Haryana: "06",
  Delhi: "07",
  Rajasthan: "08",
  "Uttar Pradesh": "09",
  Bihar: "10",
  Sikkim: "11",
  "Arunachal Pradesh": "12",
  Nagaland: "13",
  Manipur: "14",
  Mizoram: "15",
  Tripura: "16",
  Meghalaya: "17",
  Assam: "18",
  "West Bengal": "19",
  Jharkhand: "20",
  Odisha: "21",
  Chhattisgarh: "22",
  "Madhya Pradesh": "23",
  Gujarat: "24",
  "Dadra and Nagar Haveli and Daman and Diu": "26",
  Maharashtra: "27",
  "Andhra Pradesh": "37",
  Karnataka: "29",
  Goa: "30",
  Lakshadweep: "31",
  Kerala: "32",
  "Tamil Nadu": "33",
  Puducherry: "34",
  "Andaman and Nicobar Islands": "35",
  Telangana: "36",
  Ladakh: "38",
};

export const GST_STATE_NAMES_BY_CODE = Object.entries(GST_STATE_CODES).reduce<Record<string, string>>(
  (acc, [name, code]) => {
    acc[code] = name;
    return acc;
  },
  {},
);

export function getGstStateCodeFromStateName(state: string | null | undefined) {
  if (!state) return null;
  const normalized = state.trim().toLowerCase();
  const match = Object.entries(GST_STATE_CODES).find(([name]) => name.toLowerCase() === normalized);
  return match?.[1] || null;
}

export function isValidGstStateCode(code: string | null | undefined) {
  return Boolean(code && GST_STATE_NAMES_BY_CODE[code]);
}

/** Union territories without a legislature, where UTGST replaces SGST (UTGST Act s.2(8)). */
export const UTGST_STATE_CODES: ReadonlySet<string> = new Set(["04", "26", "31", "35", "38"]);

export function gstStateLabel(code: string) {
  const name = GST_STATE_NAMES_BY_CODE[code];
  if (!name) throw new Error(`Unknown GST state code ${code}`);
  return `${name} (${code})`;
}
