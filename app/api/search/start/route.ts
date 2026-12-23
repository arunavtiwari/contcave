import { createSuccessResponse, handleRouteError } from "@/lib/api-utils";
import { searchRateLimitResponse } from "@/lib/search/access";
import { SEARCH_CONFIG } from "@/lib/search/config";
import { getSearchStart } from "@/lib/search/start";

export async function GET(request: Request) {
    try {
        const limited = searchRateLimitResponse(request.headers, "ai-search-start", SEARCH_CONFIG.start.perMinute);
        if (limited) return limited;
        return createSuccessResponse(await getSearchStart());
    } catch (error) {
        return handleRouteError(error, "GET /api/search/start");
    }
}
