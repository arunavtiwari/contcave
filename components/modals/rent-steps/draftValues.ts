import { isLocalMedia, mapMediaRefs, mediaRefsOf } from "@/lib/listing/mediaUpload";
import { localFileName, restoreLocalFiles } from "@/lib/storage/localFiles";

import { rentFormDefaults, type RentModalFormValues } from "./listingPayload";

/** Ownership documents, the signature and its consent are never part of a draft. */
const withoutPrivateFields = (values: RentModalFormValues): RentModalFormValues => ({
  ...values,
  verifications: null,
  agreementSignature: null,
  terms: false,
});

export const localMediaIn = (values: RentModalFormValues) => mediaRefsOf(values).filter(isLocalMedia);

export const toDraftValues = (values: RentModalFormValues): RentModalFormValues => mapMediaRefs(withoutPrivateFields(values), localFileName);

export const isBlankForm = (values: RentModalFormValues) => JSON.stringify(toDraftValues(values)) === JSON.stringify(rentFormDefaults());

export async function fromDraftValues(
  userId: string,
  draft: Record<string, unknown>
): Promise<{ values: RentModalFormValues; hasLostMedia: boolean }> {
  const values: RentModalFormValues = { ...rentFormDefaults(), ...draft };
  const names = localMediaIn(values);
  const files = await restoreLocalFiles(userId, names);
  return {
    values: mapMediaRefs(values, (ref) => (isLocalMedia(ref) ? files.get(ref) ?? null : ref)),
    hasLostMedia: names.some((name) => !files.has(name)),
  };
}
