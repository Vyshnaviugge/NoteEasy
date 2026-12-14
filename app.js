const $ = (selector) => document.querySelector(selector);

const state = {
  user: null,
  notes: [],
  selectedFiles: [],
  previewUrls: [],
  activeNote: null,
  viewerMode: "typed",
  authMode: "signin",
  sharedNotesAvailable: true,
};

const els = {
  authView: $("#authView"),
  dashboardView: $("#dashboardView"),
  viewerView: $("#viewerView"),
  authForm: $("#authForm"),
  authTitle: $("#authTitle"),
  authEyebrow: $("#authEyebrow"),
  authSubmit: $("#authSubmit"),
  toggleAuth: $("#toggleAuth"),
  authError: $("#authError"),
};

// supabase-config.js must load first and define supabaseClient.
const dbClient = typeof supabaseClient !== "undefined"
  ? supabaseClient
  : window.supabaseClient;

const NOTES_TABLE = "notes";
const STORAGE_BUCKET = "note-images";

function showAuthError(message) {
  els.authError.textContent = message;
}

function getDisplayName(user) {
  return user?.user_metadata?.name ||
    user?.email?.split("@")[0] ||
    "Student";
}

function mapNote(row) {
  return {
    id: row.id,
    title: row.title,
    pages: (row.pages || []).map((page) => ({
      ...page,
      image: ""
    })),
    createdAt: row.created_at,
  };
}

async function persistNote(note) {
  const pagesForDatabase = note.pages.map(
    ({ imagePath, text }) => ({ imagePath, text })
  );

  const { error } = await dbClient
    .from(NOTES_TABLE)
    .update({
      title: note.title,
      pages: pagesForDatabase
    })
    .eq("id", note.id)
    .eq("user_id", state.user.id);

  if (error) throw error;
}

async function hydrateNoteImages(notes) {
  for (const note of notes) {
    for (const page of note.pages) {
      if (!page.imagePath) continue;

      const { data, error } = await dbClient.storage
        .from(STORAGE_BUCKET)
        .createSignedUrl(page.imagePath, 60 * 60);

      if (error) throw error;

      page.image = data.signedUrl;
    }
  }

  return notes;
}

els.authForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  showAuthError("");

  if (!dbClient) {
    showAuthError(
      "Supabase did not load. Check your configuration and script order."
    );
    return;
  }

  const email = $("#email").value.trim().toLowerCase();
  const password = $("#password").value;

  els.authSubmit.disabled = true;

  try {
    if (state.authMode === "signin") {
      const { data, error } = await dbClient.auth.signInWithPassword({
        email,
        password
      });

      if (error) throw error;

      state.user = {
        id: data.user.id,
        email: data.user.email,
        name: getDisplayName(data.user),
      };

      await openDashboard();

    } else {
      if (password.length < 6) {
        throw new Error(
          "Password must be at least 6 characters long."
        );
      }

      const { data, error } = await dbClient.auth.signUp({
        email,
        password,
        options: {
          data: {
            name: email.split("@")[0]
          }
        },
      });

      if (error) throw error;

      if (!data.session) {
        showAuthError(
          "Account created. Check your email for the Supabase confirmation link, then sign in."
        );
      } else {
        state.user = {
          id: data.user.id,
          email: data.user.email,
          name: getDisplayName(data.user),
        };

        await openDashboard();
      }
    }

  } catch (error) {
    console.error("Authentication error:", error);
    showAuthError(
      error.message || "Could not sign in. Please try again."
    );
  } finally {
    els.authSubmit.disabled = false;
  }
});

els.toggleAuth.addEventListener("click", () => {
  state.authMode =
    state.authMode === "signin" ? "signup" : "signin";

  const signup = state.authMode === "signup";

  els.authEyebrow.textContent =
    signup ? "CREATE YOUR ACCOUNT" : "WELCOME BACK";

  els.authTitle.textContent =
    signup
      ? "Create a NoteEase account"
      : "Sign in to your account";

  els.authSubmit.textContent =
    signup ? "Create account" : "Sign in";

  els.toggleAuth.textContent =
    signup
      ? "Already have an account? Sign in"
      : "New here? Create an account";

  showAuthError("");
});

