import {
    FaCalendarDays,
    FaClock,
    FaCreditCard,
    FaGear,
    FaHouse,
    FaUser,
    FaUserPlus
} from "react-icons/fa6";

export interface NavigationItem {
    name: string;
    tab?: string;
    icon: React.ReactNode;
    href?: string;
    ownerOnly?: boolean;
    customerOnly?: boolean;
    hiddenForAdmin?: boolean;
}

export const MAIN_SIDEBAR_ITEMS: NavigationItem[] = [
    {
        name: "Edit property",
        tab: "Edit Property",
        icon: <FaHouse size={20} />
    },
    {
        name: "Sync calendar",
        tab: "Sync Calendar",
        icon: <FaCalendarDays size={20} />,
        hiddenForAdmin: true
    },
    {
        name: "Manage timings",
        tab: "Manage Timings",
        icon: <FaClock size={20} />
    },
    {
        name: "Manage blocks",
        tab: "Manage Blocks",
        icon: <FaCalendarDays size={20} />
    },
    {
        name: "Settings",
        tab: "Settings",
        icon: <FaGear size={20} />
    },
];

export const PROFILE_SIDEBAR_ITEMS: NavigationItem[] = [
    {
        name: "Profile",
        icon: <FaUser size={20} />,
        href: "/dashboard/profile"
    },
    {
        name: "Manage payments",
        icon: <FaCreditCard size={20} />,
        href: "/dashboard/payments",
        ownerOnly: true
    },
    {
        name: "Payments",
        icon: <FaCreditCard size={20} />,
        href: "/dashboard/transactions",
        customerOnly: true
    },
    {
        name: "Share & refer",
        icon: <FaUserPlus size={20} />,
        href: "/dashboard/referral"
    },
    {
        name: "Settings",
        icon: <FaGear size={20} />,
        href: "/dashboard/settings"
    },
];

