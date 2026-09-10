const fs = require('fs');
let popup = fs.readFileSync('popup.js', 'utf8');

popup = popup.replace(/console\.log\("PREVIEW CLICK TRIGGERED!"\);/, 'console.log("PREVIEW CLICK TRIGGERED!", sessionForCurrentRestoreSelection());');
fs.writeFileSync('popup.js', popup);
