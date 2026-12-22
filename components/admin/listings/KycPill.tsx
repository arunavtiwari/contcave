import { FiShield } from "react-icons/fi";

import Pill from "@/components/ui/Pill";

export default function KycPill({ verified, size }: { verified: boolean; size?: "xs" | "sm" | "md" }) {
    return (
        <Pill
            label={verified ? "KYC verified" : "KYC incomplete"}
            icon={FiShield}
            variant={verified ? "success" : "warning"}
            size={size}
        />
    );
}
