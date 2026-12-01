import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import net from "node:net";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";
import { classifyLoginPage } from "./login-message.ts";
import { parseSession } from "./session.ts";

const LOGIN_URL = "https://unitedmasters.com/login";
const isWindows = process.platform === "win32";

export class LoginError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "LoginError";
    this.status = status;
  }
}

let running = false;

/** One sign-in at a time. The password is typed into UnitedMasters and then dropped. */
export function signInToUnitedMasters(email: string, password: string): Promise<string> {
  return enqueue(() => signInOnce(email, password));
}

/** Run work in the signed-in browser before it closes. */
export function withSignedInPage<T>(
  email: string,
  password: string,
  task: (page: Page) => Promise<T>,
): Promise<T> {
  return enqueue(async () => {
    let result: T | undefined;
    await signInOnce(email, password, async (page) => {
      result = await task(page);
    });
    return result as T;
  });
}

function enqueue<T>(job: () => Promise<T>): Promise<T> {
  if (running) {
    return Promise.reject(
      new LoginError("Someone else is loading their streams right now. Try again in a minute.", 429),
    );
  }
  running = true;
  return job().finally(() => {
    running = false;
  });
}

export function assertCredentials(email: string, password: string): void {
  const trimmed = email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) || trimmed.length > 200) {
    throw new LoginError("Enter the email address on your UnitedMasters account.", 400);
  }
  if (
    password.length < 1 ||
    password.length > 200 ||
    /[\r\n\0]/.test(password)
  ) {
    throw new LoginError("Enter the password for that account.", 400);
  }
}

