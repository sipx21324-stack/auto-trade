"use server";

import {
  getAdminAutoSubscriptions,
  type AutoSubscriptionView,
} from "@/lib/dal";

export async function fetchAutoSubscriptions(): Promise<{
  data: AutoSubscriptionView[];
  error?: string;
}> {
  try {
    const data = await getAdminAutoSubscriptions();
    return { data };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to fetch auto subscriptions.";
    return { data: [], error: message };
  }
}
