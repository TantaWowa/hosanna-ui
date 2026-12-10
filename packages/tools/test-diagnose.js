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
    const timeout = setTimeout(() => reject(new Error("Timeout for " + command)), 15000);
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
  await new Promise(r => setTimeout(r, 500));
}

async function getCVState() {
  const cvState = await sendCommand("GetCollectionView", {});
  return JSON.parse(cvState.message);
}

async function main() {
  await connect();
  console.log("Connected to debugger\n");

  // 1. First, get current CV state to check if Data Mismatch row exists
  console.log("=== INITIAL STATE CHECK ===");
  let cvData = await getCVState();
  let hasMismatchRow = false;

  if (Array.isArray(cvData)) {
    console.log("Current rows:");
    for (const cv of cvData) {
      if (cv.rows) {
        for (const row of cv.rows) {
          console.log(`  - "${row.rowLabel}"`);
          if (row.rowLabel === "Data Mismatch") {
            hasMismatchRow = true;
          }
        }
      }
    }
  }
  console.log("Data Mismatch row exists:", hasMismatchRow);

  // 2. Navigate to toggleDataMismatch
  console.log("\n=== NAVIGATE TO TOGGLE ===");

  // Go left to menu
  await sendKeypress("Left");
  let focusedView = await sendCommand("GetFocusedView");
  let focusedData = JSON.parse(focusedView.message);
  console.log("After Left:", focusedData.id);

  // Find toggleDataMismatch
  let found = focusedData.id === "toggleDataMismatch";
  let attempts = 0;

  while (!found && attempts < 20) {
    await sendKeypress("Down");
    focusedView = await sendCommand("GetFocusedView");
    focusedData = JSON.parse(focusedView.message);

    if (focusedData.id === "toggleDataMismatch") {
      found = true;
      console.log("Found toggleDataMismatch after", attempts + 1, "down presses");
    }
    attempts++;
  }

  if (!found) {
    // Try going up
    for (let i = 0; i < 20 && !found; i++) {
      await sendKeypress("Up");
      focusedView = await sendCommand("GetFocusedView");
      focusedData = JSON.parse(focusedView.message);

      if (focusedData.id === "toggleDataMismatch") {
        found = true;
        console.log("Found toggleDataMismatch after", i + 1, "up presses");
      }
    }
  }

  if (!found) {
    console.log("ERROR: Could not find toggleDataMismatch");
    ws.close();
    return;
  }

  // 3. If row doesn't exist, enable it; if it exists, this will disable then we enable again
  console.log("\n=== TOGGLE DATA MISMATCH ===");

  if (!hasMismatchRow) {
    console.log("Data Mismatch row does NOT exist - enabling...");
    await sendKeypress("Select");
    await new Promise(r => setTimeout(r, 1000));
  } else {
    console.log("Data Mismatch row ALREADY exists - disabling then re-enabling to verify...");
    await sendKeypress("Select"); // Disable
    await new Promise(r => setTimeout(r, 500));
    await sendKeypress("Select"); // Re-enable
    await new Promise(r => setTimeout(r, 1000));
  }

  // 4. Navigate back to CV
  console.log("\n=== NAVIGATE BACK TO CV ===");
  await sendKeypress("Right");
  focusedView = await sendCommand("GetFocusedView");
  focusedData = JSON.parse(focusedView.message);
  console.log("After Right:", focusedData.id);

  // 5. Get CV state and verify Data Mismatch row exists
  console.log("\n=== VERIFY DATA MISMATCH ROW ===");
  cvData = await getCVState();
  hasMismatchRow = false;
  let mismatchRowCells = [];

  if (Array.isArray(cvData)) {
    console.log("Current rows after toggle:");
    for (const cv of cvData) {
      if (cv.rows) {
        for (const row of cv.rows) {
          console.log(`  - "${row.rowLabel}" (${row.cells?.length || 0} cells)`);
          if (row.rowLabel === "Data Mismatch") {
            hasMismatchRow = true;
            mismatchRowCells = row.cells || [];
          }
        }
      }
    }
  }

  console.log("\nData Mismatch row exists:", hasMismatchRow);

  if (!hasMismatchRow) {
    console.log("\nERROR: Data Mismatch row not found after toggling!");
    console.log("The CV may not have refreshed properly.");
    ws.close();
    return;
  }

  // 6. Analyze the mismatch row cells
  console.log("\n=== ANALYZE MISMATCH ROW CELLS ===");

  if (mismatchRowCells.length > 0) {
    console.log(`Found ${mismatchRowCells.length} cells in Data Mismatch row`);
    for (let i = 0; i < Math.min(2, mismatchRowCells.length); i++) {
      const cell = mismatchRowCells[i];
      console.log(`\nCell ${i}:`);
      console.log("  item:", cell.item ? JSON.stringify(cell.item) : "none");

      if (cell.item) {
        console.log("  Item fields:", Object.keys(cell.item).join(", "));
        console.log("  item.name:", cell.item.name || "(missing)");
        console.log("  item.title:", cell.item.title || "(MISSING - this is the data mismatch!)");
      }

      if (cell.children && cell.children.length > 0) {
        console.log("  Cell children:", cell.children.length);
        for (const child of cell.children) {
          if (child.dataMapValues) {
            console.log("  dataMapValues:", JSON.stringify(child.dataMapValues, null, 2).substring(0, 500));
          }
        }
      }
    }
  } else {
    console.log("No cells returned in the Data Mismatch row (may need deep query)");
  }

  // 7. Final Summary
  console.log("\n\n========================================");
  console.log("DATA MISMATCH TEST RESULTS");
  console.log("========================================");
  console.log("- Toggle Enabled: YES (confirmed)");
  console.log("- Data Mismatch row in CV: " + (hasMismatchRow ? "YES" : "NO"));
  console.log("- Cells in Data Mismatch row: " + mismatchRowCells.length);

  let foundMismatchCondition = false;
  for (const cell of mismatchRowCells) {
    if (cell.item && cell.item.name && !cell.item.title) {
      foundMismatchCondition = true;
      break;
    }
  }
  console.log("- Cell with name but no title: " + (foundMismatchCondition ? "YES" : "NO"));

  if (hasMismatchRow && foundMismatchCondition) {
    console.log("\nSUCCESS: Data mismatch condition confirmed!");
    console.log("diagnose() should find 'empty_title_with_data' warning");
    console.log("Because: Cell config binds to ${data.title} but item only has 'name' field");
  } else if (hasMismatchRow && !foundMismatchCondition && mismatchRowCells.length === 0) {
    console.log("\nPARTIAL: Data Mismatch row exists but cells not returned in GetCollectionView");
    console.log("diagnose(deep=true) should detect this issue when inspecting cell data");
  }

  ws.close();
}

main().catch(e => { console.error(e); ws && ws.close(); process.exit(1); });
