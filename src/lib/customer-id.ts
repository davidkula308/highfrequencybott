const CKEY = "hfcb.customer.id";
const KKEY = "hfcb.license.key";
const DKEY = "hfcb.license.device";
export const customerId = {
  get: () => (typeof localStorage === "undefined" ? "" : localStorage.getItem(CKEY) || ""),
  set: (v: string) => localStorage.setItem(CKEY, v.trim()),
};

/** Credentials are revalidated server-side on every customer action. */
export const customerLicense = {
  get: () => ({ key: localStorage.getItem(KKEY) || "", customerId: customerId.get(), deviceId: localStorage.getItem(DKEY) || "" }),
  save: (key: string, id: string, deviceId: string) => {
    localStorage.setItem(KKEY, key);
    localStorage.setItem(DKEY, deviceId);
    customerId.set(id);
  },
  clear: () => {
    localStorage.removeItem(KKEY);
    localStorage.removeItem(CKEY);
    localStorage.removeItem(DKEY);
    sessionStorage.removeItem("hfcb.session.pw");
  },
};
