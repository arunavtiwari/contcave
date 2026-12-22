import prisma from "@/lib/prismadb";

type GrantedAccount = {
    providerAccountId: string;
    access_token?: string;
    refresh_token?: string;
    expires_at?: number;
    scope?: string;
};

export async function saveCalendarConnection(userId: string, account: GrantedAccount): Promise<void> {
    await prisma.account.updateMany({
        where: { userId, provider: "google-calendar", providerAccountId: account.providerAccountId },
        data: {
            access_token: account.access_token,
            refresh_token: account.refresh_token,
            expires_at: account.expires_at,
            scope: account.scope,
        },
    });
    await prisma.user.update({ where: { id: userId }, data: { googleCalendarConnected: true } });
}