async function openDashboard() {
  els.authView.classList.add("hidden");
  els.viewerView.classList.add("hidden");
  els.dashboardView.classList.remove("hidden");

  $("#profileName").textContent = titleCase(state.user.name);
  $("#profileEmail").textContent = state.user.email;
  $("#avatar").textContent =
    state.user.name.charAt(0).toUpperCase();

  const hour = new Date().getHours();

  $("#greeting").textContent =
    hour < 12
      ? "Good morning"
      : hour < 18
        ? "Good afternoon"
        : "Good evening";

  const { data, error } = await dbClient
    .from(NOTES_TABLE)
    .select("id, title, pages, created_at")
    .eq("user_id", state.user.id)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Could not load notes:", error);
    showAuthError(`Could not load your notes: ${error.message}`);
    state.notes = [];
  } else {
    try {
      state.notes = await hydrateNoteImages(
        (data || []).map(mapNote)
      );
    } catch (imageError) {
      console.error("Could not create image links:", imageError);

      showAuthError(
        "Your notes loaded, but one or more page images could not be opened. Check Storage policies."
      );

      state.notes = (data || []).map(mapNote);
    }
  }

  showLibrary();
  renderNotes();
}

function titleCase(value) {
  return value.replace(
    /(^|\s|[._-])\w/g,
    (match) => match.toUpperCase()
  );
}

$("#logoutBtn").addEventListener("click", async () => {
  try {
    const { error } = await dbClient.auth.signOut();

    if (error) throw error;

  } catch (error) {
    console.error("Sign-out error:", error);
    showAuthError(error.message || "Could not sign out.");
    return;
  }

  state.user = null;
  state.notes = [];
  state.activeNote = null;

  els.dashboardView.classList.add("hidden");
  els.viewerView.classList.add("hidden");
  els.authView.classList.remove("hidden");

  $("#email").value = "";
  $("#password").value = "";

  showAuthError("");

  state.authMode = "signin";

  els.authEyebrow.textContent = "WELCOME BACK";
  els.authTitle.textContent = "Sign in to your account";
  els.authSubmit.textContent = "Sign in";
  els.toggleAuth.textContent = "New here? Create an account";
});

document.querySelectorAll(".nav-item").forEach((button) => {
  button.addEventListener("click", () => {
    showPanel(button.dataset.view);
  });
});

$("#addNoteBtn").addEventListener("click", () => showPanel("upload"));
$("#emptyAddBtn").addEventListener("click", () => showPanel("upload"));
$("#backToLibrary").addEventListener("click", () => showLibrary());

function showPanel(view) {
  document.querySelectorAll(".nav-item").forEach((item) => {
    item.classList.toggle(
      "active",
      item.dataset.view === view
    );
  });

  $("#libraryPanel").classList.toggle(
    "hidden",
    view !== "library"
  );

  $("#uploadPanel").classList.toggle(
    "hidden",
    view !== "upload"
  );

  if (view === "library") renderNotes();
}

function showLibrary() {
  showPanel("library");
  $(".topbar h2").textContent = "My Library";
}

