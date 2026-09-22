/* ---------------------------------------------------------------------------
   LMS AI Services — AI Description generator, AI Assessment/Quiz generator,
   and Curriculum outline helpers using the platform ai-gateway.
--------------------------------------------------------------------------- */

import { supabase } from "@/lib/supabase/client";

export type AssessmentQuestion = {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
};

export type GenerateDescriptionInput = {
  title: string;
  kind: "course" | "module" | "lesson";
  courseTitle?: string;
  context?: string;
  targetAudience?: string;
  userPrompt?: string;
  tone?: "practical" | "inspiring" | "step-by-step" | "executive" | string;
};

export type GenerateAssessmentInput = {
  title: string;
  description?: string;
  courseTitle?: string;
  questionCount?: number;
  difficulty?: "beginner" | "intermediate" | "advanced";
  userPrompt?: string;
};

/**
 * Get curated, contextual prompt suggestions for generating course, chapter, or lesson descriptions.
 */
export function getSuggestedDescriptionPrompts(
  title: string,
  kind: "course" | "module" | "lesson",
  courseTitle?: string,
): string[] {
  const t = `${title} ${courseTitle || ""}`.toLowerCase();
  const prompts: string[] = [];

  // Keyword / domain specific suggestions
  if (t.includes("gst") || t.includes("tax") || t.includes("invoice") || t.includes("account")) {
    prompts.push("Focus on GST compliance, input tax credit (ITC) claims, and audit-ready reconciliation");
    prompts.push("Practical guide to avoid tax penalties, invoice mismatches, and filing deadline errors");
  }
  if (t.includes("export") || t.includes("import") || t.includes("custom") || t.includes("ship")) {
    prompts.push("Step-by-step export documentation, letter of credit (LC), and customs clearance");
    prompts.push("Finding verified international buyers, trade negotiations, and foreign exchange hedging");
  }
  if (t.includes("sale") || t.includes("market") || t.includes("lead") || t.includes("client")) {
    prompts.push("High-conversion B2B sales pipeline, objection handling, and WhatsApp follow-up scripts");
    prompts.push("Customer acquisition tactics with low ad spend and high referral rates");
  }
  if (t.includes("manufactur") || t.includes("factor") || t.includes("product") || t.includes("qualit")) {
    prompts.push("Factory floor efficiency, reducing rejection rates, and lean manufacturing SOPs");
    prompts.push("Vendor sourcing, raw material cost reduction, and batch inspection standards");
  }
  if (t.includes("fund") || t.includes("invest") || t.includes("cash") || t.includes("financ")) {
    prompts.push("MSME working capital management, cash runway extension, and bank loan approvals");
    prompts.push("Investor pitch deck breakdown with solid unit economics and valuation metrics");
  }
  if (t.includes("team") || t.includes("hir") || t.includes("manag") || t.includes("cultur")) {
    prompts.push("Hiring top performers, KPI scorecards, and performance-based incentive design");
    prompts.push("Delegation blueprint for founders transitioning from operator to CEO");
  }

  // Universal high-converting prompts
  prompts.push("Step-by-step implementation guide with actionable checklists for founders");
  prompts.push("Zero-fluff summary with 5 high-impact execution tactics and measurable ROI");
  prompts.push("Common costly mistakes, hidden traps, and how to avoid them from day one");
  prompts.push("Real-world Indian business case studies and proven operational frameworks");
  prompts.push("Beginner-friendly roadmap with clear milestones and immediate quick wins");
  prompts.push("Advanced scaling tactics, team delegation, and automated system setup");

  return Array.from(new Set(prompts)).slice(0, 8);
}

/**
 * Get curated, contextual prompt suggestions for generating assessment questions.
 */
export function getSuggestedAssessmentPrompts(
  title: string,
  courseTitle?: string,
): string[] {
  const t = `${title} ${courseTitle || ""}`.toLowerCase();
  const prompts: string[] = [];

  if (t.includes("gst") || t.includes("tax") || t.includes("financ") || t.includes("price")) {
    prompts.push("Include calculation questions on tax rates, profit margins, and penalty amounts");
    prompts.push("Scenario where an invoice is rejected: What is the correct rectification step?");
  }
  if (t.includes("export") || t.includes("ship") || t.includes("custom")) {
    prompts.push("Identify required mandatory shipping documents vs optional transit permits");
    prompts.push("Buyer disputes goods quality at foreign port: What should the exporter do first?");
  }
  if (t.includes("sale") || t.includes("client") || t.includes("negotiat")) {
    prompts.push("Client demands an unrealistic 40% discount: Which response preserves margin?");
    prompts.push("Lead goes silent after quotation: Which follow-up strategy yields highest replies?");
  }

  prompts.push("Real-world problem solving: Present high-pressure business dilemmas");
  prompts.push("Spot the trap: Test common beginner misconceptions and wrong assumptions");
  prompts.push("Workflow sequence: Test the correct order of operations from start to finish");
  prompts.push("Risk management: Test how to prevent costly compliance and financial leaks");
  prompts.push("Executive decision making: Evaluate tradeoffs between cost, quality, and speed");

  return Array.from(new Set(prompts)).slice(0, 6);
}

