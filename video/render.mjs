import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HTML_PATH = path.join(__dirname, "index.html");
const AUDIO_PATH = path.join(__dirname, "audio", "master_mix.wav");
const OUT_DIR = path.join(__dirname, "out");
const OUT_MP4 = path.join(OUT_DIR, "omnix-promo.mp4");
const FPS = 30;

fs.mkdirSync(OUT_DIR, { recursive: true });

async function main() {
  const mode = process.argv[2] || "full"; // "qa" or "full"
  const browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
      "--font-render-hinting=none",
    ],
  });

  const page = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
  });

  const fileUrl = `file://${HTML_PATH}`;
  await page.goto(fileUrl, { waitUntil: "networkidle" });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((r) => setTimeout(r, 250));
  });

  const duration = await page.evaluate(() => window.__DURATION__ || 48);
  const qaTimes = await page.evaluate(() => window.__QA_TIMES__ || [1.5, 8, 16, 26, 36, 44]);

  if (mode === "qa") {
    for (let i = 0; i < qaTimes.length; i++) {
      const t = qaTimes[i];
      await page.evaluate((time) => window.__seek(time), t);
      const outPath = path.join(OUT_DIR, `qa_s${i + 1}.png`);
      await page.screenshot({ path: outPath, type: "png" });
      console.log(`Saved QA frame ${i + 1} @ ${t.toFixed(2)}s -> ${outPath}`);
    }
    await browser.close();
    return;
  }

  const totalFrames = Math.ceil(duration * FPS);
  console.log(`Rendering ${totalFrames} frames (${duration.toFixed(2)}s @ ${FPS}fps)...`);

  const ff = spawn(
    "ffmpeg",
    [
      "-y",
      "-f", "image2pipe",
      "-vcodec", "png",
      "-r", String(FPS),
      "-i", "-",
      "-i", AUDIO_PATH,
      "-c:v", "libx264",
      "-preset", "medium",
      "-crf", "17",
      "-pix_fmt", "yuv420p",
      "-profile:v", "high",
      "-level", "4.1",
      "-c:a", "aac",
      "-b:a", "192k",
      "-ar", "48000",
      "-shortest",
      "-movflags", "+faststart",
      OUT_MP4,
    ],
    { stdio: ["pipe", "inherit", "inherit"] }
  );

  let ffError = null;
  ff.on("error", (err) => { ffError = err; });

  const startWall = Date.now();
  for (let frame = 0; frame < totalFrames; frame++) {
    const t = frame / FPS;
    await page.evaluate((time) => window.__seek(time), t);
    const png = await page.screenshot({ type: "png", animations: "allow" });
    if (!ff.stdin.write(png)) {
      await new Promise((res) => ff.stdin.once("drain", res));
    }
    if (frame % 90 === 0 || frame === totalFrames - 1) {
      const elapsed = ((Date.now() - startWall) / 1000).toFixed(1);
      const pct = (((frame + 1) / totalFrames) * 100).toFixed(1);
      console.log(`  [${pct}%] frame ${frame + 1}/${totalFrames} (${elapsed}s elapsed)`);
    }
  }

  ff.stdin.end();
  await new Promise((resolve, reject) => {
    ff.on("close", (code) => {
      if (ffError) return reject(ffError);
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited with code ${code}`));
    });
  });

  await browser.close();
  const stat = fs.statSync(OUT_MP4);
  console.log(`DONE! Rendered ${OUT_MP4} (${(stat.size / (1024 * 1024)).toFixed(2)} MB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
