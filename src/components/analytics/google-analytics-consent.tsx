"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { canTrackAnalytics } from "@/lib/analytics/analytics-privacy";
import { readAnalyticsConsent, subscribeAnalyticsConsent } from "@/lib/cookies/analytics-consent";

const id = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID || "G-CVNZF0EVMY";
const disableKey = `ga-disable-${id}` as const;
type AnalyticsWindow = Window & {
  dataLayer?: IArguments[];
  gtag?: (...args: unknown[]) => void;
  [key: `ga-disable-${string}`]: boolean | undefined;
};
let initialized = false;
let lastPage = "";

export function GoogleAnalyticsConsent() {
  const pathname = usePathname();
  const search = useSearchParams();
  useEffect(() => {
    if (!/^G-[A-Z0-9]+$/.test(id)) return;
    const browser = window as unknown as AnalyticsWindow;
    function update() {
      const allowed = readAnalyticsConsent() === "accepted" && canTrackAnalytics(window.location);
      browser[disableKey] = !allowed;
      if (!allowed) {
        browser.gtag?.("consent", "update", {analytics_storage:"denied", ad_storage:"denied", ad_user_data:"denied", ad_personalization:"denied"});
        lastPage = "";
        return;
      }
      if (!initialized) {
        browser.dataLayer = browser.dataLayer ?? [];
        // gtag.js consumes the standard Arguments objects in dataLayer.
        // eslint-disable-next-line prefer-rest-params
        browser.gtag = function () { browser.dataLayer?.push(arguments); };
        browser.gtag("js", new Date());
        browser.gtag("config", id, {
          send_page_view: false, allow_google_signals: false,
          allow_enhanced_measurement: false,
          allow_ad_personalization_signals: false, page_referrer: "",
          page_location: window.location.origin + window.location.pathname,
        });
        const script = document.createElement("script");
        script.src = "https://www.googletagmanager.com/gtag/js?id=" + id;
        script.async = true;
        script.referrerPolicy = "no-referrer";
        document.head.append(script);
        initialized = true;
      }
      browser.gtag?.("consent", "update", {analytics_storage:"granted", ad_storage:"denied", ad_user_data:"denied", ad_personalization:"denied"});
      const page = window.location.origin + window.location.pathname;
      if (page !== lastPage) {
        browser.gtag?.("event", "page_view", { page_location: page, page_referrer: "" });
        lastPage = page;
      }
    }
    update();
    window.addEventListener("hashchange", update);
    const stop = subscribeAnalyticsConsent(update);
    return () => { window.removeEventListener("hashchange", update); stop(); };
  }, [pathname, search]);
  return null;
}
