import type { Prisma } from '@prisma/client';

import prisma from '@/lib/prismadb';

interface AuditLogData {
    userId: string;
    action: string;
    resource: string;
    resourceId?: string;
    ipAddress?: string;
    userAgent?: string;
    metadata?: Prisma.InputJsonObject;
}

class AuditService {
    async log(data: AuditLogData): Promise<void> {
        try {
            await prisma.auditLog.create({
                data: {
                    userId: data.userId,
                    action: data.action,
                    resource: data.resource,
                    resourceId: data.resourceId,
                    ipAddress: data.ipAddress,
                    userAgent: data.userAgent,
                    metadata: data.metadata || {},
                },
            });
        } catch (error) {
            console.error('Failed to create audit log:', error);
        }
    }

    async logSuspiciousActivity(
        userId: string,
        reason: string,
        metadata?: Prisma.InputJsonObject
    ): Promise<void> {
        await this.log({
            userId,
            action: 'SUSPICIOUS_ACTIVITY',
            resource: 'Security',
            metadata: {
                reason,
                ...metadata,
            },
        });
    }
}

export const auditService = new AuditService();
