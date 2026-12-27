// node --require: this process believes that it runs in a Docker container with a network of its own
const fs = require('fs');
const real = fs.existsSync;
fs.existsSync = (file) => {
  if (file === '/.dockerenv') return true;
  if (file === '/sys/class/net/docker0') return false;
  return real(file);
};
