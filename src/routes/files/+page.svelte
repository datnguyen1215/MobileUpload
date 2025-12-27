<script lang="ts">
	/**
	 * File browser page with selection and download.
	 * Displays files from uploads/ with preview and details.
	 */

	interface FileInfo {
		name: string;
		size: number;
		modified: string;
		type: string;
	}

	interface LogEntry {
		id: number;
		time: string;
		message: string;
		type: "info" | "success" | "error";
	}

	let logId = 0;

	let files = $state<FileInfo[]>([]);
	let selected = $state<Set<string>>(new Set());
	let loading = $state(true);
	let error = $state<string | null>(null);
	let downloading = $state<Set<string>>(new Set());
	let logs = $state<LogEntry[]>([]);

	/**
	 * Adds a log entry.
	 * @param message - Log message
	 * @param type - Log type
	 */
	const log = (message: string, type: LogEntry["type"] = "info") => {
		const time = new Date().toLocaleTimeString();
		logs = [...logs, { id: logId++, time, message, type }];
	};

	/**
	 * Formats bytes to human readable size.
	 * @param bytes - Size in bytes
	 * @returns Formatted string
	 */
	const formatSize = (bytes: number): string => {
		if (bytes === 0) return "0 B";
		const k = 1024;
		const sizes = ["B", "KB", "MB", "GB"];
		const i = Math.floor(Math.log(bytes) / Math.log(k));
		return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
	};

	/**
	 * Formats date to readable string.
	 * @param iso - ISO date string
	 * @returns Formatted date
	 */
	const formatDate = (iso: string): string => {
		const date = new Date(iso);
		return date.toLocaleDateString() + " " + date.toLocaleTimeString();
	};

	/**
	 * Fetches file list from API.
	 */
	const loadFiles = async () => {
		loading = true;
		error = null;
		log("Loading files...");
		try {
			const res = await fetch("/api/files");
			const data = await res.json();
			if (data.error) throw new Error(data.error);
			files = data.files;
			log(`Loaded ${files.length} files`, "success");
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load files";
			log(`Failed to load: ${error}`, "error");
		} finally {
			loading = false;
		}
	};

	/**
	 * Toggles file selection.
	 * @param name - File name
	 */
	const toggleSelect = (name: string) => {
		const next = new Set(selected);
		if (next.has(name)) next.delete(name);
		else next.add(name);
		selected = next;
	};

	/**
	 * Selects all files.
	 */
	const selectAll = () => {
		selected = new Set(files.map((f) => f.name));
	};

	/**
	 * Deselects all files.
	 */
	const deselectAll = () => {
		selected = new Set();
	};

	/**
	 * Delays execution.
	 * @param ms - Milliseconds to wait
	 */
	const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

	/**
	 * Downloads a single file.
	 * @param name - File name
	 * @returns Promise that resolves when download is triggered
	 */
	const downloadFile = async (name: string): Promise<void> => {
		downloading = new Set([...downloading, name]);
		log(`Downloading ${name}...`);
		try {
			const res = await fetch(`/api/files/${encodeURIComponent(name)}/download`);
			if (!res.ok) throw new Error("Download failed");
			const blob = await res.blob();
			const url = URL.createObjectURL(blob);
			const a = document.createElement("a");
			a.href = url;
			a.download = name;
			document.body.appendChild(a);
			a.click();
			document.body.removeChild(a);
			await delay(500);
			URL.revokeObjectURL(url);
			log(`Downloaded ${name} (${formatSize(blob.size)})`, "success");
		} catch (err) {
			const msg = err instanceof Error ? err.message : "Download failed";
			log(`Failed to download ${name}: ${msg}`, "error");
		} finally {
			const next = new Set(downloading);
			next.delete(name);
			downloading = next;
		}
	};

	let downloadingZip = $state(false);
	let zipProgress = $state({ received: 0, total: 0 });

	/**
	 * Downloads all selected files as a zip with progress tracking.
	 */
	const downloadSelected = async () => {
		const filesToDownload = Array.from(selected);
		if (filesToDownload.length === 0) return;

		downloadingZip = true;
		zipProgress = { received: 0, total: 0 };
		log(`Creating zip with ${filesToDownload.length} files...`);
		try {
			const res = await fetch("/api/files/download-zip", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ filenames: filesToDownload }),
			});
			if (!res.ok) throw new Error("Download failed");

			const contentLength = res.headers.get("Content-Length");
			const total = contentLength ? parseInt(contentLength, 10) : 0;
			zipProgress = { received: 0, total };

			log("Streaming zip...");
			const reader = res.body?.getReader();
			if (!reader) throw new Error("No response body");

			const chunks: Uint8Array[] = [];
			let received = 0;

			while (true) {
				const { done, value } = await reader.read();
				if (done) break;
				chunks.push(value);
				received += value.length;
				zipProgress = { received, total };
			}

			const blob = new Blob(chunks);
			const url = URL.createObjectURL(blob);
			const a = document.createElement("a");
			a.href = url;
			a.download = `files-${new Date().toISOString().slice(0, 10)}.zip`;
			document.body.appendChild(a);
			a.click();
			document.body.removeChild(a);
			URL.revokeObjectURL(url);
			log(`Downloaded zip (${formatSize(blob.size)})`, "success");
		} catch (err) {
			const msg = err instanceof Error ? err.message : "Zip failed";
			log(`Zip download failed: ${msg}`, "error");
		} finally {
			downloadingZip = false;
			zipProgress = { received: 0, total: 0 };
		}
	};

	/**
	 * Checks if file is an image.
	 * @param type - MIME type
	 * @returns True if image
	 */
	const isImage = (type: string): boolean => type.startsWith("image/");

	let mounted = false;
	$effect(() => {
		if (!mounted) {
			mounted = true;
			loadFiles();
		}
	});

	const selectedCount = $derived(selected.size);
	const allSelected = $derived(files.length > 0 && selected.size === files.length);
