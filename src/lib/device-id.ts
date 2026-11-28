/** Hardware-based device ID: hashed from screen, GPU, CPU cores, memory, platform and timezone.
 *  Stays the same after clearing app data or reinstalling (browsers/Android block real MAC/IMEI access). */
export async function hardwareDeviceId(): Promise<string> {
  const n = navigator as Navigator & { deviceMemory?: number };
  let gpu = "";
  try {
    const gl = document.createElement("canvas").getContext("webgl") as WebGLRenderingContext | null;
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    if (gl && ext) gpu = `${gl.getParameter(ext.UNMASKED_VENDOR_WEBGL)}|${gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)}`;
  } catch { /* ignore */ }
  const s = window.screen;
  const parts = [gpu, Math.max(s.width, s.height), Math.min(s.width, s.height), s.colorDepth, window.devicePixelRatio,
    n.hardwareConcurrency, n.deviceMemory ?? "", n.platform, n.maxTouchPoints, Intl.DateTimeFormat().resolvedOptions().timeZone].join("#");
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(parts));
  const h = [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase();
  return `DEV-${h.slice(0, 4)}-${h.slice(4, 8)}`;
}
