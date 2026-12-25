"use server";

import { revalidatePath } from "next/cache";
import { setTipsEmailOptOut } from "@/lib/ai/seller-tips";
import { requireUser } from "@/lib/session";
import { field } from "@/lib/validators";

export async function setTipsEmailPreference(formData: FormData) {
  const user = await requireUser("/account/insights");
  // The form sends optOut=1 to stop the weekly email and optOut=0 to start it again.
  await setTipsEmailOptOut(user.id, field(formData, "optOut") === "1");
  revalidatePath("/account/insights");
}
