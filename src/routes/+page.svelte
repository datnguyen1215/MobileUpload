<script lang="ts">
	/**
	 * File upload page with progress tracking.
	 * Supports multiple files, progress bars, speed, and ETA display.
	 */

	interface FileUpload {
		file: File;
		progress: number;
		speed: number;
		eta: number;
		status: "pending" | "uploading" | "done" | "error";
		error?: string;
	}

	let uploads = $state<FileUpload[]>([]);
	let isDragging = $state(false);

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
	 * Formats seconds to human readable time.
	 * @param seconds - Time in seconds
	 * @returns Formatted string
	 */
	const formatTime = (seconds: number): string => {
		if (!isFinite(seconds) || seconds < 0) return "--:--";
		const mins = Math.floor(seconds / 60);
		const secs = Math.floor(seconds % 60);
		return `${mins}:${secs.toString().padStart(2, "0")}`;
	};

	/**
	 * Handles file selection from input.
	 * @param event - Input change event
	 */
	const handleFileSelect = (event: Event) => {
		const input = event.target as HTMLInputElement;
		if (input.files) addFiles(Array.from(input.files));
	};

	/**
	 * Handles drag over event.
	 * @param event - Drag event
	 */
	const handleDragOver = (event: DragEvent) => {
		event.preventDefault();
		isDragging = true;
	};

	/**
	 * Handles drag leave event.
	 */
	const handleDragLeave = () => {
		isDragging = false;
	};

	/**
	 * Handles file drop.
	 * @param event - Drop event
	 */
	const handleDrop = (event: DragEvent) => {
		event.preventDefault();
		isDragging = false;
		if (event.dataTransfer?.files) addFiles(Array.from(event.dataTransfer.files));
	};

	/**
	 * Adds files to upload queue and starts uploading.
	 * @param files - Array of files to upload
	 */
	const addFiles = (files: File[]) => {
		const newUploads: FileUpload[] = files.map((file) => ({
			file,
			progress: 0,
			speed: 0,
			eta: 0,
			status: "pending",
		}));
		uploads = [...uploads, ...newUploads];

		newUploads.forEach((upload) => uploadFile(upload));
	};

	/**
	 * Uploads a single file with progress tracking.
	 * @param upload - FileUpload object to upload
	 */
	const uploadFile = (upload: FileUpload) => {
		const formData = new FormData();
		formData.append("files", upload.file);

		const xhr = new XMLHttpRequest();
		const startTime = Date.now();

		xhr.upload.onprogress = (event) => {
			if (!event.lengthComputable) return;

			const elapsed = (Date.now() - startTime) / 1000;
			const speed = event.loaded / elapsed;
			const remaining = event.total - event.loaded;
			const eta = remaining / speed;

			uploads = uploads.map((u) =>
				u.file === upload.file
					? { ...u, progress: (event.loaded / event.total) * 100, speed, eta, status: "uploading" }
					: u
			);
		};

		xhr.onload = () => {
			uploads = uploads.map((u) =>
				u.file === upload.file
					? xhr.status === 200
						? { ...u, progress: 100, status: "done" }
						: { ...u, status: "error", error: "Upload failed" }
					: u
			);
		};

		xhr.onerror = () => {
			uploads = uploads.map((u) =>
				u.file === upload.file ? { ...u, status: "error", error: "Network error" } : u
			);
		};

		xhr.open("POST", "/api/upload");
		xhr.send(formData);
	};

	/**
	 * Clears completed uploads from the list.
	 */
	const clearCompleted = () => {
		uploads = uploads.filter((u) => u.status !== "done");
	};

	const hasCompleted = $derived(uploads.some((u) => u.status === "done"));
</script>

<div
	class="min-h-screen bg-gradient-to-br from-purple-600 via-pink-500 to-orange-400 flex items-center justify-center p-4"
>
	<div class="bg-white/95 backdrop-blur-sm rounded-2xl shadow-2xl p-6 max-w-lg w-full">
		<h1
			class="text-3xl font-bold bg-gradient-to-r from-purple-600 to-pink-500 bg-clip-text text-transparent mb-4 text-center"
		>
			File Upload
		</h1>

		<div
			class="border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors {isDragging
				? 'border-purple-500 bg-purple-50'
				: 'border-gray-300 hover:border-purple-400'}"
			role="button"
			tabindex="0"
			ondragover={handleDragOver}
			ondragleave={handleDragLeave}
			ondrop={handleDrop}
			onclick={() => document.getElementById("fileInput")?.click()}
			onkeydown={(e) => e.key === "Enter" && document.getElementById("fileInput")?.click()}
		>
			<input
				id="fileInput"
				type="file"
				multiple
				class="hidden"
				onchange={handleFileSelect}
			/>
			<div class="text-gray-500">
				<svg class="w-12 h-12 mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path
						stroke-linecap="round"
						stroke-linejoin="round"
						stroke-width="2"
						d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
					/>
				</svg>
				<p class="text-lg font-medium">Tap to select files</p>
				<p class="text-sm mt-1">or drag and drop</p>
			</div>
		</div>

		{#if uploads.length > 0}
			<div class="mt-6 space-y-3">
				{#each uploads as upload (upload.file.name + upload.file.lastModified)}
					<div class="bg-gray-50 rounded-lg p-3">
						<div class="flex justify-between items-start mb-2">
							<div class="truncate flex-1 mr-2">
								<p class="font-medium text-gray-800 truncate">{upload.file.name}</p>
								<p class="text-xs text-gray-500">{formatSize(upload.file.size)}</p>
							</div>
							{#if upload.status === "done"}
								<span class="text-green-500 text-sm font-medium">Done</span>
							{:else if upload.status === "error"}
								<span class="text-red-500 text-sm font-medium">{upload.error}</span>
							{:else if upload.status === "uploading"}
								<div class="text-right text-xs text-gray-500">
									<p>{formatSize(upload.speed)}/s</p>
									<p>ETA: {formatTime(upload.eta)}</p>
								</div>
							{/if}
						</div>
						<div class="w-full bg-gray-200 rounded-full h-2">
							<div
								class="h-2 rounded-full transition-all duration-300 {upload.status === 'error'
									? 'bg-red-500'
									: upload.status === 'done'
										? 'bg-green-500'
										: 'bg-gradient-to-r from-purple-500 to-pink-500'}"
								style="width: {upload.progress}%"
							></div>
						</div>
						{#if upload.status === "uploading"}
							<p class="text-xs text-gray-500 mt-1 text-right">{upload.progress.toFixed(0)}%</p>
						{/if}
					</div>
				{/each}

				{#if hasCompleted}
					<button
						class="w-full mt-3 py-2 px-4 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-sm font-medium transition-colors"
						onclick={clearCompleted}
					>
						Clear Completed
					</button>
				{/if}
			</div>
		{/if}
	</div>
</div>
