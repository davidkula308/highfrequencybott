const LAUNCHED = "hfcb.launched";

/** True once per app open: sessionStorage survives a page reload but not a new launch. */
export function isFreshLaunch(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (sessionStorage.getItem(LAUNCHED)) return false;
    sessionStorage.setItem(LAUNCHED, "1");
    return true;
  } catch { return false; }
}

/** A fresh launch opens on Home; admin and license pages are left where they are. */
export function launchDestination(pathname: string, fresh: boolean): "/" | null {
  if (!fresh || pathname === "/" || /^\/(admin|license)/i.test(pathname)) return null;
  return "/";
}
