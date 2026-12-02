if (process.platform !== 'win32') {
  console.error('BLOCKED: npm run make requires a native Windows host.');
  process.exitCode = 2;
}
