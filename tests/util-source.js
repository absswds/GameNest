'use strict';
// public/js/util.js as text: the pages load it before every other script, so a fake browser has to as well.
module.exports = require('node:fs').readFileSync(require('node:path').join(__dirname, '../public/js/util.js'), 'utf8');
