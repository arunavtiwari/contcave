const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

const joinWords = (...parts: string[]) => parts.filter(Boolean).join(" ");

function belowHundred(n: number): string {
  return n < 20 ? ONES[n] : joinWords(TENS[Math.floor(n / 10)], ONES[n % 10]);
}

function belowThousand(n: number): string {
  const hundreds = Math.floor(n / 100);
  return joinWords(hundreds ? `${ONES[hundreds]} Hundred` : "", belowHundred(n % 100));
}

const scaled = (n: number, scale: string, words: (value: number) => string) => (n ? `${words(n)} ${scale}` : "");

function indianWords(n: number): string {
  const crore = Math.floor(n / 10_000_000);
  const lakh = Math.floor((n % 10_000_000) / 100_000);
  const thousand = Math.floor((n % 100_000) / 1000);
  return joinWords(
    scaled(crore, "Crore", indianWords),
    scaled(lakh, "Lakh", belowHundred),
    scaled(thousand, "Thousand", belowHundred),
    belowThousand(n % 1000),
  );
}

/** An amount in rupees written out exactly to the paisa in Indian numbering, as printed on GST documents. */
export function amountInWords(value: number): string {
  const totalPaise = Math.round(Math.abs(value) * 100);
  const rupees = Math.floor(totalPaise / 100);
  const paise = totalPaise % 100;
  const rupeeWords = indianWords(rupees) || "Zero";
  const paiseWords = paise ? ` and ${belowHundred(paise)} ${paise === 1 ? "Paisa" : "Paise"}` : "";
  return `${value < 0 && totalPaise > 0 ? "Minus " : ""}Rupees ${rupeeWords}${paiseWords} Only`;
}