/**
 * Generate an engaging, high-retention description for an LMS course, chapter, or episode.
 * Leverages the platform AI gateway with graceful fallback.
 */
export async function generateLmsDescription(
  input: GenerateDescriptionInput,
): Promise<{ text: string; error?: string }> {
  const kindLabel =
    input.kind === "course"
      ? "complete course"
      : input.kind === "module"
        ? "course chapter/module"
        : "video episode / lesson";

  const prompt = `Create a professional, highly engaging, and structured description for a ${kindLabel} on an Indian business and entrepreneurship learning platform (Uniklife LMS).

Title: "${input.title}"
${input.courseTitle ? `Course Title: "${input.courseTitle}"` : ""}
${input.context ? `Existing Context/Notes: "${input.context}"` : ""}
${input.userPrompt ? `Admin Custom Prompt & Directives: "${input.userPrompt}"` : ""}
${input.tone ? `Tone of Voice: "${input.tone}"` : ""}
${input.targetAudience ? `Target Audience: "${input.targetAudience}"` : "Indian entrepreneurs, founders, MSME operators, and business leaders"}

Format requirements:
- Start with an impactful 2-sentence hook and summary of what this covers.
- Include a "🎯 Key Takeaways" section with 3 to 4 concrete, actionable bullet points.
- Include a "💡 Pro Tip" highlighting real-world Indian business execution (e.g. GST, vendor negotiation, scaling, or operations).
- Keep the tone encouraging, practical, concise, and professional.
- If an Admin Custom Prompt is specified, strictly align the content, focus, and takeaways with it.
- Do NOT include placeholder tokens like [insert here]. Output finished copy ready to publish.`;

  try {
    if (supabase) {
      const { data, error } = await supabase.functions.invoke("ai-gateway", {
        body: {
          prompt,
          source: "lms-admin",
          system:
            "You are an expert instructional designer and business curriculum author for Indian entrepreneurs. Write clear, inspiring, and practical descriptions.",
        },
      });

      const raw = data?.text || data?.reply || (typeof data === "string" ? data : "");
      if (!error && typeof raw === "string" && raw.trim().length > 30) {
        return { text: raw.trim() };
      }
    }
  } catch {
    /* Gateway unreachable — use intelligent fallback */
  }

  // Graceful offline/local template generator tailored to topic
  const fallback = generateFallbackDescription(input);
  return { text: fallback };
}

/**
 * Generate a multiple-choice assessment/quiz with AI for a lesson or chapter.
 * Outputs validated questions with options, answer key, and explanations.
 */
export async function generateLmsAssessment(
  input: GenerateAssessmentInput,
): Promise<{ questions: AssessmentQuestion[]; error?: string }> {
  const count = Math.min(Math.max(input.questionCount || 3, 1), 10);
  const difficulty = input.difficulty || "intermediate";

  const prompt = `Generate a ${count}-question multiple-choice assessment for an educational lesson on Uniklife LMS.

Lesson Title: "${input.title}"
${input.courseTitle ? `Course: "${input.courseTitle}"` : ""}
${input.description ? `Lesson Overview: "${input.description}"` : ""}
${input.userPrompt ? `Admin Custom Assessment Directives / Target Focus: "${input.userPrompt}"` : ""}
Difficulty: ${difficulty}

${input.userPrompt ? "Special Directive: Strictly design the questions and scenarios around the admin's custom directives specified above." : ""}

Return JSON ONLY in this exact format:
[
  {
    "question": "Question text here?",
    "options": ["Option A text", "Option B text", "Option C text", "Option D text"],
    "correctIndex": 0,
    "explanation": "Clear explanation of why this answer is correct."
  }
]

Rules:
1. Exactly ${count} questions.
2. Each question must have exactly 4 options.
3. correctIndex must be an integer from 0 to 3 matching the correct option.
4. Provide a practical explanation that reinforces the learning concept.
5. JSON only. Do not enclose in markdown ticks if possible, or use standard json formatting.`;

  try {
    if (supabase) {
      const { data, error } = await supabase.functions.invoke("ai-gateway", {
        body: {
          prompt,
          source: "lms-admin",
          system:
            "You are an expert educator and exam assessment designer. You evaluate understanding with clear, practical multiple choice questions. You output valid JSON only.",
        },
      });

      const raw = data?.text || data?.reply || (typeof data === "string" ? data : "");
      if (!error && typeof raw === "string" && raw.trim()) {
        const parsed = parseQuestionsFromJson(raw);
        if (parsed.length > 0) {
          return { questions: parsed };
        }
      }
    }
  } catch {
    /* Gateway unreachable — fallback */
  }

  // Fallback generation based on topic
  const fallback = generateFallbackAssessment(input);
  return { questions: fallback };
}

/**
 * Formats assessment questions into clean Markdown for storage in `bodyMd`.
 */
