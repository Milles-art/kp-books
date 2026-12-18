import { z } from "zod";

// Keep schema validation compatible with the script policy without enabling eval.
z.config({ jitless: true });