function renderNotes(filter = "") {
  const grid = $("#notesGrid");
  const empty = $("#emptyState");

  const filtered = state.notes.filter((note) =>
    note.title.toLowerCase().includes(filter.toLowerCase())
  );

  grid.innerHTML = "";

  grid.classList.toggle("hidden", filtered.length === 0);
  empty.classList.toggle("hidden", filtered.length !== 0);

  if (state.notes.length === 0) {
    empty.querySelector("h3").textContent =
      "Your library is ready";

    empty.querySelector("p").textContent =
      "Upload a photo of handwritten notes to get started.";

  } else if (filtered.length === 0) {
    empty.classList.remove("hidden");

    empty.querySelector("h3").textContent =
      "No matching notes";

    empty.querySelector("p").textContent =
      "Try a different title or subject.";
  }

  filtered.forEach((note) => {
    const card = document.createElement("article");
    card.className = "note-card";

    const image = note.pages[0]?.image;

    card.innerHTML = `
      <button class="card-delete" type="button"
        title="Delete note"
        aria-label="Delete ${escapeHtml(note.title)}">×</button>

      <div class="note-preview">
        ${image
          ? `<img src="${image}" alt="">`
          : '<div class="doc-icon"></div>'}
      </div>

      <div class="note-info">
        <h3>${escapeHtml(note.title)}</h3>
        <p>
          ${note.pages.length} page${note.pages.length === 1 ? "" : "s"}
          · ${formatDate(note.createdAt)}
        </p>
      </div>`;

    card.addEventListener("click", () => openViewer(note));

    card.querySelector(".card-delete").addEventListener(
      "click",
      (event) => {
        event.stopPropagation();
        deleteNote(note.id, note.title);
      }
    );

    grid.appendChild(card);
  });
}

$("#searchInput").addEventListener("input", (event) =>
  renderNotes(event.target.value)
);

const dropZone = $("#dropZone");
const fileInput = $("#fileInput");

fileInput.addEventListener("change", () => addFiles(fileInput.files));

["dragenter", "dragover"].forEach((name) => {
  dropZone.addEventListener(name, (event) => {
    event.preventDefault();
    dropZone.classList.add("dragover");
  });
});

["dragleave", "drop"].forEach((name) => {
  dropZone.addEventListener(name, (event) => {
    event.preventDefault();
    dropZone.classList.remove("dragover");
  });
});

dropZone.addEventListener("drop", (event) =>
  addFiles(event.dataTransfer.files)
);

function addFiles(fileList) {
  const files = [...fileList].filter((file) =>
    file.type.startsWith("image/")
  );

  state.selectedFiles = [...state.selectedFiles, ...files];

  state.previewUrls = state.selectedFiles.map((file) =>
    URL.createObjectURL(file)
  );

  renderPreviews();
}

function renderPreviews() {
  const list = $("#previewList");

  $("#pageCount").textContent =
    `${state.selectedFiles.length} page${state.selectedFiles.length === 1 ? "" : "s"}`;

  $("#convertBtn").disabled = state.selectedFiles.length === 0;

  if (state.selectedFiles.length === 0) {
    list.innerHTML =
      '<div class="preview-placeholder">Your page previews will appear here</div>';
    return;
  }

  list.innerHTML = "";

  state.previewUrls.forEach((url, index) => {
    const page = document.createElement("div");

    page.className = "preview-page";
    page.draggable = true;
    page.dataset.index = String(index);

    page.innerHTML = `
      <img src="${url}" alt="Page ${index + 1}">
      <button type="button" title="Remove page">×</button>
    `;

    page.addEventListener("dragstart", (event) => {
      event.dataTransfer.setData("text/plain", String(index));
    });

    page.addEventListener("dragover", (event) =>
      event.preventDefault()
    );

    page.addEventListener("drop", (event) => {
      event.preventDefault();

      const from = Number(
        event.dataTransfer.getData("text/plain")
      );

      const to = index;

      if (from === to) return;

      const [file] = state.selectedFiles.splice(from, 1);
      const [preview] = state.previewUrls.splice(from, 1);

      state.selectedFiles.splice(to, 0, file);
      state.previewUrls.splice(to, 0, preview);

      renderPreviews();
    });

    page.querySelector("button").addEventListener("click", () => {
      URL.revokeObjectURL(state.previewUrls[index]);

      state.selectedFiles.splice(index, 1);
      state.previewUrls.splice(index, 1);

      renderPreviews();
    });

    list.appendChild(page);
  });
}

$("#convertBtn").addEventListener("click", convertSelectedNotes);

