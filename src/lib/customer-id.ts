import type { LicenseCredentials } from "./customer-license";

const KEY = "hfcb.license.key";
const CUSTOMER = "hfcb.customer-id";
const DEVICE = "hfcb.device-id";
const empty: LicenseCredentials = { key: "", customerId: "", deviceId: "" };

/** Browser-held activation credentials only. MT5 service/account tokens never enter this storage. */
export const customerLicense = {
  get(): LicenseCredentials {
    if (typeof window === "undefined") return empty;
    return {
      key: localStorage.getItem(KEY) || "",
      customerId: localStorage.getItem(CUSTOMER) || "",
      deviceId: localStorage.getItem(DEVICE) || "",
    };
  },
  save(key: string, customerId: string, deviceId: string) {
    localStorage.setItem(KEY, key);
    localStorage.setItem(CUSTOMER, customerId);
    localStorage.setItem(DEVICE, deviceId);
  },
  /** Forgets the key and Customer ID; the device ID stays, because it identifies the hardware. */
  clear() {
    localStorage.removeItem(KEY);
    localStorage.removeItem(CUSTOMER);
  },
};

export const customerId = {
  get: () => typeof window === "undefined" ? "" : localStorage.getItem(CUSTOMER) || "",
};
