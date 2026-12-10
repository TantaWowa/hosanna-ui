const fs = require('fs');
const path = require('path');

// Usage: node generateCustomDoc.js <targetFile.md>
const args = process.argv.slice(2);
if (args.length < 1) {
  console.error('Usage: node generateCustomDoc.js <targetFile.md>');
  process.exit(1);
}

const targetFile = args[0];
const templatePath = path.resolve(__dirname, '../src/core/docTemplate.md');
const targetPath = path.resolve(__dirname, '../docs', targetFile);

// Read template
let template = '';
try {
  template = fs.readFileSync(templatePath, 'utf-8');
} catch (err) {
  console.error('Could not read template at', templatePath, ':', err);
  process.exit(1);
}

function capitalizeWords(str) {
  return str.replace(/\b\w/g, char => char.toUpperCase());
}

const baseName = path.parse(targetFile).name.replace(/-/g, ' ');
const placeholders = {
  ID: path.parse(targetFile).name,
  TITLE: capitalizeWords(baseName),
  DESCRIPTION: 'Documentation for ' + capitalizeWords(baseName),
};

// Replace placeholders in template
let filled = template;
for (const [key, value] of Object.entries(placeholders)) {
  filled = filled.replace(new RegExp(`\\{\\{${key}\\}\\}`, 'g'), value);
}

// Write to target file
fs.writeFileSync(targetPath, filled, 'utf-8');
console.log(`Generated doc at ${targetPath}`);
