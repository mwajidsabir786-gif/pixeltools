require("dotenv").config();

const express = require("express");
const path = require("path");
const fs = require("fs");
const multer = require("multer");
const sharp = require("sharp");
const helmet = require("helmet");
const cors = require("cors");
const rateLimit = require("express-rate-limit");

const app = express();

const PORT = process.env.PORT || 3000;
const MAX_FILE_MB = Number(process.env.MAX_FILE_MB || 12);
const SITE_NAME = process.env.SITE_NAME || "PixelTools AI";
const SITE_URL = process.env.SITE_URL || `http://localhost:${PORT}`;

const uploadDir = path.join(__dirname, "uploads");
const outputDir = path.join(__dirname, "public", "outputs");
fs.mkdirSync(uploadDir, { recursive: true });
fs.mkdirSync(outputDir, { recursive: true });

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

app.use(helmet({
  contentSecurityPolicy: false
}));
app.use(cors());
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.use("/api/", rateLimit({
  windowMs: 60 * 1000,
  max: 35,
  message: { error: "Too many requests. Please try again in a minute." }
}));

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const safe = Date.now() + "-" + file.originalname.replace(/[^\w.\-]+/g, "-");
    cb(null, safe);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_MB * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = ["image/jpeg", "image/png", "image/webp", "image/avif", "image/tiff"];
    if (!allowed.includes(file.mimetype)) return cb(new Error("Only JPG, PNG, WEBP, AVIF, TIFF images are allowed."));
    cb(null, true);
  }
});

function cleanOldFiles() {
  const folders = [uploadDir, outputDir];
  const maxAge = 1000 * 60 * 60 * 2;
  for (const folder of folders) {
    for (const file of fs.readdirSync(folder)) {
      const filePath = path.join(folder, file);
      try {
        const stat = fs.statSync(filePath);
        if (Date.now() - stat.mtimeMs > maxAge) fs.unlinkSync(filePath);
      } catch {}
    }
  }
}
setInterval(cleanOldFiles, 30 * 60 * 1000);

function pageData(title, description) {
  return {
    siteName: SITE_NAME,
    siteUrl: SITE_URL,
    title,
    description
  };
}

app.get("/", (req, res) => {
  res.render("index", pageData(
    "Free Image Tools - Compress, Resize & Convert Online",
    "Free online image tools for designers: compress images, resize photos, convert PNG JPG WebP, and prepare graphics for web."
  ));
});

app.get("/compress-image", (req, res) => {
  res.render("tool-compress", pageData(
    "Compress Image Online Free",
    "Compress JPG, PNG, WEBP images online without installing software. Fast, simple and designer friendly."
  ));
});

app.get("/resize-image", (req, res) => {
  res.render("tool-resize", pageData(
    "Resize Image Online Free",
    "Resize images by width and height online. Perfect for websites, Fiverr gigs, thumbnails and social posts."
  ));
});

app.get("/convert-image", (req, res) => {
  res.render("tool-convert", pageData(
    "Convert Image Online Free",
    "Convert PNG, JPG, WEBP and AVIF images online with clean quality."
  ));
});

app.get("/privacy", (req, res) => {
  res.render("privacy", pageData(
    "Privacy Policy",
    "Privacy policy for free image tools website."
  ));
});

app.post("/api/compress", upload.single("image"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "Please upload an image." });

    const quality = Math.min(Math.max(Number(req.body.quality || 70), 30), 95);
    const inputPath = req.file.path;
    const meta = await sharp(inputPath).metadata();
    const format = meta.format === "png" ? "png" : "jpeg";
    const outName = `compressed-${Date.now()}.${format === "png" ? "png" : "jpg"}`;
    const outPath = path.join(outputDir, outName);

    let pipeline = sharp(inputPath).rotate();

    if (format === "png") {
      await pipeline.png({ quality, compressionLevel: 9, palette: true }).toFile(outPath);
    } else {
      await pipeline.jpeg({ quality, mozjpeg: true }).toFile(outPath);
    }

    const originalSize = fs.statSync(inputPath).size;
    const outputSize = fs.statSync(outPath).size;

    res.json({
      success: true,
      downloadUrl: `/outputs/${outName}`,
      originalSize,
      outputSize,
      savedPercent: Math.max(0, Math.round((1 - outputSize / originalSize) * 100))
    });
  } catch (err) {
    res.status(500).json({ error: err.message || "Compression failed." });
  }
});

app.post("/api/resize", upload.single("image"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "Please upload an image." });

    const width = Math.min(Math.max(Number(req.body.width || 800), 50), 6000);
    const heightRaw = Number(req.body.height || 0);
    const height = heightRaw > 0 ? Math.min(Math.max(heightRaw, 50), 6000) : null;

    const inputPath = req.file.path;
    const meta = await sharp(inputPath).metadata();
    const format = meta.format === "png" ? "png" : meta.format === "webp" ? "webp" : "jpeg";
    const ext = format === "jpeg" ? "jpg" : format;
    const outName = `resized-${Date.now()}.${ext}`;
    const outPath = path.join(outputDir, outName);

    await sharp(inputPath)
      .rotate()
      .resize({ width, height, fit: "inside", withoutEnlargement: true })
      .toFormat(format, { quality: 85 })
      .toFile(outPath);

    res.json({
      success: true,
      downloadUrl: `/outputs/${outName}`,
      outputSize: fs.statSync(outPath).size
    });
  } catch (err) {
    res.status(500).json({ error: err.message || "Resize failed." });
  }
});

app.post("/api/convert", upload.single("image"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "Please upload an image." });

    const target = String(req.body.format || "webp").toLowerCase();
    const allowed = ["jpeg", "jpg", "png", "webp", "avif"];
    if (!allowed.includes(target)) return res.status(400).json({ error: "Invalid output format." });

    const format = target === "jpg" ? "jpeg" : target;
    const ext = format === "jpeg" ? "jpg" : format;
    const outName = `converted-${Date.now()}.${ext}`;
    const outPath = path.join(outputDir, outName);

    await sharp(req.file.path)
      .rotate()
      .toFormat(format, { quality: 88 })
      .toFile(outPath);

    res.json({
      success: true,
      downloadUrl: `/outputs/${outName}`,
      outputSize: fs.statSync(outPath).size
    });
  } catch (err) {
    res.status(500).json({ error: err.message || "Convert failed." });
  }
});

app.get("/sitemap.xml", (req, res) => {
  const urls = ["", "compress-image", "resize-image", "convert-image", "privacy"];
  res.type("application/xml");
  res.send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `<url><loc>${SITE_URL}/${u}</loc><priority>${u ? "0.8" : "1.0"}</priority></url>`).join("\n")}
</urlset>`);
});

app.use((err, req, res, next) => {
  res.status(400).json({ error: err.message || "Something went wrong." });
});

app.listen(PORT, () => {
  console.log(`${SITE_NAME} running on ${SITE_URL}`);
});
