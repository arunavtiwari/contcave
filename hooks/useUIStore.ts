import { create } from "zustand";

type ModalType =
    | "login"
    | "register"
    | "ownerRegister"
    | "rent"
    | "filter"
    | "spotlight"
    | "addon";

interface UIStore {
    modals: Record<ModalType, boolean>;
    onOpen: (type: ModalType) => void;
    onClose: (type: ModalType) => void;
}

const useUIStore = create<UIStore>((set) => ({
    modals: {
        login: false,
        register: false,
        ownerRegister: false,
        rent: false,
        filter: false,
        spotlight: false,
        addon: false,
    },
    onOpen: (type) => set((state) => ({
        modals: { ...state.modals, [type]: true }
    })),
    onClose: (type) => set((state) => ({
        modals: { ...state.modals, [type]: false }
    })),
}));

export default useUIStore;
