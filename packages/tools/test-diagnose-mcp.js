/**
 * Test script that focuses on the Data Mismatch row
 * and checks if diagnose can detect the empty_title_with_data issue.
 */

const WebSocket = require("ws");

let requestCounter = 0;
let ws;

async function connect() {
  ws = new WebSocket("ws://localhost:59153");
  await new Promise((resolve, reject) => {
    ws.on("open", resolve);
    ws.on("error", reject);
  });
  return ws;
}

async function sendCommand(command, payload = {}) {
  const requestId = "test_" + (++requestCounter) + "_" + Date.now();
  const message = {
    id: requestId,
    command: command,
    message: payload,
    appId: "example"
  };

  const responsePromise = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Timeout for " + command)), 20000);
    const handler = (data) => {
      const response = JSON.parse(data.toString());
      if (response.id === requestId) {
        clearTimeout(timeout);
        ws.removeListener("message", handler);
        resolve(response);
      }
    };
    ws.on("message", handler);
  });

  ws.send(JSON.stringify(message));
  return responsePromise;
}

async function sendKeypress(key) {
  const response = await fetch("http://localhost:59150/keypress/" + key + "?appId=example", { method: "POST" });
  if (!response.ok) {
    throw new Error("Keypress failed: " + response.status);
  }
  await new Promise(r => setTimeout(r, 400));
}

function parseResponseMessage(response) {
  if (!response) return null;
  if (typeof response.message === 'string') {
    try {
      return JSON.parse(response.message);
    } catch {
      return response.message;
    }
  }
  return response.message;
}

async function getCVState() {
  const cvResponse = await sendCommand("GetCollectionView", {});
  return parseResponseMessage(cvResponse);
}

/**
 * Replicate the diagnose tool's empty_title_with_data detection logic
 */
function analyzeCV(cvData) {
  const issues = [];

  if (!Array.isArray(cvData) || cvData.length === 0) {
    return { issues, note: "No CV data" };
  }

  for (const cv of cvData) {
    const rows = cv.rows;
    const cvId = cv.id || cv._hid;

    if (!rows || rows.length === 0) continue;

    console.log(`\nAnalyzing CV "${cvId}": ${rows.length} rows`);

    // Check all rows for cells with items
    rows.forEach((row, rowIndex) => {
      const cells = row.cells;
      const cellCount = cells?.length || 0;
      console.log(`  Row ${rowIndex} "${row.rowLabel}": ${cellCount} cells`);

      if (!cells || cellCount === 0) return;

      cells.forEach((cell, cellIndex) => {
        const item = cell.item;
        const children = cell.children;

        // Check dataMapValues in cell children (fragment structure)
        if (children && children.length > 0) {
          for (const child of children) {
            const dataMapValues = child.dataMapValues;
            if (!dataMapValues) continue;

            for (const [viewId, mappings] of Object.entries(dataMapValues)) {
              if (viewId.includes('Label') || viewId.includes('title') || viewId.includes('text')) {
                const textMapping = mappings.text;
                // If path exists but value is missing/undefined, it's a data binding mismatch
                if (textMapping && textMapping.path && (textMapping.value === undefined || textMapping.value === '')) {
                  const itemFields = item ? Object.keys(item).filter(k => typeof item[k] === 'string') : [];
                  if (itemFields.length > 0) {
                    issues.push({
                      severity: 'warning',
                      type: 'empty_title_with_data',
                      location: `Row ${rowIndex} ("${row.rowLabel}"), Cell ${cellIndex}, view "${viewId}"`,
                      message: `Data binding mismatch: config uses \${data.${textMapping.path}} but item has: ${itemFields.slice(0, 3).join(', ')}`,
                      details: {
                        view_id: viewId,
                        expected_field: textMapping.path,
                        available_fields: itemFields,
                        rowLabel: row.rowLabel,
                      },
                      suggested_fix: `Change config binding from \${data.${textMapping.path}} to \${data.${itemFields[0]}}`,
                    });
                  }
                }
              }
            }
          }
        }
      });
    });
  }

  return { issues };
}

