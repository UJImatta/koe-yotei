const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const gasDir = path.join(__dirname, '..', 'gas');

// Apps Script と同じく、全ファイルを1つの共通の場所で動かす。
module.exports = function loadGas(files, services = {}) {
  const context = vm.createContext({ ...services });
  for (const file of files) {
    vm.runInContext(fs.readFileSync(path.join(gasDir, file), 'utf8'), context, { filename: file });
  }
  return (expression) => vm.runInContext(expression, context);
};
