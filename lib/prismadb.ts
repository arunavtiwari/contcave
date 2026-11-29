import 'server-only';

import { PrismaClient } from '@prisma/client';

import { invalidateStudioCaches, shouldInvalidateStudios } from '@/lib/listing/studioCacheInvalidation';

function createClient(): PrismaClient {
    const base = new PrismaClient({
        log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
    });

    const extended = base.$extends({
        name: 'studio-cache-invalidation',
        query: {
            $allModels: {
                async $allOperations({ model, operation, args, query }) {
                    const result = await query(args);
                    if (shouldInvalidateStudios(model, operation, args, result)) invalidateStudioCaches(`${model}.${operation}`);
                    return result;
                },
            },
        },
    });

    return extended as unknown as PrismaClient;
}

declare global {
    var prisma: PrismaClient | undefined;
}

const client = globalThis.prisma || createClient();

if (process.env.NODE_ENV !== 'production') {
    globalThis.prisma = client;
}

export default client;
