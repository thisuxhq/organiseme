#!/usr/bin/env node
import fs from "fs";
import path from "path";
import os from "os";
import { google } from "@ai-sdk/google";
import { generateObject } from "ai";
import { z } from "zod";

const MAX_FILES = 100;

// base of your system (configurable via THISUX_BASE env var, defaults to ~/thisux)
const THISUX_BASE = process.env.THISUX_BASE 
  ? path.resolve(process.env.THISUX_BASE.replace(/^~/, os.homedir()))
  : path.join(os.homedir(), "thisux");

// ------------- types ----------------

interface FileMeta {
  id: string;
  name: string;
  relPath: string;
  ext: string;
  size: number;
  parents: string[];
}

type Category =
  | "client_work"
  | "product_work"
  | "studio_ops"
  | "design_asset"
  | "screenshot_temp"
  | "finance_invoice"
  | "finance_expense"
  | "archive"
  | "trash";

interface Decision {
  file_id: string;
  category: Category;
  reason?: string;
}

// ------------- scan files ----------------

function collectFiles(rootDir: string, limit: number = MAX_FILES): FileMeta[] {
  const out: FileMeta[] = [];

  function walk(current: string, parents: string[] = []): void {
    if (out.length >= limit) return;

    const entries = fs.readdirSync(current, { withFileTypes: true });
    for (const e of entries) {
      if (out.length >= limit) return;

      const full = path.join(current, e.name);
      const relPath = path.relative(rootDir, full);

      if (e.isDirectory()) {
        walk(full, [...parents, e.name]);
      } else if (e.isFile()) {
        const stat = fs.statSync(full);
        const ext = path.extname(e.name).toLowerCase();

        out.push({
          id: "f" + out.length,
          name: e.name,
          relPath,
          ext,
          size: stat.size,
          parents
        });
      }
    }
  }

  walk(rootDir, []);
  return out;
}

// ------------- map category -> folder ----------------

function resolveTargetDir(decision: Decision, fileMeta: FileMeta, subfolderPath: string): string {
  const year = new Date().getFullYear().toString();

  let baseDir: string;
  switch (decision.category) {
    case "client_work":
      baseDir = path.join(THISUX_BASE, "1-work", "clients");
      break;
    case "product_work":
      baseDir = path.join(THISUX_BASE, "1-work", "products");
      break;
    case "studio_ops":
      baseDir = path.join(THISUX_BASE, "1-work", "studio");
      break;
    case "design_asset":
      baseDir = path.join(THISUX_BASE, "2-assets", "refs");
      break;
    case "screenshot_temp":
      baseDir = path.join(THISUX_BASE, "0-inbox", "screenshots");
      break;
    case "finance_invoice":
      baseDir = path.join(THISUX_BASE, "3-finance", year, "invoices");
      break;
    case "finance_expense":
      baseDir = path.join(THISUX_BASE, "3-finance", year, "expenses");
      break;
    case "archive":
      baseDir = path.join(THISUX_BASE, "9-archive");
      break;
    case "trash":
      // we send it to archive instead of deleting directly
      baseDir = path.join(THISUX_BASE, "9-archive", "trash-review");
      break;
    default:
      // unknown category -> archive
      baseDir = path.join(THISUX_BASE, "9-archive", "unclassified");
  }

  // Append subfolder structure to preserve folder hierarchy
  if (subfolderPath && subfolderPath !== ".") {
    return path.join(baseDir, subfolderPath);
  }
  return baseDir;
}

// ------------- call OpenAI ----------------

