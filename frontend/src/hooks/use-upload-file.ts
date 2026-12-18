import { request } from "@/lib/local-client";
import type { Id } from "@/lib/models";

export function useUploadFile() {
  return async (file: Blob): Promise<Id<"_storage">> => {
    const { storageId } = await request<{ storageId: Id<"_storage"> }>("admin/media", {
      method: "POST",
      headers: { "Content-Type": file.type },
      body: file,
    });
    return storageId;
  };
}
