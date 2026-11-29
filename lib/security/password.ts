import "server-only";

import bcrypt from "bcryptjs";

const DUMMY_HASH = "$2b$12$H3kex8V4TsYIhesuUaF2/uDt9NEZbbwAoZab99sJgS7JE4JAdIjby";

export async function verifyPassword(password: string, hashedPassword: string | null | undefined): Promise<boolean> {
    const matches = await bcrypt.compare(password, hashedPassword ?? DUMMY_HASH);
    return matches && Boolean(hashedPassword);
}
