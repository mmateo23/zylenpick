import dynamicIconImports from "lucide-react/dynamicIconImports";
import type { IconName } from "lucide-react/dynamic";

export function resolveMapPlaceIconName(input: string): IconName | null {
  let name = input.trim();
  if (name.length > 200) return null;
  if (/^https?:\/\//i.test(name)) {
    try {
      const url = new URL(name);
      if (url.hostname !== "lucide.dev" && url.hostname !== "www.lucide.dev") return null;
      name = url.pathname.match(/^\/icons\/([a-z0-9-]+)\/?$/)?.[1] ?? "";
    } catch {
      return null;
    }
  }
  const slug = name.replace(/([A-Z])([A-Z][a-z])/g, "$1-$2")
    .replace(/([a-z\d])([A-Z])/g, "$1-$2").replace(/([a-zA-Z])(\d)/g, "$1-$2")
    .replace(/[\s_]+/g, "-").toLowerCase();
  return Object.hasOwn(dynamicIconImports, slug) ? slug as IconName : null;
}
