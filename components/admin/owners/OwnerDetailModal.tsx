import { FiAlertCircle } from "react-icons/fi";

import OwnerDetailSkeleton from "@/components/admin/owners/OwnerDetailSkeleton";
import OwnerProfile from "@/components/admin/owners/OwnerProfile";
import type { OwnerDetailState } from "@/components/admin/owners/useOwnerDetail";
import Modal from "@/components/modals/Modal";

export default function OwnerDetailModal({ state, onClose }: { state: OwnerDetailState; onClose: () => void }) {
  return (
    <Modal
      isOpen={state.isOpen}
      onCloseAction={onClose}
      title={state.data ? state.data.name : "Space owner"}
      customWidth="max-w-4xl"
      body={(
        <div className="space-y-5">
          {state.isLoading && <OwnerDetailSkeleton />}

          {state.error && (
            <div className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-danger-text">
              <FiAlertCircle className="mt-0.5 shrink-0" size={16} />
              <span>{state.error}</span>
            </div>
          )}

          {state.data && <OwnerProfile owner={state.data} />}
        </div>
      )}
    />
  );
}
