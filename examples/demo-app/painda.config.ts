import { defineConfig } from '@painda/wizard';

export default defineConfig({
  app: {
    id: 'com.painda.demo',
    name: 'Painda Demo',
    version: '1.0.0',
    publisher: 'Painda Tools',
    publisherUrl: 'https://github.com/Paindabear/painda-wizard',
    tagline: 'A small real app used to test painda-wizard',
  },
  branding: {
    primaryColor: '#2563eb',
    accentColor: '#7c3aed',
    logo: './installer-assets/logo.png',
    theme: 'dark',
  },
  pages: {
    welcome: {
      title: 'Welcome to Painda Demo',
      subtitle: 'Version 1.0.0',
      body: 'This wizard installs the Painda Demo app. It exists to test painda-wizard end to end.',
    },
    license: {
      enabled: true,
      file: './installer-assets/license.txt',
      mustScroll: true,
    },
    privacy: {
      enabled: true,
      file: './installer-assets/privacy.txt',
    },
    options: {
      enabled: true,
      allowChangeInstallPath: true,
      defaultPath: '${LOCALAPPDATA}\\Painda Demo',
      desktopShortcut: true,
      startMenuShortcut: true,
      launchOnStartup: false,
    },
    finish: {
      runApp: true,
      links: [
        { label: 'Project', url: 'https://github.com/Paindabear/painda-wizard' },
      ],
    },
  },
  payload: {
    // electron-builder --dir writes here (see build.directories.output).
    from: 'release/win-unpacked',
    executable: 'Painda Demo.exe',
  },
  output: {
    dir: 'dist-installer',
    filename: '${name}-Setup-${version}.exe',
  },
});
