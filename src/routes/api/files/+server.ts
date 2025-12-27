/**
 * File listing API endpoint.
 * Returns list of files in uploads/ directory with metadata.
 */
import * as fs from "fs";
import * as path from "path";
import type { RequestHandler } from "./$types";

const UPLOAD_DIR = path.resolve("uploads");

/**
 * File metadata structure.
 * @typedef {Object} FileInfo
 * @property {string} name - File name
 * @property {number} size - File size in bytes
 * @property {string} modified - Last modified ISO date
 * @property {string} type - MIME type based on extension
 */

/**
 * Gets MIME type from file extension.
 * @param filename - File name
 * @returns MIME type string
 */
const getMimeType = (filename: string): string => {
  const ext = path.extname(filename).toLowerCase();
  const types: Record<string, string> = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".pdf": "application/pdf",
    ".txt": "text/plain",
    ".json": "application/json",
    ".zip": "application/zip",
  };
  return types[ext] || "application/octet-stream";
};

/**
 * Handles GET requests for file listing.
 * @returns JSON response with file list
 */
export const GET: RequestHandler = async () => {
  try {
    if (!fs.existsSync(UPLOAD_DIR)) {
      return new Response(JSON.stringify({ files: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    const filenames = fs.readdirSync(UPLOAD_DIR);
    const files = filenames
      .map((name) => {
        const filePath = path.join(UPLOAD_DIR, name);
        const stat = fs.statSync(filePath);
        if (!stat.isFile()) return null;
        return {
          name,
          size: stat.size,
          modified: stat.mtime.toISOString(),
          type: getMimeType(name),
        };
      })
      .filter(Boolean)
      .sort(
        (a, b) =>
          new Date(b!.modified).getTime() - new Date(a!.modified).getTime(),
      );

    return new Response(JSON.stringify({ files }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to list files";
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
};
