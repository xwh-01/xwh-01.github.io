import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookDashed,
  BookHeart,
  BookOpen,
  Bot,
  CalendarDays,
  Copy,
  Download,
  FilePlus2,
  GitFork,
  Globe2,
  Hammer,
  Heading2,
  Image,
  ImagePlus,
  Library,
  List,
  Mail,
  MailOpen,
  Menu,
  PenLine,
  Quote,
  RefreshCw,
  Route,
  ScrollText,
  Search,
  Sparkles,
  Star,
  Trash2,
  Trees,
  Wind
} from "lucide";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.join(root, "public", "vendor", "lucide-subset.min.js");
const icons = {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookDashed,
  BookHeart,
  BookOpen,
  Bot,
  CalendarDays,
  Copy,
  Download,
  FilePlus2,
  Github: GitFork,
  Globe2,
  Hammer,
  Heading2,
  Image,
  ImagePlus,
  Library,
  List,
  Mail,
  MailOpen,
  Menu,
  PenLine,
  Quote,
  RefreshCw,
  Route,
  ScrollText,
  Search,
  Sparkles,
  Star,
  Trash2,
  Trees,
  Wind
};

const runtime = `/*! Lucide v1.30.0 subset - ISC */
(function(){const icons=${JSON.stringify(icons)};const ns="http://www.w3.org/2000/svg";const base={xmlns:ns,width:24,height:24,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor","stroke-width":2,"stroke-linecap":"round","stroke-linejoin":"round"};const pascal=value=>value.split(/[-_\\s]+/).map(part=>part.charAt(0).toUpperCase()+part.slice(1)).join("");const node=([tag,attrs,children])=>{const element=document.createElementNS(ns,tag);for(const [name,value] of Object.entries(attrs||{}))element.setAttribute(name,String(value));for(const child of children||[])element.appendChild(node(child));return element};function createIcons(options={}){const extra=options.attrs||{};document.querySelectorAll("[data-lucide]").forEach(element=>{const name=element.getAttribute("data-lucide");const icon=icons[pascal(name||"")];if(!icon)return;const svg=node(["svg",{...base,...extra,"data-lucide":name},icon]);for(const attr of element.attributes)svg.setAttribute(attr.name,attr.value);svg.setAttribute("class",["lucide","lucide-"+name,element.getAttribute("class")].filter(Boolean).join(" "));element.replaceWith(svg)})}globalThis.lucide={createIcons,icons}})();
`;

await mkdir(path.dirname(output), { recursive: true });
await writeFile(output, runtime, "utf8");
console.log(`Lucide subset ready with ${Object.keys(icons).length} icons.`);
