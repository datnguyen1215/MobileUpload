/**
 * File download API endpoint.
 * Streams files from uploads/ directory with Range request support.
 */
import * as fs from "fs";
import * as path from "path";
import type { RequestHandler } from "./$types";

const UPLOAD_DIR = path.resolve("uploads");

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
 * Handles GET requests for file downloads.
 * Supports Range requests for large file streaming.
 * @param params - Route params containing filename
 * @param request - Incoming request for Range header
 * @returns Streamed file response
 */
export const GET: RequestHandler = async ({ params, request }) => {
  try {
    const filename = params.filename;
    const filePath = path.join(UPLOAD_DIR, filename);

    if (!fs.existsSync(filePath)) {
      return new Response(JSON.stringify({ error: "File not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }

    const stat = fs.statSync(filePath);
    if (!stat.isFile()) {
      return new Response(JSON.stringify({ error: "Not a file" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const fileSize = stat.size;
    const mimeType = getMimeType(filename);
    const rangeHeader = request.headers.get("range");

    if (rangeHeader) {
      const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
      if (match) {
        const start = parseInt(match[1], 10);
        const end = match[2] ? parseInt(match[2], 10) : fileSize - 1;

        if (start >= fileSize) {
          return new Response(null, {
            status: 416,
            headers: { "Content-Range": `bytes */${fileSize}` },
          });
        }

        const stream = fs.createReadStream(filePath, { start, end });
        const readable = new ReadableStream({
          start(controller) {
            stream.on("data", (chunk) => controller.enqueue(chunk));
            stream.on("end", () => controller.close());
            stream.on("error", (err) => controller.error(err));
          },
          cancel() {
            stream.destroy();
          },
        });

        return new Response(readable, {
          status: 206,
          headers: {
            "Content-Type": mimeType,
            "Content-Range": `bytes ${start}-${end}/${fileSize}`,
            "Content-Length": String(end - start + 1),
            "Accept-Ranges": "bytes",
            "Content-Disposition": `attachment; filename="${filename}"`,
          },
        });
      }
    }

    const stream = fs.createReadStream(filePath);
    const readable = new ReadableStream({
      start(controller) {
        stream.on("data", (chunk) => controller.enqueue(chunk));
        stream.on("end", () => controller.close());
        stream.on("error", (err) => controller.error(err));
      },
      cancel() {
        stream.destroy();
      },
    });

    return new Response(readable, {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Content-Length": String(fileSize),
        "Accept-Ranges": "bytes",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Download failed";
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
};
