module.exports = {
  packagerConfig: {
    asar: true,
    download: { checksums: require('electron/checksums.json') },
    executableName: 'ResearchOS',
    ignore: (file) => {
      const path = file.replaceAll('\\', '/');
      if (path.startsWith('/node_modules/.')) return true;
      return !!path && !/^\/(?:package\.json$|dist(?:\/|$)|node_modules(?:\/|$))/.test(path);
    },
  },
  rebuildConfig: { onlyModules: ['better-sqlite3'] },
  makers: [{
    name: '@electron-forge/maker-squirrel',
    platforms: ['win32'],
    config: {
      name: 'ResearchOS',
      authors: 'ResearchOS',
      nuspecTemplate: require.resolve('./scripts/windows-installer.nuspectemplate'),
    },
  }],
  plugins: [{ name: '@electron-forge/plugin-auto-unpack-natives', config: {} }],
};