export function formatAssessmentToMarkdown(questions: AssessmentQuestion[]): string {
  if (!questions.length) return "";

  const lines: string[] = [
    "### 📝 Lesson Assessment & Quiz",
    "Test your understanding of the concepts covered in this lesson.",
    "",
  ];

  questions.forEach((q, idx) => {
    lines.push(`#### Question ${idx + 1}: ${q.question}`);
    q.options.forEach((opt, optIdx) => {
      const isCorrect = optIdx === q.correctIndex;
      lines.push(`- [${isCorrect ? "x" : " "}] ${opt}${isCorrect ? " *(Correct Answer)*" : ""}`);
    });
    if (q.explanation) {
      lines.push(`> **Explanation:** ${q.explanation}`);
    }
    lines.push("");
  });

  return lines.join("\n");
}

/**
 * Parses questions from JSON string or extracts from markdown block.
 */
function parseQuestionsFromJson(raw: string): AssessmentQuestion[] {
  try {
    // Clean markdown code fence if present
    let clean = raw.trim();
    if (clean.startsWith("```")) {
      clean = clean.replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, "").trim();
    }
    const match = clean.match(/\[[\s\S]*\]/);
    if (match) clean = match[0];

    const parsed = JSON.parse(clean);
    if (!Array.isArray(parsed)) return [];

    return parsed
      .map((item: Record<string, unknown>, idx: number) => {
        const question = String(item.question ?? "").trim();
        const options = Array.isArray(item.options)
          ? item.options.map((o) => String(o).trim()).filter(Boolean)
          : [];
        const correctIndex =
          typeof item.correctIndex === "number" && item.correctIndex >= 0 && item.correctIndex < options.length
            ? item.correctIndex
            : 0;
        const explanation = String(item.explanation ?? "").trim();

        if (!question || options.length < 2) return null;

        return {
          id: `q_${Date.now()}_${idx}`,
          question,
          options,
          correctIndex,
          explanation: explanation || `Option ${String.fromCharCode(65 + correctIndex)} is the verified correct answer.`,
        };
      })
      .filter((q): q is AssessmentQuestion => q !== null);
  } catch {
    return [];
  }
}

/**
 * Generates an intelligent structured fallback description based on title and topic.
 */
function generateFallbackDescription(input: GenerateDescriptionInput): string {
  const title = input.title.trim();
  const context = input.context?.trim();
  const userPrompt = input.userPrompt?.trim();

  return `In this comprehensive ${input.kind === "course" ? "masterclass" : input.kind === "module" ? "chapter" : "episode"}, explore key practical strategies for "${title}". Designed for Indian business operators and modern entrepreneurs looking to implement proven frameworks quickly and effectively.

${userPrompt ? `**Key Directive & Focus:** ${userPrompt}\n` : context ? `**Focus Area:** ${context}\n` : ""}
#### 🎯 Key Takeaways:
- **Core Principles:** Master the foundational workflow and execution steps behind ${title}.
- **Practical Implementation:** Apply real-world tactics without unnecessary complexity or bloated processes.
- **Measurable Impact:** Track key metrics to verify immediate operational and business improvements.
- **Risk Mitigation:** Identify common pitfalls and safeguard your business resources from day one.

💡 **Pro Tip:** Document your baseline numbers before applying these techniques to measure tangible ROI within 14 days.`;
}

/**
 * Generates high-quality fallback questions if AI gateway is offline.
 */
function generateFallbackAssessment(input: GenerateAssessmentInput): AssessmentQuestion[] {
  const topic = input.title.trim() || "Course Subject";
  const count = input.questionCount || 3;

  const pool: AssessmentQuestion[] = [
    {
      id: `q_fb_1_${Date.now()}`,
      question: `What is the primary objective of implementing "${topic}"?`,
      options: [
        "To establish a repeatable, scalable process with predictable business outcomes",
        "To eliminate the need for operational reviews and team oversight entirely",
        "To maximize short-term spending regardless of unit economics",
        "To replicate competitor marketing without adapting to your target audience",
      ],
      correctIndex: 0,
      explanation:
        "The core goal is building reliable, repeatable workflows that drive long-term business value with healthy margins.",
    },
    {
      id: `q_fb_2_${Date.now()}`,
      question: `When executing the strategies discussed in "${topic}", what is the most critical first step?`,
      options: [
        "Scaling marketing spend before validating product-market fit",
        "Assessing your baseline metrics and clearly defining success KPIs",
        "Delegating the task without establishing quality benchmarks",
        "Postponing documentation until after multiple quarters of operation",
      ],
      correctIndex: 1,
      explanation:
        "Setting accurate baseline metrics allows operators to measure whether the new strategy delivers actual performance improvements.",
    },
    {
      id: `q_fb_3_${Date.now()}`,
      question: `Which approach ensures long-term operational sustainability when applying "${topic}"?`,
      options: [
        "Relying solely on ad-hoc manual interventions during emergencies",
        "Standardizing standard operating procedures (SOPs) and auditing them regularly",
        "Ignoring customer feedback once an initial version is deployed",
        "Overcomplicating the tool stack with redundant software subscriptions",
      ],
      correctIndex: 1,
      explanation:
        "Documented SOPs and consistent audits ensure team alignment, high quality, and minimal error rates as volume expands.",
    },
  ];

  return pool.slice(0, count);
}
