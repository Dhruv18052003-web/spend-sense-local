import { z } from "zod";

/**
 * Zod normally probes whether it may build code at runtime (`new Function`). Our Content Security Policy forbids that,
 * and Firefox reports the blocked probe as an error even though Zod catches it. Turning the speed-up off skips the probe.
 * Our schemas are tiny, so nothing is lost. Import this before any schema is created.
 */
z.config({ jitless: true });
