// Script to generate .md files in docs-test/ for each doc id in all arrays in sidebars.docs (ignoring section keys)
// Usage: node scripts/generate-docs-files.js

const fs = require('fs');
const path = require('path');

const sidebarsPath = path.resolve(__dirname, '../sidebars-for-docs.ts');
const docsTestDir = path.resolve(__dirname, '../docs');

if (!fs.existsSync(docsTestDir)) {
  fs.mkdirSync(docsTestDir);
}

const sidebarsText = fs.readFileSync(sidebarsPath, 'utf8');

// Extract all array items in docs: { ... } ignoring keys
const docsSectionMatch = sidebarsText.match(/docs:\s*{([\s\S]*?)^\s*}\s*,/m);
if (!docsSectionMatch) {
  console.error('Could not find docs section in sidebars.ts');
  process.exit(1);
}
const docsSection = docsSectionMatch[1];

// Find all doc ids (strings in single or double quotes inside arrays, but not object keys)
// Only match array items, not keys (which are not in arrays)
const docIds = [];
const arrayRegex = /\[([^\]]+)\]/g;
let match;
while ((match = arrayRegex.exec(docsSection))) {
  const arrayContent = match[1];
  const items = Array.from(arrayContent.matchAll(/['"]([a-zA-Z0-9\-]+)['"]/g)).map((m) => m[1]);
  docIds.push(...items);
}

for (const docId of docIds) {
  const mdPath = path.join(docsTestDir, docId + '.md');
  if (fs.existsSync(mdPath)) continue;
  // Find the section prefix for this docId
  let sectionPrefix = '';
  let prefixMatch = docId.match(/^([a-z0-9]+)-/i);
  if (prefixMatch) {
    // Try to find a section whose normalized name matches the prefix
    const prefix = prefixMatch[1].toLowerCase();
    // List of possible section keys from sidebar
    const sectionKeys = [
      'The Basics',
      'Environment setup',
      'Workflow',
      'UI and Interaction',
      'Debugging',
      'Deployment',
      'Testing',
      'Performance',
      'Javascript Runtime',
      'Native Develpoment',
      'Tools',
      'References',
      'Thanks',
    ];
    for (const key of sectionKeys) {
      const norm = key.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (prefix === norm || docId.startsWith(norm + '-')) {
        sectionPrefix = norm;
        break;
      }
      // Also try matching with dashes
      const dashNorm = key.toLowerCase().replace(/ /g, '-');
      if (docId.startsWith(dashNorm + '-')) {
        sectionPrefix = dashNorm;
        break;
      }
    }
  }
  // Remove section prefix from title if present
  let title = docId.replace(/-/g, ' ');
  if (sectionPrefix && title.toLowerCase().startsWith(sectionPrefix.replace(/-/g, ' '))) {
    title = title.slice(sectionPrefix.replace(/-/g, ' ').length).trim();
  }
  // Capitalize each word and keep acronyms uppercase
  title = title
    .replace(/\b([a-z])/g, (m) => m.toUpperCase())
    .replace(/\b(Id|Api|Sdk|Ui|Tv|Roku|Vs|Code|Ci|Npm)\b/gi, (m) => m.toUpperCase());
  if (!title) title = docId.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  const content = `---\nsidebar_position: 1\nid: ${docId}\ntitle: ${title}\ndescription: Documentation for ${title} \n---\n\n# ${title}\n`;
  fs.writeFileSync(mdPath, content);
  console.log('Created', mdPath);
}

console.log('Done.');
