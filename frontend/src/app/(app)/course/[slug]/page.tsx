import type { Metadata } from "next";
import { CourseDetail } from "@/components/learning/course-detail";
import { SurfaceGate } from "@/components/ui/surface-gate";
import { getCourseBySlug, allCourseSlugs } from "@/lib/data";
import { fetchSeoSettings } from "@/lib/seo";
import { pageMetadataFromSeo } from "@/lib/seo-metadata";

export const dynamicParams = true;

export async function generateStaticParams() {
  try {
    return (await allCourseSlugs()).map((slug) => ({ slug }));
  } catch {
    return [];
  }
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  try {
    const { slug } = await params;
    const [c, seo] = await Promise.all([getCourseBySlug(slug), fetchSeoSettings()]);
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
      keywords: [c.title, c.mentor, c.level, "course", "learning", "Uniklife"]
        .filter(Boolean)
        .join(", "),
    });
  } catch {
    return { title: "Course · Learning" };
  }
}

export default async function CourseEntityPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  let course = null;
  try {
    course = await getCourseBySlug(slug);
  } catch {
    course = null;
  }

  // Graceful initial shell: CourseDetail client component resolves full tree via fetchCourseBySlug
  const initial = course ?? {
    id: slug,
    title: slug,
    mentor: "Instructor",
    duration: "",
    level: "",
    price: "Bonus",
    learners: "0",
  };

  return (
    <SurfaceGate surface="learning" title="This course">
      <CourseDetail course={initial} />
    </SurfaceGate>
  );
}
