import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CourseDetail } from "@/components/learning/course-detail";
import { getCourseBySlug, allCourseSlugs } from "@/lib/data";

export async function generateStaticParams() {
  return (await allCourseSlugs()).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const c = await getCourseBySlug(slug);
  return { title: c ? `${c.title} · Learning` : "Course" };
}

export default async function CourseEntityPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const course = await getCourseBySlug(slug);
  if (!course) notFound();
  return <CourseDetail course={course} />;
}
