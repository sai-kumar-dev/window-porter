const fs = require('fs');
let popup = fs.readFileSync('popup.js', 'utf8');

// Temporarily add a console.log at the start of preview button click
popup = popup.replace(/previewRestoreButton\.addEventListener\("click", async \(\) => \{/, 'previewRestoreButton.addEventListener("click", async () => { console.log("PREVIEW CLICK TRIGGERED!");');
fs.writeFileSync('popup.js', popup);