async function convertSelectedNotes() {
  if (!state.selectedFiles.length || !state.user) return;

  const title =
    $("#noteTitle").value.trim() ||
    `Untitled notes · ${new Date().toLocaleDateString()}`;

  $("#progressModal").classList.remove("hidden");
  $("#progressBar").style.width = "5%";

  const noteId = crypto.randomUUID();
  const pages = [];
  const uploadedPaths = [];

  try {
    for (let i = 0; i < state.selectedFiles.length; i++) {
      $("#progressTitle").textContent = "Reading your notes...";

      $("#progressText").textContent =
        `Preparing page ${i + 1} of ${state.selectedFiles.length}`;

      $("#progressBar").style.width =
        `${Math.round(((i + 1) / state.selectedFiles.length) * 90)}%`;

      let text = "";

      try {
        if (window.Tesseract) {
          const ocrImage = await prepareOcrImage(
            state.selectedFiles[i]
          );

          text = await recognizeHandwriting(
            ocrImage,
            (progress) => {
              const overall =
                (i + progress) / state.selectedFiles.length;

              $("#progressBar").style.width =
                `${Math.round(overall * 85)}%`;
            }
          );
        }
      } catch (error) {
        console.error("OCR error:", error);
      }

      if (!text) {
        text =
          "OCR could not detect readable handwriting on this page. Use 'Edit typed text' to enter the exact text.";
      }

      const imageDataUrl = await resizeAndEncode(
        state.selectedFiles[i]
      );

      const imageBlob = dataUrlToBlob(imageDataUrl);

      const imagePath =
        `${state.user.id}/${noteId}/page-${i + 1}.jpg`;

      const { error: uploadError } = await dbClient.storage
        .from(STORAGE_BUCKET)
        .upload(imagePath, imageBlob, {
          contentType: "image/jpeg",
          upsert: false,
        });

      if (uploadError) throw uploadError;

      uploadedPaths.push(imagePath);

      const { data: signedData, error: signedError } =
        await dbClient.storage
          .from(STORAGE_BUCKET)
          .createSignedUrl(imagePath, 60 * 60);

      if (signedError) throw signedError;

      pages.push({
        imagePath,
        image: signedData.signedUrl,
        text,
      });
    }

    const dbPages = pages.map(({ imagePath, text }) => ({
      imagePath,
      text,
    }));

    const { data: inserted, error: insertError } =
      await dbClient
        .from(NOTES_TABLE)
        .insert({
          id: noteId,
          user_id: state.user.id,
          title,
          pages: dbPages,
        })
        .select("id, title, pages, created_at")
        .single();

    if (insertError) throw insertError;

    const note = {
      id: inserted.id,
      title: inserted.title,
      pages,
      createdAt: inserted.created_at,
    };

    state.notes.unshift(note);

    state.selectedFiles = [];

    state.previewUrls.forEach((url) =>
      URL.revokeObjectURL(url)
    );

    state.previewUrls = [];

    $("#fileInput").value = "";
    $("#noteTitle").value = "";

    renderPreviews();

    $("#progressBar").style.width = "100%";
    $("#progressTitle").textContent = "Done!";
    $("#progressText").textContent =
      "Your note is saved online";

    await new Promise((resolve) => setTimeout(resolve, 450));

    $("#progressModal").classList.add("hidden");

    showLibrary();
    openViewer(note);

  } catch (error) {
    console.error("Could not save note:", error);

    if (uploadedPaths.length) {
      await dbClient.storage
        .from(STORAGE_BUCKET)
        .remove(uploadedPaths);
    }

    $("#progressModal").classList.add("hidden");

    window.alert(
      `Could not save your note online: ${error.message || "Please try again."}`
    );
  }
}

