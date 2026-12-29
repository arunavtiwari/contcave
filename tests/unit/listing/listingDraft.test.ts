import "fake-indexeddb/auto";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { fromDraftValues, isBlankForm, localMediaIn, toDraftValues } from "@/components/modals/rent-steps/draftValues";
import { rentFormDefaults } from "@/components/modals/rent-steps/listingPayload";
import { getActiveSteps, resumeStep, STEP_KEYS, STEPS } from "@/components/modals/rent-steps/steps";
import { keepLocalFiles } from "@/lib/storage/localFiles";
import { fileFromLocalUrl } from "@/lib/storage/upload";

const { files } = vi.hoisted(() => ({ files: new Map<string, Blob>() }));

vi.mock("@/lib/storage/upload", () => ({
    uploadToR2: vi.fn(),
    fileFromLocalUrl: vi.fn(async (url: string) => {
        const file = files.get(url);
        if (!file) throw new Error("Unable to read the selected media file");
        return file;
    }),
}));

const USER = "host-1";
const SAVED = "https://assets.contcave.com/saved.webp";

const pick = (content: string) => {
    const file = new Blob([content], { type: "image/png" });
    const url = URL.createObjectURL(file);
    files.set(url, file);
    return url;
};
const formWith = (values: Partial<ReturnType<typeof rentFormDefaults>>) => ({ ...rentFormDefaults(), ...values });
const textOf = async (url: string) => (await fetch(url)).text();

beforeEach(async () => {
    await Promise.all([keepLocalFiles(USER, []), keepLocalFiles("host-2", [])]);
    vi.mocked(fileFromLocalUrl).mockClear();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

describe("draft values", () => {
    it("never include documents, the signature or its consent", () => {
        const draft = toDraftValues(formWith({
            title: "White Loft",
            terms: true,
            agreementSignature: { url: "data:image/png;base64,AAAA" },
            verifications: { documents: [{ original_filename: "deed.pdf", file: new Blob(["deed"]) }] },
        }));
        expect(draft).toMatchObject({ title: "White Loft", terms: false, agreementSignature: null, verifications: null });
    });

    it("bring back files kept in this browser, in order", async () => {
        const form = formWith({ imageSrc: [pick("one"), SAVED, pick("two")] });
        await keepLocalFiles(USER, localMediaIn(form));
        const { values, hasLostMedia } = await fromDraftValues(USER, toDraftValues(form));

        const [first, saved, last] = values.imageSrc;
        expect([await textOf(first), saved, await textOf(last)]).toEqual(["one", SAVED, "two"]);
        expect(hasLostMedia).toBe(false);
    });

    it("drop files that were kept for another account or on another device, and keep the rest", async () => {
        const form = formWith({ title: "White Loft", imageSrc: [pick("one"), SAVED] });
        await keepLocalFiles(USER, localMediaIn(form));
        const { values, hasLostMedia } = await fromDraftValues("host-2", toDraftValues(form));
        expect(values).toMatchObject({ title: "White Loft", imageSrc: [SAVED] });
        expect(hasLostMedia).toBe(true);
    });

    it("keep a restored file under its first name, without storing it twice", async () => {
        const form = formWith({ imageSrc: [pick("one")] });
        await keepLocalFiles(USER, localMediaIn(form));
        const { values } = await fromDraftValues(USER, toDraftValues(form));
        await keepLocalFiles(USER, localMediaIn(values));

        expect(toDraftValues(values).imageSrc).toEqual(form.imageSrc);
        expect(fileFromLocalUrl).toHaveBeenCalledTimes(1);
    });

    it("forget a file once it's uploaded", async () => {
        const form = formWith({ imageSrc: [pick("one")] });
        await keepLocalFiles(USER, localMediaIn(form));
        await keepLocalFiles(USER, []);
        expect((await fromDraftValues(USER, toDraftValues(form))).values.imageSrc).toEqual([]);
    });

    it("fill in fields the saved draft doesn't have", async () => {
        expect((await fromDraftValues(USER, { title: "Old draft" })).values).toEqual(formWith({ title: "Old draft" }));
    });

    it("treat an untouched form as blank", () => {
        expect(isBlankForm(rentFormDefaults())).toBe(true);
        expect(isBlankForm(formWith({ title: "W" }))).toBe(false);
    });
});

describe("resumeStep", () => {
    const steps = getActiveSteps(false, "STANDARD", false);
    const resume = (saved: STEPS, hasPhotos: boolean) => resumeStep(steps, STEP_KEYS[saved], hasPhotos);

    it("returns to the saved step", () => expect(resume(STEPS.PACKAGES, true)).toBe(STEPS.PACKAGES));
    it("stops at documents, which a draft never keeps", () => expect(resume(STEPS.TERMS, true)).toBe(STEPS.VERIFICATION));
    it("goes back to photos when none are left", () => expect(resume(STEPS.PACKAGES, false)).toBe(STEPS.IMAGES));
    it("doesn't jump ahead to photos", () => expect(resume(STEPS.LOCATION, false)).toBe(STEPS.LOCATION));
    it("starts at the first step when the saved one no longer applies", () => {
        expect(resume(STEPS.SETS, true)).toBe(STEPS.CATEGORY);
        expect(resumeStep(steps, "removed-step", true)).toBe(STEPS.CATEGORY);
    });
});