</script>

<div
	class="min-h-screen bg-gradient-to-br from-purple-600 via-pink-500 to-orange-400 p-4"
>
	<div class="max-w-4xl mx-auto">
		<div class="bg-white/95 backdrop-blur-sm rounded-2xl shadow-2xl p-6">
			<div class="flex justify-between items-center mb-6">
				<h1
					class="text-3xl font-bold bg-gradient-to-r from-purple-600 to-pink-500 bg-clip-text text-transparent"
				>
					Files
				</h1>
				<a
					href="/"
					class="text-purple-600 hover:text-purple-800 text-sm font-medium"
				>
					Upload
				</a>
			</div>

			{#if loading}
				<div class="text-center py-12 text-gray-500">Loading...</div>
			{:else if error}
				<div class="text-center py-12 text-red-500">{error}</div>
			{:else if files.length === 0}
				<div class="text-center py-12 text-gray-500">No files uploaded yet</div>
			{:else}
				<div class="mb-4 flex flex-wrap gap-2 items-center">
					<button
						class="px-3 py-1.5 text-sm font-medium rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700"
						onclick={allSelected ? deselectAll : selectAll}
					>
						{allSelected ? "Deselect All" : "Select All"}
					</button>
					{#if selectedCount > 0}
						<button
							class="px-4 py-1.5 text-sm font-medium rounded-lg bg-gradient-to-r from-purple-600 to-pink-500 text-white hover:opacity-90 {downloadingZip ? 'opacity-50 cursor-wait' : ''}"
							onclick={downloadSelected}
							disabled={downloadingZip}
						>
							{downloadingZip ? `Downloading ${formatSize(zipProgress.received)}...` : `Download Zip (${selectedCount})`}
						</button>
					{/if}
				</div>

				{#if downloadingZip}
					<div class="mb-4">
						<div class="w-full bg-gray-200 rounded-full h-2">
							<div
								class="h-2 rounded-full bg-gradient-to-r from-purple-500 to-pink-500 transition-all duration-150"
								style="width: {zipProgress.total > 0 ? (zipProgress.received / zipProgress.total) * 100 : 0}%"
							></div>
						</div>
						<p class="text-xs text-gray-500 mt-1">
							{formatSize(zipProgress.received)}{zipProgress.total > 0 ? ` / ${formatSize(zipProgress.total)}` : ''}
						</p>
					</div>
				{/if}

				<table class="w-full">
					<thead>
						<tr class="text-left text-xs text-gray-500 border-b">
							<th class="pb-2 w-6"></th>
							<th class="pb-2 w-[300px]"></th>
							<th class="pb-2">Name</th>
							<th class="pb-2 w-20">Size</th>
							<th class="pb-2 w-36 hidden sm:table-cell">Modified</th>
							<th class="pb-2 w-24"></th>
						</tr>
					</thead>
					<tbody>
						{#each files as file (file.name)}
							<tr
								class="border-b border-gray-100 hover:bg-purple-50 cursor-pointer transition-colors {selected.has(file.name) ? 'bg-purple-50' : ''}"
								onclick={() => toggleSelect(file.name)}
								onkeydown={(e) => e.key === "Enter" && toggleSelect(file.name)}
								tabindex="0"
								role="button"
							>
								<td class="py-2">
									<input
										type="checkbox"
										checked={selected.has(file.name)}
										class="w-4 h-4 rounded border-gray-300 text-purple-600 focus:ring-purple-500"
										onclick={(e) => e.stopPropagation()}
										onchange={() => toggleSelect(file.name)}
									/>
								</td>
								<td class="py-2 w-[300px]">
									<div class="w-[300px] h-[300px] rounded overflow-hidden bg-gray-100 flex items-center justify-center">
										{#if isImage(file.type)}
											<img
												src={`/api/files/${encodeURIComponent(file.name)}/download`}
												alt={file.name}
												class="w-[300px] h-[300px] object-cover"
												loading="lazy"
											/>
										{:else}
											<svg class="w-12 h-12 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
												<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
											</svg>
										{/if}
									</div>
								</td>
								<td class="py-2">
									<p class="font-medium text-gray-800 truncate max-w-xs">{file.name}</p>
								</td>
								<td class="py-2 text-xs text-gray-500">{formatSize(file.size)}</td>
								<td class="py-2 text-xs text-gray-400 hidden sm:table-cell">{formatDate(file.modified)}</td>
								<td class="py-2">
									<button
										class="px-2 py-1 text-xs font-medium rounded bg-gray-100 hover:bg-gray-200 text-gray-700 {downloading.has(file.name) ? 'opacity-50 cursor-wait' : ''}"
										onclick={(e) => {
											e.stopPropagation();
											downloadFile(file.name);
										}}
										disabled={downloading.has(file.name)}
									>
										{downloading.has(file.name) ? "..." : "Download"}
									</button>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			{/if}
		</div>

		{#if logs.length > 0}
			<div class="mt-4 bg-white/95 backdrop-blur-sm rounded-2xl shadow-2xl p-4">
				<div class="flex justify-between items-center mb-2">
					<h2 class="text-sm font-medium text-gray-700">Logs</h2>
					<button
						class="text-xs text-gray-500 hover:text-gray-700"
						onclick={() => (logs = [])}
					>
						Clear
					</button>
				</div>
				<div class="max-h-40 overflow-y-auto text-xs font-mono space-y-1">
					{#each logs as entry (entry.id)}
						<div class="flex gap-2 {entry.type === 'error' ? 'text-red-600' : entry.type === 'success' ? 'text-green-600' : 'text-gray-600'}">
							<span class="text-gray-400">{entry.time}</span>
							<span>{entry.message}</span>
						</div>
					{/each}
				</div>
			</div>
		{/if}
	</div>
</div>
