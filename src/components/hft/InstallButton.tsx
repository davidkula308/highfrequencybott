import { useEffect, useRef, useState } from "react";
import { Download, RefreshCw, Smartphone, Globe } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { APK_FILENAME, APK_PATH, fetchLatestApk, onlineUpdateUrl } from "@/lib/apk-updates";
import appIcon from "@/assets/trading-knight-icon.jpg";

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

/** `fetchSignal` rises each time the app is refreshed, so a refresh also fetches the latest APK. */
export function InstallButton({ fetchSignal = 0 }: { fetchSignal?: number } = {}) {
  const [evt, setEvt] = useState<BIPEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [help, setHelp] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [downloadUrl, setDownloadUrl] = useState("");
  const [error, setError] = useState("");
  const [size, setSize] = useState(0);
  const [onlineUrl, setOnlineUrl] = useState("");
  const blobUrl = useRef("");
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; if (blobUrl.current) URL.revokeObjectURL(blobUrl.current); };
  }, []);

  async function fetchUpdates() {
    if (fetching) return;
    setFetching(true); setError("");
    try {
      const apk = await fetchLatestApk(window.location.origin);
      if (!mounted.current) return;
      if (blobUrl.current) URL.revokeObjectURL(blobUrl.current);
      blobUrl.current = URL.createObjectURL(apk);
      setDownloadUrl(blobUrl.current); setSize(apk.size); setOnlineUrl(onlineUpdateUrl());
    } catch (cause) {
      if (mounted.current) setError(cause instanceof Error ? cause.message : "Could not fetch updates. Check your internet and retry.");
    } finally { if (mounted.current) setFetching(false); }
  }
  useEffect(() => {
    if (fetchSignal > 0) void fetchUpdates();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchSignal]);
  useEffect(() => {
    setInstalled(window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true);
    const onPrompt = (e: Event) => { e.preventDefault(); setEvt(e as BIPEvent); };
    const onInstalled = () => { setInstalled(true); toast.success("App installed — open it from your home screen"); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, []);
  
  const ios = typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent);
  return (
    <section aria-label="App installation and updates" className="w-full space-y-3 border-t border-border py-6 text-center">
      <img src={appIcon} alt="Trading bot icon" width={64} height={64} className="mx-auto h-16 w-16 rounded-2xl" />
      <div className="mt-2 text-lg font-bold">Get the app</div>
      <Button type="button" variant="secondary" className="h-auto w-full whitespace-normal py-3" onClick={async () => {
        if (evt) { await evt.prompt(); const c = await evt.userChoice; if (c.outcome === "accepted") setEvt(null); return; }
        setHelp(true);
      }}><Smartphone />{installed ? "Home Screen App Installed" : "Add to Home Screen"}</Button>
      <Button asChild className="h-auto w-full whitespace-normal py-3">
        <a href={downloadUrl || APK_PATH} download={APK_FILENAME}><Download />{downloadUrl ? "Install APK Update" : "Install APK"}</a>
      </Button>
      <Button type="button" variant="outline" disabled={fetching} className="h-auto w-full whitespace-normal py-3" onClick={() => { void fetchUpdates(); }}>
        <RefreshCw className={fetching ? "animate-spin motion-reduce:animate-none" : ""} />{fetching ? "Fetching Updates…" : "Fetch Updates"}
      </Button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {downloadUrl && !error && <p role="status" className="text-sm text-muted-foreground">Latest available APK ready · {(size / 1024 / 1024).toFixed(1)} MB</p>}
      {onlineUrl && <Button asChild variant="secondary" className="h-auto w-full whitespace-normal py-3"><a href={onlineUrl}><Globe />Open Latest Online App</a></Button>}
      <p className="text-xs text-muted-foreground">Open the downloaded APK and approve Android’s installation prompt. Online app changes appear after publication; a new phone icon needs an updated APK.</p>
      {help && (
        <p className="mt-3 rounded-md bg-muted p-3 text-left text-sm">
          {ios
            ? "On iPhone: open this page in Safari, tap the Share button, then “Add to Home Screen”."
            : "Open the published app in Chrome, tap the ⋮ menu, then “Install app” or “Add to Home screen”. (Installing doesn't work inside the editor preview.)"}
        </p>
      )}
    </section>
  );
}
