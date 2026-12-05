"use client";

import { useEffect, useState } from "react";

import { getAblyClient } from "@/lib/ably";
import { getUnreadNotifications } from "@/lib/chat/actions";

export interface ChatNotification {
    id: string;
    title: string;
    image: string;
    unreadCount: number;
    senderName: string;
    lastMessageText: string;
    updatedAt: string;
}

const REFETCH_DEBOUNCE_MS = 300;

export const useNotifications = (userId: string | undefined) => {
    const [notifications, setNotifications] = useState<ChatNotification[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (!userId) {
            setNotifications([]);
            setLoading(false);
            return;
        }

        let latestRequest = 0;
        let active = true;
        let timer: ReturnType<typeof setTimeout> | undefined;

        const fetchNotifications = async () => {
            const request = ++latestRequest;
            try {
                const data = await getUnreadNotifications();
                if (active && request === latestRequest) setNotifications(data);
            } catch (error) {
                if (error instanceof TypeError) return;
                console.error("Failed to fetch notifications:", error);
            } finally {
                if (active && request === latestRequest) setLoading(false);
            }
        };

        const scheduleFetch = () => {
            clearTimeout(timer);
            timer = setTimeout(fetchNotifications, REFETCH_DEBOUNCE_MS);
        };

        void fetchNotifications();

        const ably = getAblyClient(userId);
        const channel = ably?.channels.get(`notifications:${userId}`);
        channel?.subscribe("new_message", scheduleFetch);
        channel?.subscribe("mark_as_read", scheduleFetch);

        return () => {
            active = false;
            clearTimeout(timer);
            channel?.unsubscribe("new_message", scheduleFetch);
            channel?.unsubscribe("mark_as_read", scheduleFetch);
        };
    }, [userId]);

    const totalUnreadCount = notifications.reduce((acc, n) => acc + n.unreadCount, 0);

    return { notifications, totalUnreadCount, loading };
};
