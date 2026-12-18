import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

function getAllFiles(dir, baseDir) {
    const results = [];
    if (!fs.existsSync(dir)) return results;

    const list = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of list) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            results.push(...getAllFiles(fullPath, baseDir));
        } else if (entry.isFile() && !entry.name.endsWith(".map")) {
            results.push(path.relative(baseDir, fullPath).replace(/\\/g, "/"));
        }
    }
    return results;
}

function normalizeVersion(version) {
    return String(version).replace(/^[~^]/, "");
}

const packageJson = JSON.parse(fs.readFileSync(path.join(projectRoot, "package.json"), "utf8"));
const monacoVersion = normalizeVersion(packageJson.dependencies["monaco-editor"]);

const shoelaceIcons = JSON.parse(fs.readFileSync(path.join(__dirname, "shoelace-icons.json"), "utf8"));

// Monaco files fetched at startup for the default layout (which opens a code
// editor). Hashes are wildcarded so Monaco upgrades keep matching. Workers,
// locales and extra languages load on demand and are cached at runtime by the
// stale-while-revalidate handler.
const MONACO_STARTUP_PATTERNS = [
    /^loader\.js$/,
    /^nls\.messages-loader\.js$/,
    /^editor\/editor\.main\.js$/,
    /^editor\.api\.[^/]+\.js$/,
    /^style\.css$/,
    /^yaml\.contribution\.[^/]+\.js$/,
    /^language\/(css|html|json|typescript)\/monaco\.contribution\.js$/,
    /^typescript\.[^/]+\.js$/,
    /^tsMode\.[^/]+\.js$/,
    /^jsonMode\.[^/]+\.js$/,
    /^workers\.[^/]+\.js$/,
    /^lspLanguageFeatures\.[^/]+\.js$/
];

function isMonacoStartupFile(vsRelativePath) {
    return MONACO_STARTUP_PATTERNS.some((pattern) => pattern.test(vsRelativePath));
}

const args = process.argv.slice(2);
function argValue(name) {
    const index = args.indexOf(name);
    return index >= 0 ? args[index + 1] : undefined;
}

const mode = argValue("--mode") ?? "default";
const outFile = argValue("--out") ?? (mode === "cdn" ? path.join(projectRoot, "cdn", "service-worker.js") : path.join(projectRoot, "service-worker.js"));
const templatePath = argValue("--template") ?? path.join(__dirname, "service-worker.template.js");

function buildDefaultPrecache() {
    const distDir = path.join(projectRoot, "dist");
    const files = getAllFiles(distDir, distDir);

    // App shell + startup set only. Compile-time-only weight (esbuild wasm,
    // currently ~14 MB) and on-demand monaco files stay out: they are cached
    // at runtime by the stale-while-revalidate handler after first use.
    const keep = files.filter((file) => {
        if (file === "main.js" || file === "main.css") return true;
        if (file === "vendor/shoelace/shoelace.js") return true;
        if (file === "vendor/shoelace/themes/dark.css") return true;
        if (file.startsWith("vendor/shoelace/assets/icons/")) return true;
        if (file === "vendor/xterm/xterm.css") return true;
        if (file.startsWith("vendor/monaco/vs/")) {
            return isMonacoStartupFile(file.slice("vendor/monaco/vs/".length));
        }
        return false;
    });

    return [
        "./",
        "./index.html",
        "./style.css",
        "./manifest.webmanifest",
        "./assets/icon.svg",
        ...keep.map((file) => `./dist/${file}`)
    ];
}

function buildCdnPrecache() {
    const monacoBase = path.join(projectRoot, "node_modules", "monaco-editor", "min", "vs");
    const monacoFiles = getAllFiles(monacoBase, monacoBase).filter(isMonacoStartupFile);

    const monacoBaseUrl = `https://cdn.jsdelivr.net/npm/monaco-editor@${monacoVersion}/min/vs`;

    return [
        "./",
        "./index.html",
        "./style.css",
        "./manifest.webmanifest",
        "./assets/icon.svg",
        "./dist/main.css",
        "./dist/main.js",
        "./dist/vendor/shoelace/shoelace.js",
        "./dist/vendor/shoelace/themes/dark.css",
        ...shoelaceIcons.map((name) => `./dist/vendor/shoelace/assets/icons/${name}.svg`),
        "./dist/vendor/xterm/xterm.css",
        ...monacoFiles.map((file) => `${monacoBaseUrl}/${file}`)
    ];
}

const precache = mode === "cdn" ? buildCdnPrecache() : buildDefaultPrecache();
const template = fs.readFileSync(templatePath, "utf8");

if (!template.includes("__PRECACHE__")) {
    throw new Error(`SW template is missing the __PRECACHE__ token: ${templatePath}`);
}

const output = template.replace("__PRECACHE__", JSON.stringify(precache, null, 4));

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, output);

console.log(`service worker generated (${mode}): ${path.relative(projectRoot, outFile)} (${precache.length} precache entries)`);