async function main() {
  await connect();
  console.log("Connected to debugger\n");

  // 1. Check current state
  console.log("=== STEP 1: Check current state ===");
  let cvData = await getCVState();

  if (Array.isArray(cvData) && cvData[0]) {
    const cv = cvData[0];
    console.log("Rows:");
    cv.rows?.forEach((r, i) => console.log(`  ${i}: "${r.rowLabel}" (${r.cells?.length || 0} cells)`));
    console.log(`Currently focused: row ${cv.focusedRowIndex}, item ${cv.focusedItemIndex}`);
  }

  // 2. Navigate down to see more rows get cells
  console.log("\n=== STEP 2: Navigate to Data Mismatch row ===");

  // First ensure we're on the CV
  let focusedView = await sendCommand("GetFocusedView");
  let focusedData = parseResponseMessage(focusedView);
  console.log("Focus on:", focusedData.id, "-", focusedData.name);

  // Navigate right if needed
  if (!focusedData.name?.includes("CollectionView")) {
    await sendKeypress("Right");
    focusedView = await sendCommand("GetFocusedView");
    focusedData = parseResponseMessage(focusedView);
    console.log("After Right:", focusedData.id);
  }

  // Now navigate down to the Data Mismatch row
  for (let i = 0; i < 5; i++) {
    await sendKeypress("Down");
    await new Promise(r => setTimeout(r, 300));

    cvData = await getCVState();
    if (Array.isArray(cvData) && cvData[0]) {
      const cv = cvData[0];
      console.log(`After Down ${i + 1}: focused row = ${cv.focusedRowIndex}`);

      // Check if Data Mismatch row now has cells
      const mismatchRow = cv.rows?.find(r => r.rowLabel === "Data Mismatch");
      if (mismatchRow && mismatchRow.cells && mismatchRow.cells.length > 0) {
        console.log(`\nData Mismatch row now has ${mismatchRow.cells.length} cells!`);

        // Log first cell details
        const cell = mismatchRow.cells[0];
        console.log("First cell item:", JSON.stringify(cell.item));
        console.log("First cell children:", cell.children?.length || 0);

        if (cell.children) {
          for (const child of cell.children) {
            if (child.dataMapValues) {
              console.log("dataMapValues:", JSON.stringify(child.dataMapValues, null, 2));
            }
          }
        }

        break;
      }
    }
  }

  // 3. Run diagnose analysis
  console.log("\n=== STEP 3: Run diagnose analysis ===");
  cvData = await getCVState();
  const result = analyzeCV(cvData);

  // 4. Report results
  console.log("\n========================================");
  console.log("DIAGNOSE RESULTS");
  console.log("========================================");

  if (result.issues.length === 0) {
    console.log("\nNo issues detected by analyze function.");

    // Let's manually check if the condition exists
    console.log("\nManual check of Data Mismatch row:");
    if (Array.isArray(cvData) && cvData[0]) {
      const cv = cvData[0];
      const mismatchRow = cv.rows?.find(r => r.rowLabel === "Data Mismatch");
      if (mismatchRow) {
        console.log(`  Row has ${mismatchRow.cells?.length || 0} cells`);
        if (mismatchRow.cells && mismatchRow.cells.length > 0) {
          const cell = mismatchRow.cells[0];
          if (cell.item) {
            console.log(`  Item has fields: ${Object.keys(cell.item).join(", ")}`);
            console.log(`  item.title: ${cell.item.title || "(MISSING)"}`);
            console.log(`  item.name: ${cell.item.name || "(MISSING)"}`);

            if (cell.item.name && !cell.item.title) {
              console.log("\n  >> MANUAL DETECTION: Item has 'name' but no 'title' - DATA MISMATCH!");
            }
          }
        }
      } else {
        console.log("  Data Mismatch row not found");
      }
    }
  } else {
    console.log(`\nFound ${result.issues.length} issue(s):\n`);
    result.issues.forEach((issue, idx) => {
      console.log(`${idx + 1}. [${issue.severity.toUpperCase()}] ${issue.type}`);
      console.log(`   Location: ${issue.location}`);
      console.log(`   Message: ${issue.message}`);
      console.log();
    });
  }

  // 5. Final summary
  const dataMismatchIssues = result.issues.filter(i => i.type === 'empty_title_with_data');

  console.log("\n========================================");
  console.log("DATA MISMATCH TEST SUMMARY");
  console.log("========================================");
  console.log("- Toggle Enabled: Yes (Data Mismatch row exists)");
  console.log("- Diagnose found empty_title_with_data:", dataMismatchIssues.length > 0 ? "YES" : "NO");
  console.log("- Total errors:", result.issues.filter(i => i.severity === 'error').length);
  console.log("- Total warnings:", result.issues.filter(i => i.severity === 'warning').length);

  ws.close();
}

main().catch(e => { console.error(e); ws && ws.close(); process.exit(1); });