function resizeAndEncode(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      const img = new Image();

      img.onload = () => {
        const maxWidth = 1200;

        const scale = Math.min(1, maxWidth / img.width);

        const canvas = document.createElement("canvas");

        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);

        canvas.getContext("2d").drawImage(
          img,
          0,
          0,
          canvas.width,
          canvas.height
        );

        resolve(canvas.toDataURL("image/jpeg", 0.78));
      };

      img.onerror = reject;
      img.src = reader.result;
    };

    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function prepareOcrImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      const img = new Image();

      img.onload = () => {
        const scale = Math.min(
          4,
          Math.max(2, 2400 / Math.max(img.width, img.height))
        );

        const canvas = document.createElement("canvas");

        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);

        const context = canvas.getContext("2d", {
          willReadFrequently: true,
        });

        context.fillStyle = "#fff";
        context.fillRect(0, 0, canvas.width, canvas.height);

        context.drawImage(
          img,
          0,
          0,
          canvas.width,
          canvas.height
        );

        const pixels = context.getImageData(
          0,
          0,
          canvas.width,
          canvas.height
        );

        for (let i = 0; i < pixels.data.length; i += 4) {
          const gray =
            pixels.data[i] * 0.299 +
            pixels.data[i + 1] * 0.587 +
            pixels.data[i + 2] * 0.114;

          const contrast = Math.max(
            0,
            Math.min(255, (gray - 128) * 1.25 + 128)
          );

          pixels.data[i] = contrast;
          pixels.data[i + 1] = contrast;
          pixels.data[i + 2] = contrast;
        }

        context.putImageData(pixels, 0, 0);

        resolve(canvas);
      };

      img.onerror = reject;
      img.src = reader.result;
    };

    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function layoutFromTsv(tsv) {
  if (!tsv) return "";

  const rows = tsv.trim().split("\n");
  const header = rows.shift();

  if (!header) return "";

  const keys = header.split("\t");
  const lines = new Map();

  rows.forEach((row) => {
    const values = row.split("\t");

    const item = Object.fromEntries(
      keys.map((key, index) => [key, values[index] || ""])
    );

    if (
      item.level !== "5" ||
      !item.text ||
      item.text.trim() === ""
    ) return;

    const key = [
      item.page_num,
      item.block_num,
      item.par_num,
      item.line_num,
    ].join("-");

    if (!lines.has(key)) {
      lines.set(key, {
        top: Number(item.top),
        words: [],
      });
    }

    lines.get(key).words.push({
      text: item.text,
      left: Number(item.left),
      width: Number(item.width),
    });
  });

  return [...lines.values()]
    .sort((a, b) => a.top - b.top)
    .map((line) => {
      line.words.sort((a, b) => a.left - b.left);

      let output = "";
      let previousRight = 0;

      const lineLeft = line.words[0]?.left || 0;

      if (lineLeft > 55) {
        output += " ".repeat(
          Math.min(12, Math.max(1, Math.round(lineLeft / 28)))
        );
      }

      line.words.forEach((word, index) => {
        if (index > 0) {
          const gap = word.left - previousRight;

          if (gap > 70) output += " ".repeat(12);
          else if (gap > 36) output += " ".repeat(4);
          else output += " ";
        }

        output += word.text
          .replace(/[“”]/g, '"')
          .replace(/[‘’]/g, "'");

        previousRight = word.left + word.width;
      });

      return output.replace(/\s+([,.;:?])/g, "$1");
    })
    .join("\n");
}

async function recognizeHandwriting(image, onProgress = () => {}) {
  if (!window.Tesseract) {
    throw new Error("OCR library did not load");
  }

  let bestText = "";
  const pageModes = ["6", "11", "3", "12"];

  for (const pageMode of pageModes) {
    const result = await window.Tesseract.recognize(
      image,
      "eng",
      {
        tessedit_pageseg_mode: pageMode,
        preserve_interword_spaces: "1",
        logger: (info) => {
          if (info.status === "recognizing text") {
            onProgress(info.progress);
          }
        },
      }
    );

    const layoutText = result.data.tsv
      ? layoutFromTsv(result.data.tsv).trim()
      : "";

    const plainText = (result.data.text || "").trim();

    const candidate =
      layoutText.length >= plainText.length
        ? layoutText
        : plainText;

    if (candidate.length > bestText.length) {
      bestText = candidate;
    }

    if (bestText.length >= 40) break;
  }

  return bestText;
}

