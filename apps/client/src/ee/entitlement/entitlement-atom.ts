import { atom } from "jotai";
import type { Entitlements } from "./entitlement.types";

// In-memory (not localStorage-persisted): entitlements are re-fetched from the
// server on every app load via UserProvider, so there is no persisted value to
// go stale. Previously this used atomWithStorage, which cached a stale feature
// set in localStorage and required a hard refresh to reflect server changes.
export const entitlementAtom = atom(null as Entitlements | null);
