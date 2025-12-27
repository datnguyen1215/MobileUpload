/**
 * File upload API endpoint.
 * Handles multipart form data uploads and saves files to uploads/ directory.
 */
import * as fs from "fs";
import * as path from "path";
import type { RequestHandler } from "./$types";

const UPLOAD_DIR = path.resolve("uploads");

/**
 * Ensures the upload directory exists.
 */
const ensureUploadDir = () => {
  if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
};

/**
 * Parses multipart form data from a stream.
 * @param request - The incoming request
 * @returns Array of file info objects
 */
const parseMultipart = async (
  request: Request,
): Promise<Array<{ name: string; size: number }>> => {
  const contentType = request.headers.get("content-type") || "";
  const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/);
  if (!boundaryMatch) throw new Error("No boundary found");

  const boundary = boundaryMatch[1] || boundaryMatch[2];
  const results: Array<{ name: string; size: number }> = [];

  const reader = request.body?.getReader();
  if (!reader) throw new Error("No body");

  let buffer = new Uint8Array(0);
  let currentFile: { name: string; stream: fs.WriteStream } | null = null;
  let currentSize = 0;
  const boundaryBytes = new TextEncoder().encode(`--${boundary}`);
  const headerEndBytes = new TextEncoder().encode("\r\n\r\n");

  /**
   * Concatenates two Uint8Arrays.
   */
  const concat = (a: Uint8Array, b: Uint8Array): Uint8Array => {
    const result = new Uint8Array(a.length + b.length);
    result.set(a);
    result.set(b, a.length);
    return result;
  };

  /**
   * Finds index of a pattern in buffer.
   */
  const indexOf = (buf: Uint8Array, pattern: Uint8Array, start = 0): number => {
    outer: for (let i = start; i <= buf.length - pattern.length; i++) {
      for (let j = 0; j < pattern.length; j++) {
        if (buf[i + j] !== pattern[j]) continue outer;
      }
      return i;
    }
    return -1;
  };

  /**
   * Extracts filename from Content-Disposition header.
   */
  const extractFilename = (header: string): string | null => {
    const match = header.match(/filename="([^"]+)"/);
    return match ? match[1] : null;
  };

  while (true) {
    const { done, value } = await reader.read();
    if (value) buffer = concat(buffer, value);

    while (true) {
      const boundaryIdx = indexOf(buffer, boundaryBytes);
      if (boundaryIdx === -1) {
        if (currentFile && buffer.length > boundaryBytes.length + 10) {
          const safeWrite = buffer.slice(
            0,
            buffer.length - boundaryBytes.length - 10,
          );
          currentFile.stream.write(Buffer.from(safeWrite));
          currentSize += safeWrite.length;
          buffer = buffer.slice(safeWrite.length);
        }
        break;
      }

      if (currentFile) {
        const fileData = buffer.slice(0, boundaryIdx - 2);
        currentFile.stream.write(Buffer.from(fileData));
        currentSize += fileData.length;
        currentFile.stream.end();
        results.push({ name: currentFile.name, size: currentSize });
        currentFile = null;
        currentSize = 0;
      }

      buffer = buffer.slice(boundaryIdx + boundaryBytes.length);

      if (buffer[0] === 45 && buffer[1] === 45) {
        buffer = buffer.slice(4);
        continue;
      }

      buffer = buffer.slice(2);

      const headerEnd = indexOf(buffer, headerEndBytes);
      if (headerEnd === -1) break;

      const headerText = new TextDecoder().decode(buffer.slice(0, headerEnd));
      buffer = buffer.slice(headerEnd + 4);

      const filename = extractFilename(headerText);
      if (filename) {
        ensureUploadDir();
        const filePath = path.join(UPLOAD_DIR, filename);
        currentFile = {
          name: filename,
          stream: fs.createWriteStream(filePath),
        };
        currentSize = 0;
      }
    }

    if (done) break;
  }

  if (currentFile) {
    currentFile.stream.end();
    results.push({ name: currentFile.name, size: currentSize });
  }

  return results;
};

/**
 * Handles POST requests for file uploads.
 * @param request - The incoming request with FormData
 * @returns JSON response with upload results
 */
export const POST: RequestHandler = async ({ request }) => {
  try {
    const results = await parseMultipart(request);

    if (results.length === 0)
      return new Response(JSON.stringify({ error: "No files provided" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });

    return new Response(
      JSON.stringify({ files: results.map((r) => ({ ...r, success: true })) }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Upload failed";
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
};
