const fs = require('fs');
let popup = fs.readFileSync('popup.js', 'utf8');

popup = popup.replace(/try \{/, 'try { console.log("Calling send...");');
fs.writeFileSync('popup.js', popup);
