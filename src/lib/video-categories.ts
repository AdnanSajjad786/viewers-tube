export const VIDEO_CATEGORIES = [
  "Islamic",
  "Movies",
  "Entertainment",
  "Education",
  "Music",
  "Sports",
  "Technology",
  "Science",
  "News & Politics",
  "Business & Finance",
  "Health & Fitness",
  "Travel & Tourism",
  "Food & Cooking",
  "Gaming",
  "Comedy",
  "Lifestyle",
  "Beauty & Fashion",
  "Documentary",
  "Film & Animation",
  "Kids & Family",
  "Nature & Wildlife",
  "History",
  "Motivation",
  "DIY & Crafts",
  "Automotive",
  "Podcasts & Interviews",
  "How-to & Tutorials",
  "Reviews & Unboxing",
  "Art & Design",
  "Photography",
  "Culture",
  "Environment",
  "Pets & Animals",
  "People & Blogs",
  "Nonprofits & Activism",
  "Language Learning",
  "Career & Jobs",
  "Relationships",
  "Home & Gardening",
  "Performing Arts",
  "Space & Astronomy",
  "Other",
] as const;

export type VideoCategory = (typeof VIDEO_CATEGORIES)[number];

export function searchVideoCategories(query: string): string[] {
  const normalized = query.trim().toLocaleLowerCase();
  if (!normalized) return [...VIDEO_CATEGORIES];

  return VIDEO_CATEGORIES.filter((category) =>
    category.toLocaleLowerCase().includes(normalized)
  );
}
