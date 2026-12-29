import crypto from "node:crypto";

import { afterEach, describe, expect, it } from "vitest";

import { deleteListingDraft, getListingDraft, saveListingDraft } from "@/lib/listing/drafts";
import { findRefsInUse } from "@/lib/storage/referencedMedia";
import { listingDraftSchema } from "@/schemas/listingDraft";

import { createUserFixture, prisma } from "../support/db";

const objectId = () => crypto.randomBytes(12).toString("hex");
const users: string[] = [];

const createHost = async (suffix: string) => {
  const { user } = await createUserFixture({ role: "OWNER", verified: true, suffix });
  users.push(user.id);
  return user.id;
};

afterEach(async () => {
  await prisma.listingDraft.deleteMany({ where: { userId: { in: users } } });
});

describe("listing drafts in the database", () => {
  it("keeps one draft per host, protects its photos and deletes it", async () => {
    const host = await createHost("draft-one");
    const photo = `https://assets.contcave.com/users/${host}/one.webp`;
    const draft = (over: object) =>
      listingDraftSchema.parse({ listingId: objectId(), step: "images", uploads: [photo], revision: 0, editorId: objectId(), values: { title: "Loft", imageSrc: [photo] }, ...over });

    const results = await Promise.allSettled([saveListingDraft(host, draft({})), saveListingDraft(host, draft({}))]);
    expect(results.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"]);

    const saved = await getListingDraft(host);
    expect(saved).toMatchObject({ revision: 1, values: { title: "Loft" } });
    expect(await findRefsInUse([photo], host)).toContain(photo);

    await deleteListingDraft(host, saved!.listingId);
    expect(await getListingDraft(host)).toBeNull();
  });
});
