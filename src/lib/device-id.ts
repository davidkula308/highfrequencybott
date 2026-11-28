const INSTALLATION_KEY = "hfcb.installation.id";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Persistent installation UUID used by the central license hub for device binding. */
export function installationDeviceId(): string {
  const saved = localStorage.getItem(INSTALLATION_KEY) ?? "";
  if (UUID.test(saved)) return saved;
  const id = crypto.randomUUID();
  localStorage.setItem(INSTALLATION_KEY, id);
  return id;
}
