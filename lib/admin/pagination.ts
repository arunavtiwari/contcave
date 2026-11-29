import { z } from "zod";

export const ADMIN_PAGE_SIZES = [10, 20, 50] as const;
const DEFAULT_PAGE_SIZE = ADMIN_PAGE_SIZES[0];

export const adminPageSchema = z.object({
    page: z.coerce.number().int().min(1).max(100_000).catch(1),
    pageSize: z.coerce.number().int().refine((size) => ADMIN_PAGE_SIZES.some((option) => option === size)).catch(DEFAULT_PAGE_SIZE),
});

export type AdminPageQuery = z.output<typeof adminPageSchema>;

export const parseAdminPage = ({ page, pageSize }: { page?: unknown; pageSize?: unknown }): AdminPageQuery =>
    adminPageSchema.parse({ page, pageSize });

export const pageSkip = ({ page, pageSize }: AdminPageQuery) => (page - 1) * pageSize;
