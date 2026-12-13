import type { PublicMapPlace } from "./types";

export type PlacePresentation = "essential" | "discover" | "signature";

const cultural = new Set(["museum", "monument", "mural", "heritage", "architecture", "ceramics"]);
const recreational = new Set(["park", "square", "plaza", "viewpoint", "playground", "sports", "event", "garden"]);

export function getPlacePresentation(place: PublicMapPlace): PlacePresentation {
  if (place.explore) return "signature";

  const hasStory = Boolean(place.story?.trim());
  const hasEditorialContent = hasStory || Boolean(place.coverImageUrl && place.description?.trim());
  if (cultural.has(place.category)) return hasEditorialContent ? "signature" : "discover";

  // The existing planning role lets editors promote a place with a published story.
  if (place.planRole === "discover" && hasStory) return "signature";
  if (recreational.has(place.category) || place.planRole === "enjoy" ||
      (place.planRole === "discover" && hasEditorialContent)) return "discover";
  return "essential";
}
