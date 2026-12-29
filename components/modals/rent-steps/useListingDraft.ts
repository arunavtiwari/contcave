import { useCallback, useEffect, useRef, useState } from "react";
import type { UseFormGetValues, UseFormWatch } from "react-hook-form";

import { deleteListingDraftAction, getListingDraftAction, saveListingDraftAction } from "@/app/actions/listingDraftActions";
import { toast } from "@/components/ui/Toast";
import { createObjectId } from "@/lib/db/objectId";
import { keepLocalFiles } from "@/lib/storage/localFiles";

import { fromDraftValues, isBlankForm, localMediaIn, toDraftValues } from "./draftValues";
import type { RentModalFormValues } from "./listingPayload";
import { STEP_KEYS, type STEPS } from "./steps";

const SAVE_DELAY_MS = 2_000;
const NOT_SAVED = "Your draft couldn't be saved. Check your connection.";

export type RestoredDraft = { step: string; values: RentModalFormValues; hasLostMedia: boolean };

type Options = {
  userId?: string;
  step: STEPS;
  watch: UseFormWatch<RentModalFormValues>;
  getValues: UseFormGetValues<RentModalFormValues>;
  onRestore: (draft: RestoredDraft) => void;
};

/** Saves the listing form to the host's account as they work, one draft per host, until the listing is created. */
export default function useListingDraft({ userId, step, watch, getValues, onRestore }: Options) {
  const [isReady, setIsReady] = useState(!userId);
  const [listingId, setListingId] = useState(createObjectId);
  const [editorId] = useState(createObjectId);
  const uploads = useRef<string[]>([]);
  const revision = useRef(0);
  const lastSaved = useRef<string | null>(null);
  const isRestored = useRef(false);
  const hasWarned = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef({ listingId, step: STEP_KEYS[step] });
  const saving = useRef<Promise<void>>(Promise.resolve());

  const currentDraft = useCallback(
    () => ({ ...latest.current, uploads: uploads.current, values: toDraftValues(getValues()) }),
    [getValues]
  );

  const saveOnce = useCallback(async () => {
    if (!userId) return;
    const formValues = getValues();
    if (lastSaved.current === null && isBlankForm(formValues)) return;

    const draft = currentDraft();
    const snapshot = JSON.stringify(draft);
    if (snapshot === lastSaved.current) return;

    void keepLocalFiles(userId, localMediaIn(formValues));
    const result = await saveListingDraftAction({ ...draft, revision: revision.current, editorId }).catch(() => null);
    if (draft.listingId !== latest.current.listingId) return;
    if (result?.data) {
      revision.current = result.data.revision;
      lastSaved.current = snapshot;
      hasWarned.current = false;
    } else if (!hasWarned.current) {
      hasWarned.current = true;
      toast.error(result?.error ?? NOT_SAVED);
    }
  }, [userId, editorId, getValues, currentDraft]);

  const cancelScheduled = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
  }, []);

  /** One save at a time, so each one builds on the revision before it. */
  const saveNow = useCallback(() => {
    cancelScheduled();
    saving.current = saving.current.then(saveOnce);
    return saving.current;
  }, [cancelScheduled, saveOnce]);

  const scheduleSave = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(saveNow, SAVE_DELAY_MS);
  }, [saveNow]);

  useEffect(() => {
    if (!userId) return;
    let isCurrent = true;
    const load = async () => {
      const result = await getListingDraftAction().catch(() => null);
      const draft = result?.data;
      const restored = draft && (await fromDraftValues(userId, draft.values));
      if (!isCurrent) return;
      if (draft && restored) {
        revision.current = draft.revision;
        isRestored.current = true;
        setListingId(draft.listingId);
        onRestore({ ...restored, step: draft.step });
      } else if (!result?.success) {
        toast.error(result?.error ?? "Your saved draft couldn't be loaded. Check your connection.");
      }
      setIsReady(true);
    };
    void load();
    return () => {
      isCurrent = false;
    };
  }, [userId, onRestore]);

  useEffect(() => {
    latest.current = { listingId, step: STEP_KEYS[step] };
    if (!isReady) return;
    if (isRestored.current) {
      // Only opening a draft must not save it, or it would lock out the device that's still editing it.
      isRestored.current = false;
      lastSaved.current = JSON.stringify(currentDraft());
      return;
    }
    scheduleSave();
  }, [isReady, listingId, step, scheduleSave, currentDraft]);

  useEffect(() => {
    if (!isReady) return;
    const subscription = watch(scheduleSave);
    const savePending = () => {
      if (timer.current !== undefined) void saveNow();
    };
    const saveWhenHidden = () => {
      if (document.visibilityState === "hidden") savePending();
    };
    document.addEventListener("visibilitychange", saveWhenHidden);
    return () => {
      subscription.unsubscribe();
      document.removeEventListener("visibilitychange", saveWhenHidden);
      savePending();
    };
  }, [isReady, watch, scheduleSave, saveNow]);

  const addUpload = useCallback((url: string) => {
    uploads.current = [...uploads.current, url];
  }, []);

  const forgetDraft = useCallback(() => {
    cancelScheduled();
    uploads.current = [];
    revision.current = 0;
    lastSaved.current = null;
    const nextId = createObjectId();
    latest.current = { ...latest.current, listingId: nextId };
    setListingId(nextId);
    if (userId) void keepLocalFiles(userId, []);
  }, [userId, cancelScheduled]);

  /** Saves first, so the draft lists every uploaded file, then deletes it and starts a new one. */
  const deleteDraft = useCallback(async () => {
    await saveNow();
    const result = await deleteListingDraftAction({ listingId }).catch(() => null);
    if (!result?.success) {
      toast.error(result?.error ?? "Your draft couldn't be deleted. Check your connection.");
      return false;
    }
    forgetDraft();
    return true;
  }, [listingId, saveNow, forgetDraft]);

  return { isReady, listingId, addUpload, saveNow, forgetDraft, deleteDraft };
}
