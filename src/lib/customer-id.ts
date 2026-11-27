const CKEY = "hfcb.customer.id";
export const customerId = {
  get: () => (typeof localStorage === "undefined" ? "" : localStorage.getItem(CKEY) || ""),
  set: (v: string) => localStorage.setItem(CKEY, v.trim()),
};