async function signInOnce(
  email: string,
  password: string,
  after?: (page: Page) => Promise<void>,
): Promise<string> {
  assertCredentials(email, password);
  const chromePath = findBinary(chromeCandidates());
  if (!chromePath) {
    throw new LoginError("Sign-in needs Chrome on this computer, and it isn't available.", 500);
  }

  const useVirtualDisplay = !isWindows;
  if (useVirtualDisplay) {
    if (!findBinary(["/usr/bin/Xvfb"])) {
      throw new LoginError("Sign-in needs a display on this computer, and it isn't available.", 500);
    }
    if (!findBinary(["/usr/bin/xdotool"])) {
      throw new LoginError("Sign-in needs a way to type on this computer, and it isn't available.", 500);
    }
  }

  const display = useVirtualDisplay ? freeDisplay() : null;
  const profile = await mkdtemp(join(tmpdir(), "ledger-login-"));
  const home = join(profile, "home");
  await mkdir(home);
  const port = await freePort();
  const xvfb = display
    ? spawn("Xvfb", [display, "-screen", "0", "1280x900x24", "-nolisten", "tcp"], {
        stdio: "ignore",
        detached: true,
      })
    : undefined;
  xvfb?.unref();
  let chrome: ChildProcess | undefined;
  let browser: Browser | undefined;

  try {
    if (display) {
      const displayReady = await waitFor(
        () => existsSync(`/tmp/.X11-unix/X${display.slice(1)}`),
        5000,
      );
      if (!displayReady) {
        throw new LoginError("The sign-in display didn't start. Try again.", 502);
      }
    }

    chrome = spawn(
      chromePath,
      [
        `--user-data-dir=${profile}`,
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-sync",
        "--disable-extensions",
        "--disable-gpu",
        "--no-sandbox",
        "--disable-dev-shm-usage",
        "--password-store=basic",
        "--window-size=1100,800",
        "--window-position=0,0",
        `--remote-debugging-port=${port}`,
        "--remote-debugging-address=127.0.0.1",
        LOGIN_URL,
      ],
      {
        env: display
          ? { ...process.env, DISPLAY: display, HOME: home }
          : { ...process.env, HOME: home },
        stdio: "ignore",
        detached: true,
        windowsHide: false,
      },
    );
    chrome.unref();
    await waitForDebugPort(port);
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    const context = browser.contexts()[0];
    if (!context) throw new LoginError("The sign-in window didn't open.", 502);
    const page = await loginPage(context);
    await page.waitForSelector("#email", { timeout: 20000 });
    await dismissCookies(page);
    await typeInto(page, display, "#email", email.trim());
    await typeInto(page, display, "#password", password);
    const entered = await page.evaluate(() => ({
      email: (document.querySelector("#email") as HTMLInputElement | null)?.value ?? "",
      passwordLength: (document.querySelector("#password") as HTMLInputElement | null)?.value.length ?? 0,
    }));
    if (entered.email !== email.trim() || entered.passwordLength !== password.length) {
      throw new LoginError("The sign-in form didn't take that email or password. Try again.", 502);
    }
    const existing = new Set(
      (await context.cookies(LOGIN_URL))
        .filter((cookie) => cookie.name === "session")
        .map((cookie) => cookie.value),
    );
    await page.evaluate(() => {
      const button = document.querySelector("button[type='submit']");
      if (button instanceof HTMLElement) button.click();
    });
    const session = await waitForSession(page, context, existing);
    if (after) await after(page);
    return session;
  } catch (error) {
    if (error instanceof LoginError) throw error;
    throw new LoginError("UnitedMasters didn't finish signing in. Try again.", 502);
  } finally {
    await browser?.close().catch(() => undefined);
    killProcess(chrome);
    killProcess(xvfb);
    await rm(profile, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function loginPage(context: BrowserContext): Promise<Page> {
  const existing = context.pages().find((page) => page.url().includes("unitedmasters.com"));
  const page = existing ?? context.pages()[0] ?? (await context.newPage());
  if (!page.url().includes("/login")) {
    await page.goto(LOGIN_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  }
  return page;
}

async function dismissCookies(page: Page): Promise<void> {
  await page
    .evaluate(() => {
      const button = document.querySelector("#onetrust-accept-btn-handler");
      if (button instanceof HTMLElement) button.click();
    })
    .catch(() => undefined);
  await delay(300);
}

async function typeInto(page: Page, display: string | null, selector: string, value: string): Promise<void> {
  await focusField(page, selector);
  await delay(200);
  if (display) {
    const windowId = await findWindow(display);
    if (windowId) {
      await xdotool(display, ["type", "--window", windowId, "--delay", "12", "--file", "-"], value);
    } else {
      await xdotool(display, ["type", "--delay", "12", "--file", "-"], value);
    }
  } else {
    await page.keyboard.type(value, { delay: 12 });
  }
  const typed = await page.evaluate((target) => {
    const field = document.querySelector(target);
    return field instanceof HTMLInputElement ? field.value.length : 0;
  }, selector);
  if (typed === value.length) return;
  await focusField(page, selector);
  await delay(200);
  if (display) {
    const windowId = await findWindow(display);
    if (windowId) {
      await xdotool(display, ["type", "--window", windowId, "--delay", "18", "--file", "-"], value);
    } else {
      await xdotool(display, ["type", "--delay", "18", "--file", "-"], value);
    }
  } else {
    await page.keyboard.type(value, { delay: 18 });
  }
}

async function focusField(page: Page, selector: string): Promise<void> {
  await page.evaluate((target) => {
    const field = document.querySelector(target);
    if (!(field instanceof HTMLInputElement)) return;
    const descriptor = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value");
    descriptor?.set?.call(field, "");
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.focus();
  }, selector);
}

async function waitForSession(
  page: Page,
  context: BrowserContext,
  existing: Set<string>,
): Promise<string> {
  let pickedProfile = false;
  for (let attempt = 0; attempt < 50; attempt += 1) {
    await delay(500);
    const cookies = await context.cookies("https://unitedmasters.com");
    const session = cookies.find((cookie) => cookie.name === "session" && !existing.has(cookie.value));
    const parsed = session ? parseSession(session.value) : null;
    if (parsed && !page.url().includes("/login")) return parsed;

    const text = await page.evaluate(() => document.body?.innerText ?? "").catch(() => "");
    const failure = classifyLoginPage(text);
    if (failure) throw new LoginError(failure.message, failure.status);

    if (!pickedProfile && page.url().includes("select-profile")) {
      pickedProfile = true;
      await page
        .evaluate(() => {
          const target = [...document.querySelectorAll("button, a")].find((element) => {
            const label = (element.textContent ?? "").replace(/\s+/g, " ").trim();
            return label.length > 0 && !/apple|google|back|support/i.test(label);
          });
          if (target instanceof HTMLElement) target.click();
        })
        .catch(() => undefined);
    }
  }
  if (page.url().includes("select-profile")) {
    throw new LoginError(
      "UnitedMasters asked which profile to open, and this sign-in couldn't choose one.",
      502,
    );
  }
  throw new LoginError("UnitedMasters didn't finish signing in. Try again.", 502);
}

function chromeCandidates(): Array<string | undefined> {
  const localAppData = process.env.LOCALAPPDATA;
  const programFiles = process.env.ProgramFiles;
  const programFilesX86 = process.env["ProgramFiles(x86)"];
  return [
    process.env.CHROME_PATH,
    programFiles ? join(programFiles, "Google", "Chrome", "Application", "chrome.exe") : undefined,
    programFilesX86
      ? join(programFilesX86, "Google", "Chrome", "Application", "chrome.exe")
      : undefined,
    localAppData
      ? join(localAppData, "Google", "Chrome", "Application", "chrome.exe")
      : undefined,
    join(homedir(), "AppData", "Local", "Google", "Chrome", "Application", "chrome.exe"),
    "/usr/bin/google-chrome-stable",
    "/opt/google/chrome/chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ];
}

function findBinary(candidates: Array<string | undefined>): string | null {
  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) return candidate;
  }
  return null;
}

function freeDisplay(): string {
  for (let number = 80; number < 120; number += 1) {
    if (!existsSync(`/tmp/.X11-unix/X${number}`)) return `:${number}`;
  }
  throw new LoginError("Sign-in couldn't open a private display. Try again.", 500);
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

async function waitForDebugPort(port: number): Promise<void> {
  const ready = await waitFor(async () => {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`);
      return response.ok;
    } catch {
      return false;
    }
  }, 15000);
  if (!ready) throw new LoginError("The sign-in window didn't open. Try again.", 502);
}

async function waitFor(check: () => boolean | Promise<boolean>, timeoutMs: number): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await check()) return true;
    await delay(200);
  }
  return false;
}

async function findWindow(display: string): Promise<string | null> {
  try {
    const output = await xdotool(display, [
      "search",
      "--sync",
      "--onlyvisible",
      "--name",
      "UnitedMasters",
    ]);
    const id = output.trim().split("\n").filter(Boolean).at(-1);
    if (!id) return null;
    await xdotool(display, ["windowfocus", "--sync", id]).catch(() => undefined);
    return id;
  } catch {
    return null;
  }
}

function xdotool(display: string, args: string[], input?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn("xdotool", args, {
      env: { ...process.env, DISPLAY: display },
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("xdotool timed out"));
    }, 15000);
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(stdout);
      else reject(new Error("xdotool failed"));
    });
    if (input !== undefined) child.stdin.write(input);
    child.stdin.end();
  });
}

function killProcess(child: ChildProcess | undefined): void {
  if (!child?.pid) return;
  if (isWindows) {
    spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
      stdio: "ignore",
      windowsHide: true,
    });
    return;
  }
  try {
    process.kill(-child.pid, "SIGKILL");
  } catch {
    try {
      child.kill("SIGKILL");
    } catch {
      /* already gone */
    }
  }
}
