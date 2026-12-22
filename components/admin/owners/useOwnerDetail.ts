import { useRef, useState } from "react";

import { getAdminOwnerDetailAction } from "@/app/actions/adminOwnerActions";

export type AdminOwnerDetail = NonNullable<Awaited<ReturnType<typeof getAdminOwnerDetailAction>>["data"]>;

export type OwnerDetailState = {
  isOpen: boolean;
  isLoading: boolean;
  data: AdminOwnerDetail | null;
  error: string | null;
};

const LOAD_ERROR = "Failed to load owner details";
const CLOSED: OwnerDetailState = { isOpen: false, isLoading: false, data: null, error: null };

export function useOwnerDetail() {
  const [detail, setDetail] = useState<OwnerDetailState>(CLOSED);
  const latestRequest = useRef<string | null>(null);

  const openOwnerDetail = async (ownerId: string) => {
    latestRequest.current = ownerId;
    setDetail({ isOpen: true, isLoading: true, data: null, error: null });

    const result = await getAdminOwnerDetailAction({ ownerId }).catch(() => null);
    if (latestRequest.current !== ownerId) return;

    const data = result?.success ? result.data ?? null : null;
    setDetail({ isOpen: true, isLoading: false, data, error: data ? null : result?.error || LOAD_ERROR });
  };

  const closeOwnerDetail = () => {
    latestRequest.current = null;
    setDetail((current) => ({ ...current, isOpen: false }));
  };

  return { detail, openOwnerDetail, closeOwnerDetail };
}
