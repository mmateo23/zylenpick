"use server";

import { getPublicExploreExperience } from "@/features/explore/services/explore-service";

// Load the published story only when its exhibition is opened.
export async function readExhibit(route: string, slug: string, token: string) {
  if (![route, slug, token].every(value => typeof value === "string" && value.length > 0 && value.length <= 256)) return null;
  const experience = await getPublicExploreExperience(route, slug, token);
  if (!experience) return null;
  const { story, introduction, imageUrl, imageAlt, audioUrl, transcript, credits, place } = experience.point;
  return { story, introduction, imageUrl, imageAlt, audioUrl, transcript, credits, placeId: place.id };
}
