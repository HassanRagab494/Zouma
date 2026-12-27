import { localDatabaseApi } from "../api/localDatabaseApi";
import { syncService } from "./syncService";

// كل العمليات بتتسجل على الجهاز مرة واحدة: يا كلها يا مفيش.
// بترجع false لو سجل منهم اتغير بعد ما اتقرا، والمطلوب ساعتها قراءة جديدة ومحاولة تانية.
export async function commitLocal(operations) {
  const { committed } = await localDatabaseApi.applyBatch(operations);
  // الرفع فوراً بدل انتظار الدورة الجاية، عشان الموقع مايشتغلش على نسخة قديمة
  if (committed) syncService.processQueue().catch((error) => console.error("[sync] upload failed", error));
  return committed;
}
