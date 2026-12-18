import { useAuth } from "@/lib/local-client";

export { useAuth };

export function useUser() {
  return useAuth().user;
}
