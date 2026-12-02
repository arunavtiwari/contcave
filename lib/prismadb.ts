import 'server-only';

import { PrismaClient } from '@prisma/client';

import { TRANSACTION_OPTIONS } from '@/lib/db/transactionOptions';
import { invalidateAfterCommit, recordStudioWrite, shouldInvalidateStudios } from '@/lib/listing/studioCacheInvalidation';

function createClient(): PrismaClient {
    const base = new PrismaClient({
        log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
        transactionOptions: TRANSACTION_OPTIONS,
    });

    const withInvalidation = base.$extends({
        name: 'studio-cache-invalidation',
        query: {
            $allModels: {
                async $allOperations({ model, operation, args, query }) {
                    const result = await query(args);
                    if (shouldInvalidateStudios(model, operation, args, result)) recordStudioWrite(`${model}.${operation}`);
                    return result;
                },
            },
        },
    });

    const transaction = withInvalidation.$transaction as (...args: unknown[]) => Promise<unknown>;

    const extended = withInvalidation.$extends({
        name: 'studio-cache-invalidation-after-commit',
        client: {
            $transaction(...args: unknown[]) {
                return invalidateAfterCommit(() => transaction.apply(withInvalidation, args));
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