function openViewer(note) {
  state.activeNote = note;
  state.viewerMode = "typed";

  els.dashboardView.classList.add("hidden");
  els.viewerView.classList.remove("hidden");

  $("#viewerTitle").textContent = note.title;

  const pages = $("#viewerPages");
  pages.innerHTML = "";

  note.pages.forEach((page, index) => {
    const thumb = document.createElement("div");

    thumb.className = `thumb${index === 0 ? " active" : ""}`;

    thumb.innerHTML = `
      <img
        src="${page.image || ""}"
        alt="Page ${index + 1}"
        title="Page ${index + 1}"
      >
    `;

    thumb.addEventListener("click", () => showPage(index));

    pages.appendChild(thumb);
  });

  showPage(0);
}

function showPage(index) {
  document.querySelectorAll(".thumb").forEach((thumb, i) => {
    thumb.classList.toggle("active", i === index);
  });

  state.currentPageIndex = index;

  renderViewerMode();
}

function isOcrFailure(text) {
  return text.startsWith("OCR could not") ||
    text.startsWith("OCR still could not") ||
    text.startsWith("OCR retry failed") ||
    text.startsWith("Text could not be read clearly");
}

function renderViewerMode() {
  if (!state.activeNote || state.currentPageIndex == null) {
    return;
  }

  const page =
    state.activeNote.pages[state.currentPageIndex];

  const documentText = $("#documentText");

  const typedButton = $("#typedViewBtn");
  const originalButton = $("#originalViewBtn");

  $("#retryOcrBtn").classList.toggle(
    "hidden",
    !isOcrFailure(page.text)
  );

  typedButton.classList.toggle(
    "active",
    state.viewerMode === "typed"
  );

  originalButton.classList.toggle(
    "active",
    state.viewerMode === "original"
  );

  if (state.viewerMode === "original") {
    documentText.textContent = "";
    documentText.classList.remove("editing");
    documentText.style.padding = "18px";

    const image = document.createElement("img");

    image.className = "original-image";
    image.src = page.image;
    image.alt =
      `Original uploaded page ${state.currentPageIndex + 1}`;

    documentText.appendChild(image);

  } else {
    documentText.removeAttribute("style");
    documentText.classList.remove("editing");
    documentText.textContent = page.text;
  }
}

$("#typedViewBtn").addEventListener("click", () => {
  state.viewerMode = "typed";
  renderViewerMode();
});

$("#originalViewBtn").addEventListener("click", () => {
  state.viewerMode = "original";
  renderViewerMode();
});

$("#editTextBtn").addEventListener("click", () => {
  if (!state.activeNote || state.currentPageIndex == null) {
    return;
  }

  state.viewerMode = "typed";

  const documentText = $("#documentText");

  const page =
    state.activeNote.pages[state.currentPageIndex];

  documentText.removeAttribute("style");
  documentText.classList.add("editing");

  documentText.innerHTML = `
    <textarea
      class="text-editor"
      aria-label="Correct typed text"
    >${escapeHtml(page.text)}</textarea>

    <div class="editor-actions">
      <button
        id="cancelEditBtn"
        class="view-mode"
        type="button"
      >Cancel</button>

      <button
        id="saveEditBtn"
        class="view-mode active"
        type="button"
      >Save correction</button>
    </div>
  `;

  documentText.querySelector(".text-editor").focus();

  $("#cancelEditBtn").addEventListener(
    "click",
    renderViewerMode
  );

  $("#saveEditBtn").addEventListener("click", async () => {
    const saveButton = $("#saveEditBtn");

    const corrected =
      documentText.querySelector(".text-editor").value;

    const previousText = page.text;

    page.text = corrected;
    saveButton.disabled = true;
    saveButton.textContent = "Saving...";

    try {
      await persistNote(state.activeNote);

      renderViewerMode();

    } catch (error) {
      page.text = previousText;

      console.error("Could not save correction:", error);

      window.alert(
        `Could not save your correction: ${error.message}`
      );

      saveButton.disabled = false;
      saveButton.textContent = "Save correction";
    }
  });
});

