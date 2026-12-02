import fs from "node:fs/promises";
import path from "node:path";
import { parseStringPromise } from "xml2js";

function first(value) {
  return Array.isArray(value) ? value[0] : value;
}

function parseEntry(entry) {
  return {
    title: entry.$?.title || "",
    value: entry.$?.value || "",
    children: (entry.section || []).map(parseSection)
  };
}

function parseSection(section) {
  return {
    title: section.$?.title || "",
    id: section.$?.id || "",
    entries: (section.entry || []).map(parseEntry),
    sections: (section.section || []).map(parseSection)
  };
}

function flattenSections(sections, output = []) {
  for (const section of sections) {
    output.push(section);
    flattenSections(section.sections, output);
    for (const entry of section.entries) flattenSections(entry.children, output);
  }
  return output;
}

function findEntry(sections, title) {
  for (const section of sections) {
    const entry = section.entries.find((item) => item.title === title && item.value);
    if (entry) return entry.value;
  }
  return "";
}

function sectionEntries(sections, title) {
  return sections
    .filter((section) => section.title.toLowerCase() === title.toLowerCase())
    .flatMap((section) => section.entries);
}

const NETWORK_FIELD = /^(mac address|ip address|ipv4 address|ipv6 address|subnet mask|default gateway|gateway server|gateway|dns server|dhcp enabled|connection name|netbios over tcpip)$/i;

function collectNetworkEntries(sections, output = []) {
  for (const section of sections) {
    for (const entry of section.entries) {
      if (entry.value && NETWORK_FIELD.test(entry.title.trim())) {
        output.push({ name: entry.title, value: entry.value });
      }
      collectNetworkEntries(entry.children, output);
    }
    collectNetworkEntries(section.sections, output);
  }
  return output;
}

function uniqueEntries(entries) {
  const seen = new Set();
  return entries.filter((entry) => {
    const key = `${entry.name}|${entry.value}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function networkValue(entries, pattern) {
  return entries.find((entry) => pattern.test(entry.name))?.value || "";
}

export function extractNetworkInfo(sections) {
  const networkInterfaces = uniqueEntries(collectNetworkEntries(sections || []));
  return {
    ipAddress: networkValue(networkInterfaces, /ipv4|ip address/i),
    macAddress: networkValue(networkInterfaces, /mac/i),
    networkInterfaces
  };
}

function parseSpeccyDate(value) {
  if (!value) return undefined;
  const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})([+-]\d{4})?$/.exec(value);
  if (match) {
    const [, year, month, day, hour, minute, second, offset] = match;
    const zone = offset ? `${offset.slice(0, 3)}:${offset.slice(3)}` : "Z";
    const date = new Date(`${year}-${month}-${day}T${hour}:${minute}:${second}${zone}`);
    return Number.isNaN(date.getTime()) ? undefined : date;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function parseIdentity(fileName) {
  const base = path.basename(fileName, path.extname(fileName));
  const [employeeName = "", designation = "", department = ""] = base.split("_");
  return { employeeName: employeeName.replaceAll("-", " "), designation, department };
}

export async function parseSpeccyFile(filePath) {
  const xml = await fs.readFile(filePath, "utf8");
  const parsed = await parseStringPromise(xml, { explicitArray: true });
  const root = first(parsed.speccydata);
  const sections = (root.mainsection || []).map(parseSection);
  const allSections = flattenSections(sections);
  const summarySection = sections.find((section) => section.title === "Summary");
  const summary = Object.fromEntries(
    (summarySection?.sections || []).map((section) => [
      section.title,
      section.entries[0]?.title || section.entries[0]?.value || ""
    ])
  );
  const storageEntries = sectionEntries(allSections, "Hard drives");
  const components = [
    { category: "cpu", name: summary.CPU },
    { category: "ram", name: summary.RAM },
    { category: "motherboard", name: summary.Motherboard },
    { category: "graphics", name: summary.Graphics },
    { category: "storage", name: summary.Storage }
  ]
    .filter((component) => component.name)
    .map((component) => ({ ...component, details: {} }));

  for (const entry of storageEntries) {
    if (entry.title === "Serial Number" && entry.value) {
      components.push({ category: "storage", name: "Drive", serialNumber: entry.value, details: {} });
    }
  }

  return {
    ...parseIdentity(filePath),
    sourceFile: path.basename(filePath),
    speccyCapturedAt: parseSpeccyDate(root.$?.localtime),
    ...extractNetworkInfo(sections),
    summary,
    components,
    rawReport: { sections }
  };
}

export async function parseSpeccyDirectory(directory) {
  const files = (await fs.readdir(directory)).filter((file) => file.toLowerCase().endsWith(".xml"));
  return Promise.all(files.map((file) => parseSpeccyFile(path.join(directory, file))));
}
