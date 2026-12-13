const http = require("http");
const fs = require("fs");
const path = require("path");

const port = Number(process.env.PORT || 4173);
const notesFile = path.resolve(process.env.NOTES_FILE || path.join(__dirname, "notes.json"));
const publicFiles = new Set(["/", "/index.html", "/styles.css", "/app.js"]);

function readNotes() {
  try {
    return JSON.parse(fs.readFileSync(notesFile, "utf8"));
  } catch {
    return [];
  }
}

function writeNotes(notes) {
  fs.writeFileSync(notesFile, JSON.stringify(notes), "utf8");
}

const server = http.createServer((request, response) => {
  response.setHeader("Access-Control-Allow-Origin", "*");
  response.setHeader("Access-Control-Allow-Headers", "Content-Type");
  response.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,OPTIONS");

  if (request.method === "OPTIONS") {
    response.writeHead(204);
    response.end();
    return;
  }

  if (request.method === "GET" && request.url === "/api/notes") {
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify(readNotes()));
    return;
  }

  if (request.method === "POST" && request.url === "/api/notes") {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > 50 * 1024 * 1024) request.destroy();
    });
    request.on("end", () => {
      try {
        const note = JSON.parse(body);
        if (!note || !Array.isArray(note.pages) || typeof note.title !== "string") {
          throw new Error("Invalid note");
        }
        const notes = readNotes();
        notes.unshift(note);
        writeNotes(notes);
        response.writeHead(201, { "Content-Type": "application/json" });
        response.end(JSON.stringify(note));
      } catch {
        response.writeHead(400, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ error: "Could not save note" }));
      }
    });
    return;
  }

  if (request.method === "PUT" && request.url === "/api/notes") {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > 50 * 1024 * 1024) request.destroy();
    });
    request.on("end", () => {
      try {
        const updated = JSON.parse(body);
        const notes = readNotes();
        const index = notes.findIndex((note) => note.id === updated.id);
        if (index === -1) throw new Error("Note not found");
        notes[index] = updated;
        writeNotes(notes);
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end(JSON.stringify(updated));
      } catch {
        response.writeHead(400, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ error: "Could not update note" }));
      }
    });
    return;
  }

  if (request.method === "DELETE" && request.url.startsWith("/api/notes/")) {
    const id = decodeURIComponent(request.url.slice("/api/notes/".length));
    const notes = readNotes();
    const remaining = notes.filter((note) => note.id !== id);
    if (remaining.length === notes.length) {
      response.writeHead(404, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ error: "Note not found" }));
      return;
    }
    writeNotes(remaining);
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ deleted: id }));
    return;
  }

  if (request.method === "GET") {
    const pathname = request.url === "/" ? "/index.html" : request.url.split("?")[0];
    if (!publicFiles.has(pathname)) {
      response.writeHead(404);
      response.end("Not found");
      return;
    }
    const filePath = path.join(__dirname, pathname === "/" ? "index.html" : pathname.slice(1));
    const contentTypes = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript" };
    response.writeHead(200, { "Content-Type": contentTypes[path.extname(filePath)] || "application/octet-stream" });
    fs.createReadStream(filePath).pipe(response);
  } else {
    response.writeHead(405);
    response.end("Method not allowed");
  }
});

server.listen(port, "0.0.0.0", () => {
  console.log(`NoteEase listening on http://localhost:${port}`);
});
