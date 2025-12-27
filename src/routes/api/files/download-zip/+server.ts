/**
 * Zip download API endpoint.
 * Streams a zip archive of selected files.
 */
import * as fs from "fs";
import * as path from "path";
import archiver from "archiver";
import type { RequestHandler } from "./$types";

const UPLOAD_DIR = path.resolve("uploads");

/**
 * Handles POST requests for zip downloads.
 * @param request - Request with JSON body containing filenames array
 * @returns Streamed zip response
 */
export const POST: RequestHandler = async ({ request }) => {
  try {
    const { filenames } = await request.json();

    if (!Array.isArray(filenames) || filenames.length === 0) {
      return new Response(JSON.stringify({ error: "No files specified" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const validFiles = filenames.filter((name: string) => {
      const filePath = path.join(UPLOAD_DIR, name);
      return fs.existsSync(filePath) && fs.statSync(filePath).isFile();
    });

    if (validFiles.length === 0) {
      return new Response(JSON.stringify({ error: "No valid files found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }

    const archive = archiver("zip", { zlib: { level: 5 } });

    const readable = new ReadableStream({
      start(controller) {
        archive.on("data", (chunk) => controller.enqueue(chunk));
        archive.on("end", () => controller.close());
        archive.on("error", (err) => controller.error(err));

        for (const name of validFiles) {
          const filePath = path.join(UPLOAD_DIR, name);
          archive.file(filePath, { name });
        }

        archive.finalize();
      },
      cancel() {
        archive.abort();
      },
    });

    const timestamp = new Date().toISOString().slice(0, 10);
    const zipName = `files-${timestamp}.zip`;

    return new Response(readable, {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${zipName}"`,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Zip failed";
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
};
