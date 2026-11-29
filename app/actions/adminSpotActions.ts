"use server";

import { z } from "zod";

import { createAction } from "@/lib/actions-utils";
import { setBooleanSetting, SPOT_ENABLED_SETTING } from "@/lib/settings/appSettings";
import { rolesWith } from "@/lib/user/permissions";

export const setSpotEnabledAction = createAction(
    z.object({ enabled: z.boolean() }),
    { requireAuth: true, allowedRoles: rolesWith("spot.manage") },
    async ({ enabled }, { user }) => {
        await setBooleanSetting(SPOT_ENABLED_SETTING, enabled, user.id);
        return { enabled };
    }
);
