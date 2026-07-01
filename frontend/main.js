const { app, BrowserWindow } = require("electron");
const path = require("path");
const { spawn } = require("child_process");

let mainWindow;
let backendProcess;

const BACKEND_URL = "http://127.0.0.1:8000";

function startBackend() {
  const backendDir = path.join(__dirname, "..", "backend");
  backendProcess = spawn("python", ["-m", "uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"], {
    cwd: backendDir,
    shell: true,
    stdio: "pipe",
    env: { ...process.env, HF_ENDPOINT: "https://hf-mirror.com" },
  });

  backendProcess.stdout.on("data", (data) => {
    console.log(`[backend] ${data}`);
  });

  backendProcess.stderr.on("data", (data) => {
    console.error(`[backend] ${data}`);
  });

  backendProcess.on("error", (err) => {
    console.error("Failed to start backend:", err);
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 480,
    height: 800,
    minWidth: 380,
    minHeight: 600,
    title: "IELTS Speaking Practice",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Load from the web server instead of file
  mainWindow.loadURL(BACKEND_URL);

  if (process.argv.includes("--dev")) {
    mainWindow.webContents.openDevTools();
  }

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  startBackend();

  // Wait for backend, then open window
  const checkAndOpen = async () => {
    for (let i = 0; i < 20; i++) {
      try {
        const http = require("http");
        await new Promise((resolve, reject) => {
          http.get(`${BACKEND_URL}/api/health`, (res) => {
            if (res.statusCode === 200) resolve();
            else reject();
          }).on("error", reject);
        });
        createWindow();
        return;
      } catch {
        await new Promise((r) => setTimeout(r, 500));
      }
    }
    // Fallback: open anyway
    createWindow();
  };
  checkAndOpen();
});

app.on("window-all-closed", () => {
  if (backendProcess) {
    backendProcess.kill();
  }
  app.quit();
});

app.on("before-quit", () => {
  if (backendProcess) {
    backendProcess.kill();
  }
});
