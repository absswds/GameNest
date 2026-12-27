// With --require: server.js fails as soon as it is loaded
const Module = require('module');
const load = Module._load;
Module._load = function (name, ...rest) {
  if (name === './server') throw new Error('broken on purpose');
  return load.call(this, name, ...rest);
};
