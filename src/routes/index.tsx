import { createFileRoute } from "@tanstack/react-router";
import { Controller } from "@/components/hft/Controller";
import { LicenseGate } from "@/components/hft/LicenseGate";
import { CustomerIdGate } from "@/components/hft/CustomerIdGate";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "High Frequency Chess Bot — Trading Remote" },
      { name: "description", content: "Control the MT5-style trading app: brokers, trades per wave, lot size and live market prices." },
      { property: "og:title", content: "High Frequency Chess Bot — Trading Remote" },
      { property: "og:description", content: "Remote control for the HFT trading app with live market prices." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <CustomerIdGate><LicenseGate><Controller /></LicenseGate></CustomerIdGate>,
});