$("#retryOcrBtn").addEventListener("click", async () => {
  const button = $("#retryOcrBtn");

  const page =
    state.activeNote?.pages[state.currentPageIndex];

  if (!page || !page.image) return;

  button.disabled = true;
  button.textContent = "Retrying...";

  try {
    const response = await fetch(page.image);

    if (!response.ok) {
      throw new Error("Could not load the saved image");
    }

    const originalBlob = await response.blob();

    const ocrImage = await prepareOcrImage(originalBlob);

    const text = await recognizeHandwriting(ocrImage);

    if (!text) {
      throw new Error("No readable text detected");
    }

    const previousText = page.text;

    page.text = text;

    try {
      await persistNote(state.activeNote);
    } catch (error) {
      page.text = previousText;
      throw error;
    }

    renderViewerMode();

  } catch (error) {
    console.error("OCR retry failed:", error);

    window.alert(
      `OCR retry failed: ${error.message}. You can still edit the text manually.`
    );

  } finally {
    button.disabled = false;
    button.textContent = "Retry OCR";
  }
});

$("#closeViewer").addEventListener("click", () => {
  els.viewerView.classList.add("hidden");
  els.dashboardView.classList.remove("hidden");

  renderNotes();
});

$("#presentationBtn").addEventListener("click", async () => {
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
    } else {
      await document.exitFullscreen();
    }
  } catch (error) {
    console.error("Fullscreen error:", error);
  }
});

async function deleteNote(id, title) {
  if (!window.confirm(`Delete "${title}" permanently?`)) {
    return;
  }

  const note = state.notes.find((item) => item.id === id);

  if (!note) return;

  try {
    const { error } = await dbClient
      .from(NOTES_TABLE)
      .delete()
      .eq("id", id)
      .eq("user_id", state.user.id);

    if (error) throw error;

    const imagePaths = note.pages
      .map((page) => page.imagePath)
      .filter(Boolean);

    if (imagePaths.length) {
      const { error: storageError } = await dbClient.storage
        .from(STORAGE_BUCKET)
        .remove(imagePaths);

      if (storageError) {
        console.error(
          "Note deleted, but some images could not be removed:",
          storageError
        );
      }
    }

    state.notes = state.notes.filter(
      (item) => item.id !== id
    );

    renderNotes($("#searchInput").value);

  } catch (error) {
    console.error("Could not delete note:", error);

    window.alert(
      `Could not delete your note: ${error.message}`
    );
  }
}

$("#deleteViewerBtn").addEventListener("click", async () => {
  if (!state.activeNote) return;

  const id = state.activeNote.id;
  const title = state.activeNote.title;

  await deleteNote(id, title);

  if (!state.notes.some((note) => note.id === id)) {
    state.activeNote = null;

    els.viewerView.classList.add("hidden");
    els.dashboardView.classList.remove("hidden");

    showLibrary();
  }
});

function formatDate(value) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(value));
}

function escapeHtml(value) {
  const div = document.createElement("div");

  div.textContent = value;

  return div.innerHTML;
}

function dataUrlToBlob(dataUrl) {
  const parts = dataUrl.split(",");

  const mime =
    parts[0].match(/:(.*?);/)?.[1] || "image/jpeg";

  const binary = atob(parts[1]);

  const bytes = new Uint8Array(binary.length);

  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  return new Blob([bytes], { type: mime });
}

// Restore the Supabase login session when the website opens.
async function initializeApp() {
  if (!dbClient) {
    console.error("Supabase client is not available.");

    showAuthError(
      "Supabase configuration could not be loaded."
    );

    return;
  }

  const { data, error } = await dbClient.auth.getSession();

  if (error) {
    console.error("Could not restore session:", error);
  }

  const session = data?.session;

  if (session?.user) {
    state.user = {
      id: session.user.id,
      email: session.user.email,
      name: getDisplayName(session.user),
    };

    await openDashboard();

  } else {
    els.authView.classList.remove("hidden");
    els.dashboardView.classList.add("hidden");
    els.viewerView.classList.add("hidden");
  }

  dbClient.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT" || !session) {
      state.user = null;
      state.notes = [];

      els.dashboardView.classList.add("hidden");
      els.viewerView.classList.add("hidden");
      els.authView.classList.remove("hidden");
    }
  });
}

initializeApp();