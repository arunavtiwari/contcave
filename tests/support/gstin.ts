import { gstinCheckCharacter } from "@/lib/invoice/gstin";

/** A GSTIN that passes the checksum: state code, PAN, first registration, "Z" and the check character. */
export function validGstin(stateCode: string, pan: string) {
  const first14 = `${stateCode}${pan}1Z`;
  return `${first14}${gstinCheckCharacter(first14)}`;
}
