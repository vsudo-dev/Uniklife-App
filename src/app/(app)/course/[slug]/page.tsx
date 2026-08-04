import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CourseDetail } from "@/components/learning/course-detail";
import { SurfaceGate } from "@/components/ui/surface-gate";
import { getCourseBySlug, allCourseSlugs } from "@/lib/data";
import { fetchSeoSettings } from "@/lib/seo";
import { pageMetadataFromSeo } from "@/lib/seo-metadata";

export async function generateStaticParams() {
  return (await allCourseSlugs()).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const [c, seo] = await Promise.all([getCourseBySlug(slug), fetchSeoSettings()]);
  // Was a bare `{ title }` — no description and no og:* tags, so a shared course
  // link showed the raw URL with no card.
  if (!c) {
    return pageMetadataFromSeo(seo, {
      title: "Course",
      path: `/course/${slug}`,
      noIndex: true,
    });
  }
  return pageMetadataFromSeo(seo, {
    title: `${c.title} · Learning`,
    description: [
      c.title,
      c.mentor ? `by ${c.mentor}` : null,
      [c.level, c.duration].filter(Boolean).join(" · ") || null,
      c.price,
    ]
      .filter(Boolean)
      .join(" — "),
    path: `/course/${slug}`,
    image: c.coverUrl,
    type: "article",
    keywords: [c.title, c.mentor, c.level, "course", "learning", "Unikbiz"]
      .filter(Boolean)
      .join(", "),
  });
}

export default async function CourseEntityPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const course = await getCourseBySlug(slug);
  if (!course) notFound();
  return (
    <SurfaceGate surface="learning" title="This course">
      <CourseDetail course={course} />
    </SurfaceGate>
  );
}
