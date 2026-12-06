import { handlePageView } from "@/modules/visits/api/page-view";

/** Store page views for the admin Visits area (no session; always 204). */
export const dynamic = "force-dynamic";

export const POST = handlePageView;
