import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
const cdnDir = path.join(projectRoot, "cdn");

function ensureDir(dirPath) {
    fs.mkdirSync(dirPath, { recursive: true });
}

function copyRecursive(source, target) {
    ensureDir(path.dirname(target));
    fs.cpSync(source, target, { recursive: true, force: true });
}

function replaceOrThrow(source, searchValue, replaceValue) {
    if (!source.includes(searchValue)) {
        throw new Error(`Expected string was not found while preparing CDN site: ${searchValue}`);
    }

    return source.replace(searchValue, replaceValue);
}

fs.rmSync(cdnDir, { recursive: true, force: true });
ensureDir(cdnDir);

const packageJson = JSON.parse(fs.readFileSync(path.join(projectRoot, "package.json"), "utf8"));
const normalizeVersion = (version) => String(version).replace(/^[~^]/, "");
const monacoVersion = normalizeVersion(packageJson.dependencies["monaco-editor"]);
const monacoCdnBase = `https://cdn.jsdelivr.net/npm/monaco-editor@${monacoVersion}/min/vs`;

const shoelaceIcons = JSON.parse(fs.readFileSync(path.join(__dirname, "shoelace-icons.json"), "utf8"));

let indexHtml = fs.readFileSync(path.join(projectRoot, "index.html"), "utf8");

// Shoelace (bundle, theme, icons) and xterm.css are self-hosted: jsDelivr's
// shoelace.js fans out into ~210 per-component chunks, while the tree-shaken
// bundle from `npm run build:shoelace` is a single file.

indexHtml = replaceOrThrow(
    indexHtml,
    '    <link rel="manifest" href="./manifest.webmanifest">',
    `    <link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>\n    <link rel="dns-prefetch" href="https://cdn.jsdelivr.net">\n    <link rel="manifest" href="./manifest.webmanifest">`
);

indexHtml = replaceOrThrow(
    indexHtml,
    '        window.FLINT_MONACO_VS_PATH = "./dist/vendor/monaco/vs";',
    `        window.FLINT_MONACO_VS_PATH = "${monacoCdnBase}";`
);


fs.writeFileSync(path.join(cdnDir, "index.html"), indexHtml);

copyRecursive(path.join(projectRoot, "style.css"), path.join(cdnDir, "style.css"));
copyRecursive(path.join(projectRoot, "manifest.webmanifest"), path.join(cdnDir, "manifest.webmanifest"));
copyRecursive(path.join(projectRoot, "assets"), path.join(cdnDir, "assets"));

copyRecursive(
    path.join(projectRoot, "dist", "vendor", "shoelace", "shoelace.js"),
    path.join(cdnDir, "dist", "vendor", "shoelace", "shoelace.js")
);
copyRecursive(
    path.join(projectRoot, "dist", "vendor", "shoelace", "themes", "dark.css"),
    path.join(cdnDir, "dist", "vendor", "shoelace", "themes", "dark.css")
);
for (const iconName of shoelaceIcons) {
    copyRecursive(
        path.join(projectRoot, "dist", "vendor", "shoelace", "assets", "icons", `${iconName}.svg`),
        path.join(cdnDir, "dist", "vendor", "shoelace", "assets", "icons", `${iconName}.svg`)
    );
}

copyRecursive(
    path.join(projectRoot, "dist", "vendor", "xterm", "xterm.css"),
    path.join(cdnDir, "dist", "vendor", "xterm", "xterm.css")
);
