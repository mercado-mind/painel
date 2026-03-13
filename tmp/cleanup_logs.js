const fs = require('fs');
const path = require('path');

const projectRoot = 'c:/Users/limax/Downloads/painel/src';

function walk(dir, callback) {
  if (!fs.existsSync(dir)) return;
  fs.readdirSync(dir).forEach( f => {
    let dirPath = path.join(dir, f);
    let isDirectory = fs.statSync(dirPath).isDirectory();
    isDirectory ? walk(dirPath, callback) : callback(path.join(dir, f));
  });
};

walk(projectRoot, (filePath) => {
  if (filePath.endsWith('.tsx') || filePath.endsWith('.ts')) {
    let content = fs.readFileSync(filePath, 'utf8');
    // Remove lines that only contain console.log
    const regex = /^\s*console\.log\(.*\);?\s*$/gm;
    let newContent = content.replace(regex, '');
    
    // Also handle console.warn and console.info if needed, but project says console.log
    
    if (content !== newContent) {
      fs.writeFileSync(filePath, newContent, 'utf8');
      process.stdout.write(`Cleaned: ${filePath}\n`);
    }
  }
});
