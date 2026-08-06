import { defineCollection } from "astro:content";
import { file, glob } from "astro/loaders";
import { z } from "astro/zod";

const projects = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/projects" }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    type: z.string(),
    role: z.string(),
    year: z.string(),
    tags: z.array(z.string()).default([]),
    // The project's one image — used for both the card and the detail hero.
    cover: z.string().optional(),
    icon: z.string().optional(),
    quote: z.string().optional(),
    attribution: z.string().optional(),
    avatar: z.string().optional(),
    repoUrl: z.url().optional(),
    liveUrl: z.url().optional(),
    // Read-only design/preview link, for projects built in a visual tool
    // rather than a repo (e.g. a Webflow share preview).
    sandboxUrl: z.url().optional(),
    // Manual display order, ascending — drives both /works and the homepage.
    order: z.number().int().positive(),
    featured: z.boolean().default(false),
    draft: z.boolean().default(false),
  }),
});

const techStack = defineCollection({
  loader: glob({ pattern: "**/*.yaml", base: "./src/content/tech-stack" }),
  schema: z.object({
    label: z.string(),
    order: z.number().int().positive(),
    tools: z
      .array(
        z.object({
          name: z.string(),
          icon: z.string(),
          blurb: z.string(),
          invert: z.boolean().default(false),
        }),
      )
      .min(1),
  }),
});

const experience = defineCollection({
  loader: file("./src/content/experience.yaml"),
  schema: z.object({
    order: z.number().int().positive(),
    title: z.string(),
    org: z.string(),
    employmentType: z.string(),
    period: z.string(),
    logo: z.string().optional(),
    invert: z.boolean().default(false),
  }),
});

const skills = defineCollection({
  loader: glob({ pattern: "**/*.yaml", base: "./src/content/skills" }),
  schema: z.object({
    title: z.string(),
    order: z.number().int().positive(),
    skills: z.array(z.string()).min(1),
  }),
});

const values = defineCollection({
  loader: file("./src/content/values.yaml"),
  schema: z.object({
    order: z.number().int().positive(),
    title: z.string(),
    description: z.string(),
  }),
});

export const collections = { projects, techStack, experience, skills, values };
