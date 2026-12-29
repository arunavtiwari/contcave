import { Prisma } from "@prisma/client";

type RawDoc = Record<string, unknown>;
type Where = Record<string, unknown>;

const isOid = (value: unknown) => typeof value === "string" && /^[a-f\d]{24}$/.test(value);

export const oid = (id: string) => ({ $oid: id });
export const date = (value: Date) => ({ $date: value.toISOString() });

const toRaw = (value: unknown): unknown => (value instanceof Date ? date(value) : isOid(value) ? oid(value as string) : value);
const fromRaw = (value: unknown): unknown => {
  const wrapped = value as { $oid?: string; $date?: string } | null | undefined;
  return wrapped?.$oid ?? (wrapped?.$date ? new Date(wrapped.$date) : value);
};
const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function matchesRaw(doc: RawDoc, filter: Where): boolean {
  return Object.entries(filter).every(([field, condition]) => {
    if (field === "$or") return (condition as Where[]).some((option) => matchesRaw(doc, option));
    const value = doc[field];
    const { $in, $lt } = condition as { $in?: unknown[]; $lt?: { $date: string } };
    if ($in) return $in.some((wanted) => isSame(value, wanted) || (Array.isArray(value) && value.some((item) => isSame(item, wanted))));
    // Like MongoDB, a date comparison only ever matches real dates, never null or a missing field.
    const stored = (value as { $date?: string } | null | undefined)?.$date;
    return stored !== undefined && new Date(stored) < new Date($lt!.$date);
  });
}

/** One collection of raw documents in memory, with the few Prisma calls the photo and draft code makes. */
export class FakeCollection {
  docs: RawDoc[] = [];

  constructor(private readonly idField = "id") {}

  private matches(doc: RawDoc, where: Where): boolean {
    return Object.entries(where).every(([field, condition]) => {
      if (field === "OR") return (condition as Where[]).some((option) => this.matches(doc, option));
      const value = doc[field === this.idField ? "_id" : field];
      if (condition && typeof condition === "object" && "not" in condition) return value !== undefined && value !== condition.not;
      return isSame(value, toRaw(condition));
    });
  }

  private write(doc: RawDoc, data: RawDoc) {
    for (const [field, value] of Object.entries(data)) doc[field === this.idField ? "_id" : field] = toRaw(value);
  }

  findRaw = async ({ filter }: { filter: Where }): Promise<unknown> => structuredClone(this.docs.filter((doc) => matchesRaw(doc, filter)));

  findUnique = async ({ where }: { where: Where }) => {
    const doc = this.docs.find((candidate) => this.matches(candidate, where));
    return doc ? { ...Object.fromEntries(Object.entries(doc).map(([field, value]) => [field, fromRaw(value)])), [this.idField]: fromRaw(doc._id) } : null;
  };

  create = async ({ data }: { data: RawDoc }) => {
    if (await this.findUnique({ where: { [this.idField]: data[this.idField] } })) {
      throw new Prisma.PrismaClientKnownRequestError("duplicate", { code: "P2002", clientVersion: "6" });
    }
    const doc: RawDoc = {};
    this.write(doc, { revision: 1, updatedAt: new Date(), ...data });
    this.docs.push(doc);
    return { revision: doc.revision };
  };

  updateMany = async ({ where, data }: { where: Where; data: RawDoc }) => {
    const found = this.docs.filter((doc) => this.matches(doc, where));
    found.forEach((doc) => this.write(doc, { updatedAt: new Date(), ...data }));
    return { count: found.length };
  };

  deleteMany = async ({ where }: { where: Where }) => {
    const before = this.docs.length;
    this.docs = this.docs.filter((doc) => !this.matches(doc, where));
    return { count: before - this.docs.length };
  };
}