async function classifyWithOpenAI(files: FileMeta[]): Promise<Decision[]> {
  const systemPrompt = `
You help a designer-founder organise files on disk.

You must assign each file to ONE of these categories:

- client_work      & any client project work
- product_work     & your own SaaS / products (duntasks, dunforms, fli, etc)
- studio_ops       & studio operations (thisux branding, hiring, website, templates)
- design_asset     & design refs, exports, logo assets, UI screenshots used as inspo
- screenshot_temp  & raw Mac screenshots that are probably temporary
- finance_invoice  & invoices you send or receive (clients, tools, hardware)
- finance_expense  & other money docs, bills, receipts, payouts
- archive          & old or low priority files that should be kept but out of the way
- trash            & obvious junk (duplicated zips, corrupted files, etc)

Rules:

- Prefer finance_* when the name looks like invoice, bill, receipt, gst, statement.
- Prefer screenshot_temp for "Screenshot ..." files from macOS.
- Prefer design_asset for PNG/JPG/SVG/WEBP that look like UI, logos, marketing, etc.
- Prefer client_work/product_work for text/code/figma-related names on projects.
- Use archive when unsure.
- Use trash only when it is clearly useless.

IMPORTANT - Folder Structure Awareness:
- Each file has a 'relPath' field showing its location relative to the root folder (e.g., "project-a/docs/file.txt").
- Files in the same subfolder are often related and should typically be classified into the same category.
- Consider the folder structure when making decisions - files grouped together in subfolders likely belong together.
- The 'parents' array shows the folder hierarchy leading to each file.
- When files share the same parent folders, they are likely part of the same project or context.
`;

  // Group files by folder structure for better context
  const filesByFolder: Record<string, FileMeta[]> = {};
  for (const file of files) {
    const folderKey = file.parents.length > 0 ? file.parents.join("/") : "root";
    if (!filesByFolder[folderKey]) {
      filesByFolder[folderKey] = [];
    }
    filesByFolder[folderKey].push(file);
  }

  const userContent = {
    folder_base: "thisux/0-inbox",
    file_count: files.length,
    folder_structure: "Files are organized in subfolders. Files in the same subfolder are typically related.",
    files_by_folder: Object.entries(filesByFolder).map(([folder, folderFiles]) => ({
      folder_path: folder === "root" ? "/" : folder,
      file_count: folderFiles.length,
      files: folderFiles.map(f => ({
        id: f.id,
        name: f.name,
        relPath: f.relPath,
        parents: f.parents
      }))
    })),
    files
  };

  // Zod schema for structured outputs
  const schema = z.object({
    decisions: z.array(
      z.object({
        file_id: z.string(),
        category: z.enum([
          "client_work",
          "product_work",
          "studio_ops",
          "design_asset",
          "screenshot_temp",
          "finance_invoice",
          "finance_expense",
          "archive",
          "trash"
        ]),
        reason: z.string().optional()
      })
    )
  });

  const { object } = await generateObject({
    model: google('gemini-flash-lite-latest'),
    schema,
    system: systemPrompt,
    prompt:
      "Here is a JSON list of files from my inbox, organized by folder structure. " +
      "Pay attention to which files are in the same subfolders - they are likely related. " +
      "Return a JSON object with 'decisions', one per file.\n\n" +
      JSON.stringify(userContent, null, 2)
  });

  return object.decisions;
}

// ------------- main ----------------

async function main() {
  const rootArg = process.argv[2];
  const rootDir =
    rootArg && rootArg.trim().length > 0
      ? path.resolve(rootArg)
      : path.join(os.homedir(), "Downloads");

  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    console.error("Set GOOGLE_GENERATIVE_AI_API_KEY first.");
    process.exit(1);
  }

  if (!fs.existsSync(rootDir)) {
    console.error("Folder not found:", rootDir);
    process.exit(1);
  }

  console.log("Scanning:", rootDir);
  const files = collectFiles(rootDir, MAX_FILES);

  if (files.length === 0) {
    console.log("No files found. Clean inbox.");
    return;
  }

  console.log(`Found ${files.length} files. Asking Google Gemini to classify...`);

  const decisions = await classifyWithOpenAI(files);

  // map decisions by id
  const byId: Record<string, FileMeta> = {};
  for (const f of files) byId[f.id] = f;

  for (const d of decisions) {
    const fileMeta = byId[d.file_id];
    if (!fileMeta) continue;

    const src = path.join(rootDir, fileMeta.relPath);
    
    // Extract subfolder path from relPath (directory part, excluding filename)
    const subfolderPath = path.dirname(fileMeta.relPath);
    
    // Resolve target directory with subfolder structure preserved
    const destDir = resolveTargetDir(d, fileMeta, subfolderPath);
    const dest = path.join(destDir, fileMeta.name);

    // Create nested directories recursively if they don't exist
    fs.mkdirSync(destDir, { recursive: true });
    fs.renameSync(src, dest);

    console.log(
      `[${d.category}]`,
      fileMeta.relPath,
      "&",
      path.relative(THISUX_BASE, dest)
    );
    if (d.reason) {
      console.log("  reason:", d.reason);
    }
  }

  console.log("Done. Files moved based on AI decisions.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
