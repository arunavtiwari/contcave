import * as Ably from "ably";

let client: Ably.Realtime | null = null;
let currentUserId: string | null = null;

function closeClient() {
    client?.close();
    client = null;
    currentUserId = null;
}

export const getAblyClient = (userId: string | undefined): Ably.Realtime | null => {
    if (currentUserId !== (userId ?? null)) closeClient();
    if (!userId) return null;

    client ??= new Ably.Realtime({
        authUrl: "/api/notifications/token",
        authMethod: "POST",
        clientId: userId,
        recover: (_, cb) => cb(true),
    });
    currentUserId = userId;
    return client;
};
